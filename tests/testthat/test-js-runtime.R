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
