# The JS bundle inlines its npm runtime dependencies, whose licences require
# their copyright notices to ship with it.
test_that("every bundled npm package is credited in inst/COPYRIGHTS", {
  skip_if_not_installed("jsonlite")
  lock <- testthat::test_path("..", "..", "tools", "js", "package-lock.json")
  skip_if_not(file.exists(lock), "package-lock.json not found (built package)")
  pkgs <- jsonlite::read_json(lock)$packages
  bundled <- names(pkgs)[vapply(
    pkgs,
    function(p) !isTRUE(p$dev),
    logical(1)
  )]
  bundled <- sub("^node_modules/", "", setdiff(bundled, ""))
  expect_gt(length(bundled), 0L)
  notices <- readLines(
    system.file("COPYRIGHTS", package = "vellumwidget"),
    warn = FALSE
  )
  for (p in bundled) {
    v <- pkgs[[paste0("node_modules/", p)]]$version
    expect_true(
      any(startsWith(notices, paste(p, v))),
      label = paste(p, v, "in inst/COPYRIGHTS")
    )
  }
})
