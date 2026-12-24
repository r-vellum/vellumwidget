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
