# The grouped option helpers and the soft-deprecated flat arguments.

test_that("option helpers return classed objects with the defaults", {
  t <- tooltip_options()
  expect_s3_class(t, "vellumwidget_tooltip_options")
  expect_identical(t$delay, 0)
  expect_true(t$follow)
  expect_false(t$sticky)
  expect_null(t$style)
  e <- export_options()
  expect_identical(e$filename, "plot")
  expect_identical(e$scale, 1)
  expect_identical(navigator_options()$height, 56)
  r <- render_options()
  expect_identical(r$mode, "auto")
  expect_identical(r$raster_threshold, 20000)
  expect_identical(r$text, "native")
  expect_identical(r$precision, "compact")
  expect_identical(render_options(precision = "f32")$precision, "f32")
  expect_error(render_options(precision = "u16"), "precision")
  expect_identical(r$max_zoom, 100)
  expect_identical(render_options(max_zoom = 1000)$max_zoom, 1000)
  expect_identical(render_options(max_zoom = 1)$max_zoom, 1)
  expect_error(render_options(max_zoom = 0.5), "at least 1")
  expect_error(render_options(max_zoom = 20000), "at most 10000")
  expect_error(render_options(max_zoom = Inf), "finite")
  expect_error(render_options(max_zoom = NA), "max_zoom")
  expect_null(r$id_prefix)
  expect_identical(render_options(id_prefix = "fig-1")$id_prefix, "fig-1")
  expect_error(render_options(id_prefix = "1fig"), "must start with a letter")
  expect_error(render_options(id_prefix = "a b"), "id_prefix")
  expect_error(render_options(id_prefix = c("a", "b")), "single string")
})

test_that("option helpers print", {
  expect_output(print(tooltip_options(delay = 5)), "<tooltip_options>")
  expect_output(print(render_options()), "mode: auto")
  expect_output(
    print(tooltip_options(style = list(background = "red"))),
    "background = red"
  )
})

test_that("the option arguments only take their helper's object", {
  s <- one_point_scene()
  expect_error(
    as_widget(s, tooltip = list(delay = 1)),
    "must be built with `tooltip_options\\(\\)`"
  )
  expect_error(as_widget(s, export = "x"), "export_options")
  expect_error(as_widget(s, render = tooltip_options()), "render_options")
  expect_error(as_widget(s, navigator = 80), "navigator_options")
  # NULL is the defaults
  w <- as_widget(s, tooltip = NULL, export = NULL, render = NULL)
  expect_identical(w$x$options$tooltipDelay, 0)
  expect_identical(w$x$options$export$filename, "plot")
})

test_that("navigator takes TRUE/FALSE or navigator_options()", {
  s <- one_point_scene()
  o <- as_widget(s)$x$options
  expect_false(o$navigator)
  expect_null(o$navigatorHeight)
  o <- as_widget(s, navigator = TRUE)$x$options
  expect_true(o$navigator)
  expect_identical(o$navigatorHeight, 56)
  o <- as_widget(s, navigator = navigator_options(height = 90))$x$options
  expect_true(o$navigator)
  expect_identical(o$navigatorHeight, 90)
})

test_that("old flat arguments still work, with a deprecation warning", {
  s <- one_point_scene()
  withr::local_options(lifecycle_verbosity = "warning")
  # one lifecycle warning per old argument
  expect_warning(
    expect_warning(
      w <- as_widget(s, tooltip_delay = 250, tooltip_follow = FALSE),
      "tooltip_delay",
      class = "lifecycle_warning_deprecated"
    ),
    "tooltip_follow",
    class = "lifecycle_warning_deprecated"
  )
  expect_identical(w$x$options$tooltipDelay, 250)
  expect_false(w$x$options$tooltipFollow)

  expect_warning(
    expect_warning(
      w <- as_widget(
        s,
        tooltip_sticky = TRUE,
        tooltip_style = list(color = "red")
      ),
      "tooltip_options\\(sticky = \\)"
    ),
    "tooltip_options\\(style = \\)"
  )
  expect_true(w$x$options$tooltipSticky)
  expect_identical(w$x$options$style$tipFg, "#ff0000")

  expect_warning(
    expect_warning(
      w <- as_widget(s, export_filename = "f", export_scale = 3),
      "export = export_options\\(scale = \\)"
    ),
    "export = export_options\\(filename = \\)"
  )
  expect_identical(w$x$options$export, list(filename = "f", scale = 3))

  expect_warning(
    expect_warning(
      w <- as_widget(s, mode = "raster", raster_threshold = 5),
      "render_options\\(mode = \\)"
    ),
    "render_options\\(raster_threshold = \\)"
  )
  expect_true(w$x$options$raster)

  # navigator = TRUE combines with the old navigator_height, as it always did
  expect_warning(
    w <- as_widget(s, navigator = TRUE, navigator_height = 80),
    "navigator_options"
  )
  expect_true(w$x$options$navigator)
  expect_identical(w$x$options$navigatorHeight, 80)
  # ... and navigator = FALSE still ignores it
  expect_warning(w <- as_widget(s, navigator_height = 80))
  expect_false(w$x$options$navigator)

  # the old `text` reaches the SVG
  expect_warning(
    w <- as_widget(s, text = "outline"),
    class = "lifecycle_warning_deprecated"
  )
  expect_identical(
    w$x$svg,
    as_widget(s, render = render_options(text = "outline"))$x$svg
  )
  # NULL meant "the default" for the old arguments
  expect_warning(
    expect_warning(
      w <- as_widget(s, tooltip_delay = NULL, export_scale = NULL),
      "tooltip_delay"
    ),
    "export_scale"
  )
  expect_identical(w$x$options$tooltipDelay, 0)
  expect_identical(w$x$options$export$scale, 1)
})

test_that("the deprecation warning follows lifecycle's frequency and verbosity", {
  s <- one_point_scene()
  # by default lifecycle warns about an argument once, then stays quiet
  withr::local_options(lifecycle_verbosity = "default")
  suppressWarnings(as_widget(s, tooltip_delay = 1))
  expect_no_warning(as_widget(s, tooltip_delay = 1))
  withr::local_options(lifecycle_verbosity = "quiet")
  expect_no_warning(as_widget(s, tooltip_follow = FALSE))
  withr::local_options(lifecycle_verbosity = "warning")
  expect_warning(as_widget(s, tooltip_delay = 1), "tooltip_delay")
  withr::local_options(lifecycle_verbosity = "error")
  expect_error(
    as_widget(s, tooltip_delay = 1),
    class = "defunctError"
  )
})

test_that("an option object and its own old flat arguments do not mix", {
  s <- one_point_scene()
  withr::local_options(lifecycle_verbosity = "quiet")
  expect_error(
    as_widget(s, tooltip = tooltip_options(), tooltip_delay = 5),
    "not both"
  )
  expect_error(
    as_widget(s, navigator = navigator_options(), navigator_height = 5),
    "not both"
  )
  # other groups are independent
  w <- as_widget(s, tooltip = tooltip_options(delay = 5), export_scale = 2)
  expect_identical(w$x$options$tooltipDelay, 5)
  expect_identical(w$x$options$export$scale, 2)
})

test_that("unknown or unnamed extra arguments are errors", {
  s <- one_point_scene()
  expect_error(as_widget(s, tooltip_dely = 5), "no argument `tooltip_dely`")
  expect_error(
    as_widget(
      s,
      NULL,
      NULL,
      TRUE,
      FALSE,
      "closest",
      FALSE,
      "select",
      TRUE,
      NULL,
      NULL,
      NULL,
      NULL,
      NULL,
      "multiple",
      NULL,
      NULL,
      3
    ),
    "must be named"
  )
})
