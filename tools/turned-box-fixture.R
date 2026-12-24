# Write tools/js/tests/fixtures/turned-box.json: the widget payload of a scene
# with a turned box and a rotated label, as the R encoder ships it. The JS
# picking test hovers it, so it exercises what R really sends rather than a
# hand-built polygon. Run from the package root after changing the encoder:
#
#   Rscript tools/turned-box-fixture.R
#
# tests/testthat/test-js-runtime.R sources this file and compares
# `turned_box_json()` with the committed fixture, so the two cannot drift.

# The fixture's JSON, serialised with the options htmlwidgets uses for a
# widget's payload.
turned_box_json <- function() {
  scene <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_roundrect_grob(
      x = 0.3,
      y = 0.5,
      width = vellum::vl_unit(100, "pt"),
      height = vellum::vl_unit(20, "pt"),
      rot = 45,
      key = "tb",
      gp = vellum::vl_gpar(fill = "grey80")
    )) |>
    vellum::vl_draw(vellum::vl_text_grob(
      "a rotated label",
      x = 0.75,
      y = 0.5,
      rot = 45,
      key = "tl",
      gp = vellum::vl_gpar(fontsize = 14)
    ))
  x <- vellumwidget::as_widget(scene)$x
  jsonlite::toJSON(
    x,
    dataframe = "columns",
    null = "null",
    na = "null",
    auto_unbox = TRUE,
    digits = NA,
    use_signif = TRUE,
    force = TRUE,
    POSIXt = "ISO8601",
    UTC = TRUE,
    rownames = FALSE,
    keep_vec_names = TRUE,
    json_verbatim = TRUE
  )
}

if (sys.nframe() == 0L) {
  pkgload::load_all(".", quiet = TRUE)
  writeLines(
    turned_box_json(),
    file.path("tools", "js", "tests", "fixtures", "turned-box.json")
  )
}
