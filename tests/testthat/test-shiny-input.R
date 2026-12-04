# VW-85: the widget's Shiny inputs arrive with their arrays as vectors.

# A payload as Shiny decodes it (simplifyVector = FALSE), through the handler.
decode <- function(json) {
  .simplify_input(jsonlite::fromJSON(json, simplifyVector = FALSE))
}

test_that("a brush payload's arrays arrive as vectors (VW-85)", {
  skip_if_not_installed("jsonlite")
  v <- decode(paste0(
    '{"keys":["a","b"],"x0":1,"y0":2,"x1":3,"y1":4,"selection":"br",',
    '"panel":"panel-1-1","x0d":0.5,',
    '"interval":{"x":[2.5,3.5],"y":["lo","hi"]},',
    '"intervals":[{"panel":"panel-1-1","x":[2.5,3.5]},',
    '{"panel":"panel-1-2","x":[10,20]}],',
    '"panels":[{"panel":"panel-1-1","x0d":0.5,"x1d":1}]}'
  ))
  expect_identical(v$keys, c("a", "b"))
  expect_identical(v$x0, 1L)
  expect_identical(v$interval$x, c(2.5, 3.5))
  expect_identical(v$interval$y, c("lo", "hi"))
  # arrays of objects stay lists of named lists
  expect_length(v$intervals, 2L)
  expect_identical(v$intervals[[2]]$x, c(10L, 20L))
  expect_identical(v$intervals[[1]]$panel, "panel-1-1")
  expect_identical(v$panels[[1]]$x1d, 1L)
})

test_that("one-key, empty and null values keep their meaning (VW-85)", {
  skip_if_not_installed("jsonlite")
  expect_identical(decode('{"keys":["a"]}')$keys, "a")
  expect_identical(decode('{"keys":[]}')$keys, character(0))
  # a click on empty space: key and element NULL, both present
  v <- decode('{"key":null,"element":null}')
  expect_named(v, c("key", "element"))
  expect_null(v$key)
  # `_selected` is a top-level array; nothing selected is character(0)
  expect_identical(decode('["p1","p2"]'), c("p1", "p2"))
  expect_identical(decode("[]"), character(0))
  expect_null(.simplify_input(NULL))
  expect_identical(decode('"p1"'), "p1")
  # a zoom report: a panel scrolled out of view stays NULL
  z <- decode('{"zoomed":true,"panels":{"p1":{"x":[1,2],"y":[3,4]},"p2":null}}')
  expect_identical(z$panels$p1$x, c(1L, 2L))
  expect_true("p2" %in% names(z$panels))
  expect_null(z$panels$p2)
  # a null inside an array of scalars becomes NA
  expect_identical(decode("[1,null,3]"), c(1L, NA, 3L))
})

test_that("the input handler is registered with shiny (VW-85)", {
  skip_if_not_installed("shiny")
  loadNamespace("shiny")
  # registered when shiny loads, or at once when it is already loaded
  .register_input_handler()
  handlers <- utils::getFromNamespace("inputHandlers", "shiny")
  expect_true(handlers$containsKey("vellumwidget.input"))
  h <- handlers$get("vellumwidget.input")
  v <- h(
    list(keys = list("a", "b"), interval = list(x = list(1, 2))),
    NULL,
    "plot_brush"
  )
  expect_identical(v$keys, c("a", "b"))
  expect_identical(v$interval$x, c(1, 2))
})

test_that("the runtime sends every input with the handler's type (VW-85)", {
  js <- readLines(
    system.file("htmlwidgets", "vellumwidget.js", package = "vellumwidget"),
    warn = FALSE
  )
  expect_true(any(grepl(":vellumwidget.input", js, fixed = TRUE)))
})
