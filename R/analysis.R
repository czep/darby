# Analyses that produce new tables. Each result is saved as a *derived*
# dataset so it can be revisited, opened in the data viewer, exported, or
# analysed further.

check_cols <- function(df, cols) {
  cols <- unlist(cols)
  bad <- setdiff(cols, names(df))
  if (length(bad)) darby_abort(sprintf("Unknown column(s): %s", paste(bad, collapse = ", ")))
  cols
}

run_analysis <- function(id, action, steps, name, recipe, extra = list()) {
  df <- ws_data(id)
  res <- eval_steps(df, steps)
  res <- tibble::as_tibble(res)
  parent_name <- ws_code_name(id)
  entry <- ws_derive(id, recipe, res, name, code = NULL)
  code <- pipeline_text(parent_name, steps, assign_to = entry$name)
  # record the code on the entry so the derived dataset knows its lineage
  if (is.null(entry$source$code)) {
    entry$source$code <- code
    .darby$registry[[entry$id]] <- entry
    registry_save()
  }
  codelog_add(id, action, code)
  limit <- 5000L
  c(list(
    dataset = ws_list_one(entry$id),
    code = code,
    columns = col_meta(res),
    nrow = nrow(res),
    truncated = nrow(res) > limit,
    data = df_columnar(utils::head(res, limit))
  ), extra)
}

ws_list_one <- function(id) {
  Filter(function(e) identical(e$id, id), ws_list())[[1]]
}

pct_cols <- function(cols) paste(cols, collapse = "_")

analysis_crosstab <- function(id, row, col = NULL, weight = NULL) {
  df <- ws_data(id)
  row <- check_cols(df, row)
  col <- if (length(unlist(col))) check_cols(df, col) else NULL
  weight <- if (length(unlist(weight))) check_cols(df, weight) else NULL
  cells <- prod(vapply(c(row, col), function(v) vctrs::vec_unique_count(df[[v]]), 0))
  if (cells > 20000) {
    darby_abort(sprintf("That table would have up to %s cells; choose lower-cardinality variables", fmt_n(cells)))
  }
  keys <- rlang::syms(c(row, col))
  count_call <- if (is.null(weight)) rlang::call2("count", !!!keys) else rlang::call2("count", !!!keys, wt = rlang::sym(weight))
  steps <- list(count_call, rlang::expr(mutate(pct = n / sum(n))))
  if (length(col)) {
    steps <- c(steps, list(
      rlang::expr(mutate(pct_row = n / sum(n), .by = c(!!!rlang::syms(row)))),
      rlang::expr(mutate(pct_col = n / sum(n), .by = c(!!!rlang::syms(col))))
    ))
  } else {
    steps <- c(steps, list(rlang::expr(mutate(cum_pct = cumsum(pct)))))
  }
  name <- paste0(ws_code_name(id), "_xt_", pct_cols(c(row, col)))
  run_analysis(id, "crosstab", steps, name,
               recipe = list(type = "crosstab", row = row, col = col, weight = weight),
               extra = list(row = arr(row), col = arr(col)))
}

SUMMARY_FNS <- c("n_miss", "mean", "sd", "min", "q1", "median", "q3", "max", "sum", "n_distinct")

summary_call <- function(fn, v) {
  s <- rlang::sym(v)
  switch(fn,
    n_miss = rlang::expr(sum(is.na(!!s))),
    mean = rlang::expr(mean(!!s, na.rm = TRUE)),
    sd = rlang::expr(sd(!!s, na.rm = TRUE)),
    min = rlang::expr(min(!!s, na.rm = TRUE)),
    q1 = rlang::expr(quantile(!!s, 0.25, na.rm = TRUE, names = FALSE)),
    median = rlang::expr(median(!!s, na.rm = TRUE)),
    q3 = rlang::expr(quantile(!!s, 0.75, na.rm = TRUE, names = FALSE)),
    max = rlang::expr(max(!!s, na.rm = TRUE)),
    sum = rlang::expr(sum(!!s, na.rm = TRUE)),
    n_distinct = rlang::expr(n_distinct(!!s)),
    darby_abort(sprintf("Unknown summary function '%s'", fn))
  )
}

analysis_summary <- function(id, by, vars, fns = c("mean", "median", "min", "max")) {
  df <- ws_data(id)
  by <- if (length(unlist(by))) check_cols(df, by) else character()
  vars <- check_cols(df, vars)
  fns <- intersect(unlist(fns), SUMMARY_FNS)
  args <- list(n = quote(n()))
  for (v in vars) {
    x <- df[[v]]
    num <- is.numeric(vctrs::vec_data(x)) && !inherits(x, c("Date", "POSIXt"))
    ok <- if (num) fns else intersect(fns, c("n_miss", "n_distinct", if (inherits(x, c("Date", "POSIXt"))) c("min", "max", "median")))
    for (fn in ok) args[[paste0(v, "_", fn)]] <- summary_call(fn, v)
  }
  if (length(by)) args$.by <- rlang::expr(c(!!!rlang::syms(by)))
  steps <- list(rlang::call2("summarise", !!!args))
  if (length(by)) steps <- c(steps, list(quote(arrange(desc(n)))))
  name <- paste0(ws_code_name(id), "_by_", if (length(by)) pct_cols(by) else "all")
  run_analysis(id, "group summary", steps, name,
               recipe = list(type = "summary", by = by, vars = vars, fns = fns),
               extra = list(by = arr(by)))
}

# "How many x have k rows?" or, with y, "how many x have k distinct y?"
analysis_count_counts <- function(id, x, y = NULL) {
  df <- ws_data(id)
  x <- check_cols(df, x)
  y <- if (length(unlist(y))) check_cols(df, y) else NULL
  xs <- rlang::syms(x)
  if (is.null(y)) {
    steps <- list(
      rlang::call2("count", !!!xs, name = "rows_per"),
      quote(count(rows_per, name = "n")),
      quote(mutate(pct = n / sum(n), cum_pct = cumsum(pct)))
    )
  } else {
    steps <- list(
      rlang::call2("distinct", !!!xs, !!!rlang::syms(y)),
      rlang::call2("count", !!!xs, name = paste0("n_", pct_cols(y))),
      rlang::call2("count", rlang::sym(paste0("n_", pct_cols(y))), name = "n"),
      quote(mutate(pct = n / sum(n), cum_pct = cumsum(pct)))
    )
  }
  name <- paste0(ws_code_name(id), "_cc_", pct_cols(c(x, y)))
  run_analysis(id, "count of counts", steps, name,
               recipe = list(type = "countcounts", x = x, y = y),
               extra = list(x = arr(x), y = arr(y)))
}

analysis_dups <- function(id, cols) {
  df <- ws_data(id)
  cols <- check_cols(df, cols)
  steps <- list(
    rlang::call2("count", !!!rlang::syms(cols)),
    quote(filter(n > 1)),
    quote(arrange(desc(n)))
  )
  n_keys <- vctrs::vec_unique_count(df[cols])
  name <- paste0(ws_code_name(id), "_dups_", pct_cols(cols))
  res <- run_analysis(id, "duplicate check", steps, name,
                      recipe = list(type = "dups", cols = cols), extra = list(cols = arr(cols)))
  res$summary <- list(
    rows = nrow(df), distinct_keys = n_keys,
    duplicated_keys = res$nrow,
    rows_in_duplicates = if (res$nrow) sum(ws_data(res$dataset$id)$n) else 0,
    unique = n_keys == nrow(df)
  )
  res
}
