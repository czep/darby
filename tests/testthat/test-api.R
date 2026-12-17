test_that("the API serves JSON and turns errors into problem responses", {
  local_darby()
  assign("darby_api_df", tibble::tibble(x = c(1, 2, NA), y = c("a", "b", "c")), envir = globalenv())
  on.exit(rm("darby_api_df", envir = globalenv()), add = TRUE)
  app <- fiery::Fire$new()
  app$attach(api_router())
  app$set_logger(fiery::logger_null())
  call <- function(method, path, body = NULL) {
    req <- fiery::fake_request(
      paste0("http://127.0.0.1:9454", path), method = method,
      content = if (is.null(body)) "" else as.character(jsonlite::toJSON(body, auto_unbox = TRUE)),
      headers = list(Content_Type = "application/json")
    )
    res <- app$test_request(req)
    list(status = res$status, body = jsonlite::fromJSON(res$body, simplifyVector = FALSE))
  }
  r <- call("get", "/api/datasets/env~darby_api_df")
  expect_equal(r$status, 200L)
  expect_equal(r$body$facts$nrow, 3)

  r <- call("post", "/api/datasets/env~darby_api_df/rows", list(recipe = list(sort = list(list(col = "x", desc = TRUE))), limit = 1))
  expect_equal(r$body$total, 3)
  expect_equal(r$body$data$x[[1]], 2)
  expect_equal(r$body$rows[[1]], 2)

  expect_equal(call("get", "/api/datasets/nope")$status, 404L)
  bad <- call("post", "/api/datasets/env~darby_api_df/rows", list(recipe = list(filters = list(list(col = "q", op = "eq", value = 1)))))
  expect_equal(bad$status, 400L)
  expect_match(bad$body$message, "Unknown column")
})
