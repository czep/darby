# JSON conventions for the API:
#   - scalars are unboxed; vectors meant to be arrays are wrapped in I()
#   - NA -> null, Dates/times as ISO strings, factors as strings
to_json <- function(x) {
  jsonlite::toJSON(
    x,
    auto_unbox = TRUE, na = "null", null = "null", digits = NA,
    POSIXt = "ISO8601", Date = "ISO8601", factor = "string", force = TRUE
  )
}

# Force an atomic vector to serialise as a JSON array even when length 1.
arr <- function(x) {
  if (is.null(x)) return(I(list()))
  I(x)
}

# Convert a data frame column into a JSON-friendly vector for display in the
# data viewer. Labelled values are sent as their underlying codes; the labels
# travel separately in the column metadata.
col_for_json <- function(x) {
  if (inherits(x, "haven_labelled")) x <- vctrs::vec_data(x)
  if (is.factor(x)) return(arr(as.character(x)))
  if (inherits(x, "Date")) return(arr(format(x, "%Y-%m-%d")))
  if (inherits(x, "POSIXt")) {
    out <- format(x, "%Y-%m-%d %H:%M:%S")
    if (all(is.na(x) | grepl(" 00:00:00$", out))) out <- format(x, "%Y-%m-%d")
    out[is.na(x)] <- NA
    return(arr(out))
  }
  if (inherits(x, "integer64")) return(arr(as.character(x)))
  if (inherits(x, c("difftime", "hms"))) return(arr(as.character(x)))
  if (is.list(x)) {
    return(arr(vapply(x, function(v) {
      if (is.null(v)) return(NA_character_)
      if (is.atomic(v) && length(v) == 1) return(as.character(v))
      paste0("<", class(v)[1], " [", length(v), "]>")
    }, character(1))))
  }
  if (is.double(x)) {
    bad <- !is.finite(x) & !is.na(x)
    if (any(bad)) {
      out <- as.list(x)
      out[bad] <- as.character(x[bad])
      return(I(out))
    }
    return(arr(unclass(x)))
  }
  if (is.atomic(x)) return(arr(as.vector(unclass(x))))
  arr(format(x))
}

# Columnar representation of a data frame: list(col = array, ...)
df_columnar <- function(df) {
  out <- lapply(df, col_for_json)
  names(out) <- names(df)
  out
}

# Row-oriented records with simple types (for small result tables).
df_records <- function(df) {
  df[] <- lapply(df, function(x) {
    v <- col_for_json(x)
    if (is.list(v)) unlist(lapply(v, function(e) e %||% NA)) else unclass(v)
  })
  df
}
