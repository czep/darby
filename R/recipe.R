# Recipes: declarative descriptions of a data view (filter, search, sample,
# sort, column selection) sent by the browser. A recipe compiles to a dplyr
# pipeline; the same pipeline is evaluated and rendered as code, so the code
# Darby shows is the code that ran.
#
# recipe = list(
#   filters = list(list(col, op, value, value2)),
#   search  = "text",
#   sample  = NULL | list(type = "rows", n, seed) | list(type = "groups", col, k, seed),
#   sort    = list(list(col, desc)),
#   columns = NULL | c(names)   # display selection & order
# )

FILTER_OPS <- c("eq", "ne", "lt", "le", "gt", "ge", "between", "in", "not_in",
                "is_na", "not_na", "contains", "not_contains", "starts_with", "ends_with", "regex")

# Coerce a JSON value into an R literal expression matching column x.
literal_for <- function(x, value) {
  if (is.null(value)) return(NA)
  if (is.list(value)) value <- unlist(value)
  if (inherits(x, "Date")) {
    return(if (length(value) == 1) rlang::call2("as.Date", as.character(value)) else rlang::call2("as.Date", rlang::call2("c", !!!as.list(as.character(value)))))
  }
  if (inherits(x, "POSIXt")) {
    tz <- attr(x, "tzone") %||% ""
    args <- if (length(value) == 1) list(as.character(value)) else list(rlang::call2("c", !!!as.list(as.character(value))))
    if (nzchar(tz[1])) args$tz <- tz[1]
    return(rlang::call2("as.POSIXct", !!!args))
  }
  base <- vctrs::vec_data(x)
  if (is.logical(base)) value <- as.logical(value)
  else if (is.numeric(base)) {
    num <- suppressWarnings(as.numeric(value))
    if (anyNA(num[!is.na(value)])) darby_abort(sprintf("'%s' is not a number", paste(value, collapse = ", ")))
    value <- if (is.integer(base) && all(num == round(num), na.rm = TRUE)) as.integer(num) else num
  } else value <- as.character(value)
  if (length(value) == 1) value else rlang::call2("c", !!!as.list(value))
}

filter_expr <- function(df, f) {
  col <- f$col
  if (!col %in% names(df)) darby_abort(sprintf("Unknown column '%s'", col))
  op <- f$op
  if (!op %in% FILTER_OPS) darby_abort(sprintf("Unknown filter operator '%s'", op))
  x <- df[[col]]
  s <- rlang::sym(col)
  chr <- if (is.character(x)) s else rlang::call2("as.character", s)
  v <- function() literal_for(x, f$value)
  switch(op,
    eq = rlang::expr(!!s == !!v()),
    ne = rlang::expr(!!s != !!v()),
    lt = rlang::expr(!!s < !!v()),
    le = rlang::expr(!!s <= !!v()),
    gt = rlang::expr(!!s > !!v()),
    ge = rlang::expr(!!s >= !!v()),
    between = rlang::expr(between(!!s, !!literal_for(x, f$value), !!literal_for(x, f$value2))),
    `in` = rlang::expr(!!s %in% !!v()),
    not_in = rlang::expr(!(!!s %in% !!v())),
    is_na = rlang::expr(is.na(!!s)),
    not_na = rlang::expr(!is.na(!!s)),
    contains = rlang::expr(grepl(!!escape_regex(as.character(f$value)), !!chr, ignore.case = TRUE)),
    not_contains = rlang::expr(!grepl(!!escape_regex(as.character(f$value)), !!chr, ignore.case = TRUE)),
    starts_with = rlang::expr(startsWith(!!chr, !!as.character(f$value))),
    ends_with = rlang::expr(endsWith(!!chr, !!as.character(f$value))),
    regex = rlang::expr(grepl(!!as.character(f$value), !!chr))
  )
}

compile_recipe <- function(df, recipe) {
  steps <- list()
  seed <- NULL

  filters <- recipe$filters %||% list()
  conds <- lapply(filters, function(f) filter_expr(df, f))
  if (length(conds)) steps[[length(steps) + 1L]] <- rlang::call2("filter", !!!conds)

  search <- recipe$search %||% ""
  if (nzchar(search)) {
    txt <- names(df)[vapply(df, function(x) is.character(x) || is.factor(x), logical(1))]
    if (!length(txt)) darby_abort("No text columns to search")
    pat <- escape_regex(search)
    steps[[length(steps) + 1L]] <- rlang::expr(filter(if_any(c(!!!rlang::syms(txt)), ~ grepl(!!pat, .x, ignore.case = TRUE))))
  }

  smp <- recipe$sample
  if (!is.null(smp) && !is.null(smp$type)) {
    seed <- as.integer(smp$seed %||% 1L)
    if (smp$type == "rows") {
      steps[[length(steps) + 1L]] <- rlang::expr(slice_sample(n = !!as.integer(smp$n %||% 100L)))
    } else if (smp$type == "groups") {
      if (!smp$col %in% names(df)) darby_abort(sprintf("Unknown column '%s'", smp$col))
      g <- rlang::sym(smp$col)
      k <- as.integer(smp$k %||% 5L)
      steps[[length(steps) + 1L]] <- rlang::expr(filter(!!g %in% sample(unique(!!g), min(!!k, n_distinct(!!g)))))
    }
  }

  sorts <- recipe$sort %||% list()
  if (length(sorts)) {
    keys <- lapply(sorts, function(s) {
      if (!s$col %in% names(df)) darby_abort(sprintf("Unknown column '%s'", s$col))
      if (isTRUE(s$desc)) rlang::call2("desc", rlang::sym(s$col)) else rlang::sym(s$col)
    })
    steps[[length(steps) + 1L]] <- rlang::call2("arrange", !!!keys)
  }

  cols <- unlist(recipe$columns)
  select_step <- NULL
  if (length(cols)) {
    cols <- intersect(cols, names(df))
    if (!identical(cols, names(df))) select_step <- rlang::call2("select", !!!rlang::syms(cols))
  }
  list(steps = steps, select = select_step, seed = seed, columns = if (length(cols)) cols else names(df))
}

pipeline_text <- function(data_name, steps, seed = NULL, assign_to = NULL) {
  lines <- vapply(steps, function(s) rlang::expr_text(s, width = 500L), character(1))
  body <- paste(c(r_sym_text(data_name), lines), collapse = " |>\n  ")
  if (!is.null(assign_to)) body <- paste0(r_sym_text(assign_to), " <- ", body)
  if (!is.null(seed)) body <- paste0("set.seed(", seed, ")\n", body)
  body
}

# Evaluate a list of pipeline steps against df. Functions resolve from dplyr
# first, then base R.
eval_steps <- function(df, steps, seed = NULL) {
  env <- new.env(parent = asNamespace("dplyr"))
  call <- quote(.data_in)
  for (s in steps) call <- as.call(c(s[[1]], list(call), as.list(s)[-1]))
  env$.data_in <- df
  run <- function() eval(call, env)
  if (is.null(seed)) run() else with_seed(seed, run())
}

# Run a view recipe and return a page of rows.
rows_page <- function(id, recipe, offset = 0L, limit = 200L) {
  df <- ws_data(id)
  comp <- compile_recipe(df, recipe)
  key <- ws_key(id, "rows", hash_obj(comp[c("steps", "seed")]))
  res <- cache_get(key, function() {
    # carry original row numbers through the pipeline
    df2 <- df
    df2[[".darby_row"]] <- seq_len(nrow(df))
    out <- eval_steps(df2, comp$steps, comp$seed)
    # keep only one cached view per dataset
    old <- ls(.darby$cache)
    old <- old[startsWith(old, paste0(id, "|")) & grepl("|rows|", old, fixed = TRUE)]
    rm(list = old, envir = .darby$cache)
    out
  })
  total <- nrow(res)
  offset <- max(0L, min(as.integer(offset), max(total - 1L, 0L)))
  limit <- max(1L, min(as.integer(limit), 2000L))
  idx <- seq_len(min(limit, total - offset)) + offset
  page <- res[idx, , drop = FALSE]
  cols <- comp$columns
  meta <- cols_meta_cached(id)
  meta <- meta[match(cols, vapply(meta, `[[`, "", "name"))]
  code <- pipeline_text(ws_code_name(id), c(comp$steps, if (!is.null(comp$select)) list(comp$select)), comp$seed)
  list(
    total = total, nrow = nrow(df), offset = offset, limit = limit,
    columns = meta,
    rows = arr(page[[".darby_row"]]),
    data = df_columnar(page[cols]),
    code = code
  )
}

cols_meta_cached <- function(id) {
  cache_get(ws_key(id, "colmeta"), function() col_meta(ws_data(id)))
}
