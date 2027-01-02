# as_widget() argument validation: every argument is checked up front and
# a bad value fails with a cli error naming the argument, instead of crashing
# deep inside the build or shipping NA / arrays to the runtime. Grouped
# settings are validated by their option helpers.

test_that("raster_threshold = NA is a clear error, not an if() crash", {
  s <- one_point_scene()
  expect_error(render_options(raster_threshold = NA), "`raster_threshold`")
  expect_error(render_options(raster_threshold = -1), ">= 0")
  expect_error(
    render_options(raster_threshold = c(1, 2)),
    "must be a single number"
  )
  # the deprecated flat argument is validated the same way
  withr::local_options(lifecycle_verbosity = "quiet")
  expect_error(as_widget(s, raster_threshold = NA), "`raster_threshold`")
})

test_that("tooltip delay must be a non-negative number", {
  s <- one_point_scene()
  expect_error(tooltip_options(delay = "abc"), "`delay`")
  expect_error(tooltip_options(delay = -5), "`delay`")
  expect_error(tooltip_options(delay = NA_real_), "`delay`")
  w <- as_widget(s, tooltip = tooltip_options(delay = 250L))
  expect_identical(w$x$options$tooltipDelay, 250)
  expect_identical(tooltip_options(delay = NULL)$delay, 0)
  withr::local_options(lifecycle_verbosity = "quiet")
  expect_error(as_widget(s, tooltip_delay = "abc"), "`delay`")
})

test_that("group must be a single string", {
  s <- one_point_scene()
  expect_error(as_widget(s, group = 1:3), "`group`")
  expect_error(as_widget(s, group = c("a", "b")), "`group`")
  expect_error(as_widget(s, group = ""), "`group`")
  expect_identical(as_widget(s, group = "g")$x$options$group, "g")
})

test_that("logical flags must be TRUE or FALSE", {
  s <- one_point_scene()
  for (arg in c("toolbar", "navigator", "crosshair", "a11y")) {
    args <- list(s, NA)
    names(args) <- c("", arg)
    expect_error(do.call(as_widget, args), paste0("`", arg, "`"))
  }
  expect_error(as_widget(s, toolbar = "yes"), "`toolbar`")
  expect_error(tooltip_options(follow = NA), "`follow`")
  expect_error(tooltip_options(sticky = "yes"), "`sticky`")
})

test_that("choice arguments report the allowed values and the argument", {
  s <- one_point_scene()
  expect_error(as_widget(s, hover_mode = "diagonal"), "`hover_mode`")
  expect_error(as_widget(s, legend_click = "vanish"), "`legend_click`")
  expect_error(as_widget(s, select_mode = "nope"), "multiple")
  expect_error(render_options(mode = c("svg", "raster")), "`mode`")
  expect_error(render_options(text = 1), "`text`")
  # a value that is not a single string is named by its type
  expect_error(render_options(mode = NULL), "not NULL", class = "rlang_error")
  expect_error(
    render_options(mode = list("a")),
    "not a list",
    class = "rlang_error"
  )
  expect_error(
    render_options(mode = mean),
    "not a function",
    class = "rlang_error"
  )
})

test_that("numeric options are checked", {
  expect_error(navigator_options(height = 0), "`height`")
  expect_error(navigator_options(height = "tall"), "`height`")
  expect_error(export_options(scale = 0), "`scale`")
  expect_error(export_options(scale = NA), "`scale`")
})

test_that("string options are checked", {
  s <- one_point_scene()
  expect_error(as_widget(s, alt = 1), "`alt`")
  expect_error(as_widget(s, alt = NA_character_), "`alt`")
  expect_error(export_options(filename = ""), "`filename`")
  expect_error(export_options(filename = c("a", "b")), "`filename`")
  expect_error(as_widget(s, elementId = 3), "`elementId`")
})

test_that("width and height take pixels or a CSS size string", {
  s <- one_point_scene()
  expect_error(as_widget(s, width = -1), "`width`")
  expect_error(as_widget(s, height = TRUE), "`height`")
  expect_error(as_widget(s, width = c(100, 200)), "`width`")
  expect_identical(as_widget(s, width = "100%")$width, "100%")
  expect_identical(as_widget(s, height = 300)$height, 300)
})

test_that("tooltip_options(style) must be a named list of known fields", {
  s <- one_point_scene()
  expect_error(tooltip_options(style = "red"), "named list")
  expect_error(tooltip_options(style = list("red")), "named list")
  expect_error(tooltip_options(style = list(bg = "red")), "unknown field")
  expect_error(
    tooltip_options(style = list(background = c("red", "blue"))),
    "background"
  )
  w <- as_widget(
    s,
    tooltip = tooltip_options(style = list(background = "red", fontsize = 14))
  )
  expect_identical(w$x$options$style$tipBg, "#ff0000")
  expect_identical(w$x$options$style$tipFontSize, "14px")
})

test_that("tooltip_options(style) takes a bare-number size as pixels", {
  s <- one_point_scene()
  st <- function(...) {
    as_widget(s, tooltip = tooltip_options(style = list(...)))$x$options$style
  }
  o <- st(fontsize = 12, max_width = 200)
  expect_identical(o$tipFontSize, "12px")
  expect_identical(o$tipMaxWidth, "200px")
  expect_identical(st(fontsize = "12.5")$tipFontSize, "12.5px")
  expect_identical(
    st(fontsize = "0.9em", max_width = "40%")$tipFontSize,
    "0.9em"
  )
  expect_identical(st(max_width = "40%")$tipMaxWidth, "40%")
})

test_that("tooltip_options(style) passes CSS colour strings through", {
  s <- one_point_scene()
  st <- function(...) {
    as_widget(s, tooltip = tooltip_options(style = list(...)))$x$options$style
  }
  expect_identical(st(background = "rgba(0,0,0,0.5)")$tipBg, "rgba(0,0,0,0.5)")
  expect_identical(st(color = "hsl(210 50% 40%)")$tipFg, "hsl(210 50% 40%)")
  expect_identical(st(background = "grey35")$tipBg, "#595959")
  expect_identical(st(background = "#1d3557")$tipBg, "#1d3557")
  expect_error(
    tooltip_options(style = list(background = "notacolour")),
    "`style\\$background`\\s+must\\s+be\\s+an\\s+R\\s+or\\s+CSS\\s+colour"
  )
  expect_error(
    tooltip_options(style = list(color = "rgb 0 0 0")),
    "`style\\$color`"
  )
  expect_identical(
    st(background = "color-mix(in srgb, red 40%, white)")$tipBg,
    "color-mix(in srgb, red 40%, white)"
  )
})

test_that("tooltip_options(style) refuses colours that smuggle in CSS", {
  s <- one_point_scene()
  bad <- c(
    "rgba(0,0,0,0.5) url(https://x/c.png)",
    "rgb(0 0 0) , url(https://x/c.png)",
    "var(--a, url(https://x/c.png))",
    "color-mix(in srgb, red, image-set('https://x/c.png'))",
    "red; background-image: url(https://x/c.png)",
    "red}body{background:red",
    "rgb(0,0,0\\29 url(x)",
    "light-dark(red, \"blue\")",
    "hsl(0 0% 0% / 1) cross-fade(red, blue)"
  )
  for (b in bad) {
    expect_error(
      tooltip_options(style = list(background = b)),
      "`style\\$background`\\s+must\\s+be\\s+an\\s+R\\s+or\\s+CSS\\s+colour",
      info = b
    )
  }
  # a hand-built options object is checked when the payload is built
  opts <- tooltip_options()
  opts$style <- list(color = "rgba(0,0,0,0.5) url(https://x/c.png)")
  expect_error(
    as_widget(s, tooltip = opts),
    "`tooltip\\$style\\$color`\\s+must\\s+be\\s+an\\s+R\\s+or\\s+CSS\\s+colour"
  )
})

test_that("errors are attributed to as_widget()", {
  s <- one_point_scene()
  err <- tryCatch(as_widget(s, group = 1:3), error = identity)
  expect_identical(as.character(conditionCall(err)[[1]]), "as_widget")
})
