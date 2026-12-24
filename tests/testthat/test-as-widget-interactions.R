# The declarative-interactivity block travels from the vellumplot spec into the
# widget payload (where the JS runtime enacts it — see tools/js/tests/declarative.test.js).

skip_if_not_installed("vellumplot")

test_that("as_widget() carries a plot's interaction_model in the payload", {
  df <- data.frame(x = 1:10, y = 1:10, g = rep(c("a", "b"), 5))
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      color = vellumplot::condition("hi", g, "grey80")
    ) |>
    vellumplot::select_point("hi", on = "hover")
  w <- as_widget(p)
  ix <- w$x$interactions
  expect_false(is.null(ix))
  expect_length(ix$selections, 1L)
  expect_identical(ix$selections[[1]]$name, "hi")
  expect_identical(ix$selections[[1]]$on, "hover")
  expect_length(ix$conditions, 1L)
  expect_identical(ix$conditions[[1]]$aes, "color")
  expect_identical(ix$conditions[[1]]$if_false, "#cccccc") # normalised to CSS
})

test_that("condition membership tags reach the element metadata", {
  df <- data.frame(x = 1:6, y = 1:6, g = rep(c("a", "b"), 3))
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      color = vellumplot::condition("hi", g, "grey80")
    ) |>
    vellumplot::select_point("hi", on = "hover")
  w <- as_widget(p)
  els <- .decode_elements_r(w$x$elements)
  # columnar payload: the `cond` column is present and tags every point
  expect_true("cond" %in% names(els))
})

test_that("two layers' conditions on one selection and aesthetic keep their own tags", {
  df <- data.frame(x = 1:6, y = 1:6, g = rep(c("a", "b"), 3))
  lab <- data.frame(x = 2, y = 5, g = "a", l = "t")
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      color = vellumplot::condition("pick", g, "grey85")
    ) |>
    vellumplot::mark_text(
      data = lab,
      x = x,
      y = y,
      label = l,
      color = vellumplot::condition("pick", g, "tomato")
    ) |>
    vellumplot::select_point("pick", on = "click")
  ix <- as_widget(p)$x$interactions
  tags <- vapply(ix$conditions, function(cnd) cnd$tag %||% NA_character_, "")
  skip_if(anyNA(tags), "vellumplot predates per-layer condition tags")
  expect_identical(tags, c("pick:color@1", "pick:color@2"))
  expect_identical(
    vapply(ix$conditions, function(cnd) cnd$if_false, ""),
    c("#d9d9d9", "#ff6347")
  )
})

test_that("a per-row if_false ships as CSS colours per condition tag", {
  df <- data.frame(
    x = 1:6,
    y = 1:6,
    g = rep(c("a", "b"), 3),
    id = paste0("p", 1:6),
    col = c("grey80", "red", "#00ff0080", "blue", "grey80", "orange")
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      data_id = id,
      color = vellumplot::condition("pick", g, col)
    ) |>
    vellumplot::select_point("pick", on = "click")
  els <- .decode_elements_r(
    as_widget(p, render = render_options(mode = "svg"))$x$elements
  )
  expect_named(els$cond_value, "pick:color")
  cv <- stats::setNames(els$cond_value[["pick:color"]], els$key)
  expect_identical(
    unname(cv[df$id]),
    c("#cccccc", "#ff0000", "#00ff0080", "#0000ff", "#cccccc", "#ffa500")
  )
  # the legend swatches carry none
  expect_true(all(is.na(cv[startsWith(names(cv), "legend")])))
  # raster mode: the tag's column in a compact encoding
  rw <- as_widget(p, render = render_options(mode = "raster"))$x$elements
  expect_named(rw$cond_value, "pick:color")
  enc <- rw$cond_value[["pick:color"]]
  expect_true(is.list(enc) || is.character(enc))
  # a plot without a per-row if_false ships no cond_value
  p0 <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      data_id = id,
      color = vellumplot::condition("pick", g, "grey80")
    ) |>
    vellumplot::select_point("pick", on = "click")
  expect_null(.decode_elements_r(as_widget(p0)$x$elements)$cond_value)
})

test_that(".meta_cond_value() keeps colours and opacities, one column per tag", {
  v <- list(
    NULL,
    list(`s:color` = "grey80", `s:fill` = "nope"),
    list(`s:color` = NA_character_, `s:fill` = "#123456"),
    list(`s:color` = "red")
  )
  out <- .meta_cond_value(v)
  expect_identical(out$`s:color`, c(NA, "#cccccc", NA, "#ff0000"))
  expect_identical(out$`s:fill`, c(NA, NA, "#123456", NA))
  # a number (a size if_false) is no colour, though col2rgb() would read it
  expect_null(.meta_cond_value(list(list(`s:size` = 3), list(`s:size` = 5))))
  # an alpha tag keeps its opacities, as strings; out of [0, 1] is NA
  out <- .meta_cond_value(list(
    list(`s:alpha` = 0.1),
    NULL,
    list(`s:alpha` = 0.5),
    list(`s:alpha` = 7),
    list(`s:alpha` = NA_real_)
  ))
  expect_identical(out, list(`s:alpha` = c("0.1", NA, "0.5", NA, NA)))
  # next to a colour tag (unlist() makes the numbers strings), with a layer
  # suffix and a cell prefix on the tags
  out <- .meta_cond_value(list(
    list(`cell-1:s:color` = "red", `s:alpha@2` = 0.25),
    list(`cell-1:s:color` = "0.5", `s:alpha@2` = 1)
  ))
  expect_identical(out$`cell-1:s:color`, c("#ff0000", NA))
  expect_identical(out$`s:alpha@2`, c("0.25", "1"))
  expect_true(.cond_tag_is_alpha("my_sel:edge_alpha"))
  expect_false(.cond_tag_is_alpha("alpha:color"))
  expect_null(.meta_cond_value(list(NULL, NULL)))
  expect_null(.meta_cond_value(NULL))
  # each tag's column takes the compact encodings
  n <- 400
  cols <- list(
    key = paste0("k", seq_len(n)),
    cond_value = list(
      `s:color` = rep(c("#ff0000", "#00ff00"), n / 2),
      `t:color` = c("#0000ff", rep(NA, n - 1)),
      `u:color` = rep(NA_character_, n)
    )
  )
  enc <- .encode_elements(cols)$cond_value
  expect_named(enc, c("s:color", "t:color"))
  expect_identical(enc$`s:color`$levels, c("#ff0000", "#00ff00"))
  expect_identical(enc$`t:color`, list(at = 0L, v = "#0000ff"))
})

test_that("a cross-view composition carries join + filt for the target cell", {
  df <- data.frame(x = 1:4, y = 1:4)
  sel <- vellumplot::select_interval("br", on = "x")
  comp <- vellumplot::vconcat(
    vellumplot::vplot(df) |>
      vellumplot::mark_point(x = x, y = y) |>
      vellumplot::add_selection(sel),
    vellumplot::vplot(df) |>
      vellumplot::mark_point(x = x, y = y) |>
      vellumplot::filter_by(sel)
  )
  els <- .decode_elements_r(as_widget(comp)$x$elements)
  expect_true("join" %in% names(els))
  expect_true("filt" %in% names(els))
  # only the filtering cell (cell B) is tagged; both cells carry a join id
  expect_equal(sum(!is.na(els$filt)), nrow(df))
  expect_equal(length(els$join), 2L * nrow(df))
  # keys are unique across cells (no collision in one runtime)
  expect_equal(length(unique(els$key)), length(els$key))
})

test_that("a plot with no declared interaction carries no interactions block", {
  df <- data.frame(x = 1:5, y = 1:5)
  w <- as_widget(vellumplot::vplot(df) |> vellumplot::mark_point(x = x, y = y))
  expect_null(w$x$interactions)
})

# select_interval(encodings =) needs a vellumplot that emits per-element data
# values; CI installs vellumplot from GitHub main, so skip until that is released.
skip_if_no_interval_values <- function() {
  skip_if_not(
    "encodings" %in% names(formals(vellumplot::select_interval)),
    "installed vellumplot predates select_interval(encodings =)"
  )
}

test_that("an interval selection carries its spec record and data values", {
  skip_if_no_interval_values()
  df <- data.frame(
    x = c(1, 5, 9),
    y = c(2, 4, 6),
    g = c("a", "b", "c"),
    d = as.Date("2024-01-01") + c(0, 10, 20)
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      color = vellumplot::condition("br", g, "grey80")
    ) |>
    vellumplot::select_interval("br", encodings = c("x", "y"))
  w <- as_widget(p)
  sel <- w$x$interactions$selections[[1]]
  expect_identical(sel$type, "interval")
  expect_identical(unlist(sel$encodings), c("x", "y"))
  els <- .decode_elements_r(w$x$elements)
  # the marks; a vellumplot that keys the legend swatches of a plot with a
  # selection sends them too, without interval values
  mk <- !startsWith(els$key, "legend:")
  expect_equal(els$ix[mk], df$x)
  expect_equal(els$iy[mk], df$y)
  # the panel axis says which aesthetic it shows
  expect_identical(w$x$panels[[1]]$x$aes, "x")

  # a date axis ships the epoch value; a discrete axis the label + levels
  wd <- as_widget(
    vellumplot::vplot(df) |>
      vellumplot::mark_point(x = d, y = y) |>
      vellumplot::select_interval("br", encodings = "x")
  )
  el_wd <- .decode_elements_r(wd$x$elements)
  expect_equal(el_wd$ix, as.numeric(df$d))
  expect_null(el_wd$iy) # x-only selection: no y values
  wc <- as_widget(
    vellumplot::vplot(df) |>
      vellumplot::mark_bar(x = g, y = y) |>
      vellumplot::select_interval("br")
  )
  expect_setequal(.decode_elements_r(wc$x$elements)$ixd, df$g)
  expect_identical(unlist(wc$x$panels[[1]]$x$levels), c("a", "b", "c"))
})

test_that("a plot without an interval selection ships no interval values", {
  df <- data.frame(x = 1:3, y = 1:3)
  w <- as_widget(
    vellumplot::vplot(df) |>
      vellumplot::mark_point(x = x, y = y) |>
      vellumplot::select_point("p")
  )
  expect_false(any(
    c("ix", "iy", "ixd", "iyd") %in% names(.decode_elements_r(w$x$elements))
  ))
})

# --- bind_scale() / select_interval(bind = "scales") --------------------

test_that("panel descriptors forward a composition cell id", {
  model <- list(
    panels = data.frame(
      name = c("cell-1-panel-1-1", "panel-1-1"),
      px0 = c(10, 10),
      py0 = c(10, 10),
      px1 = c(100, 100),
      py1 = c(50, 50)
    )
  )
  ax <- list(
    type = "continuous",
    transform = "identity",
    data_lo = 0,
    data_hi = 1,
    native_lo = 0,
    native_hi = 1
  )
  sc <- list(cartesian = TRUE, x = ax, y = ax)
  model$panels$meta <- list(
    list(scales = sc, cell = "cell-1"),
    list(scales = sc)
  )
  p <- vellumwidget:::.vellumwidget_panels(model)
  expect_identical(p[[1]]$cell, "cell-1")
  expect_null(p[[2]]$cell)
})

test_that("an overview + detail composition ships per-cell panels and scoped binds", {
  skip_if_not("bind" %in% names(formals(vellumplot::select_interval)))
  df <- data.frame(t = 1:30, v = sin(1:30 / 4))
  brush <- vellumplot::select_interval("brush", encodings = "x")
  cmp <- vellumplot::vconcat(
    vellumplot::vplot(df) |>
      vellumplot::mark_line(x = t, y = v) |>
      vellumplot::add_selection(brush),
    vellumplot::vplot(df) |>
      vellumplot::mark_line(x = t, y = v) |>
      vellumplot::bind_scale(brush)
  )
  w <- as_widget(cmp)
  nm <- vapply(w$x$panels, function(p) p$name, character(1))
  cells <- vapply(w$x$panels, function(p) p$cell, character(1))
  expect_identical(nm, c("cell-1-panel-1-1", "cell-2-panel-1-1"))
  expect_identical(cells, c("cell-1", "cell-2"))
  expect_identical(w$x$interactions$binds[[1]]$cell, "cell-2")
  js <- as.character(htmlwidgets:::toJSON(w$x$interactions))
  expect_match(js, '"cells":["cell-1"]', fixed = TRUE)
  expect_match(w$x$svg, 'data-vellum-pan="cell-2-panel-1-1"', fixed = TRUE)
})

test_that("a condition's if_false colour ships as CSS", {
  df <- data.frame(x = 1:10, y = 1:10, g = rep(c("a", "b"), 5))
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      color = vellumplot::condition("hi", g, "grey80")
    ) |>
    vellumplot::select_point("hi", on = "hover")
  expect_identical(
    as_widget(p)$x$interactions$conditions[[1]]$if_false,
    "#cccccc"
  )
})

test_that("only a colour condition's if_false is read as a colour", {
  df <- data.frame(x = 1:10, y = 1:10, g = rep(c("a", "b"), 5))
  ix <- function(...) {
    p <- vellumplot::vplot(df) |>
      vellumplot::mark_point(x = x, y = y, ...) |>
      vellumplot::select_point("hi")
    as_widget(p)$x$interactions$conditions[[1]]
  }
  a <- ix(alpha = vellumplot::condition("hi", 1, 0.2))
  expect_identical(a$aes, "alpha")
  expect_identical(a$if_false, 0.2)
  # a string col2rgb() would read as a palette colour stays a string
  s <- ix(shape = vellumplot::condition("hi", "circle", "1"))
  expect_identical(s$if_false, "1")
  expect_identical(
    ix(fill = vellumplot::condition("hi", g, "grey80"))$if_false,
    "#cccccc"
  )
  expect_true(.is_colour_aes("color"))
  expect_true(.is_colour_aes("edge_colour"))
  expect_true(.is_colour_aes(NULL))
  expect_false(.is_colour_aes("alpha"))
  expect_false(.is_colour_aes("size"))
})

test_that("a per-row alpha if_false ships as opacities", {
  d <- data.frame(
    x = 1:6,
    y = 1:6,
    id = paste0("p", 1:6),
    af = c(0.1, 0.5, 0.1, 0.5, 0.1, 0.5)
  )
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      data_id = id,
      alpha = vellumplot::condition("s", 1, af)
    ) |>
    vellumplot::select_point("s")
  for (mode in c("svg", "raster")) {
    w <- as_widget(p, render = render_options(mode = mode))
    el <- .decode_elements_r(w$x$elements)
    cv <- el$cond_value$`s:alpha`
    expect_false(is.null(cv), label = mode)
    vals <- if (is.list(cv) && !is.null(cv$levels)) {
      lv <- as.character(cv$levels)
      if (!is.null(cv$rv)) rep(lv[cv$rv + 1L], cv$rl) else cv
    } else {
      as.character(cv)
    }
    keys <- if (is.character(el$key)) el$key else NULL
    if (!is.null(keys)) {
      expect_identical(
        vals[match(d$id, keys)],
        as.character(d$af),
        label = mode
      )
    } else {
      expect_setequal(stats::na.omit(vals), c("0.1", "0.5"))
    }
  }
  # a size if_false stays off the payload
  q <- vellumplot::vplot(d) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      data_id = id,
      size = vellumplot::condition("s", 3, af * 4)
    ) |>
    vellumplot::select_point("s")
  expect_null(.decode_elements_r(as_widget(q)$x$elements)$cond_value)
})

test_that("each composition cell's panel carries its gridline flags", {
  df <- data.frame(t = 1:30, v = sin(1:30 / 4))
  a <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = t, y = v) |>
    vellumplot::theme_minimal()
  b <- a |>
    vellumplot::theme(panel.grid = vellumplot::element_blank())
  model <- vellum::vl_scene_model(
    vellum::as_vellum_scene(vellumplot::vconcat(a, b)),
    meta = "columns"
  )
  p <- vellumwidget:::.vellumwidget_panels(model)
  skip_if(is.null(p[[1]]$x$grid), "vellumplot without panel grid flags")
  expect_identical(p[[1]]$x$grid, list(major = TRUE, minor = TRUE))
  expect_identical(p[[1]]$y$grid, list(major = TRUE, minor = TRUE))
  expect_identical(p[[2]]$x$grid, list(major = FALSE, minor = FALSE))
  expect_identical(p[[2]]$y$grid, list(major = FALSE, minor = FALSE))
})

test_that("a date axis carries the minor breaks and interval of its date_minor_breaks", {
  df <- data.frame(d = as.Date("2020-01-01") + c(0, 20, 40, 60), v = 1:4)
  p <- vellumplot::vplot(df) |> vellumplot::mark_point(x = d, y = v)
  panels <- function(p) {
    vellumwidget:::.vellumwidget_panels(vellum::vl_scene_model(
      vellum::as_vellum_scene(p),
      meta = "columns"
    ))
  }
  # none without it: the runtime draws them midway between the ticks
  x <- panels(p)[[1]]$x
  expect_null(x$minor_interval)
  expect_null(x$minor_breaks)
  x <- panels(p |> vellumplot::scale_x_date(date_minor_breaks = "1 week"))[[
    1
  ]]$x
  skip_if(is.null(x$minor_interval), "vellumplot without minor_interval")
  expect_identical(x$minor_interval, "1 week")
  expect_s3_class(x$minor_breaks, "AsIs")
  expect_true(length(x$minor_breaks) > 1L)
  expect_true(all(diff(as.numeric(x$minor_breaks)) %% 7 == 0))
})

test_that("the payload carries the rects of panels it does not describe", {
  model <- list(
    panels = data.frame(
      name = c(
        "plot-background",
        "panel-1-1",
        "strip-1-1",
        "cell-2-panel-1-1",
        "panel-1-2",
        "axis-x-3",
        "cell-2-axis-y2-1",
        "axis-x-3-3"
      ),
      px0 = c(0, 10, 10, 200.123456, 300, 10, 381, 200),
      py0 = c(0, 20, 5, 20, 20, 280, 20, 280),
      px1 = c(400, 190, 190, 380.987654, 300, 190, 395, 380),
      py1 = c(300, 280, 20, 280, 280, 295, 280, 295)
    )
  )
  described <- list(list(name = "panel-1-1"))
  r <- vellumwidget:::.vellumwidget_panel_rects(model, described)
  # a described panel, the plot background, a strip, the axis viewports (a
  # free-scale facet's included) and an empty rect are left out; the rest is rounded to 0.01 px and stays an array
  expect_identical(as.character(r$name), "cell-2-panel-1-1")
  expect_s3_class(r$name, "AsIs")
  expect_equal(as.numeric(r$px0), 200.12)
  expect_equal(as.numeric(r$px1), 380.99)
  # every panel described, or none at all: nothing to ship
  model$panels <- model$panels[2, ]
  expect_null(vellumwidget:::.vellumwidget_panel_rects(model, described))
  expect_null(vellumwidget:::.vellumwidget_panel_rects(list(panels = NULL)))
  skip_if_not_installed("vellumplot")
  w <- as_widget(
    vellumplot::vplot(mtcars) |>
      vellumplot::mark_point(x = wt, y = mpg) |>
      vellumplot::facet_wrap(~am)
  )
  expect_null(w$x$panelRects)
})

test_that("invalid interaction declarations are errors, not dropped", {
  skip_if_not_installed("vellumplot")
  pc <- vellumplot::vplot(mtcars) |>
    vellumplot::mark_point(
      x = wt,
      y = mpg,
      color = vellumplot::condition("s", factor(cyl), "grey")
    )
  # one name declared two ways (an error from vellumplot > 0.25.1)
  if (exists(".check_selection_conflicts", asNamespace("vellumplot"))) {
    expect_error(
      as_widget(vellumplot::hconcat(
        pc |> vellumplot::select_point("s"),
        pc |> vellumplot::select_point("s", on = "hover")
      )),
      "interaction declarations are invalid"
    )
  }
  # a condition on a selection nobody declares
  expect_error(as_widget(pc), "interaction declarations are invalid")
  # a valid one still ships its block, a raw scene none
  w <- as_widget(pc |> vellumplot::select_point("s"))
  expect_length(w$x$interactions$selections, 1L)
  expect_null(as_widget(vellum::vl_scene(2, 2))$x$interactions)
})
