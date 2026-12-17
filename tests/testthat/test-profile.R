test_that("kinds are inferred sensibly", {
  expect_equal(col_kind(c(TRUE, FALSE)), "logical")
  expect_equal(col_kind(factor(c("a", "b"))), "categorical")
  expect_equal(col_kind(sample(1:5, 100, TRUE)), "discrete")
  expect_equal(col_kind(as.double(1:1000) + 0.5), "continuous")
  expect_equal(col_kind(1:1000), "id")
  expect_equal(col_kind(sprintf("id%04d", 1:500)), "id")
  expect_equal(col_kind(as.Date("2020-01-01") + 1:3), "date")
  expect_equal(col_kind(haven::labelled(c(1, 2), c(a = 1, b = 2))), "labelled")
})

test_that("profiling flags common data problems", {
  set.seed(1)
  income <- c(round(rlnorm(980, 10, 1)), rep(999999, 20))
  expect_true("sentinel" %in% flags_of(income))

  expect_true("numeric_as_text" %in% flags_of(as.character(round(runif(300) * 1000))))
  expect_true("date_as_text" %in% flags_of(as.character(as.Date("2020-01-01") + 0:200)))
  expect_true("constant" %in% flags_of(rep(3, 10)))
  expect_true("all_missing" %in% flags_of(rep(NA_real_, 10)))
  expect_true("whitespace" %in% flags_of(c("a", " a", "b")))
  expect_true("case_variants" %in% flags_of(c("Male", "male", "Female")))
  expect_true("near_unique" %in% flags_of(c(sprintf("k%04d", 1:500), "k0001")))
  expect_true("unique" %in% flags_of(sprintf("k%04d", 1:500)))

  spiky <- c(round(runif(5000, 0, 1000), 1), rep(500, 400))
  expect_true("clumps" %in% flags_of(spiky))
  expect_false("clumps" %in% flags_of(round(rnorm(5000), 2)))
})

test_that("dataset facts find keys, duplicates and sort order", {
  df <- tibble::tibble(id = 1:6, g = rep(c("a", "b"), each = 3), t = c(1, 2, 3, 1, 2, 3))
  vars <- lapply(names(df), function(n) profile_var(df[[n]], n, nrow(df)))
  f <- dataset_facts(df, vars)
  expect_equal(as.character(f$keys[[1]]), "id")
  expect_equal(f$dup_rows, 0)
  expect_equal(f$sorted_by[[1]]$col, "id")

  df2 <- df[c(1, 1, 2:6), c("g", "t")]
  vars2 <- lapply(names(df2), function(n) profile_var(df2[[n]], n, nrow(df2)))
  f2 <- dataset_facts(df2, vars2)
  expect_equal(f2$dup_rows, 1)
  expect_equal(vapply(f2$sorted_by, `[[`, "", "col"), c("g", "t"))
})

test_that("plot specs suit the variable", {
  expect_equal(plot_spec(rnorm(1000), "continuous")$type, "hist")
  expect_equal(plot_spec(sample(letters[1:4], 100, TRUE), "categorical")$type, "bars")
  expect_equal(plot_spec(as.Date("2020-01-01") + 0:400, "date")$type, "time")
  sp <- plot_spec(c(rexp(5000), 1e4), "continuous", size = "detail")
  expect_false(is.null(sp$trim))
  expect_false(is.null(sp$ecdf))
})

test_that("time plots aggregate row counts, not distinct values", {
  x <- as.Date("2024-01-01") + c(rep(0, 5), rep(1, 3), 40)
  spec <- plot_time(x, "detail")
  expect_equal(sum(vapply(spec$bins, function(b) b$n, numeric(1))), length(x))
  expect_equal(spec$bins[[1]]$n, 5)
})
