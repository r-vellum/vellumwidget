test_that("the vendored vellum validators match the md5 in their header", {
  path <- test_path("..", "..", "R", "standalone-vellum-checks.R")
  # R CMD check runs the tests against the installed package, without R/.
  skip_if_not(file.exists(path))
  lines <- readLines(path)
  ends <- which(lines == "# ---")
  expect_length(ends, 2L)
  recorded <- sub("^# md5: ", "", grep("^# md5: ", lines, value = TRUE))
  expect_length(recorded, 1L)

  # The hash covers the lines after the header's comment block.
  body_start <- ends[[2]] + 1L
  while (grepl("^#", lines[[body_start]])) {
    body_start <- body_start + 1L
  }
  tmp <- withr::local_tempfile()
  writeLines(lines[body_start:length(lines)], tmp)
  expect_identical(unname(tools::md5sum(tmp)), recorded)
})
