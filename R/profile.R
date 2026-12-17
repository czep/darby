# Profiling: the facts an analyst wants to know about an unfamiliar dataset.

profile_dataset <- function(id) {
  cache_get(ws_key(id, "profile"), function() {
    df <- ws_data(id)
    vars <- lapply(names(df), function(nm) profile_var(df[[nm]], nm, nrow(df)))
    list(
      facts = dataset_facts(df, vars),
      vars = vars
    )
  })
}

# ---- variable profile -------------------------------------------------------

profile_var <- function(x, name, n = length(x), detail = FALSE) {
  miss <- is.na(x)
  n_missing <- sum(miss)
  xv <- x[!miss]
  counts <- vctrs::vec_count(xv, sort = "count")
  nd <- nrow(counts)
  kind <- col_kind(x, nd)

  top <- utils::head(counts, if (detail) 1000L else 5L)
  top_out <- lapply(seq_len(nrow(top)), function(i) {
    v <- top$key[i]
    list(value = value_text(v), n = top$count[i], pct = top$count[i] / max(n, 1))
  })

  out <- list(
    name = name, type = col_type_sum(x), kind = kind, label = col_label(x),
    labels = col_value_labels(x),
    n = n, n_missing = n_missing, pct_missing = if (n) n_missing / n else 0,
    n_distinct = nd, unique_ratio = if (length(xv)) nd / length(xv) else 0,
    stats = var_stats(xv, kind),
    top = top_out,
    flags = var_flags(x, xv, counts, kind, n, n_missing),
    plot = plot_spec(x, kind, counts, size = if (detail) "detail" else "spark")
  )
  out
}

value_text <- function(v) {
  if (inherits(v, "haven_labelled")) {
    lab <- attr(v, "labels")
    code <- vctrs::vec_data(v)
    nm <- names(lab)[match(code, vctrs::vec_data(lab))]
    return(if (length(nm) && !is.na(nm)) paste0(code, " = ", nm) else as.character(code))
  }
  if (is.factor(v)) return(as.character(v))
  if (inherits(v, "Date")) return(format(v, "%Y-%m-%d"))
  if (inherits(v, "POSIXt")) return(format(v, "%Y-%m-%d %H:%M:%S"))
  if (is.list(v)) return(paste0("<", class(v[[1]])[1], ">"))
  if (is.numeric(v)) return(format(v, digits = 10, scientific = FALSE, trim = TRUE))
  as.character(v)
}

num_vec <- function(x) {
  if (inherits(x, "haven_labelled")) x <- vctrs::vec_data(x)
  if (inherits(x, "integer64")) return(as.numeric(x))
  as.numeric(unclass(x))
}

var_stats <- function(xv, kind) {
  if (!length(xv)) return(NULL)
  if (kind %in% c("date", "datetime")) {
    fmt <- if (kind == "date") function(v) format(v, "%Y-%m-%d") else function(v) format(v, "%Y-%m-%d %H:%M:%S")
    r <- range(xv)
    q <- stats::quantile(as.numeric(xv), c(.25, .5, .75), names = FALSE, type = 1)
    cls <- if (kind == "date") function(v) as.Date(v, origin = "1970-01-01") else function(v) as.POSIXct(v, origin = "1970-01-01", tz = attr(xv, "tzone") %||% "")
    return(list(
      min = fmt(r[1]), max = fmt(r[2]), q1 = fmt(cls(q[1])), median = fmt(cls(q[2])),
      q3 = fmt(cls(q[3])), span_days = as.numeric(difftime(r[2], r[1], units = "days"))
    ))
  }
  if (is.numeric(vctrs::vec_data(xv)) || inherits(xv, c("difftime", "hms", "integer64"))) {
    v <- num_vec(xv)
    v <- v[is.finite(v)]
    if (!length(v)) return(NULL)
    q <- stats::quantile(v, c(0, .01, .05, .25, .5, .75, .95, .99, 1), names = FALSE)
    return(list(
      min = q[1], p01 = q[2], p05 = q[3], q1 = q[4], median = q[5], q3 = q[6],
      p95 = q[7], p99 = q[8], max = q[9], mean = mean(v), sd = if (length(v) > 1) stats::sd(v) else NA,
      sum = sum(v), zeros = sum(v == 0), negatives = sum(v < 0),
      integers = all(v == round(v)), non_finite = length(xv) - length(v)
    ))
  }
  if (is.character(xv) || is.factor(xv)) {
    s <- as.character(xv)
    len <- nchar(s)
    return(list(
      min_length = min(len), max_length = max(len), mean_length = mean(len),
      empty = sum(s == ""), whitespace = sum(grepl("^\\s|\\s$", s)),
      n_levels = if (is.factor(xv)) nlevels(xv) else NULL,
      unused_levels = if (is.factor(xv)) sum(!levels(xv) %in% as.character(unique(xv))) else NULL
    ))
  }
  if (is.logical(xv)) {
    return(list(true = sum(xv), false = sum(!xv), pct_true = mean(xv)))
  }
  NULL
}

flag <- function(code, severity, message, value = NULL) {
  list(code = code, severity = severity, message = message, value = value)
}

fmt_n <- function(x) format(x, big.mark = ",", scientific = FALSE, trim = TRUE)
fmt_pct <- function(x) {
  paste0(vapply(x, function(v) formatC(100 * v, format = "f", digits = if (v < 0.01) 2 else 1), ""), "%")
}

var_flags <- function(x, xv, counts, kind, n, n_missing) {
  flags <- list()
  add <- function(...) flags[[length(flags) + 1L]] <<- flag(...)
  nd <- nrow(counts)
  nn <- length(xv)

  if (n > 0 && n_missing == n) {
    add("all_missing", "warn", "All values are missing")
    return(flags)
  }
  if (nd == 1) add("constant", "warn", sprintf("Constant: every non-missing value is %s", value_text(counts$key[1])))
  if (n_missing > 0 && n_missing / n >= 0.2) {
    add("high_missing", "warn", sprintf("%s missing (%s)", fmt_n(n_missing), fmt_pct(n_missing / n)))
  }

  # keys and near-keys
  if (nn > 1 && nd == nn && kind %in% c("id", "text", "discrete", "continuous", "categorical") &&
      !is.double(vctrs::vec_data(x))) {
    add("unique", "info", if (n_missing == 0) "Unique and complete: candidate key" else "Unique among non-missing values")
  } else if (kind == "id" && nd < nn) {
    dups <- sum(counts$count > 1)
    add("near_unique", "warn", sprintf("Nearly unique but %s values repeat (max %s times)", fmt_n(dups), fmt_n(counts$count[1])))
  }

  # text that should be something else
  if (is.character(xv) && nn > 0) {
    s <- trimws(xv[xv != ""])
    if (length(s) > 2000) s <- s[sample.int(length(s), 2000)]
    if (length(s)) {
      as_num <- suppressWarnings(as.numeric(gsub("[,$%]", "", s)))
      if (mean(!is.na(as_num)) >= 0.95) add("numeric_as_text", "warn", "Stored as text but values look numeric")
      date_re <- "^(\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}/\\d{1,2}/\\d{2,4}|\\d{4}/\\d{1,2}/\\d{1,2})([ T]\\d{1,2}:\\d{2}(:\\d{2}(\\.\\d+)?)?)?(Z|[+-]\\d{2}:?\\d{2})?$"
      if (mean(grepl(date_re, s)) >= 0.95) add("date_as_text", "warn", "Stored as text but values look like dates/times")
    }
    empty <- sum(xv == "")
    if (empty > 0) add("empty_strings", "warn", sprintf("%s empty strings (not NA)", fmt_n(empty)))
    ws <- sum(grepl("^\\s|\\s$", counts$key) * counts$count)
    if (ws > 0) add("whitespace", "warn", sprintf("%s values with leading/trailing whitespace", fmt_n(ws)))
  }

  # inconsistent case / spacing among categories
  if (kind == "categorical" && nd > 1) {
    keys <- as.character(counts$key)
    norm <- tolower(gsub("\\s+", " ", trimws(keys)))
    if (anyDuplicated(norm)) {
      d <- norm[duplicated(norm)][1]
      ex <- keys[norm == d]
      add("case_variants", "warn", sprintf("Inconsistent case/spacing: %s", paste0("'", utils::head(ex, 3), "'", collapse = " vs ")))
    }
  }
  if (is.factor(x)) {
    unused <- sum(!levels(x) %in% as.character(counts$key))
    if (unused > 0) add("unused_levels", "info", sprintf("%s unused factor levels", unused))
  }

  # numeric diagnostics
  numeric_like <- kind %in% c("continuous", "discrete", "labelled", "id") && is.numeric(vctrs::vec_data(x))
  if (numeric_like && nn > 0) {
    keys <- num_vec(counts$key)
    # sentinel / missing-value codes such as 99, 999999, -1, -99
    is_nines <- grepl("^9{2,}(\\.0+)?$", format(abs(keys), scientific = FALSE, trim = TRUE)) & keys > 0
    is_negcode <- keys %in% c(-1, -9, -99, -999, -9999, -99999)
    cand <- which((is_nines & keys == max(keys)) | (is_negcode & keys == min(keys)))
    for (i in cand) {
      others <- keys[-i]
      if (!length(others)) next
      gap <- if (keys[i] > 0) keys[i] > 2 * max(stats::quantile(rep(others, counts$count[-i]), 0.95), 1) else TRUE
      if (gap || kind == "labelled") {
        lab <- labelled_label(x, keys[i])
        add("sentinel", "warn", sprintf(
          "Possible missing-value code %s (n=%s)%s", value_text(keys[i]), fmt_n(counts$count[i]),
          if (!is.null(lab)) paste0(": labelled '", lab, "'") else ""
        ), value = keys[i])
      }
    }
    if (kind == "continuous" && nd > DISCRETE_MAX) {
      # clumps: single values far more frequent than their neighbours
      sp <- find_spikes(keys, counts$count, n)
      sp <- setdiff(sp, cand)
      if (length(sp) && length(sp) <= max(5, 0.1 * nd)) {
        cl <- utils::head(sp, 4)
        add("clumps", "info", sprintf(
          "Spikes at %s",
          paste0(vapply(cl, function(i) value_text(counts$key[i]), ""), " (", fmt_pct(counts$count[cl] / n), ")", collapse = ", ")
        ))
      } else if (length(sp)) {
        add("lumpy", "info", sprintf("Lumpy: values concentrate on %s spikes", fmt_n(length(sp))))
      }
      v <- num_vec(xv)
      v <- v[is.finite(v)]
      if (length(v) > 10) {
        q <- stats::quantile(v, c(.25, .75), names = FALSE)
        iqr <- q[2] - q[1]
        if (iqr > 0) {
          out <- sum(v < q[1] - 3 * iqr | v > q[2] + 3 * iqr)
          if (out > 0) add("outliers", "info", sprintf("%s extreme values beyond 3\u00d7IQR (%s)", fmt_n(out), fmt_pct(out / n)))
        }
        z <- mean(v == 0)
        if (z >= 0.3 && z < 1) add("zero_inflated", "info", sprintf("%s of values are zero", fmt_pct(z)))
      }
    }
    if (kind == "discrete" && nd <= 10 && is.double(vctrs::vec_data(x)) && all(keys == round(keys)) && nn > 100 && !inherits(x, "haven_labelled")) {
      add("few_values", "info", sprintf("Numeric with only %s distinct values: likely a code or ordinal", nd))
    }
  }
  flags
}

labelled_label <- function(x, value) {
  labs <- attr(x, "labels", exact = TRUE)
  if (is.null(labs)) return(NULL)
  i <- match(value, vctrs::vec_data(labs))
  if (is.na(i)) NULL else names(labs)[i]
}


###
### Dataset-level facts
###

dataset_facts <- function(df, vars) {
  n <- nrow(df)
  p <- ncol(df)
  if (n == 0 || p == 0) {
    return(list(nrow = n, ncol = p, dup_rows = 0, keys = list(), sorted_by = list(),
                missing_cells = 0, complete_rows = n, granularity = "Empty dataset"))
  }
  plain <- df[, !vapply(df, is.list, logical(1)), drop = FALSE]
  dup_rows <- if (ncol(plain)) n - vctrs::vec_unique_count(plain) else 0
  miss_by_col <- vapply(vars, `[[`, 0, "n_missing")
  complete_rows <- sum(stats::complete.cases(plain))

  key_cands <- names(df)[vapply(vars, function(v) v$n_missing == 0 && v$n_distinct == n, logical(1))]
  keys <- lapply(key_cands, function(k) arr(k))
  if (!length(keys) && n > 1 && dup_rows == 0) {
    keys <- find_compound_keys(df, vars)
  }

  sorted_by <- detect_sort(df, vars)

  granularity <- if (length(keys)) {
    sprintf("One row per %s", paste(keys[[1]], collapse = " \u00d7 "))
  } else if (dup_rows > 0) {
    sprintf("No unique key; %s fully duplicated rows", fmt_n(dup_rows))
  } else {
    "No single- or two-column key found"
  }

  list(
    nrow = n, ncol = p, dup_rows = dup_rows, keys = keys, sorted_by = sorted_by,
    missing_cells = sum(miss_by_col), pct_missing_cells = sum(miss_by_col) / (n * p),
    complete_rows = complete_rows, vars_with_missing = sum(miss_by_col > 0),
    granularity = granularity,
    kinds = as.list(table(vapply(vars, `[[`, "", "kind")))
  )
}

find_compound_keys <- function(df, vars, max_cols = 8L) {
  n <- nrow(df)
  ok <- vapply(vars, function(v) {
    v$n_missing == 0 && v$n_distinct > 1 && v$kind %in% c("id", "categorical", "discrete", "date", "datetime", "text", "labelled", "continuous") &&
      !(v$kind == "continuous" && grepl("dbl", v$type))
  }, logical(1))
  cand <- names(df)[ok]
  if (length(cand) < 2) return(list())
  nd <- vapply(vars[ok], `[[`, 0, "n_distinct")
  cand <- utils::head(cand[order(-nd)], max_cols)
  found <- list()
  pairs <- utils::combn(cand, 2, simplify = FALSE)
  for (pr in pairs) {
    if (vctrs::vec_unique_count(df[pr]) == n) found[[length(found) + 1L]] <- arr(pr)
    if (length(found) >= 3) break
  }
  found
}

# Detect an implicit sort order: greedily find columns c1, c2, ... such that
# the rows are already ordered by (c1, c2, ...). Each check is linear: column c
# is sorted within the runs of the current key if no adjacent pair inside a run
# decreases (or increases, for descending order).
detect_sort <- function(df, vars, max_keys = 4L) {
  n <- nrow(df)
  if (n < 3) return(list())
  sortable <- names(df)[vapply(vars, function(v) v$n_distinct > 1 && v$kind != "other", logical(1))]
  if (!length(sortable)) return(list())
  ranks <- list()
  rank_of <- function(nm) {
    if (is.null(ranks[[nm]])) {
      x <- df[[nm]]
      base <- vctrs::vec_data(x)
      r <- if (is.character(base)) as.numeric(vctrs::vec_rank(base, ties = "dense", incomplete = "na")) else as.numeric(base)
      r[is.na(r)] <- Inf
      ranks[[nm]] <<- r
    }
    ranks[[nm]]
  }
  key <- character()
  desc <- logical()
  same_run <- rep(TRUE, n - 1L)
  for (step in seq_len(max_keys)) {
    best <- NULL
    for (nm in setdiff(sortable, key)) {
      d <- diff(rank_of(nm))[same_run]
      if (!length(d)) break
      if (all(d >= 0) && any(d > 0)) { best <- list(col = nm, desc = FALSE); break }
      if (all(d <= 0) && any(d < 0)) { best <- list(col = nm, desc = TRUE); break }
    }
    if (is.null(best)) break
    key <- c(key, best$col)
    desc <- c(desc, best$desc)
    same_run <- same_run & diff(rank_of(best$col)) == 0
    if (!any(same_run)) break
  }
  if (!length(key)) return(list())
  lapply(seq_along(key), function(i) list(col = key[i], desc = desc[i]))
}

# Indices (into keys/counts) of values whose count is a local spike: at least
# 5x the running median of neighbouring values' counts. Ordered by count.
find_spikes <- function(keys, counts, n, k = 7L) {
  ok <- is.finite(keys)
  if (sum(ok) < k) return(integer())
  idx <- which(ok)
  o <- idx[order(keys[ok])]
  cs <- counts[o]
  base <- stats::runmed(cs, k, endrule = "median")
  spike <- cs >= 5 * pmax(base, 1) & cs >= max(10, 0.001 * n)
  hits <- o[spike]
  hits[order(-counts[hits])]
}
