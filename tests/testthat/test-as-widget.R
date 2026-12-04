# as_widget(): compiles a vellumplot plot or a raw vellum scene into a vellumwidget
# htmlwidget whose payload carries the SVG (with data-keys) and the keyed
# element table the JS runtime consumes.

test_that("as_widget() on a vellumplot plot builds a vellumwidget htmlwidget with keyed payload", {
  skip_if_not_installed("vellumplot")
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg, model = rownames(mtcars))
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, tooltip = model, data_id = model) |>
    as_widget()

  expect_s3_class(w, "vellumwidget")
  expect_s3_class(w, "htmlwidget")
  expect_match(w$x$svg, 'data-key="Mazda RX4"', fixed = TRUE)
  # payload is columnar: one vector per field, aligned by index
  expect_length(w$x$elements$key, nrow(df))
  keys <- w$x$elements$key
  expect_setequal(keys, df$model)
  # tooltip carried per element
  i <- which(keys == "Mazda RX4")
  expect_equal(w$x$elements$tooltip[i], "Mazda RX4")
  # options round-trip (hover tooltip is interactive-by-default, not a flag)
  expect_equal(w$x$options$selectMode, "multiple")
})

test_that("as_widget() works on a raw vellum scene (no vellumplot)", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      c(0.3, 0.7),
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = c("x", "y")
    ))
  w <- as_widget(scene)
  expect_s3_class(w, "vellumwidget")
  expect_match(w$x$svg, 'data-key="x"', fixed = TRUE)
  expect_setequal(w$x$elements$key, c("x", "y"))
})

test_that("a plot with no interactivity yields a static widget (no keyed elements)", {
  skip_if_not_installed("vellumplot")
  w <- vellumplot::vplot(mtcars) |>
    vellumplot::mark_point(x = wt, y = mpg) |>
    as_widget()
  expect_s3_class(w, "vellumwidget")
  expect_no_match(w$x$svg, "data-key")
  expect_length(w$x$elements, 0L)
})

test_that("select_mode is validated and passed through", {
  scene <- vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  expect_equal(
    as_widget(scene, select_mode = "single")$x$options$selectMode,
    "single"
  )
  expect_error(as_widget(scene, select_mode = "nope"))
})

test_that("elements carry a device-px bbox for brush/nearest hit-testing", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      c(0.25, 0.75),
      0.5,
      size = vellum::vl_unit(4, "mm"),
      gp = vellum::vl_gpar(fill = "red"),
      key = c("a", "b")
    ))
  w <- as_widget(scene)
  el <- w$x$elements
  expect_true(all(c("x0", "y0", "x1", "y1") %in% names(el)))
  expect_true(is.numeric(el$x0) && el$x1[1] > el$x0[1] && el$y1[1] > el$y0[1])
  # bbox is in the SVG's viewBox (device-px) space: centre near 0.25*200 = 50
  cx <- (el$x0[1] + el$x1[1]) / 2
  expect_true(abs(cx - 50) < 5)
})

test_that("a widget sized from its scene follows the plot's height (VW-69)", {
  scene <- vellum::vl_scene(2, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  expect_true(as_widget(scene)$x$options$fitHeight)
  expect_true(as_widget(scene, width = 300)$x$options$fitHeight)
  expect_false(as_widget(scene, height = 300)$x$options$fitHeight)
  expect_false(as_widget(scene, height = "50vh")$x$options$fitHeight)
})

test_that("the toolbar toggle round-trips; interaction is on by default (no flags)", {
  scene <- vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  o <- as_widget(scene)$x$options
  expect_true(o$toolbar)
  expect_false(as_widget(scene, toolbar = FALSE)$x$options$toolbar)
  # hover/select/brush/lasso/zoom/axis-zoom are interactive-by-default: the runtime
  # supplies them, so they are no longer per-widget flags in the payload options.
  expect_null(o$brush)
  expect_null(o$axisZoom)
})

test_that("elements carry the mark kind (for constant-size glyphs under zoom)", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      c(0.25, 0.75),
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = c("a", "b")
    ))
  w <- as_widget(scene)
  # the mark kind rides along per element so the runtime can classify glyphs
  expect_true("mark" %in% names(w$x$elements))
  expect_true(all(w$x$elements$mark == "point"))
})

test_that("the payload carries per-panel scale descriptors from vellumplot", {
  skip_if_not_installed("vellumplot")
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg, model = rownames(mtcars))
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = model) |>
    as_widget()
  p <- w$x$panels
  expect_true(length(p) >= 1L)
  panel <- p[[1]]
  expect_equal(panel$name, "panel-1-1")
  # a true device-px rectangle
  expect_true(panel$px1 > panel$px0 && panel$py1 > panel$py0)
  # per-axis descriptor: continuous identity, data extent = wt/mpg range
  expect_equal(panel$x$type, "continuous")
  expect_equal(panel$x$transform, "identity")
  expect_equal(c(panel$x$data_lo, panel$x$data_hi), range(df$wt))
  expect_equal(c(panel$y$data_lo, panel$y$data_hi), range(df$mpg))
  # native domain is the 5%-expanded range (wider than the data)
  expect_true(panel$x$native_lo < min(df$wt) && panel$x$native_hi > max(df$wt))
})

test_that("panel axis descriptors carry the static breaks + labels (axis-zoom re-tick)", {
  skip_if_not_installed("vellumplot")
  d <- data.frame(
    g = c("a", "b", "c"),
    t = as.Date("2020-01-01") + c(0, 100, 300),
    y = c(1, 2, 3)
  )
  # discrete x: category positions 1..k and their level labels
  w <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = g, y = y) |>
    as_widget()
  ax <- w$x$panels[[1]]$x
  expect_equal(ax$type, "discrete")
  expect_equal(as.numeric(ax$breaks), 1:3)
  expect_equal(as.character(ax$labels), c("a", "b", "c"))
  # date x: epoch-day breaks with the formatted labels the static axis drew
  wd <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = t, y = y) |>
    vellumplot::scale_x_date(date_labels = "%b %Y") |>
    as_widget()
  axd <- wd$x$panels[[1]]$x
  expect_equal(axd$type, "date")
  expect_equal(length(axd$breaks), length(axd$labels))
  expect_equal(
    as.character(axd$labels),
    format(as.Date(as.numeric(axd$breaks)), "%b %Y")
  )
  # a single-category axis still serialises its breaks/labels as JSON arrays
  w1 <- vellumplot::vplot(d[1, ]) |>
    vellumplot::mark_point(x = g, y = y) |>
    as_widget()
  js <- htmlwidgets:::toJSON(w1$x$panels)
  expect_match(js, '"labels":\\["a"\\]')
  expect_match(js, '"breaks":\\[1\\]')
})

test_that("data-space inversion round-trips a mark's pixel position back to its data value", {
  skip_if_not_installed("vellumplot")
  # Replicate the runtime's px -> data inversion (srcts/index.ts) in R, and assert
  # that a mark's device-px centre inverts back to its known data value — across
  # continuous / log10 / date / reverse / coord_flip / facets. This is the
  # end-to-end guard the identity-only JS unit tests can't provide.
  invertible <- c("identity", "log10", "sqrt", "reverse")
  ntd <- function(tr, nv) switch(tr, log10 = 10^nv, sqrt = nv^2, nv)
  px_x <- function(p, px) {
    if (!p$x$transform %in% invertible) {
      NA
    } else {
      ntd(
        p$x$transform,
        p$x$native_lo +
          (px - p$px0) / (p$px1 - p$px0) * (p$x$native_hi - p$x$native_lo)
      )
    }
  }
  px_y <- function(p, py) {
    if (!p$y$transform %in% invertible) {
      NA
    } else {
      frac <- (py - p$py0) / (p$py1 - p$py0)
      ntd(p$y$transform, p$y$native_hi + frac * (p$y$native_lo - p$y$native_hi))
    }
  }
  panel_of <- function(w, nm) Filter(function(p) p$name == nm, w$x$panels)[[1]]
  ctr <- function(w, key) {
    e <- w$x$elements
    i <- which(e$key == key)
    c(x = (e$x0[i] + e$x1[i]) / 2, y = (e$y0[i] + e$y1[i]) / 2)
  }
  roundtrips <- function(w, key, ex, ey, nm = "panel-1-1") {
    p <- panel_of(w, nm)
    c0 <- ctr(w, key)
    isTRUE(all.equal(unname(px_x(p, c0[["x"]])), ex, tolerance = 1e-2)) &&
      isTRUE(all.equal(unname(px_y(p, c0[["y"]])), ey, tolerance = 1e-2))
  }
  d <- data.frame(a = c(1, 10, 100, 1000), b = c(2, 4, 6, 8), id = letters[1:4])

  # continuous
  wc <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = a, y = b, data_id = id) |>
    as_widget()
  expect_true(roundtrips(wc, "c", 100, 6))
  # log10 x
  wl <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = a, y = b, data_id = id) |>
    vellumplot::scale_x_continuous(trans = "log10") |>
    as_widget()
  expect_true(roundtrips(wl, "c", 100, 6))
  # reverse x
  wr <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = a, y = b, data_id = id) |>
    vellumplot::scale_x_continuous(trans = "reverse") |>
    as_widget()
  expect_true(roundtrips(wr, "c", 100, 6))
  # date x (epoch days)
  dd <- data.frame(
    t = as.Date("2020-01-01") + c(0, 100, 200, 300),
    y = c(5, 6, 7, 8),
    id = letters[1:4]
  )
  wd <- vellumplot::vplot(dd) |>
    vellumplot::mark_point(x = t, y = y, data_id = id) |>
    as_widget()
  expect_true(roundtrips(wd, "c", as.numeric(as.Date("2020-01-01") + 200), 7))
  # coord_flip: axes are the *visual* ones, so x recovers the (flipped) y aesthetic
  wf <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = a, y = b, data_id = id) |>
    vellumplot::coord_flip() |>
    as_widget()
  expect_true(roundtrips(wf, "c", 6, 100)) # horizontal shows b, vertical shows a
})

test_that("a custom (non-invertible) transform axis omits its data descriptor path", {
  skip_if_not_installed("vellumplot")
  skip_if_not_installed("scales")
  d <- data.frame(a = c(1, 2, 4, 8), b = 1:4, id = letters[1:4])
  w <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = a, y = b, data_id = id) |>
    vellumplot::scale_x_continuous(trans = scales::transform_log(2)) |>
    as_widget()
  # the panel is still emitted (finite rect), the x descriptor reports a name the
  # runtime declines ("log-2"); the widget guards this client-side (see JS tests).
  p <- w$x$panels[[1]]
  expect_false(p$x$transform %in% c("identity", "log10", "sqrt", "reverse"))
})

test_that("a continuous colour plot emits a colorbar descriptor + per-mark filter_value", {
  skip_if_not_installed("vellumplot")
  df <- data.frame(
    wt = mtcars$wt,
    mpg = mtcars$mpg,
    hp = mtcars$hp,
    m = rownames(mtcars)
  )
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, color = hp, data_id = m) |>
    as_widget()
  cb <- w$x$colorbar
  expect_false(is.null(cb))
  expect_equal(c(cb$lo, cb$hi), range(df$hp))
  expect_true(cb$orientation %in% c("v", "h"))
  expect_true(cb$x1 > cb$x0 && cb$y1 > cb$y0) # a real device-px rect
  # per-mark value carried for the runtime to range-test
  expect_true("filter_value" %in% names(w$x$elements))
  i <- which(w$x$elements$key == "Mazda RX4")
  expect_equal(w$x$elements$filter_value[i], df$hp[df$m == "Mazda RX4"])
})

test_that("a plot with no continuous colour scale emits no colorbar", {
  skip_if_not_installed("vellumplot")
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg, m = rownames(mtcars))
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = m) |>
    as_widget()
  expect_null(w$x$colorbar)
  expect_false("filter_value" %in% names(w$x$elements))
})

test_that("a raw vellum scene (no scales meta) yields no panels payload", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  expect_null(as_widget(scene)$x$panels)
})


test_that("tooltip behavior options round-trip", {
  scene <- vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  o <- as_widget(scene)$x$options
  expect_equal(o$tooltipDelay, 0) # defaults
  expect_true(o$tooltipFollow)
  expect_false(o$tooltipSticky)
  o2 <- as_widget(
    scene,
    tooltip = tooltip_options(delay = 250, follow = FALSE, sticky = TRUE)
  )$x$options
  expect_equal(o2$tooltipDelay, 250)
  expect_false(o2$tooltipFollow)
  expect_true(o2$tooltipSticky)
})

test_that("navigator options round-trip (default off)", {
  scene <- vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  expect_false(as_widget(scene)$x$options$navigator) # default FALSE
  o <- as_widget(scene, navigator = navigator_options(height = 80))$x$options
  expect_true(o$navigator)
  expect_equal(o$navigatorHeight, 80)
})

test_that("hover_mode and crosshair are validated and round-trip into the payload", {
  scene <- vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  o <- as_widget(scene)$x$options
  expect_equal(o$hoverMode, "closest") # default
  expect_false(o$crosshair)
  o2 <- as_widget(scene, hover_mode = "x", crosshair = TRUE)$x$options
  expect_equal(o2$hoverMode, "x")
  expect_true(o2$crosshair)
  expect_equal(as_widget(scene, hover_mode = "y")$x$options$hoverMode, "y")
  expect_error(as_widget(scene, hover_mode = "diagonal"))
})

test_that("legend_click is validated and round-trips into the payload", {
  scene <- vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  expect_equal(as_widget(scene)$x$options$legendClick, "select") # default
  expect_equal(
    as_widget(scene, legend_click = "hide")$x$options$legendClick,
    "hide"
  )
  expect_equal(
    as_widget(scene, legend_click = "mute")$x$options$legendClick,
    "mute"
  )
  expect_error(as_widget(scene, legend_click = "vanish"))
})

test_that("a11y is on by default and round-trips (with alt) into the payload", {
  scene <- vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  o <- as_widget(scene)$x$options
  expect_true(o$a11y)
  expect_null(o$alt) # defaults to the scene's own title/desc
  o2 <- as_widget(scene, a11y = FALSE, alt = "A single red point.")$x$options
  expect_false(o2$a11y)
  expect_equal(o2$alt, "A single red point.")
})

test_that("hover_group is carried into the element table", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      c(0.3, 0.7),
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = c("a", "b"),
      meta = list(list(hover_group = "g"), list(hover_group = "g"))
    ))
  w <- as_widget(scene)
  expect_equal(w$x$elements$hover_group, c("g", "g"))
})

test_that("tooltip_style normalises into the payload tip* CSS vars", {
  scene <- vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  s <- as_widget(
    scene,
    tooltip = tooltip_options(
      style = list(
        background = "steelblue",
        color = "white",
        fontsize = "14px",
        max_width = "260px"
      )
    )
  )$x$options$style
  expect_equal(s$tipBg, "#4682b4") # colour name -> hex
  expect_equal(s$tipFg, "#ffffff")
  expect_equal(s$tipFontSize, "14px")
  expect_equal(s$tipMaxWidth, "260px")
  # unset -> no tip* entries at all (built-in CSS defaults apply)
  s0 <- as_widget(scene)$x$options$style
  expect_null(s0$tipBg)
  expect_false("tipFontSize" %in% names(s0))
})

test_that("export_options() round-trips into the payload", {
  scene <- vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  ex <- as_widget(
    scene,
    export = export_options(filename = "myplot", scale = 2)
  )$x$options$export
  expect_equal(ex$filename, "myplot")
  expect_equal(ex$scale, 2)
  # defaults: "plot" @ 1x (the runtime's own fallbacks)
  ex0 <- as_widget(scene)$x$options$export
  expect_equal(ex0$filename, "plot")
  expect_equal(ex0$scale, 1)
})

test_that("per-element grammar colours flow into the payload, normalised (Option 2)", {
  skip_if_not_installed("vellumplot")
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg)
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = wt,
      y = mpg,
      data_id = seq_len(nrow(df)),
      hover_color = "red",
      selected_color = "grey20"
    ) |>
    as_widget()
  el <- w$x$elements
  expect_equal(el$hover_color[1], "#ff0000")
  expect_equal(el$selected_color[1], "#333333")
})

test_that("group option round-trips for own-bus linking (Phase 5)", {
  scene <- vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  w <- as_widget(scene, group = "mylink")
  expect_equal(w$x$options$group, "mylink")
  expect_null(w$x$options$crosstalk)
})

test_that("crosstalk = SharedData wires the group + loads crosstalk deps (Phase 5)", {
  skip_if_not_installed("crosstalk")
  skip_if_not_installed("vellumplot")
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg, id = rownames(mtcars))
  sd <- crosstalk::SharedData$new(df, key = ~id, group = "ctgrp")
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = id) |>
    as_widget(crosstalk = sd)
  expect_equal(w$x$options$crosstalk, "ctgrp")
  # the crosstalk client library is attached as a dependency
  deps <- w$dependencies
  expect_true(length(deps) > 0)
  expect_true(any(vapply(
    deps,
    function(d) grepl("crosstalk", d$name %||% ""),
    logical(1)
  )))
})

test_that("a composition ships the join crosstalk matches on (VW-74)", {
  skip_if_not_installed("crosstalk")
  skip_if_not_installed("vellumplot")
  df <- data.frame(x = 1:3, y = c(2, 1, 3), id = paste0("p", 1:3))
  sd <- crosstalk::SharedData$new(df, key = ~id, group = "ctcomp")
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id)
  w <- as_widget(vellumplot::hconcat(p, p), crosstalk = sd)
  el <- w$x$elements
  keyed <- !startsWith(el$key, "legend:")
  # every cell's mark keeps its crosstalk key as its join, whatever prefix
  # its own key carries
  expect_setequal(unique(el$join[keyed]), df$id)
  expect_false(any(el$key[keyed] %in% df$id))
  expect_equal(sum(el$join[keyed] == "p1"), 2L)
})

test_that("crosstalk accepts a bare group name; absent by default", {
  scene <- vellum::vl_scene(1, 1, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  expect_equal(as_widget(scene, crosstalk = "g")$x$options$crosstalk, "g")
  w0 <- as_widget(scene)
  expect_null(w0$x$options$crosstalk)
  expect_null(w0$dependencies)
  expect_error(as_widget(scene, crosstalk = 42))
})

test_that("discrete legend swatches + series membership flow into the payload (Phase 5)", {
  skip_if_not_installed("vellumplot")
  df <- data.frame(
    wt = mtcars$wt,
    mpg = mtcars$mpg,
    model = rownames(mtcars),
    cyl = factor(mtcars$cyl)
  )
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, color = cyl, data_id = model) |>
    as_widget()
  el <- w$x$elements
  # swatches carry `legend_for` (and NOT `legend`); marks carry `legend` membership
  is_swatch <- !is.na(el$legend_for)
  has_legend <- lengths(el$legend) > 0L
  expect_equal(sum(is_swatch), nlevels(df$cyl))
  expect_equal(sum(has_legend), nrow(df))
  expect_setequal(el$legend_for[is_swatch], paste0("color:", levels(df$cyl)))
  # no swatch leaks a `legend` membership (the `$`-partial-match trap)
  expect_false(any(is_swatch & has_legend))
})

test_that("mode = 'raster' ships a base image with the element index (no per-element SVG)", {
  local_single_raster()
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      c(0.25, 0.75),
      0.5,
      size = vellum::vl_unit(4, "mm"),
      gp = vellum::vl_gpar(fill = "red"),
      key = c("a", "b"),
      meta = list(list(tooltip = "Alpha"), list(tooltip = "Beta"))
    ))
  w <- as_widget(scene, render = render_options(mode = "raster"))
  expect_true(w$x$options$raster)
  expect_match(w$x$svg, "<image", fixed = TRUE)
  expect_match(w$x$svg, "data:image/png;base64,", fixed = TRUE)
  expect_no_match(w$x$svg, "data-key")
  # the interaction index still ships (columnar), with geometry + tooltips
  expect_setequal(w$x$elements$key, c("a", "b"))
  expect_true(all(c("x0", "y0", "x1", "y1") %in% names(w$x$elements)))
  expect_equal(w$x$elements$tooltip[match("a", w$x$elements$key)], "Alpha")
  # widget sized from the rendered raster
  expect_true(is.numeric(w$width) && w$width > 0)
})

test_that("raster mode ships the element index in the compact encoding (VW-13)", {
  encode <- getFromNamespace(".encode_elements", "vellumwidget")
  n <- 40L
  cols <- list(
    key = as.character(seq_len(n)),
    mark = rep("point", n),
    x0 = rep(1.234, n),
    y0 = rep(2.345, n),
    x1 = rep(3.456, n),
    y1 = rep(4.567, n),
    tooltip = c("a", rep(NA, n - 1L)),
    hover_group = rep(NA_character_, n),
    legend = c(rep(list("color:a"), n - 1L), list(character(0))),
    cond = c(list(c("s:color", "t:color")), rep(list(character(0)), n - 1L)),
    join = as.character(seq_len(n))
  )
  e <- encode(cols)
  # dictionary: each level once + 0-based codes, as runs when they are long
  expect_identical(e$mark, list(levels = "point", rv = 0L, rl = n))
  # a one-value list-column is flattened, then dictionary-encoded (-1 for empty)
  expect_identical(e$legend$levels, "color:a")
  expect_identical(e$legend$rv, c(0L, -1L))
  expect_identical(e$legend$rl, c(n - 1L, 1L))
  # without long runs the codes ship one per element, as a typed column of
  # code + 1, bit-packed (VW-38)
  alt <- encode(list(key = cols$key, g = rep(c("a", "b"), n / 2)))
  expect_identical(alt$g$cb$bits, 2L)
  expect_identical(.dl_col(alt$g$cb), rep(1:2, n / 2))
  expect_identical(.decode_column_r(alt$g, n), rep(c("a", "b"), n / 2))
  # mostly-integer keys: a first value and differences, the rest sparse
  k <- encode(list(key = c("5", "7", "legend:a", "6", as.character(10:50))))$key
  expect_identical(.key_deltas_r(k), c(5, 2, -1, 4, rep(1, 40)))
  expect_identical(k$at, 2L)
  expect_identical(k$v, "legend:a")
  expect_identical(encode(list(key = c("a", "b", "c")))$key, c("a", "b", "c"))
  # prefixed integer keys (vellumplot default keys, VP-55): prefixes as runs
  pk <- c(
    paste0("p1-1:l1:", 1:30),
    "legend:color:a",
    paste0("p1-1:l2:", 1:30)
  )
  k <- encode(list(key = pk))$key
  expect_identical(.key_deltas_r(k), c(1, rep(1, 29), -29, rep(1, 29)))
  expect_identical(k$at, 30L)
  expect_identical(k$pre$levels, c("p1-1:l1:", "p1-1:l2:"))
  expect_identical(k$pre$rv, 0:1)
  expect_identical(k$pre$rl, c(30L, 30L))
  expect_identical(.decode_keys_r(k), pk)
  # integer-suffixed keys are recovered exactly (leading zeros stay in the prefix)
  odd <- c("x007", "y0", "z12", paste0("k", 1:40))
  expect_identical(.decode_keys_r(encode(list(key = odd))$key), odd)
  # fragmented prefixes (no runs) stay plain
  frag <- paste0(c("a", "b"), 1:40)
  expect_identical(encode(list(key = frag))$key, frag)
  # sparse: 0-based indices + values; an all-NA column is dropped
  expect_identical(e$tooltip, list(at = 0L, v = "a"))
  expect_null(e$hover_group)
  # a ragged multi-value list-column that is mostly empty goes sparse
  expect_identical(e$cond$at, 0L)
  # high-cardinality strings that are the keys' integers: a template whose
  # one number stream is the key (VW-38); free text stays plain
  expect_identical(e$join$tn, list("key"))
  expect_identical(.decode_column_r(e$join, n, cols$key), cols$join)
  words <- vapply(
    seq_len(n),
    function(i) paste(letters[(i + 0:4) %% 26 + 1], collapse = ""),
    ""
  )
  expect_identical(encode(list(key = cols$key, w = words))$w, words)
  # bboxes rounded outward to 1/100 px
  expect_equal(e$x0[[1]], 1.23)
  expect_equal(e$y0[[1]], 2.34)
  expect_equal(e$x1[[1]], 3.46)
  expect_equal(e$y1[[1]], 4.57)

  # end to end: a raster widget carries the encoded mark column, SVG mode the plain one
  df <- data.frame(x = 1:30, y = 1:30, id = 1:30)
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id)
  wr <- local({
    local_single_raster()
    as_widget(p, render = render_options(mode = "raster"))
  })
  expect_identical(wr$x$elements$mark$levels, "point")
  ws <- as_widget(p, render = render_options(mode = "svg"))
  expect_true(all(ws$x$elements$mark == "point"))
})

# --- WI-3: true geometry in the payload ---------------------------------------

test_that("the payload carries each keyed element's true geometry", {
  scene <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::draw(vellum::segments_grob(0.1, 0.1, 0.9, 0.9, key = "diag")) |>
    vellum::draw(vellum::lines_grob(
      c(.1, .5, .9),
      c(.2, .8, .2),
      key = "ln"
    )) |>
    vellum::draw(vellum::polygon_grob(c(.2, .4, .3), c(.2, .2, .5), key = "pg"))
  g <- as_widget(scene)$x$geometry
  expect_setequal(g$key, c("diag", "ln", "pg"))
  expect_equal(g$kind[match("diag", g$key)], "segment")
  # Vertex counts, and the flat coordinate runs laid end to end.
  expect_equal(g$n[match("ln", g$key)], 3L)
  expect_equal(length(g$x), sum(g$n))
  expect_equal(length(g$y), sum(g$n))
})

test_that("a multi-ring path ships its ring boundaries", {
  # Concatenated ring vertices are lossy on their own: read as one closed ring
  # they invent a phantom edge from each ring's end to the next ring's start.
  scene <- vellum::vl_scene(4, 3, dpi = 100) |>
    vellum::draw(vellum::path_grob(
      x = c(0.1, 0.9, 0.9, 0.1, 0.4, 0.6, 0.6, 0.4),
      y = c(0.1, 0.1, 0.9, 0.9, 0.4, 0.4, 0.6, 0.6),
      id = rep(1:2, each = 4),
      rule = "evenodd",
      gp = vellum::vl_gpar(fill = "steelblue"),
      key = "holed"
    ))
  g <- as_widget(scene)$x$geometry
  expect_equal(g$n, 8L)
  expect_equal(g$nr, 2L) # two rings
  expect_equal(g$rl, c(4L, 4L)) # four vertices each
  expect_equal(sum(g$rl), sum(g$n))
})

test_that("an even-odd fill ships its rule so the runtime finds the hole", {
  # Picking follows the fill rule (as vellum's `pick_table` does): the runtime
  # needs to know which elements are even-odd to treat a hole as a hole.
  skip_if_not(
    "rule" %in% names(vellum::element_geometry(vellum::vl_scene(1, 1)))
  )
  ring <- function(rule) {
    vellum::path_grob(
      x = c(0.1, 0.9, 0.9, 0.1, 0.4, 0.6, 0.6, 0.4),
      y = c(0.1, 0.1, 0.9, 0.9, 0.4, 0.4, 0.6, 0.6),
      id = rep(1:2, each = 4),
      rule = rule,
      gp = vellum::vl_gpar(fill = "steelblue"),
      key = rule
    )
  }
  scene <- vellum::vl_scene(4, 3, dpi = 100) |>
    vellum::draw(ring("evenodd")) |>
    vellum::draw(ring("winding")) |>
    vellum::draw(vellum::lines_grob(c(.1, .5), c(.9, .9), key = "ln"))
  g <- as_widget(scene)$x$geometry
  expect_equal(length(g$eo), length(g$key))
  expect_equal(g$eo[match("evenodd", g$key)], 1L)
  expect_equal(g$eo[match("winding", g$key)], 0L)
  expect_equal(g$eo[match("ln", g$key)], 0L)
})

test_that("a scene with no even-odd fill ships no rule column", {
  # Absent means nonzero, the engine's default, so the common payload is
  # unchanged.
  scene <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::draw(vellum::polygon_grob(
      c(.2, .8, .5),
      c(.2, .2, .8),
      key = "tri"
    ))
  expect_null(as_widget(scene)$x$geometry$eo)
})

test_that("a single-ring scene ships no ring columns at all", {
  # The common case (a plain polygon, every non-path kind) must not pay for a
  # feature it does not use, and an older runtime must keep working -- absent
  # `nr`/`rl` means one ring per element, which the vertex run already says.
  scene <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::draw(vellum::polygon_grob(
      c(.2, .8, .5),
      c(.2, .2, .8),
      key = "tri"
    )) |>
    vellum::draw(vellum::lines_grob(c(.1, .5, .9), c(.2, .8, .2), key = "ln"))
  g <- as_widget(scene)$x$geometry
  expect_null(g$nr)
  expect_null(g$rl)
})

test_that("ring boundaries survive several elements in one payload", {
  # The flat `rl` run has to stay aligned with `nr` across a mix of single- and
  # multi-ring elements, which is where an off-by-one would hide.
  scene <- vellum::vl_scene(4, 3, dpi = 100) |>
    vellum::draw(vellum::polygon_grob(
      c(.1, .3, .2),
      c(.1, .1, .3),
      key = "a"
    )) |>
    vellum::draw(vellum::path_grob(
      x = c(0.4, 0.9, 0.9, 0.4, 0.55, 0.75, 0.75, 0.55),
      y = c(0.1, 0.1, 0.9, 0.9, 0.4, 0.4, 0.6, 0.6),
      id = rep(1:2, each = 4),
      rule = "evenodd",
      key = "b"
    )) |>
    vellum::draw(vellum::lines_grob(c(.1, .5), c(.9, .9), key = "c"))
  g <- as_widget(scene)$x$geometry
  expect_equal(length(g$nr), length(g$key))
  expect_equal(sum(g$nr), length(g$rl))
  expect_equal(sum(g$rl), sum(g$n))
  # the path is the only multi-ring element
  expect_equal(g$nr[match("b", g$key)], 2L)
  expect_true(all(g$nr[g$key != "b"] == 1L))
})

test_that("the geometry is in the same device-px space as the bboxes", {
  # An off-origin panel is the case that matters: at the page origin a
  # viewport-local coordinate and a device one coincide and any mismatch hides.
  scene <- vellum::vl_scene(4, 3, dpi = 100) |>
    vellum::push(vellum::vl_viewport(
      x = 0.7,
      y = 0.7,
      width = 0.4,
      height = 0.4
    )) |>
    vellum::draw(vellum::segments_grob(0.1, 0.1, 0.9, 0.9, key = "diag"))
  w <- as_widget(scene)
  g <- w$x$geometry
  el <- w$x$elements
  i <- match("diag", el$key)
  # The two endpoints must be the corners of the bbox the element index reports.
  expect_equal(sort(g$x), sort(c(el$x0[i], el$x1[i])), tolerance = 1e-6)
  expect_equal(sort(g$y), sort(c(el$y0[i], el$y1[i])), tolerance = 1e-6)
})

test_that("marks whose bbox already describes them ship no geometry", {
  # A point's centre and radius are the bbox's centre and half-extent, and a
  # rect's or a label's geometry *is* its two bbox corners -- shipping either
  # would duplicate a column the payload already carries. This is what keeps the
  # block near-free for a dense scatter, where it would otherwise cost the most.
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(
      c(0.25, 0.75),
      0.5,
      size = vellum::vl_unit(4, "mm"),
      key = c("a", "b")
    )) |>
    vellum::draw(vellum::rect_grob(
      x = .5,
      width = .2,
      height = .2,
      key = "r"
    )) |>
    vellum::draw(vellum::text_grob("hi", x = .5, y = .9, key = "t"))
  expect_null(as_widget(scene)$x$geometry)
})

test_that("only the shape-bearing kinds reach the geometry block", {
  scene <- vellum::vl_scene(3, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(0.5, 0.5, key = "p")) |>
    vellum::draw(vellum::lines_grob(c(.1, .5, .9), c(.2, .8, .2), key = "ln"))
  g <- as_widget(scene)$x$geometry
  expect_equal(g$key, "ln")
  expect_equal(g$kind, "line")
})

test_that("an unkeyed scene carries no geometry", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::lines_grob(c(.1, .9), c(.2, .8)))
  expect_null(as_widget(scene)$x$geometry)
})

test_that("geometry is dropped, with a message, above the vertex limit", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::lines_grob(c(.1, .5, .9), c(.2, .8, .2), key = "ln"))
  # The limit is a payload-size backstop, not a behaviour switch: past it the
  # runtime falls back to bboxes, and it says so rather than silently shrinking.
  local_mocked_bindings(.GEOMETRY_MAX_VERTICES = 1L)
  expect_message(w <- as_widget(scene), "falls back to bounding boxes")
  expect_null(w$x$geometry)
})

test_that("the raster base image is encoded in memory (no temp file)", {
  local_single_raster()
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(c(0.25, 0.75), 0.5, key = c("a", "b")))
  before <- list.files(tempdir())
  w <- as_widget(scene, render = render_options(mode = "raster"))
  # `scene_png()` hands over the bytes, so nothing lands in tempdir() -- and
  # nothing is left behind for a later `unlink()` to have to clean up either.
  expect_setequal(list.files(tempdir()), before)
  expect_match(w$x$svg, "data:image/png;base64,", fixed = TRUE)
})

test_that("the raster base image is rendered at 2x for HiDPI screens", {
  local_single_raster()
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(c(0.25, 0.75), 0.5, key = c("a", "b")))
  w <- as_widget(scene, render = render_options(mode = "raster"))
  # The shell is in device px -- the space the bboxes are in -- while the image
  # it carries has twice as many pixels per side.
  expect_match(
    w$x$svg,
    'width="200" height="200" viewBox="0 0 200 200"',
    fixed = TRUE
  )
  expect_equal(w$width, 200)
  png <- base64enc::base64decode(
    sub('".*$', "", sub("^.*base64,", "", w$x$svg))
  )
  expect_equal(.png_dims(png), list(width = 400, height = 400))
})

test_that("the raster shell is the same size as the SVG mode's, at any page size", {
  # The shell's dimensions come from the scene, not from dividing the scaled
  # PNG: the engine rounds the scaled pixel size, so halving a 2x image drifts
  # by a pixel on a fractional page -- a small but systematic offset between the
  # frame and the bbox space the hit-testing uses.
  for (wi in c(2, 3.005, 4.997, 5.333)) {
    scene <- vellum::vl_scene(wi, 2.331, dpi = 97) |>
      vellum::draw(vellum::points_grob(0.5, 0.5, key = "a"))
    expect_equal(
      as_widget(scene, render = render_options(mode = "raster"))$width,
      as_widget(scene, render = render_options(mode = "svg"))$width,
      info = paste("page width", wi)
    )
  }
})

test_that("raster mode uses the split render when vellum has it (VW-14)", {
  skip_if_not(.split_render_supported(), "vellum without the split render")
  set.seed(1)
  df <- data.frame(
    x = rnorm(60),
    y = rnorm(60),
    g = rep(c("a", "b"), 30),
    id = 1:60
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id)
  w <- as_widget(p, render = render_options(mode = "raster"))
  expect_true(w$x$options$raster)
  # furniture stays SVG: the pan group is there, the data marks are not
  expect_match(w$x$svg, 'data-vellum-pan="panel-1-1"', fixed = TRUE)
  expect_no_match(w$x$svg, 'data-key="1"', fixed = TRUE)
  expect_no_match(w$x$svg, "data:image/png", fixed = TRUE)
  # the legend's keyed swatches stay real nodes in the furniture
  expect_match(w$x$svg, 'data-key="legend:', fixed = TRUE)
  # the mark layer: a transparent PNG of the keyed marks in the data panel
  m <- w$x$marks
  expect_match(m$href, "^data:image/png;base64,")
  expect_identical(as.character(m$panels), "panel-1-1")
  expect_equal(c(m$width, m$height), c(w$width, w$height))
  png <- base64enc::base64decode(sub("^data:image/png;base64,", "", m$href))
  expect_equal(.png_dims(png), list(width = 2 * m$width, height = 2 * m$height))
  # text applies to the SVG furniture, so it is no longer ignored
  expect_no_warning(
    as_widget(p, render = render_options(mode = "raster", text = "outline"))
  )
  # SVG mode ships no mark layer
  expect_null(as_widget(p, render = render_options(mode = "svg"))$x$marks)
  # a raw scene names no panels: every keyed mark is in the layer, laid over all
  sc <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(c(0.25, 0.75), 0.5, key = c("a", "b")))
  wr <- as_widget(sc, render = render_options(mode = "raster"))
  expect_null(wr$x$marks$panels)
  expect_match(wr$x$marks$href, "^data:image/png;base64,")
})

test_that("every legend panel stays in the furniture (VW-84, VP-222)", {
  # a legend is any panel with a "legend" name segment, scoped or not
  el <- data.frame(
    key = c("a", "b", "s1", "s2", "s3", "s4", "s5", "c"),
    panel = c(
      "panel-1-1",
      "cell-2-panel-1-1",
      "legend",
      "legend-bottom",
      "legend-panel-1-2",
      "cell-2-legend",
      "cell-1-inset-1-legend-inside",
      "cell-1-inset-1-panel-1-1"
    )
  )
  expect_identical(
    .scene_panel_names(list(elements = el)),
    c("panel-1-1", "cell-2-panel-1-1", "cell-1-inset-1-panel-1-1")
  )
  # a legend placed off the theme position ("legend-bottom") is not a data panel
  skip_if_not(.split_render_supported(), "vellum without the split render")
  d <- data.frame(x = 1:20, y = 1:20, g = rep(c("a", "b"), 10), id = 1:20)
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id) |>
    vellumplot::guides(color = vellumplot::guide_legend(position = "bottom"))
  w <- as_widget(p, render = render_options(mode = "raster"))
  expect_identical(as.character(w$x$marks$panels), "panel-1-1")
  expect_match(w$x$svg, 'data-key="legend:', fixed = TRUE)
})

test_that("a marginal plot's strips stay in the furniture (VW-87)", {
  # their keyed marks have no pan group to be placed in
  el <- data.frame(
    key = c("a", "m1", "m2", "m3", "b"),
    panel = c(
      "panel-1-1",
      "marginal-top",
      "cell-1-marginal-right",
      "cell-1-inset-1-marginal-bottom",
      "cell-1-inset-1-panel-1-1"
    )
  )
  expect_identical(
    .scene_panel_names(list(elements = el)),
    c("panel-1-1", "cell-1-inset-1-panel-1-1")
  )
  # an inset over a plot with marginals: every panel of the mark layer has
  # its pan group, so the split render keeps axis zoom
  skip_if_not(.split_render_supported(), "vellum without the split render")
  mt <- transform(mtcars, id = rownames(mtcars))
  a <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = id) |>
    vellumplot::add_marginal()
  b <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = hp, y = qsec, data_id = id)
  x <- vellumplot::inset(a, b, left = 0.6, bottom = 0.6, right = 1, top = 1)
  # (the inset is too short for its x-axis title)
  w <- suppressWarnings(as_widget(x, render = render_options(mode = "raster")))
  mp <- as.character(w$x$marks$panels)
  expect_setequal(mp, vapply(w$x$panels, function(p) p$name, ""))
  for (nm in mp) {
    expect_match(w$x$svg, paste0('data-vellum-pan="', nm, '"'), fixed = TRUE)
  }
})

test_that("a plot with no keyed mark still places its mark layer in the panels (VW-94)", {
  skip_if_not(.split_render_supported(), "vellum without the split render")
  # no tooltip or id: nothing is keyed, but the (empty) mark layer goes into
  # the panels' pan groups, so the runtime zooms by axis, not by viewBox
  p <- vellumplot::vplot(faithful) |>
    vellumplot::mark_point(x = eruptions, y = waiting)
  w <- as_widget(p, render = render_options(mode = "raster"))
  expect_identical(as.character(w$x$marks$panels), "panel-1-1")
  expect_match(w$x$svg, 'data-vellum-pan="panel-1-1"', fixed = TRUE)
  # facets: every panel
  pf <- vellumplot::vplot(mtcars) |>
    vellumplot::mark_point(x = wt, y = mpg) |>
    vellumplot::facet_wrap(~cyl)
  wf <- as_widget(pf, render = render_options(mode = "raster"))
  expect_setequal(
    as.character(wf$x$marks$panels),
    vapply(wf$x$panels, function(p) p$name, "")
  )
  expect_length(wf$x$marks$panels, 3L)
  # a raw scene with no keys and no panels is laid over the whole scene
  sc <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(c(0.25, 0.75), 0.5))
  expect_null(
    as_widget(sc, render = render_options(mode = "raster"))$x$marks$panels
  )
  expect_null(.scene_panel_names(list(
    elements = data.frame(key = NA, panel = "panel-1-1")
  )))
})

test_that("raster mode falls back to one image with an older vellum (VW-14)", {
  local_single_raster()
  df <- data.frame(x = 1:30, y = 1:30, id = 1:30)
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id)
  w <- as_widget(p, render = render_options(mode = "raster"))
  expect_null(w$x$marks)
  expect_match(w$x$svg, "data:image/png;base64,", fixed = TRUE)
})

test_that("raster mode splits the furniture by paint order when vellum can (VW-21)", {
  skip_if_not(.paint_order_supported(), "vellum without the paint-order split")
  set.seed(1)
  df <- data.frame(x = runif(60), y = runif(60), id = 1:60)
  base <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id)
  p <- base |>
    vellumplot::mark_rule(yintercept = 0.5, color = "red") |>
    vellumplot::annotate("text", x = 0.5, y = 0.8, label = "NOTE")
  w <- as_widget(p, render = render_options(mode = "raster"))
  # the reference line and the note were drawn after the points: above them
  expect_match(w$x$above, ">NOTE<", fixed = TRUE)
  expect_match(w$x$above, 'stroke="#ff0000"', fixed = TRUE)
  expect_match(w$x$above, 'data-vellum-pan="panel-1-1"', fixed = TRUE)
  expect_no_match(w$x$svg, ">NOTE<", fixed = TRUE)
  expect_no_match(w$x$svg, 'stroke="#ff0000"', fixed = TRUE)
  # the gridlines and axes stay below, and no data mark is in either layer
  expect_match(w$x$svg, 'data-vellum-panel="axis-x', fixed = TRUE)
  expect_no_match(w$x$above, 'data-key="1"', fixed = TRUE)
  # drawn before the points: below, and nothing above but the frame -> NULL
  p2 <- vellumplot::vplot(df) |>
    vellumplot::mark_rule(yintercept = 0.5, color = "red") |>
    vellumplot::mark_point(x = x, y = y, data_id = id)
  w2 <- as_widget(p2, render = render_options(mode = "raster"))
  expect_match(w2$x$svg, 'stroke="#ff0000"', fixed = TRUE)
  expect_null(w2$x$above)
  # SVG mode ships none
  expect_null(as_widget(p, render = render_options(mode = "svg"))$x$above)
})

test_that(".svg_drawn_or_null() keeps only an SVG that draws something", {
  empty <- '<svg viewBox="0 0 2 2"><title>T</title><desc>D</desc><defs><clipPath id="c"><path d="M0 0"/></clipPath></defs><g data-vellum-panel="p"><g></g></g></svg>'
  expect_null(.svg_drawn_or_null(empty))
  drawn <- sub("<g></g>", '<path d="M0 0 L1 1"/>', empty, fixed = TRUE)
  expect_identical(.svg_drawn_or_null(drawn), drawn)
})

test_that("raster mode ships the marks-only display list when vellum has it (VW-15)", {
  skip_if_not(.split_render_supported(), "vellum without the split render")
  skip_if_not(.display_list_supported(), "vellum without the display list")
  set.seed(1)
  df <- data.frame(
    x = rnorm(60),
    y = rnorm(60),
    g = rep(c("a", "b"), 30),
    id = 1:60
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id)
  w <- as_widget(p, render = render_options(mode = "raster"))
  dl <- w$x$displayList
  expect_identical(dl$format, "vellum-display-list")
  expect_identical(dl$n, 60L)
  expect_identical(as.character(dl$panels), "panel-1-1")
  # the covered marks ship no bbox: only the legend swatches keep theirs
  el <- w$x$elements
  expect_identical(
    el$x0$at,
    which(grepl("^legend:", .decode_keys_r(el$key))) - 1L
  )
  # the list's keys are the plot's data_id
  rk <- .dl_key_table(dl, .decode_keys_r(el$key))[.dl_col(dl$record$key) + 1]
  expect_setequal(rk, as.character(1:60))
  # SVG mode ships none
  expect_null(as_widget(p, render = render_options(mode = "svg"))$x$displayList)
  # above max_marks: no list, the bbox index instead, and a message saying why
  expect_message(
    w2 <- as_widget(
      p,
      render = render_options(mode = "raster", max_marks = 10)
    ),
    "mark_datashade"
  )
  expect_null(w2$x$displayList)
  expect_false(is.null(w2$x$elements$x0))
  expect_length(.decode_keys_r(w2$x$elements$key), 62L)
})

test_that("above max_marks each element ships its mark colour for the dots (VW-50)", {
  skip_if_not(.split_render_supported(), "vellum without the split render")
  skip_if_not(
    .display_list_keys_supported(),
    "vellum without display-list keys"
  )
  set.seed(1)
  df <- data.frame(
    x = rnorm(60),
    y = rnorm(60),
    g = rep(c("a", "b", "c"), each = 20),
    id = 1:60
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id)
  w <- suppressMessages(
    as_widget(p, render = render_options(mode = "raster", max_marks = 10))
  )
  mc <- w$x$markColors
  expect_false(is.null(mc))
  keys <- .decode_keys_r(w$x$elements$key)
  idx <- .dl_col(mc$idx)
  expect_length(idx, length(keys))
  # every data mark has a colour; the legend swatches (outside the mark
  # layer) have none
  pt <- keys %in% as.character(df$id)
  expect_true(all(idx[pt] > 0L))
  expect_true(all(idx[!pt] == 0L))
  # three groups, three colours, each group in one colour of its own
  col <- mc$pal[idx[pt]]
  grp <- df$g[match(keys[pt], df$id)]
  expect_length(unique(col), 3L)
  expect_true(all(tapply(col, grp, function(v) length(unique(v))) == 1L))
  expect_true(all(grepl("^#[0-9a-f]{8}$", mc$pal)))
  # the colours are the display list's own fills
  dl <- as_widget(p, render = render_options(mode = "raster"))$x$displayList
  rk <- .dl_key_table(dl, keys)[.dl_col(dl$record$key) + 1L]
  fill <- dl$paints$fill[.dl_col(dl$record$paint) + 1L]
  expect_identical(unname(col), fill[match(keys[pt], rk)])
  # at or under max_marks the list itself ships, and no colours
  expect_null(
    as_widget(p, render = render_options(mode = "raster"))$x$markColors
  )
  expect_null(as_widget(p, render = render_options(mode = "svg"))$x$markColors)
})

test_that("above max_marks each element ships its point marker for the dots (VW-58)", {
  skip_if_not(.split_render_supported(), "vellum without the split render")
  skip_if_not(
    .display_list_keys_supported(),
    "vellum without display-list keys"
  )
  set.seed(58)
  df <- data.frame(
    x = rnorm(60),
    y = rnorm(60),
    g = rep(c("a", "b", "c"), each = 20),
    id = 1:60
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, shape = g, data_id = id)
  w <- suppressMessages(
    as_widget(p, render = render_options(mode = "raster", max_marks = 10))
  )
  mc <- w$x$markColors
  expect_false(is.null(mc$shape))
  keys <- .decode_keys_r(w$x$elements$key)
  sh <- .dl_col(mc$shape)
  expect_length(sh, length(keys))
  pt <- keys %in% as.character(df$id)
  # the display list's own markers, 1-based
  dl <- as_widget(p, render = render_options(mode = "raster"))$x$displayList
  kind <- .dl_col(dl$record$kind)
  rk <- .dl_key_table(dl, keys)[.dl_col(dl$record$key) + 1L][kind == 0L]
  dsh <- .dl_col(dl$point$shape)
  expect_identical(
    as.integer(sh[pt]),
    as.integer(dsh[match(keys[pt], rk)] + 1L)
  )
  # one marker per group, three in all, at least one not a circle
  grp <- df$g[match(keys[pt], df$id)]
  expect_true(all(tapply(sh[pt], grp, function(v) length(unique(v))) == 1L))
  expect_length(unique(sh[pt]), 3L)
  expect_true(any(sh[pt] > 1L))
  # no shapes when every point is a circle: the payload is as before
  q <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id)
  wq <- suppressMessages(
    as_widget(q, render = render_options(mode = "raster", max_marks = 10))
  )
  expect_false(is.null(wq$x$markColors))
  expect_null(wq$x$markColors$shape)
})

test_that("above max_marks hollow marks are flagged for the dots (VW-63)", {
  skip_if_not(.split_render_supported(), "vellum without the split render")
  skip_if_not(
    .display_list_keys_supported(),
    "vellum without display-list keys"
  )
  set.seed(63)
  df <- data.frame(x = round(rnorm(80), 1), g = rep(c("a", "b"), 40), id = 1:80)
  # a dot plot's transparent fill under a mapped colour: stroke-only dots
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_dotplot(
      x = x,
      color = g,
      fill = "transparent",
      data_id = id,
      binwidth = 0.1
    )
  w <- suppressMessages(
    as_widget(p, render = render_options(mode = "raster", max_marks = 10))
  )
  mc <- w$x$markColors
  expect_false(is.null(mc$hollow))
  keys <- .decode_keys_r(w$x$elements$key)
  hol <- .dl_col(mc$hollow)
  expect_length(hol, length(keys))
  pt <- keys %in% as.character(df$id)
  expect_true(all(hol[pt] == 1L))
  expect_true(all(hol[!pt] == 0L))
  # filled dots: no hollow column, the payload as before
  q <- vellumplot::vplot(df) |>
    vellumplot::mark_dotplot(x = x, fill = g, data_id = id, binwidth = 0.1)
  wq <- suppressMessages(
    as_widget(q, render = render_options(mode = "raster", max_marks = 10))
  )
  expect_false(is.null(wq$x$markColors))
  expect_null(wq$x$markColors$hollow)
})

test_that("raster geometry leaves the listed keys to the display list (VW-49)", {
  skip_if_not(.split_render_supported(), "vellum without the split render")
  skip_if_not(
    .display_list_keys_supported(),
    "vellum without display-list keys"
  )
  set.seed(49)
  d <- data.frame(
    t = rep(1:40, 3),
    v = cumsum(rnorm(120)),
    k = rep(c("p", "q", "r"), each = 40)
  )
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_line(x = t, y = v, color = k, data_id = k)
  svg_geom <- as_widget(p, render = render_options(mode = "svg"))$x$geometry
  w <- as_widget(p, render = render_options(mode = "raster"))
  g <- w$x$geometry
  dl <- w$x$displayList
  expect_identical(g$dl, 1L)
  # the three series are drawn exactly by the list: their vertices are gone,
  # the legend's keyed swatch segments (not in the list) stay
  expect_false(any(c("p", "q", "r") %in% g$key))
  expect_true(all(grepl("^legend:", g$key)))
  expect_length(g$x, sum(g$n))
  # SVG mode ships every element, as before
  expect_null(svg_geom$dl)
  expect_true(all(c("p", "q", "r") %in% svg_geom$key))
  # R twin of the runtime's `listGeometry()`: each dropped element's vertices
  # are its list path's, to within the list's coordinate precision
  keys <- .decode_keys_r(w$x$elements$key)
  rk <- .dl_key_table(dl, keys)[.dl_col(dl$record$key) + 1L]
  kind <- .dl_col(dl$record$kind)
  xy <- .dl_col(dl$path$xy)
  ro <- .dl_col(dl$path$run_offset)
  po <- .dl_col(dl$path$path_offset)
  j <- cumsum(kind == 2L)
  st <- cumsum(c(0L, svg_geom$n))
  for (key in c("p", "q", "r")) {
    i <- which(kind == 2L & rk == key)
    expect_length(i, 1L)
    v <- (ro[po[j[i]] + 1L] + 1L):ro[po[j[i] + 1L] + 1L]
    e <- match(key, svg_geom$key)
    gx <- svg_geom$x[(st[e] + 1L):st[e + 1L]]
    gy <- svg_geom$y[(st[e] + 1L):st[e + 1L]]
    expect_length(v, length(gx))
    expect_lt(max(abs(xy[2L * v - 1L] - gx), abs(xy[2L * v] - gy)), 0.02)
  }
  # rings and fill rules of the kept elements are subset with them
  geom <- list(
    key = c("a", "b", "c"),
    kind = rep("path", 3),
    n = c(3L, 6L, 3L),
    x = as.numeric(1:12),
    y = as.numeric(1:12),
    nr = c(1L, 2L, 1L),
    rl = c(3L, 3L, 3L, 3L),
    eo = c(0L, 1L, 0L)
  )
  fake <- list(
    n = 1L,
    keys_given = 3L,
    keys = character(0),
    record = list(
      key = list(type = "u8", n = 1L, const = 1),
      kind = list(type = "u8", n = 1L, const = 2),
      flags = list(type = "u8", n = 1L, const = 0)
    )
  )
  out <- .drop_listed_geometry(geom, fake, c("a", "b", "c"))
  expect_identical(out$key, c("a", "c"))
  expect_identical(out$x, as.numeric(c(1:3, 10:12)))
  expect_null(out$nr)
  expect_null(out$rl)
  expect_null(out$eo)
  expect_identical(out$dl, 1L)
  # nothing listed: the block is returned unchanged
  expect_identical(.drop_listed_geometry(geom, NULL, geom$key), geom)
})

test_that("a big bbox index ships as integers on the 1/100 px grid (VW-43)", {
  encode <- getFromNamespace(".encode_elements", "vellumwidget")
  set.seed(43)
  n <- 5000L
  cx <- runif(n, -20, 900)
  cy <- runif(n, 5, 600)
  r <- sample(c(2.5, 3.75, 7), n, TRUE)
  cols <- list(
    key = as.character(seq_len(n)),
    x0 = cx - r,
    y0 = cy - r,
    x1 = cx + r,
    y1 = cy + r
  )
  cols$x0[c(7, 4000)] <- NA # rows with no box
  cols$x1[c(10, 20)] <- cols$x1[c(10, 20)] + c(150, 900) # odd extents (legend swatches)
  plain <- list(
    x0 = floor(cols$x0 * 100) / 100,
    y0 = floor(cols$y0 * 100) / 100,
    x1 = ceiling(cols$x1 * 100) / 100,
    y1 = ceiling(cols$y1 * 100) / 100
  )
  e <- encode(cols)
  expect_null(e$x0)
  b <- e$bbox
  expect_identical(b$n, n)
  expect_equal(as.vector(b$na), c(6L, 3999L))
  # R's twin of the runtime's decodeBbox(): the same doubles as the plain form
  gx <- b$lo[1] + .dl_col(b$x0)
  gy <- b$lo[2] + .dl_col(b$y0)
  got <- list(
    x0 = gx / 100,
    y0 = gy / 100,
    x1 = (gx + b$lo[3] + .dl_col(b$w)) / 100,
    y1 = (gy + b$lo[4] + .dl_col(b$h)) / 100
  )
  # the odd extents ship plain, so they don't widen every row's `w`
  expect_equal(as.vector(b$ex$at), c(9L, 19L))
  for (f in names(got)) {
    got[[f]][b$ex$at + 1L] <- b$ex[[f]]
  }
  expect_lte(b$w$bits, 10L)
  set <- !is.na(cols$x0)
  for (f in names(got)) {
    expect_identical(got[[f]][set], plain[[f]][set], label = f)
  }
  # under a third of the plain JSON, with three mark sizes
  json <- function(x) nchar(htmlwidgets:::toJSON(x), "bytes")
  expect_lt(json(b), json(plain) / 3)
  # constant-size marks: the extents take a bit or two, or one run
  same <- encode(list(
    key = cols$key,
    x0 = cx,
    y0 = cy,
    x1 = cx + 5,
    y1 = cy + 5
  ))$bbox
  expect_true(!is.null(same$w$rle) || same$w$bits <= 2L)
  expect_lt(json(same), json(plain) / 4)
  # small tables, and tables a display list mostly covers, keep the plain form
  small <- encode(lapply(cols, `[`, 1:100))
  expect_null(small$bbox)
  expect_equal(small$x0[[1]], plain$x0[[1]])
  covered <- cols
  for (f in c("x0", "y0", "x1", "y1")) {
    covered[[f]][-(1:10)] <- NA
  }
  ce <- encode(covered)
  expect_null(ce$bbox)
  expect_identical(ce$x0$at, setdiff(0:9, 6L))
})

test_that("covered bboxes are dropped only for exactly listed marks (VW-15)", {
  cols <- list(
    key = c("1", "2", "3"),
    x0 = 1:3 + 0,
    y0 = 1:3 + 0,
    x1 = 2:4 + 0,
    y1 = 2:4 + 0
  )
  dl <- list(
    keys = c("1", "2", "3"),
    record = list(
      key = list(
        type = "u8",
        n = 4L,
        rle = list(values = c(0, 1, 2), lengths = c(1, 1, 2))
      ),
      flags = list(
        type = "u8",
        n = 4L,
        rle = list(values = c(0, 1, 0, 1), lengths = c(1, 1, 1, 1))
      )
    )
  )
  out <- .drop_listed_bboxes(cols, dl)
  # key 1 is listed exactly, key 2 is flagged, key 3 has a flagged record too
  expect_identical(is.na(out$x0), c(TRUE, FALSE, FALSE))
  expect_identical(.drop_listed_bboxes(cols, NULL), cols)
})

test_that("pick-only records count as exactly listed (VW-23)", {
  cols <- list(
    key = c("1", "2"),
    x0 = c(1, 2),
    y0 = c(1, 2),
    x1 = c(2, 3),
    y1 = c(2, 3)
  )
  dl <- list(
    keys = c("1", "2"),
    record = list(
      key = list(type = "u8", n = 2L, seq = c(0, 1)),
      flags = list(
        type = "u8",
        n = 2L,
        data = base64enc::base64encode(as.raw(c(16, 17)))
      )
    )
  )
  out <- .drop_listed_bboxes(cols, dl)
  # key 1 paints nothing (16 alone); key 2 is also a gradient (1)
  expect_identical(is.na(out$x0), c(TRUE, FALSE))
})

test_that("raster mode asks for display list v2 when vellum has it (VW-23)", {
  skip_if_not_installed("vellumplot")
  skip_if_not(
    .split_render_supported() && .display_list_supported(),
    "vellum without the display list"
  )
  d <- data.frame(g = c("a", "b", "c"), v = c(3, 5, 2), id = 1:3)
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_bar(
      x = g,
      y = v,
      data_id = id,
      fill = vellumplot::linear_gradient(c("red", "blue"))
    )
  w <- as_widget(p, render = render_options(mode = "raster"))
  dl <- w$x$displayList
  if (.display_list_v2_supported()) {
    expect_identical(dl$version, 2L)
    expect_true(all(.dl_col(dl$record$flags) == 0))
    expect_true(all(dl$paints$fill_gradient[.dl_col(dl$record$paint) + 1] > 0))
    expect_true(all(is.na(w$x$elements$x0 %||% NA))) # bboxes derived from the list
  } else {
    expect_identical(dl$version, 1L)
  }
  # an older vellum (no `version`): version 1, the gradient bars flagged
  local_mocked_bindings(.display_list_v2_supported = function() FALSE)
  w1 <- as_widget(p, render = render_options(mode = "raster"))
  expect_identical(w1$x$displayList$version, 1L)
  expect_true(all(.dl_col(w1$x$displayList$record$flags) == 1))
})

# A raw scene with exact points, a masked disc between them (flagged) and a
# keyed label after them (flagged): two runs.
.flagged_scene <- function() {
  vellum::vl_scene(3, 2, dpi = 72, bg = "white") |>
    vellum::draw(vellum::points_grob(c(0.2, 0.4), 0.5, key = c("a1", "a2"))) |>
    vellum::push(vellum::vl_viewport(
      mask = vellum::as_mask(vellum::rect_grob(
        gp = vellum::vl_gpar(fill = "black")
      ))
    )) |>
    vellum::draw(vellum::circle_grob(0.5, 0.5, r = 0.2, key = "m")) |>
    vellum::pop() |>
    vellum::draw(vellum::points_grob(0.6, 0.5, key = "b")) |>
    vellum::draw(vellum::text_grob("lab", x = 0.8, y = 0.8, key = "t"))
}

test_that("raster mode ships one PNG per flagged run when vellum has the layer (VW-30)", {
  skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
  w <- as_widget(.flagged_scene(), render = render_options(mode = "raster"))
  dl <- w$x$displayList
  expect_identical(dl$runs, 2L)
  f <- w$x$flagged
  expect_length(f$runs, 2L)
  expect_true(all(startsWith(f$runs, "data:image/png;base64,")))
  expect_identical(c(f$width, f$height), c(w$x$marks$width, w$x$marks$height))
  # each run also as SVG, its marks keyed, for restyling in the browser (VW-33)
  expect_length(f$svg, 2L)
  expect_true(all(grepl("<svg", f$svg, fixed = TRUE)))
  expect_true(
    grepl('data-key="m"', f$svg[[1]], fixed = TRUE) &&
      !grepl('data-key="t"', f$svg[[1]], fixed = TRUE)
  )
  expect_true(
    grepl('data-key="t"', f$svg[[2]], fixed = TRUE) &&
      !grepl('data-key="a1"', f$svg[[2]], fixed = TRUE)
  )
  # no flagged mark: no layer
  plain <- vellum::vl_scene(2, 2, dpi = 72) |>
    vellum::draw(vellum::points_grob(0.5, 0.5, key = "a"))
  expect_null(
    as_widget(plain, render = render_options(mode = "raster"))$x$flagged
  )
  # SVG mode never ships it
  expect_null(
    as_widget(.flagged_scene(), render = render_options(mode = "svg"))$x$flagged
  )
})

test_that("the flagged layer falls back to the PNG path when it can't be used (VW-30)", {
  # an older vellum
  local({
    local_mocked_bindings(.flagged_layer_supported = function() FALSE)
    expect_null(
      as_widget(
        .flagged_scene(),
        render = render_options(mode = "raster")
      )$x$flagged
    )
  })
  skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
  marks <- list(width = 10, height = 10)
  # a list without runs (older vellum), or too many runs
  dl <- list(
    record = list(flags = list(type = "u8", n = 1L, const = 4)),
    runs = NULL
  )
  expect_null(.raster_flagged(.flagged_scene(), NULL, dl, marks))
  dl$record$run <- list(type = "u8", n = 1L, const = 1)
  dl$runs <- .MAX_FLAGGED_RUNS + 1L
  # too many runs: NULL, with a message saying the state won't show (VW-68)
  expect_message(
    expect_null(.raster_flagged(.flagged_scene(), NULL, dl, marks)),
    "will not show on any mark"
  )
  # a blend-mode mark (flag 32) can't be composited from its own raster
  # without the run's blend mode (an older vellum), or with one the runtime
  # doesn't know (VW-32)
  dl$runs <- 1L
  dl$record$flags <- list(type = "u8", n = 1L, const = 36)
  expect_message(
    expect_null(.raster_flagged(.flagged_scene(), NULL, dl, marks)),
    "blend mode"
  )
  dl$run_blend <- ""
  expect_message(
    expect_null(.raster_flagged(.flagged_scene(), NULL, dl, marks)),
    "blend mode"
  )
  dl$run_blend <- "plus-lighter"
  expect_message(
    expect_null(.raster_flagged(.flagged_scene(), NULL, dl, marks)),
    "blend mode"
  )
  expect_true(.run_blend_ok(modifyList(dl, list(run_blend = "multiply")), 1L))
  expect_true(.run_blend_ok(
    modifyList(
      dl,
      list(
        run_blend = NULL,
        record = list(flags = list(type = "u8", n = 1L, const = 4))
      )
    ),
    1L
  ))
})

test_that("a blend-mode mark ships its run with the run's blend mode (VW-32)", {
  skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
  blend <- vellum::vl_scene(2, 2, dpi = 72) |>
    vellum::draw(vellum::points_grob(0.3, 0.5, key = "a")) |>
    vellum::push(vellum::vl_viewport(blend = "multiply")) |>
    vellum::draw(vellum::circle_grob(0.5, 0.5, r = 0.2, key = "m")) |>
    vellum::pop()
  w <- as_widget(blend, render = render_options(mode = "raster"))
  if (is.null(w$x$displayList$run_blend)) {
    # an older vellum: the PNG path, as before
    expect_null(w$x$flagged)
  } else {
    expect_identical(w$x$displayList$run_blend, "multiply")
    expect_length(w$x$flagged$runs, 1L)
  }
})

test_that("a blend root inside a plain group gets the mixed tier with a vellum that doesn't isolate it (VR-21)", {
  skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
  # vellum's compile() never opens a group without a mask, opacity, blend or
  # effect; wrap the blend viewport in one by hand (the compiled backend is
  # cached by content id, so the cache is off)
  withr::local_options(vellum.cache = FALSE)
  orig <- get("compile", asNamespace("vellum"))
  testthat::local_mocked_bindings(
    compile = function(node, scene) {
      blend <- isTRUE(tryCatch(!is.null(node@vp@blend), error = function(e) {
        FALSE
      }))
      if (!blend) {
        return(orig(node, scene))
      }
      scene$group_start(-1L, 1, 0L, 0, numeric(0))
      orig(node, scene)
      scene$group_end()
    },
    .package = "vellum"
  )
  blend <- vellum::vl_scene(2, 2, dpi = 72) |>
    vellum::draw(vellum::points_grob(0.3, 0.5, key = "a")) |>
    vellum::push(vellum::vl_viewport(blend = "multiply")) |>
    vellum::draw(vellum::circle_grob(0.5, 0.5, r = 0.2, key = "m")) |>
    vellum::pop()
  rb <- vellum::scene_display_list(blend, version = 2L)$run_blend
  skip_if(is.null(rb), "vellum without run_blend")
  w <- as_widget(blend, render = render_options(mode = "raster"))
  if (identical(rb, "")) {
    # vellum before VR-21 isolates the plain group: not compositable, the PNG path
    expect_null(w$x$flagged)
  } else {
    expect_identical(w$x$displayList$run_blend, "multiply")
    expect_length(w$x$flagged$runs, 1L)
  }
})

test_that("the flagged runs' SVGs are dropped past the size cap, with a message (VW-33)", {
  skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
  local_mocked_bindings(.MAX_FLAGGED_SVG_CHARS = 10)
  expect_message(
    w <- as_widget(.flagged_scene(), render = render_options(mode = "raster")),
    "too many to restyle"
  )
  expect_length(w$x$flagged$runs, 2L)
  expect_null(w$x$flagged$svg)
})

test_that("render_options(detail_marks) reaches the runtime (VW-16)", {
  expect_equal(render_options()$detail_marks, 3000)
  expect_error(render_options(detail_marks = -1), "at least 0")
  expect_error(render_options(detail_marks = NA), "detail_marks")
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(0.5, 0.5, key = "a"))
  w <- as_widget(
    scene,
    render = render_options(mode = "raster", detail_marks = 500)
  )
  expect_equal(w$x$options$detailMarks, 500)
})

test_that("render_options(max_zoom) reaches the runtime in SVG and raster mode (VW-44)", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(0.5, 0.5, key = "a"))
  expect_identical(as_widget(scene)$x$options$maxZoom, 100)
  for (mode in c("svg", "raster")) {
    w <- as_widget(scene, render = render_options(mode = mode, max_zoom = 400))
    expect_identical(w$x$options$maxZoom, 400)
  }
  # an options object from before max_zoom still gets the default
  old <- render_options()
  old$max_zoom <- NULL
  expect_identical(as_widget(scene, render = old)$x$options$maxZoom, 100)
})

test_that("render_options() validates max_marks", {
  expect_equal(render_options()$max_marks, 2e6)
  expect_error(render_options(max_marks = -1), "at least 0")
  expect_error(render_options(max_marks = "a"), "max_marks")
})

test_that(".png_dims reads the IHDR of the encoded bytes", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(0.5, 0.5, key = "a"))
  png <- vellum::scene_png(scene)
  expect_equal(.png_dims(png), list(width = 200, height = 200))
  expect_null(.png_dims(png[1:10]))
})

test_that("mode = 'auto' switches to raster above raster_threshold, stays SVG below", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(c(0.25, 0.75), 0.5, key = c("a", "b")))
  # 2 keyed elements: default threshold keeps SVG
  expect_false(as_widget(scene)$x$options$raster)
  expect_match(as_widget(scene)$x$svg, 'data-key="a"', fixed = TRUE)
  # a low threshold flips auto to raster
  expect_true(
    as_widget(
      scene,
      render = render_options(raster_threshold = 1)
    )$x$options$raster
  )
  # mode = 'svg' overrides the threshold
  expect_false(
    as_widget(
      scene,
      render = render_options(mode = "svg", raster_threshold = 1)
    )$x$options$raster
  )
})

test_that("raster shell carries the scene title/description for accessibility", {
  local_single_raster()
  scene <- vellum::vl_scene(
    2,
    2,
    dpi = 100,
    title = "My cloud",
    desc = "A big scatter."
  ) |>
    vellum::draw(vellum::points_grob(c(0.25, 0.75), 0.5, key = c("a", "b")))
  svg <- as_widget(scene, render = render_options(mode = "raster"))$x$svg
  expect_match(svg, "<title id=\"vw-t\">My cloud</title>", fixed = TRUE)
  expect_match(svg, "<desc id=\"vw-d\">A big scatter.</desc>", fixed = TRUE)
  expect_match(svg, "role=\"img\"", fixed = TRUE)
})

test_that("text = 'native' (default) emits selectable <text>; 'outline' emits glyph paths", {
  scene <- vellum::vl_scene(3, 2, dpi = 96, bg = "white") |>
    vellum::draw(vellum::text_grob(
      "Hello widget",
      x = 0.5,
      y = 0.5,
      gp = vellum::vl_gpar(fontsize = 20, col = "black")
    ))
  # default is native: selectable text, no glyph outlines
  svg_default <- as_widget(scene)$x$svg
  expect_match(svg_default, "<text", fixed = TRUE)
  # explicit outline: glyph paths, no <text>
  svg_outline <- as_widget(
    scene,
    render = render_options(text = "outline")
  )$x$svg
  expect_match(svg_outline, "<path", fixed = TRUE)
  expect_no_match(svg_outline, "<text")
})

test_that("text is ignored (with a warning) in raster mode", {
  local_single_raster()
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::draw(vellum::points_grob(c(0.25, 0.75), 0.5, key = c("a", "b")))
  expect_warning(
    as_widget(
      scene,
      render = render_options(mode = "raster", text = "outline")
    ),
    "ignored in raster mode"
  )
  # not passing `text` explicitly stays quiet
  expect_no_warning(as_widget(scene, render = render_options(mode = "raster")))
})

`%||%` <- function(a, b) if (is.null(a)) b else a

# Keyed statistical marks (error bars / boxplots) become interactive: each mark's
# several SVG elements share one data-key, so the widget hovers/selects them as a
# unit. Gated on the installed vellumplot actually keying error bars, so this
# passes regardless of which vellumplot dev version is present.
.errorbar_keyed <- function() {
  if (!requireNamespace("vellumplot", quietly = TRUE)) {
    return(FALSE)
  }
  df <- data.frame(g = c("a", "b"), lo = c(1, 2), hi = c(3, 4))
  w <- tryCatch(
    vellumplot::vplot(df) |>
      vellumplot::mark_errorbar(x = g, ymin = lo, ymax = hi, data_id = g) |>
      as_widget(),
    error = function(e) NULL
  )
  !is.null(w) && any(grepl("data-key", w$x$svg %||% ""))
}

test_that("as_widget() keys an error bar's segments to one addressable unit", {
  skip_if_not_installed("vellumplot")
  skip_if_not(
    .errorbar_keyed(),
    "installed vellumplot does not key error bars yet"
  )
  df <- data.frame(g = c("a", "b", "c"), lo = c(1, 2, 3), hi = c(3, 4, 5))
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_errorbar(
      x = g,
      ymin = lo,
      ymax = hi,
      data_id = g,
      tooltip = g
    ) |>
    as_widget()
  keys <- w$x$elements$key
  # each bar contributes several keyed segment rows sharing its datum key
  expect_setequal(unique(keys), c("a", "b", "c"))
  expect_gt(sum(keys == "b"), 1L)
  expect_match(w$x$svg, 'data-key="b"', fixed = TRUE)
})

test_that("as_widget() keys each boxplot box by its category", {
  skip_if_not_installed("vellumplot")
  skip_if_not(
    .errorbar_keyed(),
    "installed vellumplot does not key stat marks yet"
  )
  w <- vellumplot::vplot(mtcars) |>
    vellumplot::mark_boxplot(x = factor(cyl), y = mpg, data_id = cyl) |>
    as_widget()
  keys <- w$x$elements$key
  expect_true(all(c("4", "6", "8") %in% keys))
})

test_that("as_widget() argument count is a tripwire (prefer the spec; see CLAUDE.md)", {
  # If this FAILED because you added an argument to as_widget(): pause.
  # as_widget() already carries many behaviour flags. Before adding another,
  # consider whether the behaviour belongs in the vellumplot *spec* (declarative
  # interactivity) instead of as one more imperative widget flag -- see CLAUDE.md
  # ("Interactivity: prefer the spec over new as_widget() flags") and the Phase 6
  # direction in the vellumplot Tier-2 plan. If it is genuinely a widget-local
  # affordance, bump the baseline below by one (and note it in the commit).
  # Interaction-intent flags were removed in favour of declarative interactivity
  # in the plot spec (select_point/condition/filter_by); the baseline is now 24.
  # R-13 grouped the tooltip_*/export_*/navigator_height/mode/raster_threshold/
  # text flags into tooltip_options()/export_options()/navigator_options()/
  # render_options() (the old names ride along in `...`), so the baseline is
  # now 18 (17 named arguments plus `...`).
  expect_lte(length(formals(as_widget)), 18L)
})

test_that("the display list indexes the element table's keys (VR-22)", {
  skip_if_not(.split_render_supported(), "vellum without the split render")
  skip_if_not(
    .display_list_keys_supported(),
    "vellum without scene_display_list(keys =)"
  )
  set.seed(1)
  df <- data.frame(
    x = rnorm(60),
    y = rnorm(60),
    g = rep(c("a", "b"), 30),
    id = 1:60
  )
  df$lbl <- paste0("pt ", df$id)
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id, tooltip = lbl)
  # (f32 coordinates: an older vellum's list has no compact form, VR-18.)
  ro <- render_options(mode = "raster", precision = "f32")
  w <- as_widget(p, render = ro)
  dl <- w$x$displayList
  ek <- .decode_keys_r(w$x$elements$key)
  # The list ships no keys of its own: its records index the element table.
  expect_identical(dl$keys_given, length(ek))
  expect_length(dl$keys, 0L)
  new_keys <- .dl_key_table(dl, ek)[.dl_col(dl$record$key) + 1]
  # The same per-record keys as a list with its own key table (older vellum).
  local_mocked_bindings(.display_list_keys_supported = function() FALSE)
  w_old <- as_widget(p, render = ro)
  dl_old <- w_old$x$displayList
  expect_null(dl_old$keys_given)
  expect_identical(
    new_keys,
    .dl_key_table(dl_old)[.dl_col(dl_old$record$key) + 1]
  )
  # Everything else in the payload is unchanged: the same elements (and so
  # the same hover tooltips), panels and list geometry.
  expect_identical(w$x$elements, w_old$x$elements)
  expect_identical(w$x$panels, w_old$x$panels)
  strip <- function(d) {
    d[c("keys", "keys_given")] <- NULL
    d$record$key <- NULL
    d
  }
  expect_identical(strip(dl), strip(dl_old))
})

test_that("the display list ships compact coordinates by default (VR-18)", {
  skip_if_not(.split_render_supported(), "vellum without the split render")
  skip_if_not(
    .display_list_precision_supported(),
    "vellum without scene_display_list(precision =)"
  )
  set.seed(1)
  df <- data.frame(
    x = rnorm(300),
    y = rnorm(300),
    g = rep(c("a", "b", "c"), 100),
    id = 1:300
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id, size = 1)
  w <- as_widget(p, render = render_options(mode = "raster"))
  w32 <- as_widget(
    p,
    render = render_options(mode = "raster", precision = "f32")
  )
  dl <- w$x$displayList
  dl32 <- w32$x$displayList
  expect_identical(dl$point$cx$type, "u16")
  expect_identical(dl$point$cy$type, "u16")
  expect_identical(dl32$point$cx$type, "f32")
  # Within 0.005 px of the floats; everything else (records, keys, paints,
  # elements, panels) is the same.
  for (f in c("cx", "cy")) {
    expect_lte(
      max(abs(.dl_col(dl$point[[f]]) - .dl_col(dl32$point[[f]]))),
      0.005 + 1e-4
    )
    expect_lte(dl$point[[f]]$step / 2, .COMPACT_COORD_ERROR)
  }
  strip <- function(d) {
    d$point[c("cx", "cy", "r")] <- NULL
    d$rect[c("x", "y", "w", "h")] <- NULL
    d$path$xy <- NULL
    d
  }
  expect_identical(strip(dl), strip(dl32))
  expect_identical(w$x$elements, w32$x$elements)
  expect_identical(w$x$panels, w32$x$panels)
  expect_lt(
    nchar(htmlwidgets:::toJSON(dl), "bytes"),
    nchar(htmlwidgets:::toJSON(dl32), "bytes")
  )
  # An older vellum (no `precision`) ships floats.
  local_mocked_bindings(.display_list_precision_supported = function() FALSE)
  expect_identical(
    as_widget(p, render = render_options(mode = "raster"))$x$displayList,
    dl32
  )
})

test_that(".dl_col() decodes quantised columns (VR-18)", {
  u <- c(0L, 1L, 300L, 65535L)
  col <- list(
    type = "u16",
    n = 4L,
    lo = 10,
    step = 0.25,
    data = base64enc::base64encode(
      writeBin(u, raw(), size = 2, endian = "little")
    )
  )
  expect_equal(.dl_col(col), 10 + u * 0.25)
  b <- as.raw(c(1, 0, 0, 255, 255, 255))
  expect_equal(
    .dl_col(list(
      type = "u24",
      n = 2L,
      lo = 0,
      step = 1,
      data = base64enc::base64encode(b)
    )),
    c(1, 2^24 - 1)
  )
  expect_equal(
    .dl_col(list(
      type = "u8",
      n = 2L,
      lo = -1,
      step = 2,
      data = base64enc::base64encode(as.raw(c(0, 3)))
    )),
    c(-1, 5)
  )
})

test_that("integer display-list keys read back without scientific notation", {
  dl <- list(
    keys = list(
      type = "u32",
      n = 3L,
      data = base64enc::base64encode(
        writeBin(c(5L, 100000L, 2000000L), raw(), size = 4, endian = "little")
      )
    )
  )
  expect_identical(.dl_key_table(dl), c("5", "100000", "2000000"))
  dl2 <- list(keys = character(0), keys_given = 2L)
  expect_identical(.dl_key_table(dl2, c("a", "b")), c("a", "b"))
  expect_error(.dl_key_table(dl2, "a"), "different key table")
})

test_that(".uint_column() round-trips in every form (VW-38)", {
  set.seed(2)
  for (top in c(1L, 2L, 7L, 200L, 255L, 256L, 1800L, 65535L, 70000L, 2^30)) {
    top <- as.integer(top)
    x <- sample(0:top, 300, TRUE)
    x[1] <- top
    for (pack in c(FALSE, TRUE)) {
      col <- .uint_column(x, pack = pack)
      # `.dl_col()` reads the packed form too (VW-64); a u32 comes back double
      expect_equal(.dl_col(col), x)
      if (pack || top <= 65535L) {
        expect_identical(.dl_col(col), x)
      }
      expect_identical(
        !is.null(col$bits),
        pack && !ceiling(log2(top + 1)) %in% c(8, 16, 32)
      )
    }
  }
  r <- .uint_column(rep(c(3L, 0L), each = 100))
  expect_identical(r$rle$values, c(3L, 0L))
})

test_that("tooltip columns encode compactly and decode byte for byte (VW-38)", {
  set.seed(4)
  n <- 2000
  ids <- sample(1e6, n)
  cases <- list(
    key = list(as.character(ids), paste0("pt ", ids), "key"),
    # a large column around the key, with legend-style exceptions (fast path)
    key_legend = list(
      c(as.character(1:6000), paste0("legend:color:", c("a", "b7"))),
      c(paste0("<b>pt ", 1:6000, "</b> é"), "a", "b 7"),
      "key"
    ),
    prefixed_key = list(
      paste0("p1-1:l2:", 1:n),
      paste0("<b>pt ", 1:n, "</b><br>of ", n),
      "key+vb"
    ),
    # (VW-40: binary values)
    values = list(as.character(1:n), paste0("pt ", ids), "vb"),
    html = list(
      as.character(1:n),
      paste0("<i>", sample(letters, n, TRUE), "</i> x = ", round(rnorm(n), 2)),
      NULL
    ),
    unicode_na = list(
      as.character(1:n),
      ifelse(1:n %% 5 == 0, NA, paste0("café ", 1:n, " 日本 😀")),
      "key"
    ),
    leading_zero = list(as.character(1:n), sprintf("id %06d", ids), NULL),
    # every number zero-padded: a template with a fixed width (VW-40)
    all_leading_zero = list(as.character(1:n), sprintf("id 0%06d", ids), NULL),
    free_text = list(
      as.character(1:n),
      vapply(1:n, function(i) paste(sample(letters, 6), collapse = ""), ""),
      "plain"
    ),
    sentinel = list(as.character(1:n), paste0("a\001", 1:n), "plain"),
    repeated = list(
      as.character(1:n),
      sample(c("north", "south", NA, "east"), n, TRUE),
      "dict"
    )
  )
  for (nm in names(cases)) {
    cs <- cases[[nm]]
    e <- .encode_elements(list(key = cs[[1]], tooltip = cs[[2]]))
    tp <- e$tooltip
    n <- length(cs[[1]])
    form <- if (!is.list(tp)) {
      "plain"
    } else if (!is.null(tp$cb)) {
      "dict"
    } else if (!is.null(tp$tpl)) {
      tn <- if (is.list(tp$tn)) tp$tn else list(tp$tn)
      paste(
        vapply(
          tn,
          function(t) if (is.list(t)) paste(names(t), collapse = "") else t,
          ""
        ),
        collapse = "+"
      )
    } else {
      "other"
    }
    if (!is.null(cs[[3]])) {
      expect_identical(form, cs[[3]], label = nm)
    }
    expect_identical(.decode_column_r(tp, n, cs[[1]]), cs[[2]], label = nm)
    expect_lte(
      nchar(htmlwidgets:::toJSON(tp), "bytes"),
      nchar(htmlwidgets:::toJSON(cs[[2]]), "bytes")
    )
  }
})

test_that("zero-padded and decimal numbers template byte for byte (VW-40)", {
  set.seed(40)
  n <- 3000
  ids <- sample(1e6, n)
  form <- function(tp) {
    if (!is.list(tp)) {
      return("plain")
    }
    if (is.null(tp$tpl)) {
      return("dict")
    }
    tn <- if (is.list(tp$tn)) tp$tn else list(tp$tn)
    paste(
      vapply(
        tn,
        function(t) if (is.list(t)) paste(names(t), collapse = "") else t,
        ""
      ),
      collapse = "+"
    )
  }
  cases <- list(
    # one width for the whole stream
    # the key's own integer, padded
    zero_pad = list(sprintf("id %05d", 1:n), "keyw"),
    zero_pad_not_key = list(sprintf("id %05d", ids %% 100000), NULL),
    # widths vary: a typed width column
    mixed_width = list(sprintf("%0*d", 1:n %% 4 + 1, ids %% 1000), NULL),
    # decimals with leading zeros in the fraction ("0.05")
    decimals = list(sprintf("t = %.2f s", (1:n) * 0.05), NULL),
    scientific = list(
      format(
        rnorm(n) * 10^sample(-12:12, n, TRUE),
        scientific = TRUE,
        digits = 4
      ),
      NULL
    ),
    negative = list(
      paste0(
        "v = ",
        sample(-50000:50000, n),
        ".",
        sprintf("%02d", sample(0:99, n, TRUE))
      ),
      NULL
    ),
    dates = list(
      format(
        as.POSIXct("2024-03-05", tz = "UTC") + sample(1e7, n),
        "%Y-%m-%d %H:%M:%S"
      ),
      NULL
    ),
    mixed = list(
      paste0(
        "<b>id ",
        sprintf("%04d", 1:n),
        "</b> x = ",
        round(rnorm(n), 3),
        " (",
        format(runif(n) * 1e-6, scientific = TRUE, digits = 2),
        ")"
      ),
      NULL
    ),
    zeros = list(strrep("0", 1:n %% 9 + 1), NULL)
  )
  for (nm in names(cases)) {
    tip <- cases[[nm]][[1]]
    key <- as.character(1:n)
    tp <- .encode_elements(list(key = key, tooltip = tip))$tooltip
    expect_identical(.decode_column_r(tp, n, key), tip, label = nm)
    if (!is.null(cases[[nm]][[2]])) {
      expect_identical(form(tp), cases[[nm]][[2]], label = nm)
    }
    expect_false(identical(form(tp), "plain"), label = nm)
    expect_lt(
      nchar(htmlwidgets:::toJSON(tp), "bytes"),
      nchar(htmlwidgets:::toJSON(tip), "bytes"),
      label = nm
    )
  }
  # A stream with varying widths ships them as a typed column.
  tp <- .encode_elements(list(
    key = as.character(1:n),
    tooltip = cases$mixed_width[[1]]
  ))$tooltip
  expect_true(is.list(tp$tn$w %||% tp$tn[[1]]$w))
  # Where canonical integers already template a column, nothing changes: no
  # widths are added (the "05" of 1.05 stays in the template text).
  html <- paste0(
    "<i>",
    sample(letters, n, TRUE),
    "</i> x = ",
    round(rnorm(n), 2)
  )
  tp <- .encode_elements(list(key = as.character(1:n), tooltip = html))$tooltip
  expect_false(any(vapply(
    tp$tn,
    function(t) is.list(t) && !is.null(t$w),
    TRUE
  )))
  expect_identical(.decode_column_r(tp, n, as.character(1:n)), html)
  # Runs of more than 9 digits stay text.
  long <- sprintf("acct %012.0f", 1e11 + sample(1e6, n))
  expect_identical(
    .encode_elements(list(key = as.character(1:n), tooltip = long))$tooltip,
    long
  )
})

test_that("integer keys ship their differences as a binary column (VW-40)", {
  set.seed(41)
  n <- 3000
  enc <- function(k) .encode_elements(list(key = k))$key
  # Drawn grouped by colour: ascending runs with a jump back at each group.
  ids <- sample(n)
  grouped <- as.character(c(
    sort(ids[1:1000]),
    sort(ids[1001:2200]),
    sort(ids[2201:n])
  ))
  k <- enc(c(grouped, "legend:color:a", "legend:color:b"))
  expect_false(is.null(k$db))
  expect_null(k$delta)
  expect_identical(sum(k$dv < 0), 2L) # the two jumps back, among the wide gaps
  expect_identical(k$at, c(3000L, 3001L))
  expect_identical(
    .decode_keys_r(k),
    c(grouped, "legend:color:a", "legend:color:b")
  )
  expect_lt(
    nchar(htmlwidgets:::toJSON(k), "bytes"),
    nchar(
      htmlwidgets:::toJSON(c(list(delta = c(1, diff(as.numeric(grouped)))))),
      "bytes"
    ) /
      2
  )
  # A plain sequence collapses to runs.
  s <- enc(as.character(1:n))
  expect_false(is.null(s$db$rle))
  expect_identical(.decode_keys_r(s), as.character(1:n))
  # Prefixed keys keep their runs of prefixes.
  pk <- paste0("p1-1:l", rep(1:2, each = n / 2), ":", c(1:(n / 2), 1:(n / 2)))
  kp <- enc(pk)
  expect_false(is.null(kp$db))
  expect_identical(.decode_keys_r(kp), pk)
  # Shuffled keys, 15-digit keys, a short column: whichever form is smaller,
  # always exact.
  for (kk in list(
    as.character(sample(1e6, n)),
    as.character(1e14 + sample(1e6, n)),
    as.character(c(999999999999990, sample(n))),
    c("5", "7", "6")
  )) {
    e <- enc(kk)
    expect_identical(.decode_keys_r(e), kk)
  }
  # 16-digit integers are not integers to the encoder: plain, or a prefix.
  big <- paste0("12", sprintf("%014.0f", as.numeric(1:n)))
  expect_identical(.decode_keys_r(enc(big)), big)
})

test_that("raster payload tooltips match the scene's (VW-38)", {
  skip_if_not_installed("vellumplot")
  set.seed(6)
  n <- 3000
  df <- data.frame(
    x = rnorm(n),
    y = rnorm(n),
    id = seq_len(n),
    g = sample(c("a", "b"), n, TRUE)
  )
  df$tip <- paste0(
    "<b>pt ",
    df$id,
    "</b><br>",
    ifelse(df$g == "a", "café", "日本")
  )
  df$tip[c(3, 10)] <- NA
  for (tip in c("tip", "g")) {
    df$t <- df[[tip]]
    p <- vellumplot::vplot(df) |>
      vellumplot::mark_point(x = x, y = y, color = g, data_id = id, tooltip = t)
    w <- as_widget(p, render = render_options(mode = "raster"))
    svg <- as_widget(p, render = render_options(mode = "svg"))$x$elements
    keys <- .decode_keys_r(w$x$elements$key)
    got <- .decode_column_r(w$x$elements$tooltip, length(keys), keys)
    expect_identical(got, svg$tooltip[match(keys, svg$key)])
  }
})
