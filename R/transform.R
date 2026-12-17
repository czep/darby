# Transforms: one-click fixes for the issues profiling surfaces. They modify
# Darby's working copy only (never the source file), bump the dataset version,
# and log the equivalent R code.

TRANSFORMS <- c("set_na", "as_numeric", "as_date", "as_datetime", "trim", "as_factor", "drop")

transform_var <- function(id, op, var, values = NULL) {
  e <- ws_entry(id)
  if (e$ns == "env") darby_abort("Adopt this data frame into Darby before changing it")
  if (!op %in% TRANSFORMS) darby_abort(sprintf("Unknown transform '%s'", op))
  df <- ws_data(id)
  if (!var %in% names(df)) darby_abort(sprintf("Unknown variable '%s'", var))
  d <- r_sym_text(e$name)
  v <- r_sym_text(var)
  x <- df[[var]]
  lab <- attr(x, "label", exact = TRUE)

  if (op == "set_na") {
    vals <- unlist(values)
    if (!length(vals)) darby_abort("No values given")
    base <- vctrs::vec_data(x)
    if (is.numeric(base)) vals <- as.numeric(vals)
    lit <- rlang::expr_text(if (length(vals) == 1) vals else rlang::call2("c", !!!as.list(vals)))
    hit <- if (is.factor(x)) as.character(x) %in% vals else base %in% vals
    x[hit] <- NA
    code <- sprintf("%s$%s[%s$%s %%in%% %s] <- NA", d, v, d, v, lit)
  } else if (op == "as_numeric") {
    x <- suppressWarnings(as.numeric(gsub("[,$%]", "", trimws(as.character(x)))))
    code <- sprintf("%s$%s <- readr::parse_number(%s$%s)", d, v, d, v)
  } else if (op == "as_date") {
    s <- trimws(as.character(x))
    fmt <- if (mean(grepl("^\\d{1,2}/\\d{1,2}/\\d{4}$", s[!is.na(s)][seq_len(min(200, sum(!is.na(s))))])) > 0.9) "%m/%d/%Y" else "%Y-%m-%d"
    x <- as.Date(s, format = fmt)
    code <- sprintf("%s$%s <- as.Date(%s$%s, format = \"%s\")", d, v, d, v, fmt)
  } else if (op == "as_datetime") {
    x <- suppressWarnings(readr::parse_datetime(trimws(as.character(x))))
    code <- sprintf("%s$%s <- readr::parse_datetime(%s$%s)", d, v, d, v)
  } else if (op == "trim") {
    was_factor <- is.factor(x)
    x <- trimws(as.character(x))
    if (was_factor) x <- factor(x)
    code <- sprintf("%s$%s <- trimws(%s$%s)", d, v, d, v)
  } else if (op == "as_factor") {
    x <- if (inherits(x, "haven_labelled")) haven::as_factor(x, levels = "default") else factor(x)
    code <- sprintf("%s$%s <- %s(%s$%s)", d, v, if (inherits(df[[var]], "haven_labelled")) "haven::as_factor" else "factor", d, v)
  } else if (op == "drop") {
    df[[var]] <- NULL
    code <- sprintf("%s$%s <- NULL", d, v)
  }
  if (op != "drop") {
    if (!is.null(lab) && is.null(attr(x, "label", exact = TRUE))) attr(x, "label") <- lab
    df[[var]] <- x
  }
  ws_update_data(id, df)
  codelog_add(id, op, code)
  list(ok = TRUE, code = code, dataset = ws_list_one(id))
}
