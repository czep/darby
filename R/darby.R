#' Start Darby
#'
#' Launches the Darby web server inside the current R session and opens the
#' browser interface. The server runs in the background, so the R console
#' stays available: data frames you create in the global environment appear
#' in Darby's Environment list.
#'
#' @param port Port to listen on.
#' @param host Interface to bind; Darby is a single-user local tool, so the
#'   default only accepts connections from this machine. Binding any other
#'   interface exposes Darby (which can read your files) over unencrypted
#'   HTTP and requires `options(darby.allow_remote = TRUE)`.
#'
#' @section Security:
#' Darby's API only answers requests that carry a secret token generated for
#' this R session. The browser receives it through the link that `darby()`
#' opens (and prints), so web sites and other users of the machine cannot
#' use the API. Requests must also name Darby's own address in their Host
#' header, which blocks DNS rebinding attacks. If a tab says it is not
#' connected, run `darby()` again or use the printed link.
#' @param open Open the browser?
#' @param dev Development mode: do not serve the bundled front end (run the
#'   Vite dev server in `darby-app/` instead, which proxies `/api`).
#'
#' @return The fiery app, invisibly.
#' @export
#' @examples
#' \dontrun{
#' library(nycflights13)
#' darby()
#' }
darby <- function(port = getOption("darby.port", 9454L), host = "127.0.0.1",
                  open = interactive(), dev = getOption("darby.dev", FALSE)) {
  state_init()
  if (!is.null(.darby$app) && .darby$app$is_running()) {
    message("Darby is already running; restarting.")
    darby_stop()
  }

  port <- as.integer(port)
  if (!host %in% LOOPBACK_HOSTS && !isTRUE(getOption("darby.allow_remote"))) {
    stop(
      "Darby can read files on this machine, so by default it only listens on 127.0.0.1. ",
      "To serve it on '", host, "' anyway (over unencrypted HTTP), set ",
      "options(darby.allow_remote = TRUE).", call. = FALSE
    )
  }
  if (!host %in% LOOPBACK_HOSTS) {
    warning("Darby is listening on '", host, "': anyone who can reach this address and ",
            "learns the access link can read your files.", call. = FALSE)
  }
  guard <- list(hosts = allowed_hosts(host, port, dev), token = session_token(), port = port)

  app <- fiery::Fire$new(host = host, port = port)
  app$attach(api_router(guard))

  www <- system.file("www", package = "darby")
  has_ui <- nzchar(www) && file.exists(file.path(www, "index.html"))
  if (!dev) {
    if (has_ui) {
      app$serve_static("/", www, fallthrough = TRUE, headers = SECURITY_HEADERS)
      app$exclude_static("/api")
    } else {
      warning("Darby's front end is not built. Run `pnpm build` in darby-app/ or use dev = TRUE.", call. = FALSE)
    }
  }

  quiet <- !isTRUE(getOption("darby.verbose"))
  app$set_logger(if (quiet) fiery::logger_null() else fiery::logger_console())
  app$on("end", function(server) message("Darby stopped."))

  app$ignite(block = FALSE, showcase = FALSE, silent = TRUE)
  .darby$app <- app

  url_host <- if (host %in% c("0.0.0.0", "::")) "127.0.0.1" else if (grepl(":", host, fixed = TRUE)) sprintf("[%s]", host) else host
  base <- if (dev) "http://localhost:5173" else sprintf("http://%s:%d", url_host, port)
  ui_url <- sprintf("%s/api/auth?token=%s", base, guard$token)
  message(sprintf("Darby is running at %s/  (stop with darby_stop())", base))
  message(sprintf("Access link for this R session (keep it private):\n  %s", ui_url))
  if (open) utils::browseURL(ui_url)
  invisible(app)
}

#' Stop Darby
#'
#' @return `TRUE` if a running server was stopped, invisibly.
#' @export
darby_stop <- function() {
  app <- .darby$app
  if (is.null(app)) return(invisible(FALSE))
  if (app$is_running()) app$stop()
  .darby$app <- NULL
  invisible(TRUE)
}
