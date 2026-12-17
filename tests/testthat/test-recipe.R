test_that("recipes compile to code that reproduces the evaluated result", {
  df <- tibble::tibble(
    g = c("a", "b", "a", "c", "b", "a"),
    x = c(5, 3, NA, 10, 1, 7),
    d = as.Date("2024-01-01") + 0:5
  )
  recipe <- list(
    filters = list(
      list(col = "x", op = "gt", value = 2),
      list(col = "d", op = "ge", value = "2024-01-02"),
      list(col = "g", op = "in", value = list("a", "c"))
    ),
    sort = list(list(col = "x", desc = TRUE)),
    columns = list("x", "g")
  )
  comp <- compile_recipe(df, recipe)
  res <- eval_steps(df, comp$steps, comp$seed)
  expect_equal(res$x, c(10, 7))

  code <- pipeline_text("df", c(comp$steps, list(comp$select)), comp$seed)
  expect_match(code, "filter\\(x > 2, d >= as.Date\\(\"2024-01-02\"\\)")
  env <- new.env(parent = asNamespace("dplyr"))
  env$df <- df
  replayed <- eval(parse(text = code), env)
  expect_equal(replayed, res[c("x", "g")])
})

test_that("sampling is reproducible and leaves the user's RNG alone", {
  df <- tibble::tibble(id = rep(1:50, each = 3), t = seq_len(150))
  set.seed(99)
  before <- .Random.seed
  recipe <- list(sample = list(type = "groups", col = "id", k = 4, seed = 7),
                 sort = list(list(col = "id"), list(col = "t")))
  comp <- compile_recipe(df, recipe)
  a <- eval_steps(df, comp$steps, comp$seed)
  b <- eval_steps(df, comp$steps, comp$seed)
  expect_identical(a, b)
  expect_equal(length(unique(a$id)), 4)
  expect_identical(.Random.seed, before)
  expect_match(pipeline_text("df", comp$steps, comp$seed), "^set.seed\\(7\\)")
})

test_that("search, NA filters and bad input behave", {
  df <- tibble::tibble(name = c("Alpha", "beta", NA), n = c(1, NA, 3))
  run <- function(r) {
    comp <- compile_recipe(df, r)
    eval_steps(df, comp$steps)
  }
  expect_equal(nrow(run(list(search = "ALP"))), 1)
  expect_equal(nrow(run(list(filters = list(list(col = "n", op = "is_na"))))), 1)
  expect_equal(nrow(run(list(filters = list(list(col = "name", op = "contains", value = "("))))), 0)
  expect_error(compile_recipe(df, list(filters = list(list(col = "zz", op = "eq", value = 1)))), class = "darby_error")
  expect_error(compile_recipe(df, list(filters = list(list(col = "n", op = "eq", value = "abc")))), class = "darby_error")
})
