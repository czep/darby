# Isolate every test run in a temporary Darby home with fresh state.
local_darby <- function(env = parent.frame()) {
  home <- tempfile("darbyhome")
  dir.create(home)
  old <- options(darby.home = home)
  withr_defer <- function() {
    options(old)
    unlink(home, recursive = TRUE)
  }
  do.call(on.exit, list(substitute(withr_defer()), add = TRUE), envir = env)
  state_init(force = TRUE)
  invisible(home)
}

flags_of <- function(x, name = "x") {
  vapply(profile_var(x, name)$flags, `[[`, "", "code")
}
