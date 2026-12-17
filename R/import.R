# Import: bring data from local files or URLs into Darby's workspace.
#
# The original file is never modified: Darby reads it once and keeps a working
# copy (RDS) that preserves labels and types. Every import records the R code
# that reproduces it.

IMPORT_FORMATS <- list(
  csv = "csv", tsv = "tsv", txt = "delim", tab = "tsv", dat = "delim", psv = "delim",
  xlsx = "excel", xls = "excel", xlsm = "excel",
  sav = "spss", zsav = "spss", por = "spss", dta = "stata", sas7bdat = "sas", xpt = "xport",
  rds = "rds", rda = "rdata", rdata = "rdata", json = "json", parquet = "parquet"
)

file_ext <- function(path) {
  p <- tolower(sub("\\.(gz|bz2|xz|zip)$", "", basename(path)))
  tools::file_ext(p)
}

import_detect <- function(path) {
  IMPORT_FORMATS[[file_ext(path)]] %||% "delim"
}

is_url <- function(x) grepl("^(https?|ftp)://", x, ignore.case = TRUE)

# Download a URL once into the downloads cache.
fetch_url <- function(url, refresh = FALSE) {
  clean <- sub("[?#].*$", "", url)
  ext <- tools::file_ext(clean)
  dest <- file.path(darby_home(), "downloads", paste0(substr(hash_obj(url), 1, 12), "_", make_r_name(basename(clean)), if (nzchar(ext) && !endsWith(make_r_name(basename(clean)), ext)) paste0(".", ext)))
  if (refresh || !file.exists(dest)) {
    tmp <- paste0(dest, ".part")
    status <- tryCatch(
      utils::download.file(url, tmp, mode = "wb", quiet = TRUE),
      error = function(e) darby_abort(sprintf("Download failed: %s", conditionMessage(e)))
    )
    if (status != 0) darby_abort("Download failed")
    file.rename(tmp, dest)
  }
  dest
}

READR_TYPES <- c(guess = "col_guess", character = "col_character", double = "col_double",
                 integer = "col_integer", logical = "col_logical", date = "col_date",
                 datetime = "col_datetime", factor = "col_factor", skip = "col_skip")

# Build the reader call for a spec. Returns an unevaluated call so the same
# expression is used for preview (with n_max), import, and the code log.
import_call <- function(spec, path, n_max = NULL) {
  fmt <- spec$format %||% import_detect(path)
  o <- spec$options %||% list()
  na <- unlist(o$na %||% list("", "NA"))
  skip <- as.integer(o$skip %||% 0L)
  args <- list(path)
  if (fmt %in% c("csv", "tsv", "delim")) {
    fn <- switch(fmt, csv = "read_csv", tsv = "read_tsv", delim = "read_delim")
    if (fmt == "delim") args$delim <- o$delim %||% guess_delim(path)
    if (skip > 0) args$skip <- skip
    if (!identical(na, c("", "NA"))) args$na <- na
    if (isFALSE(o$header)) args$col_names <- FALSE
    if (!is.null(o$encoding) && !identical(o$encoding, "UTF-8") && nzchar(o$encoding)) {
      args$locale <- rlang::call2("locale", encoding = o$encoding, .ns = "readr")
    }
    types <- Filter(function(t) !identical(t, "guess"), o$col_types %||% list())
    if (length(types)) {
      cs <- lapply(types, function(t) rlang::call2(READR_TYPES[[t]] %||% "col_guess", .ns = "readr"))
      args$col_types <- rlang::call2("cols", !!!cs, .ns = "readr")
    }
    if (!is.null(n_max)) args$n_max <- n_max
    return(rlang::call2(fn, !!!args, .ns = "readr"))
  }
  if (fmt == "excel") {
    if (!is.null(o$sheet) && nzchar(o$sheet)) args$sheet <- o$sheet
    if (skip > 0) args$skip <- skip
    if (!identical(na, c("", "NA"))) args$na <- na
    if (isFALSE(o$header)) args$col_names <- FALSE
    if (!is.null(n_max)) args$n_max <- n_max
    return(rlang::call2("read_excel", !!!args, .ns = "readxl"))
  }
  if (fmt %in% c("spss", "stata", "sas", "xport")) {
    fn <- switch(fmt, spss = if (file_ext(path) == "por") "read_por" else "read_sav",
                 stata = "read_dta", sas = "read_sas", xport = "read_xpt")
    if (fmt == "spss" && isTRUE(o$user_na)) args$user_na <- TRUE
    if (!is.null(n_max)) args$n_max <- n_max
    return(rlang::call2(fn, !!!args, .ns = "haven"))
  }
  if (fmt == "rds") return(rlang::call2("readRDS", path))
  if (fmt == "rdata") return(rlang::call2("load_rdata_df", path))
  if (fmt == "json") return(rlang::call2("fromJSON", path, flatten = TRUE, .ns = "jsonlite"))
  if (fmt == "parquet") {
    if (requireNamespace("nanoparquet", quietly = TRUE)) return(rlang::call2("read_parquet", path, .ns = "nanoparquet"))
    if (requireNamespace("arrow", quietly = TRUE)) return(rlang::call2("read_parquet", path, .ns = "arrow"))
    darby_abort("Reading parquet requires the 'nanoparquet' or 'arrow' package")
  }
  darby_abort(sprintf("Unsupported format '%s'", fmt))
}

load_rdata_df <- function(path) {
  env <- new.env()
  objs <- load(path, envir = env)
  dfs <- objs[vapply(objs, function(o) is.data.frame(env[[o]]), logical(1))]
  if (!length(dfs)) darby_abort("No data frame found in the .RData file")
  env[[dfs[1]]]
}

guess_delim <- function(path) {
  line <- tryCatch(readLines(path, n = 5L, warn = FALSE), error = function(e) "")
  cands <- c(",", "\t", ";", "|")
  counts <- vapply(cands, function(d) sum(lengths(regmatches(line, gregexpr(d, line, fixed = TRUE)))), 0)
  if (all(counts == 0)) " " else cands[which.max(counts)]
}

eval_import <- function(call) {
  env <- new.env(parent = asNamespace("darby"))
  out <- suppressMessages(eval(call, env))
  if (!is.data.frame(out)) darby_abort("The file did not contain a table")
  out
}

resolve_source <- function(spec) {
  src <- spec$source %||% ""
  if (!nzchar(src)) darby_abort("Enter a file path or URL")
  if (is_url(src)) return(list(path = fetch_url(src, isTRUE(spec$refresh)), url = src))
  path <- path.expand(src)
  if (!file.exists(path)) darby_abort(sprintf("File not found: %s", src), 404L)
  if (dir.exists(path)) darby_abort("That is a directory; choose a file")
  list(path = normalizePath(path), url = NULL)
}

import_code <- function(call, name, url = NULL) {
  code <- paste0(r_sym_text(name), " <- ", rlang::expr_text(call, width = 500L))
  if (!is.null(url)) {
    code <- paste0(
      sprintf("# downloaded from %s\n", deparse1(url)),
      sprintf("# download.file(%s, %s, mode = \"wb\")\n", deparse1(url), deparse1(rlang::call_args(call)[[1]])),
      code
    )
  }
  code
}

import_preview <- function(spec) {
  src <- resolve_source(spec)
  fmt <- spec$format %||% import_detect(src$path)
  spec$format <- fmt
  call <- import_call(spec, src$path, n_max = 200L)
  problems <- NULL
  warnings <- character()
  df <- withCallingHandlers(
    eval_import(call),
    warning = function(w) {
      warnings <<- c(warnings, conditionMessage(w))
      invokeRestart("muffleWarning")
    }
  )
  if (fmt %in% c("rds", "rdata", "json", "parquet") && nrow(df) > 200) df <- df[seq_len(200), , drop = FALSE]
  if (inherits(df, "spec_tbl_df")) {
    p <- readr::problems(df)
    if (nrow(p)) problems <- utils::head(p, 20)
  }
  name <- make_r_name(spec$name %||% tools::file_path_sans_ext(basename(sub("\\.(gz|bz2|xz|zip)$", "", src$path))))
  list(
    path = src$path, url = src$url, format = fmt,
    size = format_bytes(file.size(src$path)),
    sheets = if (fmt == "excel") arr(readxl::excel_sheets(src$path)) else NULL,
    delim = if (fmt == "delim") (spec$options$delim %||% guess_delim(src$path)) else NULL,
    name = unique_name(name),
    columns = col_meta(df),
    data = df_columnar(df),
    nrow_preview = nrow(df),
    problems = if (!is.null(problems)) df_records(problems) else NULL,
    warnings = arr(c(
      if (fmt %in% c("rds", "rdata")) "R data files (.rds, .RData) can contain code that runs when they are loaded. Only import them from sources you trust.",
      utils::head(unique(warnings), 10)
    )),
    code = import_code(import_call(spec, src$path), name, src$url)
  )
}

import_commit <- function(spec) {
  src <- resolve_source(spec)
  fmt <- spec$format %||% import_detect(src$path)
  spec$format <- fmt
  call <- import_call(spec, src$path)
  df <- suppressWarnings(eval_import(call))
  name <- spec$name %||% tools::file_path_sans_ext(basename(src$path))
  if (!is.null(spec$description) && nzchar(spec$description)) attr(df, "label") <- spec$description
  entry <- ws_register(
    df, name, "lib",
    source = list(type = if (is.null(src$url)) "file" else "url", path = src$path, url = src$url,
                  options = spec$options, mtime = format(file.mtime(src$path))),
    format = fmt,
    description = spec$description %||% ""
  )
  codelog_add(entry$id, "import", import_code(call, entry$name, src$url))
  entry
}

###
### File browser
###

fs_browse <- function(dir = NULL) {
  dir <- path.expand(dir %||% getwd())
  if (!dir.exists(dir)) darby_abort(sprintf("Not a directory: %s", dir), 404L)
  dir <- normalizePath(dir)
  files <- list.files(dir, all.files = FALSE, full.names = TRUE, no.. = TRUE)
  info <- file.info(files, extra_cols = FALSE)
  is_dir <- info$isdir %in% TRUE
  ext <- vapply(files, file_ext, "")
  importable <- !is_dir & ext %in% names(IMPORT_FORMATS)
  o <- order(!is_dir, !importable, tolower(basename(files)))
  entries <- lapply(o, function(i) list(
    name = basename(files[i]), path = files[i], dir = is_dir[i],
    size = if (is_dir[i]) NULL else format_bytes(info$size[i]),
    mtime = format(info$mtime[i], "%Y-%m-%d %H:%M"),
    importable = importable[i]
  ))
  list(
    dir = dir, parent = dirname(dir), home = path.expand("~"), wd = getwd(),
    entries = entries
  )
}
