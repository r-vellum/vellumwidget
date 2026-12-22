# Exercise the built JS runtime in a headless DOM (jsdom). Skipped unless Node
# and the dev dependencies are present (they are not needed to use the package,
# only to develop/verify the bundle). The suites are tools/js/tests/*.test.js,
# one per runtime module; tools/js/tests/run.js runs them all.
test_that("the vellumwidget JS runtime passes its headless suites", {
  node <- Sys.which("node")
  skip_if(node == "", "Node.js not available")
  script <- testthat::test_path("..", "..", "tools", "js", "tests", "run.js")
  skip_if_not(file.exists(script), "JS test runner not found")
  # jsdom lives under node_modules in the JS project (dev-only).
  js_root <- normalizePath(file.path(dirname(script), ".."))
  skip_if_not(
    dir.exists(file.path(js_root, "node_modules", "jsdom")),
    "jsdom not installed"
  )
  status <- system2(
    node,
    shQuote(normalizePath(script)),
    stdout = TRUE,
    stderr = TRUE
  )
  ok <- any(grepl("^ALL PASS$", status))
  if (!ok) {
    cat(status, sep = "\n")
  }
  expect_true(ok)
})

test_that("the turned-box fixture is the payload the R encoder ships", {
  tools <- testthat::test_path("..", "..", "tools")
  script <- file.path(tools, "turned-box-fixture.R")
  fixture <- file.path(tools, "js", "tests", "fixtures", "turned-box.json")
  skip_if_not(file.exists(script) && file.exists(fixture), "fixture not found")
  env <- new.env()
  sys.source(script, envir = env)
  fresh <- jsonlite::parse_json(env$turned_box_json())
  committed <- jsonlite::parse_json(paste(readLines(fixture), collapse = "\n"))
  # The label's outline and the font the SVG names follow the fonts the
  # machine has. Where the label is set in another font than the fixture's,
  # those are left out and the rest is compared.
  font <- function(x) regmatches(x$svg, regexpr('font-family="[^"]*"', x$svg))
  if (!identical(font(fresh), font(committed))) {
    drop_label <- function(x) {
      x$svg <- sub(' font-family="[^"]*"', "", x$svg)
      tl <- which(unlist(x$elements$key) == "tl")
      x$elements[c("x0", "y0", "x1", "y1")] <- lapply(
        x$elements[c("x0", "y0", "x1", "y1")],
        function(v) v[-tl]
      )
      n <- unlist(x$geometry$n)
      keep <- rep(unlist(x$geometry$key) != "tl", n)
      x$geometry$x <- x$geometry$x[keep]
      x$geometry$y <- x$geometry$y[keep]
      x
    }
    fresh <- drop_label(fresh)
    committed <- drop_label(committed)
  }
  expect_identical(fresh, committed)
})
