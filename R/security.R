# Access control for the local web server.
#
# Darby's API can read any file the user can, so it must only answer the
# browser tab Darby itself opened. Two checks guard every /api request:
#
#   Host header   must name the address Darby is bound to. A malicious web
#                 page can point its own domain at 127.0.0.1 (DNS rebinding)
#                 to become "same origin" with Darby, but the browser still
#                 sends the attacker's domain in the Host header.
#   Session token a random secret generated once per R session. darby() opens
#                 /api/auth?token=..., which stores it in an HttpOnly,
#                 SameSite=Strict cookie and redirects to the app. Other web
#                 sites cannot send that cookie, and other users or processes
#                 on the machine do not know the token.

SECURITY_HEADERS <- list(
  `Content-Security-Policy` = "frame-ancestors 'none'",
  `X-Frame-Options` = "DENY",
  `X-Content-Type-Options` = "nosniff",
  `Referrer-Policy` = "no-referrer"
)

LOOPBACK_HOSTS <- c("127.0.0.1", "localhost", "::1")

# A random hex token. Uses the OS CSPRNG where available, and never touches
# the user's R random number stream.
random_token <- function() {
  bytes <- tryCatch({
    con <- file("/dev/urandom", "rb", raw = TRUE)
    on.exit(close(con))
    readBin(con, "raw", 32L)
  }, error = function(e) NULL, warning = function(w) NULL)
  if (length(bytes) == 32L) return(paste(format(bytes), collapse = ""))
  # Fallback (Windows): hash several hard-to-predict process values.
  noise <- function() list(format(Sys.time(), "%H%M%OS6"), Sys.getpid(), tempfile(),
                           proc.time(), gc(verbose = FALSE), tempdir())
  paste0(hash_obj(noise()), hash_obj(noise()))
}

# The session token, created on first use and kept for the life of the R
# session so that restarting the server does not invalidate open tabs.
session_token <- function() {
  if (is.null(.darby$token)) .darby$token <- random_token()
  .darby$token
}

token_cookie_name <- function(port) paste0("darby_token_", port)

# Host header values (lower case, with port) that may reach the API, or NULL
# to skip the check when bound to every interface (the token still applies).
# Extra names can be allowed with options(darby.allowed_hosts = "name").
allowed_hosts <- function(host, port, dev = FALSE) {
  if (host %in% c("0.0.0.0", "::")) return(NULL)
  names <- unique(c(host, if (host %in% LOOPBACK_HOSTS) LOOPBACK_HOSTS, getOption("darby.allowed_hosts")))
  fmt <- function(h, p) ifelse(grepl(":", h, fixed = TRUE), sprintf("[%s]:%d", h, p), sprintf("%s:%d", h, p))
  out <- fmt(names, as.integer(port))
  # the Vite dev server proxies /api and forwards its own Host header
  if (dev) out <- c(out, fmt(LOOPBACK_HOSTS, 5173L))
  tolower(out)
}

# Constant-time string comparison.
same_secret <- function(a, b) {
  if (!is.character(a) || length(a) != 1L || is.na(a) || nchar(a) != nchar(b)) return(FALSE)
  x <- utf8ToInt(a)
  y <- utf8ToInt(b)
  length(x) == length(y) && sum(bitwXor(x, y)) == 0
}

# Read the raw Host header from the Rook environment (request$host would
# honour X-Forwarded-Host if trust were ever enabled).
host_ok <- function(request, hosts) {
  is.null(hosts) || tolower(request$origin$HTTP_HOST %||% "") %in% hosts
}

deny <- function(response, status, message) {
  response$status <- as.integer(status)
  response$type <- "application/json"
  for (h in names(SECURITY_HEADERS)) response$set_header(h, SECURITY_HEADERS[[h]])
  response$body <- as.character(to_json(list(error = TRUE, message = message)))
  FALSE
}

# A routr Route that runs before the API and stops any request that fails the
# Host or token checks. `guard` is list(hosts, token, port).
guard_route <- function(guard) {
  cookie <- token_cookie_name(guard$port)
  route <- routr::Route$new()
  route$add_handler("get", "/api/auth", function(request, response, keys, ...) {
    if (!host_ok(request, guard$hosts)) return(deny(response, 403L, "Forbidden host"))
    if (!same_secret(request$query$token, guard$token)) {
      return(deny(response, 403L, "Invalid Darby token. Run darby() in R to open Darby."))
    }
    response$set_cookie(cookie, guard$token, http_only = TRUE, same_site = "Strict", path = "/")
    response$status <- 302L
    response$set_header("Location", "/")
    response$set_header("Cache-Control", "no-store")
    response$set_header("Referrer-Policy", "no-referrer")
    FALSE
  })
  route$add_handler("all", "/api/*", function(request, response, keys, ...) {
    if (!host_ok(request, guard$hosts)) return(deny(response, 403L, "Forbidden host"))
    if (!same_secret(request$cookies[[cookie]], guard$token)) {
      return(deny(response, 401L, "This tab is not connected to your R session. Run darby() in R to reopen Darby."))
    }
    TRUE
  })
  route
}
