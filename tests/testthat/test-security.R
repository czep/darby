test_that("generated code cannot be broken out of by hostile column names", {
  evil <- "a\\`;cat(\"PWNED\\n\");#"
  expect_equal(r_sym_text("x"), "x")
  expect_equal(r_sym_text("my col"), "`my col`")
  expect_equal(r_sym_text("if"), "`if`")
  # the generated text must parse back to exactly one symbol with that name
  for (nm in c(evil, "a`b", "a\\", "line\nbreak", "q\"uote", "``", "\\`")) {
    code <- sprintf("d$%s", r_sym_text(nm))
    expr <- parse(text = code)
    expect_length(expr, 1L)
    expect_identical(as.character(expr[[1]][[3]]), nm)
  }
})

test_that("a transform on a hostile column logs code that runs safely", {
  local_darby()
  evil <- "a\\`;cat(\"PWNED\\n\");#"
  df <- tibble::tibble(id = 1:2, x = c(" a ", "b "))
  names(df)[2] <- evil
  e <- ws_register(df, "hostile", "lib")
  res <- transform_var(e$id, "trim", evil)
  env <- new.env()
  env$hostile <- df
  out <- utils::capture.output(eval(parse(text = res$code), env))
  expect_length(out, 0L)
  expect_equal(env$hostile[[evil]], c("a", "b"))
})

test_that("import code escapes URLs", {
  code <- import_code(rlang::call2("read_csv", "/tmp/x.csv", .ns = "readr"), "x",
                      url = "http://example.com/a\"\nsystem('id')")
  lines <- strsplit(code, "\n", fixed = TRUE)[[1]]
  expect_true(all(startsWith(lines[1:2], "#")))
  expect_length(parse(text = code), 1L)
})

guarded_app <- function(token = "s3cret", port = 9454L, hosts = allowed_hosts("127.0.0.1", port)) {
  app <- fiery::Fire$new()
  app$attach(api_router(list(hosts = hosts, token = token, port = port)))
  app$set_logger(fiery::logger_null())
  app
}

guard_call <- function(app, path, host = "127.0.0.1:9454", cookie = NULL) {
  headers <- list(Host = host)
  if (!is.null(cookie)) headers$Cookie <- cookie
  req <- fiery::fake_request(paste0("http://", host, path), method = "get", headers = headers)
  app$test_request(req)
}

test_that("the API rejects foreign Host headers and requests without the token", {
  local_darby()
  app <- guarded_app()
  ok_cookie <- "darby_token_9454=s3cret"

  # DNS rebinding: right address, attacker's Host header
  expect_equal(guard_call(app, "/api/session", host = "attacker.example:9454", cookie = ok_cookie)$status, 403L)
  # no token
  expect_equal(guard_call(app, "/api/session")$status, 401L)
  expect_equal(guard_call(app, "/api/nope")$status, 401L)
  # wrong token
  expect_equal(guard_call(app, "/api/session", cookie = "darby_token_9454=wrong")$status, 401L)
  # right host and token
  r <- guard_call(app, "/api/session", cookie = ok_cookie)
  expect_equal(r$status, 200L)
  expect_equal(r$headers[["x-frame-options"]] %||% r$headers[["X-Frame-Options"]], "DENY")
  r <- guard_call(app, "/api/session", host = "localhost:9454", cookie = ok_cookie)
  expect_equal(r$status, 200L)
})

test_that("/api/auth exchanges a valid token for a cookie", {
  local_darby()
  app <- guarded_app()
  expect_equal(guard_call(app, "/api/auth?token=wrong")$status, 403L)
  expect_equal(guard_call(app, "/api/auth?token=s3cret", host = "attacker.example:9454")$status, 403L)
  r <- guard_call(app, "/api/auth?token=s3cret")
  expect_equal(r$status, 302L)
  hdr <- unlist(r$headers)
  expect_true(any(grepl("^darby_token_9454=s3cret", hdr)))
  expect_true(any(grepl("HttpOnly", hdr)))
  expect_true(any(grepl("SameSite=Strict", hdr)))
})

test_that("tokens are random, long, and stable within a session", {
  a <- random_token()
  expect_match(a, "^[0-9a-f]{64}$")
  expect_false(identical(a, random_token()))
  local_darby()
  .darby$token <- NULL
  expect_identical(session_token(), session_token())
  expect_true(same_secret("abc", "abc"))
  expect_false(same_secret("abd", "abc"))
  expect_false(same_secret(NULL, "abc"))
  expect_false(same_secret("ab", "abc"))
})

test_that("allowed hosts and non-loopback binding", {
  expect_setequal(allowed_hosts("127.0.0.1", 9454L), c("127.0.0.1:9454", "localhost:9454", "[::1]:9454"))
  expect_true("localhost:5173" %in% allowed_hosts("127.0.0.1", 9454L, dev = TRUE))
  expect_null(allowed_hosts("0.0.0.0", 9454L))
  withr_opt <- options(darby.allow_remote = NULL)
  on.exit(options(withr_opt), add = TRUE)
  expect_error(darby(host = "0.0.0.0", open = FALSE), "darby.allow_remote")
})
