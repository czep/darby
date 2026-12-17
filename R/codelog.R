# Session code log: every action taken through Darby is recorded as R code so
# the exploration can be replayed or turned into a script.

codelog_path <- function() {
  file.path(darby_home(), "logs", paste0("session-", format(Sys.Date(), "%Y%m%d"), ".R"))
}

codelog_add <- function(id, action, code) {
  name <- tryCatch(ws_code_name(id), error = function(e) id)
  # avoid logging the same view twice in a row (e.g. paging through results)
  last <- if (length(.darby$log)) .darby$log[[length(.darby$log)]]
  if (!is.null(last) && identical(last$code, code)) return(invisible(last))
  entry <- list(
    seq = length(.darby$log) + 1L, time = format(Sys.time(), "%H:%M:%S"),
    dataset = name, action = action, code = code
  )
  # consecutive views of the same dataset collapse into the latest one
  pos <- length(.darby$log) + 1L
  if (!is.null(last) && identical(action, "view") && identical(last$action, "view") && identical(last$dataset, name)) {
    pos <- pos - 1L
    entry$seq <- last$seq
  }
  .darby$log[[pos]] <- entry
  tryCatch(
    cat(sprintf("\n# [%s] %s: %s\n%s\n", entry$time, name, action, code),
        file = codelog_path(), append = TRUE),
    error = function(e) NULL
  )
  invisible(entry)
}

codelog_script <- function() {
  header <- c(
    "# Darby session script",
    sprintf("# %s", format(Sys.time(), "%Y-%m-%d %H:%M")),
    "library(dplyr)", ""
  )
  body <- vapply(.darby$log, function(e) {
    sprintf("# [%s] %s: %s\n%s\n", e$time, e$dataset, e$action, e$code)
  }, character(1))
  paste(c(header, body), collapse = "\n")
}
