# Shared fixtures for the R tests.

# `%||%` is in base R only from 4.4; the package supports R >= 4.2.
`%||%` <- function(a, b) if (is.null(a)) b else a

# A one-point scene with a keyed mark ("a"): enough for as_widget() to build
# an interactive widget whose options a test reads back.
one_point_scene <- function() {
  vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
}
