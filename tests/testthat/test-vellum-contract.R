# Cross-layer contract: vellumwidget reads vellum's `vl_scene_model()` element table (via
# `vellumwidget_elements()`) and the SVG `data-key` attributes. These tests assert the
# columns and meta keys vellumwidget depends on, so a schema change in vellum (caught by
# the nightly run against vellum's `main`) fails loudly here. The contract is
# specified in vellum's `vignette("scene-contract")`.

vellumwidget_elements <- getFromNamespace(
  ".vellumwidget_elements",
  "vellumwidget"
)

keyed_scene <- function() {
  vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      x = c(0.25, 0.75),
      y = c(0.5, 0.5),
      size = vellum::vl_unit(6, "mm"),
      gp = vellum::vl_gpar(fill = "steelblue", col = NA),
      key = c("a", "b"),
      meta = list(
        list(tooltip = "Alpha", hover_group = "g1"),
        list(tooltip = "Beta", hover_group = "g1")
      )
    ))
}

test_that("vl_scene_model() exposes the element columns vellumwidget reads", {
  m <- vellum::vl_scene_model(keyed_scene())
  el <- m$elements
  expect_true(all(c("key", "x0", "y0", "x1", "y1") %in% names(el)))
  expect_type(el$meta, "list")
  # the columnar meta vellumwidget asks for
  cm <- vellum::vl_scene_model(keyed_scene(), meta = "columns")$elements$meta
  expect_s3_class(cm, "data.frame")
  expect_identical(cm$tooltip, c("Alpha", "Beta"))
  expect_type(el$key, "character")
  expect_true(is.numeric(el$x0) && is.numeric(el$y1))
})

test_that("vellumwidget_elements() turns the contract into a columnar interaction table", {
  m <- vellum::vl_scene_model(keyed_scene(), meta = "columns")
  els <- vellumwidget_elements(m)

  # columnar: a named list of equal-length vectors, one entry per keyed element
  expect_length(els$key, 2L)
  expect_setequal(els$key, c("a", "b"))
  # bbox columns carried through
  expect_true(all(c("x0", "y0", "x1", "y1") %in% names(els)))
  expect_true(is.numeric(els$x0))
  # reserved meta keys read via exact `[[` (no partial-match), aligned to `key`
  ia <- match("a", els$key)
  expect_identical(els$tooltip[ia], "Alpha")
  expect_identical(els$hover_group[ia], "g1")
})

test_that("an unkeyed scene yields no interaction records (contract additivity)", {
  plain <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      c(0.25, 0.75),
      0.5,
      gp = vellum::vl_gpar(fill = "steelblue", col = NA)
    ))
  expect_length(
    vellumwidget_elements(vellum::vl_scene_model(plain, meta = "columns")),
    0L
  )
})
