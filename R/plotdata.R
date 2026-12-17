# Plot specifications. R chooses an appropriate default plot for each
# variable based on its kind and distribution, and computes the summarised
# data; the browser draws it. Two sizes: "spark" for inline overview plots and
# "detail" for the variable page.

plot_spec <- function(x, kind, counts = NULL, size = c("spark", "detail")) {
  size <- match.arg(size)
  miss <- is.na(x)
  xv <- x[!miss]
  if (!length(xv)) return(list(type = "empty"))
  if (is.null(counts)) counts <- vctrs::vec_count(xv, sort = "count")
  nd <- nrow(counts)
  spec <- switch(kind,
    continuous = if (nd <= 60 && size == "detail") plot_bars(x, xv, counts, size, by_value = TRUE) else plot_hist(xv, counts, size),
    discrete = plot_bars(x, xv, counts, size, by_value = TRUE),
    labelled = if (nd <= 60) plot_bars(x, xv, counts, size, by_value = TRUE) else plot_hist(xv, counts, size),
    categorical = plot_bars(x, xv, counts, size, by_value = is.factor(x)),
    logical = plot_bars(x, xv, counts, size, by_value = TRUE),
    date = plot_time(xv, size, counts),
    datetime = plot_time(xv, size, counts),
    id = if (is.numeric(xv)) plot_hist(xv, counts, size) else plot_lengths(xv, size),
    text = plot_bars(x, xv, counts, size, by_value = FALSE),
    list(type = "empty")
  )
  spec$n_missing <- sum(miss)
  spec$n <- length(x)
  if (size == "detail" && kind %in% c("continuous", "discrete", "labelled", "id") && is.numeric(vctrs::vec_data(xv))) {
    spec$ecdf <- plot_ecdf(xv)
    spec$box <- box_stats(num_vec(xv))
    if (identical(spec$type, "hist")) spec$trim <- plot_hist_trimmed(xv, counts)
  }
  spec
}

box_stats <- function(v) {
  v <- v[is.finite(v)]
  if (!length(v)) return(NULL)
  q <- stats::quantile(v, c(.25, .5, .75), names = FALSE)
  iqr <- q[3] - q[1]
  lo <- min(v[v >= q[1] - 1.5 * iqr])
  hi <- max(v[v <= q[3] + 1.5 * iqr])
  list(min = min(v), lo = lo, q1 = q[1], median = q[2], q3 = q[3], hi = hi, max = max(v), mean = mean(v),
       n_out = sum(v < lo | v > hi))
}

plot_hist <- function(xv, counts, size) {
  v <- num_vec(xv)
  v <- v[is.finite(v)]
  if (!length(v)) return(list(type = "empty"))
  lo <- min(v)
  hi <- max(v)
  max_bins <- if (size == "spark") 40L else 80L
  if (lo == hi) {
    return(list(type = "hist", bins = list(list(x0 = lo, x1 = hi, n = length(v))), clumps = list()))
  }
  all_int <- all(v == round(v))
  iqr <- stats::IQR(v)
  h <- if (iqr > 0) 2 * iqr / length(v)^(1 / 3) else (hi - lo) / 30
  k <- ceiling((hi - lo) / h)
  k <- max(10L, min(max_bins, k))
  if (all_int && (hi - lo + 1) <= max_bins) {
    breaks <- seq(lo - 0.5, hi + 0.5, by = 1)
  } else {
    breaks <- pretty(c(lo, hi), n = k)
  }
  idx <- findInterval(v, breaks, rightmost.closed = TRUE, all.inside = TRUE)
  n <- tabulate(idx, nbins = length(breaks) - 1L)
  bins <- lapply(seq_along(n), function(i) list(x0 = breaks[i], x1 = breaks[i + 1], n = n[i]))

  # surface spikes (single values far more common than their neighbours)
  keys <- num_vec(counts$key)
  big <- find_spikes(keys, counts$count, length(v))
  big <- utils::head(big, if (size == "spark") 3L else 8L)
  clumps <- lapply(big, function(i) list(x = keys[i], n = counts$count[i]))
  list(type = "hist", bins = bins, clumps = clumps, integer = all_int)
}

# For heavy-tailed variables, a histogram of the central 98% shows the shape
# the full-range plot hides. Returns NULL when trimming would change little.
plot_hist_trimmed <- function(xv, counts) {
  v <- num_vec(xv)
  v <- v[is.finite(v)]
  if (length(v) < 50) return(NULL)
  q <- stats::quantile(v, c(0.01, 0.99), names = FALSE)
  full <- max(v) - min(v)
  if (full <= 0 || (q[2] - q[1]) > 0.6 * full) return(NULL)
  inside <- v >= q[1] & v <= q[2]
  keep <- counts$key[is.finite(num_vec(counts$key)) & num_vec(counts$key) >= q[1] & num_vec(counts$key) <= q[2]]
  sub_counts <- counts[vctrs::vec_in(counts$key, keep), , drop = FALSE]
  spec <- plot_hist(v[inside], sub_counts, "detail")
  spec$below <- sum(v < q[1])
  spec$above <- sum(v > q[2])
  spec$lo <- q[1]
  spec$hi <- q[2]
  spec
}

plot_bars <- function(x, xv, counts, size, by_value = FALSE) {
  limit <- if (size == "spark") 12L else 50L
  nd <- nrow(counts)
  ordered <- FALSE
  if (by_value) {
    if (is.factor(x)) {
      lv <- levels(x)
      tab <- tabulate(as.integer(xv), nbins = length(lv))
      keep <- if (length(lv) <= limit) seq_along(lv) else order(-tab)[seq_len(limit)]
      if (length(lv) <= limit) ordered <- TRUE else keep <- sort(keep)
      bars <- lapply(keep, function(i) list(label = lv[i], n = tab[i]))
      other <- sum(tab) - sum(tab[keep])
      other_k <- length(lv) - length(keep)
      return(list(type = "bars", bars = bars, other_n = other, other_k = other_k, ordered = ordered, n_distinct = nd))
    }
    top <- if (nd <= limit) counts else utils::head(counts, limit)
    o <- vctrs::vec_order(top$key)
    top <- top[o, , drop = FALSE]
    ordered <- nd <= limit
  } else {
    top <- utils::head(counts, limit)
  }
  bars <- lapply(seq_len(nrow(top)), function(i) {
    k <- top$key[i]
    list(label = value_text(k), n = top$count[i])
  })
  list(
    type = "bars", bars = bars,
    other_n = sum(counts$count) - sum(top$count), other_k = nd - nrow(top),
    ordered = ordered, n_distinct = nd
  )
}

plot_lengths <- function(xv, size) {
  len <- nchar(as.character(xv))
  counts <- vctrs::vec_count(len, sort = "count")
  spec <- plot_hist(len, counts, size)
  spec$x_label <- "string length"
  spec
}

plot_ecdf <- function(xv) {
  v <- num_vec(xv)
  v <- v[is.finite(v)]
  if (!length(v)) return(NULL)
  p <- seq(0, 1, by = 0.005)
  q <- stats::quantile(v, p, names = FALSE, type = 1)
  lapply(seq_along(p), function(i) list(x = q[i], p = p[i]))
}

time_units <- c("hour", "day", "week", "month", "quarter", "year")

floor_time <- function(x, unit) {
  if (unit == "hour") {
    return(as.POSIXct(floor(as.numeric(x) / 3600) * 3600, origin = "1970-01-01", tz = attr(x, "tzone") %||% ""))
  }
  d <- as.Date(x, tz = attr(x, "tzone") %||% "")
  switch(unit,
    day = d,
    week = d - ((as.integer(d) + 3L) %% 7L),
    month = { lt <- as.POSIXlt(d); as.Date(ISOdate(lt$year + 1900L, lt$mon + 1L, 1L)) },
    quarter = { lt <- as.POSIXlt(d); as.Date(ISOdate(lt$year + 1900L, lt$mon %/% 3L * 3L + 1L, 1L)) },
    year = { lt <- as.POSIXlt(d); as.Date(ISOdate(lt$year + 1900L, 1L, 1L)) }
  )
}

plot_time <- function(xv, size, counts = NULL) {
  if (is.null(counts)) counts <- vctrs::vec_count(xv, sort = "none")
  max_bins <- if (size == "spark") 60 else 400
  r <- range(xv)
  span_days <- as.numeric(difftime(r[2], r[1], units = "days"))
  per_unit <- c(hour = 1 / 24, day = 1, week = 7, month = 30.4, quarter = 91.3, year = 365.25)
  units <- if (inherits(xv, "Date")) time_units[-1] else time_units
  unit <- units[length(units)]
  for (u in units) {
    if (span_days / per_unit[[u]] <= max_bins) {
      unit <- u
      break
    }
  }
  # floor the distinct values only, then aggregate their counts
  f <- floor_time(counts$key, unit)
  g <- vctrs::vec_group_id(f)
  tot <- as.vector(rowsum(as.numeric(counts$count), g, reorder = TRUE))
  keys <- f[!duplicated(g)]
  o <- order(keys)
  counts <- data.frame(n = tot[o])
  counts$key <- keys[o]
  names(counts) <- c("count", "key")
  fmt <- if (unit == "hour") "%Y-%m-%dT%H:%M:%S" else "%Y-%m-%d"
  list(
    type = "time", unit = unit,
    bins = lapply(seq_len(nrow(counts)), function(i) list(t = format(counts$key[i], fmt), n = counts$count[i])),
    min = format(r[1], fmt), max = format(r[2], fmt)
  )
}


###
### Minimap
###

# A top-down view of every variable's distribution: each variable becomes a
# column of stacked segments whose heights are proportional to counts. Low-
# cardinality variables show every value; high-cardinality numerics are binned
# (with clumps broken out); high-cardinality text shows its top values.
minimap_data <- function(id, max_values = 120L, bins = 60L) {
  cache_get(ws_key(id, "minimap"), function() {
    df <- ws_data(id)
    n <- nrow(df)
    vars <- lapply(names(df), function(nm) {
      x <- df[[nm]]
      miss <- is.na(x)
      xv <- x[!miss]
      counts <- vctrs::vec_count(xv, sort = "none")
      nd <- nrow(counts)
      kind <- col_kind(x, nd)
      segs <- list()
      mode <- "values"
      if (nd <= max_values) {
        o <- vctrs::vec_order(counts$key)
        counts <- counts[o, , drop = FALSE]
        segs <- lapply(seq_len(nd), function(i) list(label = value_text(counts$key[i]), n = counts$count[i], t = "v"))
      } else if (is.numeric(vctrs::vec_data(xv)) || inherits(xv, c("Date", "POSIXt"))) {
        mode <- "binned"
        v <- num_vec(xv)
        fin <- is.finite(v)
        lo <- min(v[fin])
        hi <- max(v[fin])
        br <- seq(lo, hi, length.out = bins + 1L)
        idx <- findInterval(v[fin], br, rightmost.closed = TRUE, all.inside = TRUE)
        tab <- tabulate(idx, nbins = bins)
        # break out clumps as their own highlighted segments
        keys <- num_vec(counts$key)
        big <- find_spikes(keys, counts$count, length(v))
        big <- big[seq_len(min(length(big), 10L))]
        clump_bin <- findInterval(keys[big], br, rightmost.closed = TRUE, all.inside = TRUE)
        fmtv <- function(z) {
          if (inherits(xv, "Date")) return(format(as.Date(z, origin = "1970-01-01")))
          if (inherits(xv, "POSIXt")) return(format(as.POSIXct(z, origin = "1970-01-01")))
          format(signif(z, 4), trim = TRUE, scientific = FALSE)
        }
        for (b in seq_len(bins)) {
          inb <- which(clump_bin == b)
          rest <- tab[b] - sum(counts$count[big[inb]])
          if (rest > 0) segs[[length(segs) + 1L]] <- list(label = paste0(fmtv(br[b]), " \u2013 ", fmtv(br[b + 1])), n = rest, t = "b", q = (b - 0.5) / bins)
          for (j in inb) segs[[length(segs) + 1L]] <- list(label = value_text(counts$key[big[j]]), n = counts$count[big[j]], t = "c", q = (b - 0.5) / bins)
        }
        nonfin <- sum(!fin)
        if (nonfin) segs[[length(segs) + 1L]] <- list(label = "non-finite", n = nonfin, t = "o")
      } else {
        mode <- "top"
        o <- order(-counts$count)
        top <- o[seq_len(max_values)]
        top <- top[vctrs::vec_order(counts$key[top])]
        segs <- lapply(top, function(i) list(label = value_text(counts$key[i]), n = counts$count[i], t = "v"))
        other <- sum(counts$count) - sum(counts$count[top])
        segs[[length(segs) + 1L]] <- list(label = sprintf("%s other values", fmt_n(nd - length(top))), n = other, t = "o")
      }
      if (any(miss)) segs[[length(segs) + 1L]] <- list(label = "NA", n = sum(miss), t = "na")
      list(name = nm, kind = kind, n_distinct = nd, mode = mode, segments = segs)
    })
    list(n = n, vars = vars)
  })
}
