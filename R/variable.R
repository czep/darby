# Variable detail: everything about one variable, plus code to reproduce it.

var_detail <- function(id, var) {
  df <- ws_data(id)
  if (!var %in% names(df)) darby_abort(sprintf("Unknown variable '%s'", var), 404L)
  cache_get(ws_key(id, "var", var), function() {
    x <- df[[var]]
    prof <- profile_var(x, var, nrow(df), detail = TRUE)
    n <- nrow(df)
    # frequency table: values with count, pct, cumulative pct
    cum <- 0
    freq <- lapply(prof$top, function(t) {
      cum <<- cum + t$n
      c(t, list(cum_pct = cum / max(n, 1)))
    })
    prof$top <- NULL
    prof$freq <- freq
    prof$freq_truncated <- prof$n_distinct > length(freq)
    prof$code <- var_code(ws_code_name(id), var, prof$kind, prof$plot)
    prof
  })
}

var_code <- function(data, var, kind, spec) {
  d <- r_sym_text(data)
  v <- r_sym_text(var)
  summary_code <- if (kind %in% c("continuous", "discrete", "id") && spec$type %in% c("hist", "bars") && !identical(spec$x_label, "string length")) {
    sprintf("summary(%s$%s)", d, v)
  } else {
    sprintf("count(%s, %s, sort = TRUE)", d, v)
  }
  plot_code <- switch(spec$type %||% "",
    hist = if (identical(spec$x_label, "string length")) {
      sprintf("ggplot(%s, aes(x = nchar(%s))) +\n  geom_histogram(bins = %d)", d, v, length(spec$bins))
    } else {
      sprintf("ggplot(%s, aes(x = %s)) +\n  geom_histogram(bins = %d)", d, v, length(spec$bins))
    },
    bars = if (isTRUE(spec$other_k > 0)) {
      sprintf("%s |>\n  count(%s) |>\n  slice_max(n, n = %d) |>\n  ggplot(aes(x = n, y = reorder(%s, n))) +\n  geom_col()", d, v, length(spec$bars), v)
    } else {
      sprintf("ggplot(%s, aes(x = %s)) +\n  geom_bar()", d, if (kind %in% c("discrete", "labelled")) sprintf("factor(%s)", v) else v)
    },
    time = {
      unit_expr <- switch(spec$unit,
        hour = sprintf("format(%s, \"%%Y-%%m-%%d %%H:00\")", v),
        day = sprintf("as.Date(%s)", v),
        week = sprintf("cut(as.Date(%s), \"week\")", v),
        month = sprintf("cut(as.Date(%s), \"month\")", v),
        quarter = sprintf("cut(as.Date(%s), \"quarter\")", v),
        year = sprintf("cut(as.Date(%s), \"year\")", v)
      )
      sprintf("%s |>\n  count(%s = %s) |>\n  ggplot(aes(x = as.Date(%s), y = n)) +\n  geom_col()", d, spec$unit, unit_expr, spec$unit)
    },
    NULL
  )
  list(summary = summary_code, plot = if (!is.null(plot_code)) paste0("library(ggplot2)\n", plot_code))
}

# Update variable labels and/or the dataset description on a working copy.
ws_set_labels <- function(id, labels) {
  e <- ws_entry(id)
  if (e$ns == "env") darby_abort("Environment data frames are read-only in Darby; adopt it first to edit labels")
  df <- ws_data(id)
  code <- character()
  for (nm in names(labels)) {
    if (!nm %in% names(df)) next
    lab <- labels[[nm]]
    df[[nm]] <- set_var_label(df[[nm]], lab)
    code <- c(code, sprintf("attr(%s$%s, \"label\") <- %s", r_sym_text(e$name), r_sym_text(nm),
                            if (is.null(lab) || !nzchar(lab)) "NULL" else deparse(lab)))
  }
  ws_update_data(id, df)
  if (length(code)) codelog_add(id, "label", paste(code, collapse = "\n"))
  invisible(TRUE)
}
