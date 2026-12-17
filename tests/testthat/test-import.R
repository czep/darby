test_that("csv import previews, honours type overrides, and logs code", {
  local_darby()
  src <- tempfile(fileext = ".csv")
  readr::write_csv(tibble::tibble(a = 1:300, b = rep(c("x", "y", "z"), 100)), src)
  p <- import_preview(list(source = src, options = list(col_types = list(b = "factor"))))
  expect_equal(p$format, "csv")
  expect_equal(p$nrow_preview, 200)
  expect_match(p$code, "readr::read_csv")
  expect_match(p$code, "col_factor")
  e <- import_commit(list(source = src, options = list(col_types = list(b = "factor"))))
  expect_s3_class(ws_data(e$id)$b, "factor")
  expect_equal(nrow(ws_data(e$id)), 300)
})

test_that("SPSS labels survive import", {
  local_darby()
  src <- tempfile(fileext = ".sav")
  df <- data.frame(sex = haven::labelled(c(1, 2, 1), c(Male = 1, Female = 2), label = "Sex"))
  haven::write_sav(df, src)
  e <- import_commit(list(source = src))
  x <- ws_data(e$id)$sex
  expect_equal(attr(x, "label"), "Sex")
  expect_equal(names(attr(x, "labels")), c("Male", "Female"))
  meta <- col_meta(ws_data(e$id))[[1]]
  expect_equal(meta$kind, "labelled")
  expect_equal(meta$labels[[2]]$label, "Female")
})

test_that("format detection and errors", {
  expect_equal(import_detect("a/b.CSV"), "csv")
  expect_equal(import_detect("a/b.csv.gz"), "csv")
  expect_equal(import_detect("x.dta"), "stata")
  expect_equal(import_detect("x.unknown"), "delim")
  expect_error(resolve_source(list(source = "/no/such/file.csv")), class = "darby_error")
})
