# Shared fixtures for the R tests.

# `%||%` is in base R only from 4.4; the package supports R >= 4.2.
`%||%` <- function(a, b) if (is.null(a)) b else a

# A one-point scene with a keyed mark ("a"): enough for as_widget() to build
# an interactive widget whose options a test reads back.
one_point_scene <- function() {
  vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
}

# Two keyed points, "a" and "b", in a 200 x 200 px scene, default styling.
two_point_scene <- function() {
  vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      c(0.25, 0.75),
      0.5,
      key = c("a", "b")
    ))
}

# One keyed point ("a") in a 200 x 200 px scene, default styling.
bare_point_scene <- function() {
  vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(0.5, 0.5, key = "a"))
}

# Does the installed vellumplot key size legends (`legend_for = "size:<v>"`)?
# Older vellumplot keys only colour, fill and shape legends.
vellumplot_keys_size_legends <- function() {
  if (!requireNamespace("vellumplot", quietly = TRUE)) {
    return(FALSE)
  }
  d <- data.frame(x = 1:2, y = 1:2, g = c("a", "b"), id = 1:2)
  scene <- suppressWarnings(vellum::as_vellum_scene(
    vellumplot::vplot(d) |>
      vellumplot::mark_point(x = x, y = y, size = g, data_id = id)
  ))
  meta <- vellum::vl_scene_model(scene)$elements$meta
  any(vapply(
    meta,
    function(m) identical(substr(m[["legend_for"]] %||% "", 1, 5), "size:"),
    logical(1)
  ))
}

# vellumplot::animate(), muffling its note that marks without a data_id pair
# by row order: mtcars by cyl draws a different number of points per state,
# and these tests are about the widget, not the pairing.
quiet_animate <- function(...) {
  suppressMessages(
    vellumplot::animate(...),
    classes = "vellumplot_anim_row_order"
  )
}
