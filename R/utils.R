`%||%` <- function(x, y) if (is.null(x)) y else x

# Signal an error that the API layer turns into a JSON error response.
darby_abort <- function(message, status = 400L) {
  rlang::abort(message, class = "darby_error", status = status)
}

new_id <- function(prefix = "d") {
  paste0(prefix, paste(sample(c(0:9, letters[1:6]), 10, replace = TRUE), collapse = ""))
}

now_iso <- function() format(Sys.time(), "%Y-%m-%dT%H:%M:%S%z")

# Make a syntactic, reasonably short R name from arbitrary text.
make_r_name <- function(x) {
  x <- tolower(gsub("[^A-Za-z0-9_.]+", "_", x))
  x <- gsub("_+", "_", x)
  x <- gsub("^_|_$", "", x)
  if (!nzchar(x)) x <- "data"
  if (grepl("^[0-9._]", x)) x <- paste0("d_", x)
  make.names(x)
}

# R code text for a symbol: backticked and escaped when not syntactic. Names
# come from data files, so this must be injection-safe: a name like
# "a\\`; system(...)" has to stay a single symbol in the generated code.
r_sym_text <- function(name) {
  if (!nzchar(name)) return("``")
  deparse1(as.name(name), backtick = TRUE)
}

format_bytes <- function(b) {
  if (is.na(b)) return(NA_character_)
  units <- c("B", "KB", "MB", "GB", "TB")
  i <- if (b <= 0) 1 else min(length(units), floor(log(b, 1024)) + 1)
  sprintf(if (i == 1) "%.0f %s" else "%.1f %s", b / 1024^(i - 1), units[i])
}

# Run `expr` with a fixed seed without disturbing the user's RNG stream.
with_seed <- function(seed, expr) {
  genv <- globalenv()
  had <- exists(".Random.seed", envir = genv, inherits = FALSE)
  old <- if (had) get(".Random.seed", envir = genv, inherits = FALSE)
  on.exit({
    if (had) assign(".Random.seed", old, envir = genv) else if (exists(".Random.seed", envir = genv, inherits = FALSE)) rm(".Random.seed", envir = genv)
  })
  set.seed(seed)
  force(expr)
}

hash_obj <- function(x) {
  # Cheap, dependency-free content hash for cache keys.
  tmp <- tempfile()
  on.exit(unlink(tmp))
  saveRDS(x, tmp, compress = FALSE)
  unname(tools::md5sum(tmp))
}

escape_regex <- function(x) gsub("([][{}()+*^$|\\\\?.])", "\\\\\\1", x)

# ggplot2's default discrete hue palette.
gg_color_hue <- function(n) {
  hues <- seq(15, 375, length.out = n + 1)
  grDevices::hcl(h = hues, l = 65, c = 100)[seq_len(n)]
}
