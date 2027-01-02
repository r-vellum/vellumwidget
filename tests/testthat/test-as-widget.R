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
  el <- .decode_elements_r(w$x$elements)
  expect_length(el$key, nrow(df))
  keys <- el$key
  expect_setequal(keys, df$model)
  # tooltip carried per element
  i <- which(keys == "Mazda RX4")
  expect_equal(el$tooltip[i], "Mazda RX4")
  # options round-trip (hover tooltip is interactive-by-default, not a flag)
  expect_equal(w$x$options$selectMode, "multiple")
})

test_that("as_widget() works on a raw vellum scene (no vellumplot)", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      c(0.3, 0.7),
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = c("x", "y")
    ))
  w <- as_widget(scene)
  expect_s3_class(w, "vellumwidget")
  expect_match(w$x$svg, 'data-key="x"', fixed = TRUE)
  expect_setequal(.decode_elements_r(w$x$elements)$key, c("x", "y"))
})

test_that("each widget of a scene in a missing font warns once, in either render mode", {
  fam <- "VellumwidgetNoSuchFamily"
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      c(0.3, 0.7),
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = c("x", "y")
    )) |>
    vellum::vl_draw(vellum::vl_text_grob(
      "label",
      gp = vellum::vl_gpar(fontfamily = fam)
    ))
  n_warnings <- function(expr) {
    n <- 0L
    withCallingHandlers(
      expr,
      warning = function(w) {
        expect_match(conditionMessage(w), fam)
        n <<- n + 1L
        invokeRestart("muffleWarning")
      }
    )
    n
  }
  # the scene is queried, then drawn as one SVG or as SVG and PNG layers
  for (mode in c("svg", "svg", "raster")) {
    expect_identical(
      n_warnings(as_widget(scene, render = render_options(mode = mode))),
      1L
    )
  }
})

test_that("a plot with no interactivity yields a static widget (no keyed elements)", {
  skip_if_not_installed("vellumplot")
  w <- vellumplot::vplot(mtcars) |>
    vellumplot::mark_point(x = wt, y = mpg) |>
    as_widget()
  expect_s3_class(w, "vellumwidget")
  expect_no_match(w$x$svg, "data-key")
  expect_length(.decode_elements_r(w$x$elements), 0L)
})

test_that("host options round-trip into the payload, with their defaults", {
  scene <- one_point_scene()
  opt <- function(o, path) Reduce(function(x, k) x[[k]], path, o)
  w0 <- as_widget(scene)
  o0 <- w0$x$options
  # hover/select/brush/lasso/zoom/axis-zoom are interactive-by-default: the
  # runtime supplies them, so they are not per-widget flags in the payload.
  defaults <- list(
    toolbar = TRUE,
    brush = NULL,
    axisZoom = NULL,
    tooltipDelay = 0,
    tooltipFollow = TRUE,
    tooltipSticky = FALSE,
    hoverMode = "closest",
    crosshair = FALSE,
    legendClick = "select",
    a11y = TRUE,
    alt = NULL, # the scene's own title/desc apply
    "export/filename" = "plot", # the runtime's own fallbacks
    "export/scale" = 1,
    "style/tipBg" = NULL, # unset: the built-in CSS defaults apply
    crosstalk = NULL
  )
  for (nm in names(defaults)) {
    expect_equal(opt(o0, strsplit(nm, "/")[[1]]), defaults[[nm]], info = nm)
  }
  expect_false("tipFontSize" %in% names(o0$style))
  expect_null(w0$dependencies)

  cases <- list(
    list(
      args = list(select_mode = "single"),
      want = list(selectMode = "single")
    ),
    list(args = list(toolbar = FALSE), want = list(toolbar = FALSE)),
    list(
      args = list(
        tooltip = tooltip_options(delay = 250, follow = FALSE, sticky = TRUE)
      ),
      want = list(
        tooltipDelay = 250,
        tooltipFollow = FALSE,
        tooltipSticky = TRUE
      )
    ),
    list(
      args = list(hover_mode = "x", crosshair = TRUE),
      want = list(hoverMode = "x", crosshair = TRUE)
    ),
    list(args = list(hover_mode = "y"), want = list(hoverMode = "y")),
    list(args = list(legend_click = "hide"), want = list(legendClick = "hide")),
    list(args = list(legend_click = "mute"), want = list(legendClick = "mute")),
    list(
      args = list(a11y = FALSE, alt = "A single red point."),
      want = list(a11y = FALSE, alt = "A single red point.")
    ),
    # tooltip style normalises into the tip* CSS vars (colour name -> hex)
    list(
      args = list(
        tooltip = tooltip_options(
          style = list(
            background = "steelblue",
            color = "white",
            fontsize = "14px",
            max_width = "260px"
          )
        )
      ),
      want = list(
        "style/tipBg" = "#4682b4",
        "style/tipFg" = "#ffffff",
        "style/tipFontSize" = "14px",
        "style/tipMaxWidth" = "260px"
      )
    ),
    list(
      args = list(export = export_options(filename = "myplot", scale = 2)),
      want = list("export/filename" = "myplot", "export/scale" = 2)
    ),
    # own-bus linking
    list(
      args = list(group = "mylink"),
      want = list(group = "mylink", crosstalk = NULL)
    ),
    # crosstalk takes a bare group name
    list(args = list(crosstalk = "g"), want = list(crosstalk = "g"))
  )
  for (case in cases) {
    o <- do.call(as_widget, c(list(scene), case$args))$x$options
    for (nm in names(case$want)) {
      expect_equal(opt(o, strsplit(nm, "/")[[1]]), case$want[[nm]], info = nm)
    }
  }

  bad <- list(
    list(select_mode = "nope"),
    list(hover_mode = "diagonal"),
    list(legend_click = "vanish"),
    list(crosstalk = 42)
  )
  for (args in bad) {
    expect_error(do.call(as_widget, c(list(scene), args)))
  }
})

test_that("crosstalk = <group> without the crosstalk package is an error", {
  local_mocked_bindings(.has_crosstalk = function() FALSE)
  expect_snapshot(as_widget(two_point_scene(), crosstalk = "g"), error = TRUE)
  expect_no_error(as_widget(two_point_scene()))
})

test_that("elements carry a device-px bbox for brush/nearest hit-testing", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      c(0.25, 0.75),
      0.5,
      size = vellum::vl_unit(4, "mm"),
      gp = vellum::vl_gpar(fill = "red"),
      key = c("a", "b")
    ))
  w <- as_widget(scene)
  el <- .decode_elements_r(w$x$elements)
  expect_true(all(c("x0", "y0", "x1", "y1") %in% names(el)))
  expect_true(is.numeric(el$x0) && el$x1[1] > el$x0[1] && el$y1[1] > el$y0[1])
  # bbox is in the SVG's viewBox (device-px) space: centre near 0.25*200 = 50
  cx <- (el$x0[1] + el$x1[1]) / 2
  expect_true(abs(cx - 50) < 5)
})

test_that("a widget sized from its scene follows the plot's height", {
  scene <- vellum::vl_scene(2, 1, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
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

test_that("elements carry the mark kind (for constant-size glyphs under zoom)", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      c(0.25, 0.75),
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = c("a", "b")
    ))
  w <- as_widget(scene)
  # the mark kind rides along per element so the runtime can classify glyphs
  el <- .decode_elements_r(w$x$elements)
  expect_true("mark" %in% names(el))
  expect_true(all(el$mark == "point"))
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
  # Replicate the runtime's px -> data inversion (tools/js/srcts/scales.ts) in
  # R, and assert that a mark's device-px centre inverts back to its known data
  # value — across continuous / log10 / date / reverse / coord_flip / facets.
  # This is the end-to-end guard the identity-only JS unit tests can't provide.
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
    e <- .decode_elements_r(w$x$elements)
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
    vellumplot::scale_x_continuous(transform = "log10") |>
    as_widget()
  expect_true(roundtrips(wl, "c", 100, 6))
  # reverse x
  wr <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = a, y = b, data_id = id) |>
    vellumplot::scale_x_continuous(transform = "reverse") |>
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
    vellumplot::scale_x_continuous(transform = scales::transform_log(2)) |>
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
  el <- .decode_elements_r(w$x$elements)
  expect_true("filter_value" %in% names(el))
  i <- which(el$key == "Mazda RX4")
  expect_equal(
    el$filter_value[i],
    df$hp[df$m == "Mazda RX4"]
  )
})

test_that("a plot with no continuous colour scale emits no colorbar", {
  skip_if_not_installed("vellumplot")
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg, m = rownames(mtcars))
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = m) |>
    as_widget()
  expect_null(w$x$colorbar)
  expect_false("filter_value" %in% names(.decode_elements_r(w$x$elements)))
})

test_that("a raw vellum scene (no scales meta) yields no panels payload", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      0.5,
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = "a"
    ))
  expect_null(as_widget(scene)$x$panels)
})


test_that("hover_group is carried into the element table", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      c(0.3, 0.7),
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = c("a", "b"),
      meta = list(list(hover_group = "g"), list(hover_group = "g"))
    ))
  w <- as_widget(scene)
  expect_equal(.decode_elements_r(w$x$elements)$hover_group, c("g", "g"))
})

test_that("a mark's href is carried into the element table as given", {
  scene <- vellum::vl_scene(2, 2, dpi = 100) |>
    vellum::vl_draw(vellum::vl_points_grob(
      c(0.3, 0.7),
      0.5,
      gp = vellum::vl_gpar(fill = "red"),
      key = c("a", "b"),
      meta = list(list(href = "https://example.org/a"), list())
    ))
  w <- as_widget(scene)
  expect_equal(
    .decode_elements_r(w$x$elements)$href,
    c("https://example.org/a", NA)
  )
})

test_that("a vellumplot href = column reaches the element table", {
  skip_if_not_installed("vellumplot")
  df <- data.frame(x = 1:2, y = 1:2, u = c("https://a.org", "/b"))
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, href = u) |>
    as_widget()
  expect_equal(.decode_elements_r(w$x$elements)$href, c("https://a.org", "/b"))
})

test_that("per-element grammar colours flow into the payload, normalised", {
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
  el <- .decode_elements_r(w$x$elements)
  expect_equal(el$hover_color[1], "#ff0000")
  expect_equal(el$selected_color[1], "#333333")
})

test_that("crosstalk = SharedData wires the group + loads crosstalk deps", {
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

test_that("a composition ships the join crosstalk matches on", {
  skip_if_not_installed("crosstalk")
  skip_if_not_installed("vellumplot")
  df <- data.frame(x = 1:3, y = c(2, 1, 3), id = paste0("p", 1:3))
  sd <- crosstalk::SharedData$new(df, key = ~id, group = "ctcomp")
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id)
  w <- as_widget(vellumplot::hconcat(p, p), crosstalk = sd)
  el <- .decode_elements_r(w$x$elements)
  keyed <- !startsWith(el$key, "legend:")
  # every cell's mark keeps its crosstalk key as its join, whatever prefix
  # its own key carries
  expect_setequal(unique(el$join[keyed]), df$id)
  expect_false(any(el$key[keyed] %in% df$id))
  expect_equal(sum(el$join[keyed] == "p1"), 2L)
})

test_that("discrete legend swatches + series membership flow into the payload", {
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
  el <- .decode_elements_r(w$x$elements)
  # swatches carry `legend_for` (and NOT `legend`); marks carry `legend` membership
  is_swatch <- !is.na(el$legend_for)
  has_legend <- !is.na(el$legend)
  expect_equal(sum(is_swatch), nlevels(df$cyl))
  expect_equal(sum(has_legend), nrow(df))
  expect_setequal(el$legend_for[is_swatch], paste0("color:", levels(df$cyl)))
  # no swatch leaks a `legend` membership (the `$`-partial-match trap)
  expect_false(any(is_swatch & has_legend))
})

test_that("size, alpha and binned size legends key their series in the payload", {
  skip_if_not(vellumplot_keys_size_legends(), "vellumplot keys no size legends")
  df <- data.frame(
    wt = mtcars$wt,
    mpg = mtcars$mpg,
    hp = mtcars$hp,
    model = rownames(mtcars),
    cyl = factor(mtcars$cyl)
  )
  base <- vellumplot::vplot(df)
  for (aes in c("size", "alpha")) {
    w <- suppressWarnings(
      base |>
        vellumplot::mark_point(
          x = wt,
          y = mpg,
          !!aes := cyl,
          data_id = model
        ) |>
        as_widget()
    )
    el <- .decode_elements_r(w$x$elements)
    is_swatch <- !is.na(el$legend_for)
    expect_setequal(el$legend_for[is_swatch], paste0(aes, ":", levels(df$cyl)))
    expect_equal(sum(!is.na(el$legend)), nrow(df))
  }
  # a binned size legend: each mark joins the swatch of its bin
  w <- base |>
    vellumplot::mark_point(x = wt, y = mpg, size = hp, data_id = model) |>
    vellumplot::scale_size_binned() |>
    as_widget()
  el <- .decode_elements_r(w$x$elements)
  swatches <- el$legend_for[!is.na(el$legend_for)]
  marks <- el$legend[!is.na(el$legend)]
  expect_length(marks, nrow(df))
  expect_true(all(marks %in% swatches))
  expect_equal(el$legend[match("Mazda RX4", el$key)], "size:(100, 150]")
})

test_that("text = 'native' (default) emits selectable <text>; 'outline' emits glyph paths", {
  scene <- vellum::vl_scene(3, 2, dpi = 96, bg = "white") |>
    vellum::vl_draw(vellum::vl_text_grob(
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

test_that("render_options(id_prefix) names the ids of the widget's SVG", {
  scene <- vellum::vl_scene(3, 2, dpi = 96) |>
    vellum::vl_draw(vellum::vl_rect_grob(gp = vellum::vl_gpar(fill = "red"))) |>
    vellum::vl_describe(title = "A red field")
  ids <- function(svg) {
    regmatches(svg, gregexpr('id="[^"]+"', svg))[[1]]
  }
  # the same scene twice: the same ids, as derived from its content
  expect_identical(ids(as_widget(scene)$x$svg), ids(as_widget(scene)$x$svg))
  one <- as_widget(scene, render = render_options(id_prefix = "chunk-1"))$x$svg
  two <- as_widget(scene, render = render_options(id_prefix = "chunk-2"))$x$svg
  expect_match(one, 'aria-labelledby="chunk-1-t"', fixed = TRUE)
  expect_true(all(startsWith(ids(one), 'id="chunk-1-')))
  expect_length(intersect(ids(one), ids(two)), 0L)
  # a scene that sets its own prefix keeps it
  own <- vellum::vl_describe(scene, id_prefix = "mine")
  expect_match(
    as_widget(own, render = render_options(id_prefix = "chunk-1"))$x$svg,
    'aria-labelledby="mine-t"',
    fixed = TRUE
  )
})

test_that("raster mode's two SVG layers take apart ids under render_options(id_prefix)", {
  skip_if_not_installed("vellumplot")
  p <- vellumplot::vplot(mtcars) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = rownames(mtcars)) |>
    vellumplot::mark_rule(yintercept = 20) |>
    vellumplot::labs(title = "Cars")
  w <- as_widget(p, render = render_options(mode = "raster", id_prefix = "fig"))
  # (the title, description and clip ids; a mark's own `id` is its element
  # id, which no prefix names)
  ids <- function(svg) {
    grep(
      '^id="layer-',
      regmatches(svg, gregexpr('id="[^"]+"', svg))[[1]],
      value = TRUE,
      invert = TRUE
    )
  }
  below <- ids(w$x$svg)
  above <- ids(w$x$above)
  expect_true(length(below) > 0L)
  expect_true(all(startsWith(below, 'id="fig-')))
  expect_true(all(startsWith(above, 'id="fig-a-')))
  expect_length(intersect(below, above), 0L)
})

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
  keys <- .decode_elements_r(w$x$elements)$key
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
  keys <- .decode_elements_r(w$x$elements)$key
  expect_true(all(c("4", "6", "8") %in% keys))
})

test_that("as_widget() argument count is a tripwire (prefer the spec; see CLAUDE.md)", {
  # If this FAILED because you added an argument to as_widget(): pause.
  # as_widget() already carries many behaviour flags. Before adding another,
  # consider whether the behaviour belongs in the vellumplot *spec* (declarative
  # interactivity) instead of as one more imperative widget flag -- see CLAUDE.md
  # ("Interactivity: prefer the spec over new as_widget() flags"). If it is
  # genuinely a widget-local affordance, bump the baseline below by one (and
  # note it in the commit). The baseline is 18: 17 named arguments plus `...`,
  # which carries the soft-deprecated flat option names; grouped settings live
  # in tooltip_options(), export_options(), navigator_options() and
  # render_options().
  expect_lte(length(formals(as_widget)), 18L)
})
