# Column classification and metadata.
#
# Every variable gets a Darby "kind" that drives profiling, plot choice, and
# filter controls:
#   continuous  numeric with many distinct values
#   discrete    numeric with few distinct values (counts, codes, ratings)
#   id          integer/character where (nearly) every value is unique
#   categorical factor, or character with few distinct values
#   text        character with many distinct values (names, free text)
#   logical     TRUE/FALSE
#   date        Date
#   datetime    POSIXct/POSIXlt
#   labelled    haven-labelled with value labels
#   other       lists and anything else

DISCRETE_MAX <- 20L
CATEGORICAL_MAX <- 50L

col_type_sum <- function(x) {
  tryCatch(pillar::type_sum(x), error = function(e) class(x)[1])
}

col_kind <- function(x, n_distinct = NULL) {
  if (is.list(x) && !is.data.frame(x)) return("other")
  if (inherits(x, "haven_labelled") && length(attr(x, "labels"))) return("labelled")
  if (is.logical(x)) return("logical")
  if (inherits(x, "Date")) return("date")
  if (inherits(x, "POSIXt")) return("datetime")
  if (is.factor(x)) return("categorical")
  nd <- n_distinct %||% vctrs::vec_unique_count(x[!is.na(x)])
  n <- sum(!is.na(x))
  if (is.character(x)) {
    if (nd <= CATEGORICAL_MAX) return("categorical")
    if (n > 0 && nd / n >= 0.95) return("id")
    return("text")
  }
  if (is.numeric(x) || inherits(x, c("difftime", "hms", "integer64"))) {
    if (nd <= DISCRETE_MAX) return("discrete")
    if (is.integer(x) && n > 0 && nd == n && !inherits(x, c("difftime", "hms"))) return("id")
    return("continuous")
  }
  "other"
}

col_label <- function(x) {
  lab <- attr(x, "label", exact = TRUE)
  if (is.null(lab) || !length(lab)) NULL else as.character(lab)[1]
}

col_value_labels <- function(x) {
  labs <- attr(x, "labels", exact = TRUE)
  if (is.null(labs) || !length(labs)) return(NULL)
  lapply(seq_along(labs), function(i) list(value = unname(vctrs::vec_data(labs)[i]), label = names(labs)[i]))
}

col_meta <- function(df) {
  lapply(names(df), function(nm) {
    x <- df[[nm]]
    list(
      name = nm,
      type = col_type_sum(x),
      kind = col_kind(x),
      label = col_label(x),
      labels = col_value_labels(x),
      levels = if (is.factor(x) && nlevels(x) <= 200) arr(levels(x)) else NULL,
      numeric = is.numeric(vctrs::vec_data(x)) && !inherits(x, c("Date", "POSIXt"))
    )
  })
}

# Set a variable label on a working copy.
set_var_label <- function(x, label) {
  attr(x, "label") <- if (is.null(label) || !nzchar(label)) NULL else label
  x
}
