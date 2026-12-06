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
