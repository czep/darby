test_that("registry persists datasets and never touches the source file", {
  home <- local_darby()
  src <- tempfile(fileext = ".csv")
  readr::write_csv(tibble::tibble(a = 1:3, b = c("x", "y", "z")), src)
  before <- tools::md5sum(src)

  e <- import_commit(list(source = src, name = "my data"))
  expect_equal(e$name, "my_data")
  expect_equal(e$ns, "lib")
  expect_true(file.exists(file.path(home, e$file)))

  # editing labels changes the working copy only, and bumps the version
  ws_set_labels(e$id, list(a = "The A column"))
  expect_equal(attr(ws_data(e$id)$a, "label"), "The A column")
  expect_equal(ws_entry(e$id)$version, 2L)
  expect_identical(tools::md5sum(src), before)

  # the registry survives a restart
  state_init(force = TRUE)
  expect_equal(ws_entry(e$id)$name, "my_data")
  expect_equal(attr(ws_data(e$id)$a, "label"), "The A column")

  ws_remove(e$id)
  expect_error(ws_entry(e$id), class = "darby_error")
  expect_true(file.exists(src))
})

test_that("environment data frames are listed live and adopted as copies", {
  local_darby()
  assign("darby_test_df", data.frame(x = 1:3), envir = globalenv())
  on.exit(rm("darby_test_df", envir = globalenv()), add = TRUE)
  ids <- vapply(ws_list(), `[[`, "", "id")
  expect_true("env~darby_test_df" %in% ids)
  expect_error(ws_set_labels("env~darby_test_df", list(x = "nope")), class = "darby_error")

  e <- ws_adopt("darby_test_df")
  expect_equal(e$ns, "lib")
  expect_equal(nrow(ws_data(e$id)), 3)
})

test_that("analyses create de-duplicated derived datasets with correct percentages", {
  local_darby()
  assign("darby_xt", tibble::tibble(a = c("x", "x", "y", "y", "y"), b = c("p", "q", "p", "p", "q")), envir = globalenv())
  on.exit(rm("darby_xt", envir = globalenv()), add = TRUE)
  r <- analysis_crosstab("env~darby_xt", "a", "b")
  d <- ws_data(r$dataset$id)
  expect_equal(sum(d$n), 5)
  expect_equal(sum(d$pct), 1)
  expect_equal(d$pct_row[d$a == "y" & d$b == "p"], 2 / 3)
  expect_equal(d$pct_col[d$a == "x" & d$b == "q"], 1 / 2)
  expect_equal(analysis_crosstab("env~darby_xt", "a", "b")$dataset$id, r$dataset$id)
  expect_equal(r$dataset$ns, "derived")

  dup <- analysis_dups("env~darby_xt", list("a", "b"))
  expect_false(dup$summary$unique)
  expect_equal(dup$summary$duplicated_keys, 1)

  cc <- analysis_count_counts("env~darby_xt", "a", "b")
  expect_equal(ws_data(cc$dataset$id)$n, 2)
})

test_that("transforms fix the working copy and log code", {
  local_darby()
  src <- tempfile(fileext = ".csv")
  readr::write_csv(tibble::tibble(inc = c(10, 20, 999999), s = c(" a", "b ", "c"), d = c("2024-01-01", "2024-02-01", NA)), src)
  e <- import_commit(list(source = src, options = list(col_types = list(d = "character"))))
  transform_var(e$id, "set_na", "inc", list(999999))
  transform_var(e$id, "trim", "s")
  transform_var(e$id, "as_date", "d")
  df <- ws_data(e$id)
  expect_equal(sum(is.na(df$inc)), 1)
  expect_equal(df$s, c("a", "b", "c"))
  expect_s3_class(df$d, "Date")
  expect_match(codelog_script(), "inc %in% 999999\\] <- NA")
})
