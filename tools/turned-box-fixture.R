# Write tools/js/tests/fixtures/turned-box.json: the widget payload of a scene
# with a turned box and a rotated label, as the R encoder ships it. The JS
# picking test hovers it, so it exercises what R really sends rather than a
# hand-built polygon. Run from the package root after changing the encoder:
#
#   Rscript tools/turned-box-fixture.R
pkgload::load_all(".", quiet = TRUE)
scene <- vellum::vl_scene(3, 2, dpi = 100) |>
  vellum::draw(vellum::roundrect_grob(
    x = 0.3,
    y = 0.5,
    width = vellum::vl_unit(100, "pt"),
    height = vellum::vl_unit(20, "pt"),
    rot = 45,
    key = "tb",
    gp = vellum::vl_gpar(fill = "grey80")
  )) |>
  vellum::draw(vellum::text_grob(
    "a rotated label",
    x = 0.75,
    y = 0.5,
    rot = 45,
    key = "tl",
    gp = vellum::vl_gpar(fontsize = 14)
  ))
x <- as_widget(scene)$x
# serialised with the options htmlwidgets uses for a widget's payload
json <- jsonlite::toJSON(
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
writeLines(
  json,
  file.path("tools", "js", "tests", "fixtures", "turned-box.json")
)
