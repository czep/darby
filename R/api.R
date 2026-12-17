# HTTP API. All routes live under /api and exchange JSON.

api_routes <- function() {
  list(
    list("get", "/api/session", api_session),
    list("get", "/api/datasets", api_datasets),
    list("get", "/api/datasets/:id", api_dataset),
    list("patch", "/api/datasets/:id", api_dataset_patch),
    list("delete", "/api/datasets/:id", api_dataset_delete),
    list("post", "/api/datasets/:id/promote", function(keys, ...) ws_promote(keys$id)),
    list("post", "/api/datasets/:id/rows", api_rows),
    list("get", "/api/datasets/:id/minimap", function(keys, ...) minimap_data(keys$id)),
    list("get", "/api/datasets/:id/vars/:var", function(keys, ...) var_detail(keys$id, keys$var)),
    list("post", "/api/datasets/:id/crosstab", function(keys, body, ...) {
      analysis_crosstab(keys$id, body$row, body$col, body$weight)
    }),
    list("post", "/api/datasets/:id/summary", function(keys, body, ...) {
      analysis_summary(keys$id, body$by, body$vars, body$fns %||% list("mean", "median", "min", "max"))
    }),
    list("post", "/api/datasets/:id/countcounts", function(keys, body, ...) {
      analysis_count_counts(keys$id, body$x, body$y)
    }),
    list("post", "/api/datasets/:id/dupcheck", function(keys, body, ...) analysis_dups(keys$id, body$cols)),
    list("get", "/api/datasets/:id/export", api_export),
    list("post", "/api/datasets/:id/transform", function(keys, body, ...) {
      transform_var(keys$id, body$op, body$var, body$values)
    }),
    list("post", "/api/env/:name/adopt", function(keys, ...) ws_adopt(keys$name)),
    list("get", "/api/fs", function(query, ...) fs_browse(query$dir)),
    list("post", "/api/import/preview", function(body, ...) import_preview(body)),
    list("post", "/api/import/commit", function(body, ...) import_commit(body)),
    list("get", "/api/log", function(...) list(entries = .darby$log, script = codelog_script(), path = codelog_path())),
    list("delete", "/api/log", function(...) {
      .darby$log <- list()
      list(ok = TRUE)
    })
  )
}

api_session <- function(...) {
  mem <- sum(gc(verbose = FALSE)[, 2])
  list(
    r_version = paste(R.version$major, R.version$minor, sep = "."),
    darby_version = as.character(utils::packageVersion("darby")),
    mem_mb = mem, home = darby_home(), wd = getwd(),
    pid = Sys.getpid()
  )
}

api_datasets <- function(...) ws_list()

api_dataset <- function(keys, ...) {
  id <- keys$id
  e <- ws_entry(id)
  ws_touch(id)
  df <- ws_data(id)
  e$size <- format_bytes(e$bytes %||% NA)
  e$label <- attr(df, "label", exact = TRUE)
  prof <- profile_dataset(id)
  list(dataset = e, facts = prof$facts, vars = prof$vars)
}

api_dataset_patch <- function(keys, body, ...) {
  id <- keys$id
  if (length(body$labels)) ws_set_labels(id, body$labels)
  ws_patch(id, name = body$name, description = body$description)
}

api_dataset_delete <- function(keys, ...) {
  ws_remove(keys$id)
  list(ok = TRUE)
}

api_rows <- function(keys, body, ...) {
  id <- keys$id
  recipe <- body$recipe %||% list()
  res <- rows_page(id, recipe, body$offset %||% 0L, body$limit %||% 200L)
  if (isTRUE(body$log)) codelog_add(id, "view", res$code)
  res
}

api_export <- function(keys, response, ...) {
  e <- ws_entry(keys$id)
  df <- ws_data(keys$id)
  df[] <- lapply(df, function(x) if (inherits(x, "haven_labelled")) haven::as_factor(x) else x)
  response$set_header("Content-Disposition", sprintf("attachment; filename=\"%s.csv\"", e$name))
  response$type <- "text/csv"
  codelog_add(keys$id, "export", sprintf("readr::write_csv(%s, %s)", r_sym_text(e$name), deparse1(paste0(e$name, ".csv"))))
  structure(readr::format_csv(df), class = "darby_raw")
}

# Wrap an API function as a routr handler: decode path keys, parse the JSON
# body, serialise the result, and turn errors into JSON problem responses.
api_handler <- function(fn) {
  force(fn)
  function(request, response, keys, ...) {
    keys <- lapply(keys, utils::URLdecode)
    body <- NULL
    if (request$method %in% c("post", "put", "patch")) {
      ok <- tryCatch(
        request$parse(json = reqres::parse_json(simplifyVector = FALSE), autofail = FALSE),
        error = function(e) FALSE
      )
      body <- if (isTRUE(ok)) request$body else list()
    }
    response$set_header("Cache-Control", "no-store")
    for (h in names(SECURITY_HEADERS)) response$set_header(h, SECURITY_HEADERS[[h]])
    result <- tryCatch(
      list(ok = TRUE, value = fn(keys = keys, body = body, query = request$query,
                                 request = request, response = response)),
      darby_error = function(e) list(ok = FALSE, status = e$status %||% 400L, message = conditionMessage(e)),
      error = function(e) {
        if (isTRUE(getOption("darby.debug"))) print(e)
        list(ok = FALSE, status = 500L, message = conditionMessage(e))
      }
    )
    if (!result$ok) {
      response$status <- as.integer(result$status)
      response$type <- "application/json"
      response$body <- as.character(to_json(list(error = TRUE, message = result$message)))
      return(FALSE)
    }
    response$status <- 200L
    if (inherits(result$value, "darby_raw")) {
      response$body <- unclass(result$value)
    } else {
      response$type <- "application/json"
      response$body <- as.character(to_json(result$value))
    }
    FALSE
  }
}

# `guard` (see security.R) puts the Host and token checks in front of every
# route; it is optional only so unit tests can exercise handlers directly.
api_router <- function(guard = NULL) {
  route <- routr::Route$new()
  for (r in api_routes()) route$add_handler(r[[1]], r[[2]], api_handler(r[[3]]))
  route$add_handler("all", "/api/*", function(request, response, keys, ...) {
    response$status <- 404L
    response$type <- "application/json"
    response$body <- as.character(to_json(list(error = TRUE, message = "Not found")))
    FALSE
  })
  stack <- routr::RouteStack$new()
  if (!is.null(guard)) stack$add_route(guard_route(guard), "darby_guard")
  stack$add_route(route, "darby_api")
  stack
}
