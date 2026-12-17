#' darby: Data Analysis with R in the Browser
#'
#' Darby is a guided tool for exploratory data analysis. It runs a small web
#' server inside your R session and opens a browser interface that profiles
#' datasets, recommends plots for each variable, and provides a powerful data
#' viewer, crosstabs, and group summaries -- while recording the equivalent R
#' code for every step so your exploration stays reproducible.
#'
#' Start with [darby()].
#'
#' @keywords internal
"_PACKAGE"

#' @importFrom rlang .data := !! !!!
#' @importFrom dplyr between filter if_any mutate n n_distinct slice_sample
#' @importFrom stats median quantile sd
NULL

# Package-wide mutable state. Everything Darby knows lives here:
#   app       the running fiery app (or NULL)
#   registry  named list of dataset entries (see workspace.R)
#   data      environment: id -> loaded data frame (working copies)
#   cache     environment: memoised profiles, plot data, row results
#   log       list of code log entries for this session
.darby <- new.env(parent = emptyenv())

state_init <- function(force = FALSE) {
  if (!force && isTRUE(.darby$initialised)) {
    return(invisible())
  }
  .darby$app <- NULL
  .darby$registry <- list()
  .darby$data <- new.env(parent = emptyenv())
  .darby$cache <- new.env(parent = emptyenv())
  .darby$log <- list()
  .darby$initialised <- TRUE
  registry_load()
  invisible()
}

#' Location of Darby's managed data
#'
#' Darby stores its registry of datasets, working copies, derived datasets,
#' downloads, and session code logs under this directory. Override with
#' `options(darby.home = "path")`.
#'
#' @return A path.
#' @export
darby_home <- function() {
  home <- getOption("darby.home", tools::R_user_dir("darby", which = "data"))
  for (sub in c("datasets", "derived", "downloads", "logs")) {
    dir.create(file.path(home, sub), recursive = TRUE, showWarnings = FALSE)
  }
  home
}

# columns created inside generated dplyr pipelines
utils::globalVariables("pct")
