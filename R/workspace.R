# Workspace: Darby's registry of datasets.
#
# Three namespaces:
#   lib      datasets imported or adopted into Darby. Darby keeps a working
#            copy (RDS) so it never modifies the original source file.
#   derived  datasets Darby created (crosstabs, summaries, duplicate checks).
#            Stored as RDS so they survive restarts; can be promoted to lib.
#   env      data frames living in the user's global environment. These are a
#            live, read-only view; adopt one to manage it in Darby.

registry_path <- function() file.path(darby_home(), "registry.json")

registry_load <- function() {
  path <- registry_path()
  reg <- list()
  if (file.exists(path)) {
    reg <- tryCatch(
      jsonlite::fromJSON(path, simplifyVector = FALSE),
      error = function(e) {
        warning("Darby registry could not be read; starting fresh: ", conditionMessage(e))
        list()
      }
    )
  }
  # drop entries whose working copy has gone missing
  reg <- Filter(function(e) !is.null(e$file) && file.exists(file.path(darby_home(), e$file)), reg)
  names(reg) <- vapply(reg, `[[`, "", "id")
  .darby$registry <- reg
  invisible(reg)
}

registry_save <- function() {
  reg <- unname(.darby$registry)
  tmp <- paste0(registry_path(), ".tmp")
  writeLines(to_json(reg), tmp)
  file.rename(tmp, registry_path())
  invisible()
}


###
### Listing datasets
###

env_dataframe_names <- function(envir = globalenv()) {
  nms <- ls(envir = envir)
  nms[vapply(nms, function(n) is.data.frame(get(n, envir = envir)), logical(1))]
}

env_id <- function(name) paste0("env~", name)

env_entry <- function(name) {
  x <- get(name, envir = globalenv())
  list(
    id = env_id(name), name = name, ns = "env",
    source = list(type = "env", name = name),
    nrow = nrow(x), ncol = ncol(x), bytes = as.numeric(utils::object.size(x)),
    version = env_version(x), description = "", created = NULL, opened = NULL,
    format = class(x)[1]
  )
}

env_version <- function(x) {
  paste(rlang::obj_address(x), nrow(x), ncol(x), sep = ":")
}

ws_list <- function() {
  reg <- unname(.darby$registry)
  env <- lapply(env_dataframe_names(), env_entry)
  out <- c(reg, env)
  lapply(out, function(e) {
    e$size <- format_bytes(e$bytes %||% NA)
    fields <- c("id", "name", "ns", "source", "nrow", "ncol", "bytes", "size", "version",
                "description", "created", "opened", "format", "parent")
    e[intersect(fields, names(e))]
  })
}

ws_entry <- function(id) {
  if (startsWith(id, "env~")) {
    name <- sub("^env~", "", id)
    if (!exists(name, envir = globalenv()) || !is.data.frame(get(name, envir = globalenv()))) {
      darby_abort(sprintf("No data frame named '%s' in the global environment", name), 404L)
    }
    return(env_entry(name))
  }
  e <- .darby$registry[[id]]
  if (is.null(e)) darby_abort(sprintf("Unknown dataset '%s'", id), 404L)
  e
}


###
### Data access
###

ws_data <- function(id) {
  if (startsWith(id, "env~")) {
    ws_entry(id)
    return(get(sub("^env~", "", id), envir = globalenv()))
  }
  e <- ws_entry(id)
  df <- .darby$data[[id]]
  if (is.null(df)) {
    df <- readRDS(file.path(darby_home(), e$file))
    assign(id, df, envir = .darby$data)
  }
  df
}

# Cache key that changes whenever the dataset changes.
ws_key <- function(id, ...) {
  e <- ws_entry(id)
  paste(c(id, e$version, ...), collapse = "|")
}

cache_get <- function(key, compute) {
  if (exists(key, envir = .darby$cache, inherits = FALSE)) {
    return(get(key, envir = .darby$cache))
  }
  val <- compute()
  assign(key, val, envir = .darby$cache)
  val
}

cache_clear <- function(id) {
  keys <- ls(.darby$cache)
  rm(list = keys[startsWith(keys, paste0(id, "|"))], envir = .darby$cache)
}

# Symbol name used for a dataset in generated code.
ws_code_name <- function(id) ws_entry(id)$name


###
### Mutation
###

unique_name <- function(name) {
  taken <- c(vapply(.darby$registry, `[[`, "", "name"), env_dataframe_names())
  base <- name
  i <- 1
  while (name %in% taken) {
    i <- i + 1
    name <- paste0(base, "_", i)
  }
  name
}

ws_register <- function(df, name, ns = c("lib", "derived"), source = list(), format = NULL,
                        description = "", parent = NULL, recipe_hash = NULL) {
  ns <- match.arg(ns)
  if (!is.data.frame(df)) darby_abort("Only data frames can be registered")
  df <- tibble::as_tibble(df)
  id <- new_id(if (ns == "lib") "d" else "x")
  name <- unique_name(make_r_name(name))
  file <- file.path(if (ns == "lib") "datasets" else "derived", paste0(id, ".rds"))
  saveRDS(df, file.path(darby_home(), file))
  entry <- list(
    id = id, name = name, ns = ns, source = source, format = format %||% "data.frame",
    nrow = nrow(df), ncol = ncol(df), bytes = as.numeric(utils::object.size(df)),
    version = 1L, description = description %||% "", created = now_iso(), opened = now_iso(),
    file = file, parent = parent, recipe_hash = recipe_hash
  )
  .darby$registry[[id]] <- entry
  assign(id, df, envir = .darby$data)
  registry_save()
  entry
}

# Replace the working copy of a managed dataset (never the original source).
ws_update_data <- function(id, df) {
  e <- ws_entry(id)
  if (e$ns == "env") darby_abort("Environment data frames are read-only in Darby; adopt it first")
  saveRDS(df, file.path(darby_home(), e$file))
  assign(id, df, envir = .darby$data)
  e$version <- as.integer(e$version) + 1L
  e$nrow <- nrow(df)
  e$ncol <- ncol(df)
  e$bytes <- as.numeric(utils::object.size(df))
  .darby$registry[[id]] <- e
  cache_clear(id)
  registry_save()
  e
}

ws_patch <- function(id, name = NULL, description = NULL) {
  e <- ws_entry(id)
  if (e$ns == "env") darby_abort("Environment data frames are read-only in Darby; adopt it first")
  if (!is.null(name) && !identical(name, e$name)) e$name <- unique_name(make_r_name(name))
  if (!is.null(description)) e$description <- description
  .darby$registry[[id]] <- e
  registry_save()
  e
}

ws_touch <- function(id) {
  if (startsWith(id, "env~")) return(invisible())
  e <- .darby$registry[[id]]
  if (is.null(e)) return(invisible())
  e$opened <- now_iso()
  .darby$registry[[id]] <- e
  registry_save()
}

ws_remove <- function(id) {
  e <- ws_entry(id)
  if (e$ns == "env") darby_abort("Darby does not delete objects from your R environment")
  unlink(file.path(darby_home(), e$file))
  if (exists(id, envir = .darby$data, inherits = FALSE)) rm(list = id, envir = .darby$data)
  cache_clear(id)
  .darby$registry[[id]] <- NULL
  registry_save()
  invisible(TRUE)
}

ws_promote <- function(id) {
  e <- ws_entry(id)
  if (e$ns != "derived") darby_abort("Only derived datasets can be promoted")
  new_file <- file.path("datasets", basename(e$file))
  file.rename(file.path(darby_home(), e$file), file.path(darby_home(), new_file))
  e$file <- new_file
  e$ns <- "lib"
  .darby$registry[[id]] <- e
  registry_save()
  e
}

ws_adopt <- function(name) {
  if (!exists(name, envir = globalenv())) darby_abort(sprintf("No object '%s'", name), 404L)
  df <- get(name, envir = globalenv())
  e <- ws_register(df, name, "lib", source = list(type = "env", name = name), format = class(df)[1])
  codelog_add(e$id, "adopt", sprintf("# Darby adopted `%s` from the global environment as `%s`", name, e$name))
  e
}

# Derived datasets are de-duplicated by (parent, recipe): asking for the same
# crosstab twice returns the existing result.
ws_derive <- function(parent, recipe, df, name, code) {
  hash <- hash_obj(list(parent = parent, version = ws_entry(parent)$version, recipe = recipe))
  hit <- Filter(function(e) identical(e$recipe_hash, hash), .darby$registry)
  if (length(hit)) return(hit[[1]])
  ws_register(
    df, name, "derived",
    source = list(type = "derived", parent = parent, recipe = recipe, code = code),
    format = "tibble", parent = parent, recipe_hash = hash
  )
}
