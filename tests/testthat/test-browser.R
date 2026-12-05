# Real-browser checks (headless Chrome through chromote). They catch what jsdom
# cannot: paint order and layout. Local only -- skipped on CRAN, on CI, and
# wherever chromote or a Chrome binary is missing.

skip_browser <- function() {
  skip_on_cran()
  skip_on_ci()
  skip_if_not_installed("chromote")
  skip_if_not_installed("png")
  skip_if_not_installed("vellumplot")
  chrome <- tryCatch(chromote::find_chrome(), error = function(e) NULL)
  skip_if(is.null(chrome) || !nzchar(chrome), "Chrome not found")
}

open_widget <- function(w) {
  dir <- withr::local_tempdir(.local_envir = parent.frame())
  path <- file.path(dir, "w.html")
  htmlwidgets::saveWidget(w, path, selfcontained = FALSE, libdir = "lib")
  b <- chromote::ChromoteSession$new(width = 900, height = 700)
  withr::defer(b$close(), envir = parent.frame())
  loaded <- b$Page$loadEventFired(wait_ = FALSE)
  b$Page$navigate(paste0("file://", normalizePath(path)), wait_ = FALSE)
  b$wait_for(loaded)
  Sys.sleep(0.5)
  b
}

panel_rect <- function(b, i = 1) {
  js <- sprintf(
    "(function(){var r=document.querySelectorAll('[data-vellum-panel] > [data-vellum-pan]')[%d]
      .parentNode.getBoundingClientRect();return [r.left,r.top,r.width,r.height].join(',')})()",
    i - 1
  )
  as.numeric(strsplit(b$Runtime$evaluate(js)$result$value, ",")[[1]])
}

wheel_in <- function(b, r, n = 4) {
  for (k in seq_len(n)) {
    b$Input$dispatchMouseEvent(
      type = "mouseWheel",
      x = r[1] + r[3] * 0.4,
      y = r[2] + r[4] * 0.5,
      deltaX = 0,
      deltaY = -120
    )
    Sys.sleep(0.1)
  }
  Sys.sleep(0.5)
}

# Share of pixels in the panel (inset 3px from its edges) clearly lighter than
# theme_grey's #ebebeb panel background.
white_share <- function(b, r) {
  shot <- b$Page$captureScreenshot(
    format = "png",
    clip = list(
      x = r[1] + 3,
      y = r[2] + 3,
      width = r[3] - 6,
      height = r[4] - 6,
      scale = 1
    )
  )
  img <- png::readPNG(jsonlite::base64_dec(shot$data))
  mean(img[,, 1] > 0.95 & img[,, 2] > 0.95 & img[,, 3] > 0.95)
}

test_that("VW-17: zoomed re-ticked gridlines paint over the panel background", {
  skip_browser()
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg, model = rownames(mtcars))
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = model) |>
    as_widget()
  b <- open_widget(w)
  r <- panel_rect(b)
  wheel_in(b, r)
  # theme_grey: white gridlines on a grey background, so a zoomed panel with no
  # visible white is one whose re-ticked grid sits under the background.
  expect_gt(white_share(b, r), 0.002)
  state <- b$Runtime$evaluate(
    "(function(){
    var pan = document.querySelector('[data-vellum-pan]'), outer = pan.parentNode;
    var order = [].map.call(outer.children, function (c) {
      return c.hasAttribute('data-vellum-pan') ? 'pan' :
        c.hasAttribute('data-vw-panel-bg') ? 'bg' : (c.getAttribute('class') || c.tagName);
    }).join(',');
    var ticks = [].filter.call(pan.querySelectorAll('g[role=presentation]:not([data-vellum-id])'),
      function (g) { return getComputedStyle(g).display !== 'none'; }).length;
    var redrawn = outer.querySelectorAll('.vellumwidget-retick-tick').length;
    return order + '|' + ticks + '|' + redrawn; })()"
  )$result$value
  parts <- strsplit(state, "|", fixed = TRUE)[[1]]
  expect_identical(parts[1], "bg,vellumwidget-retick-grid,pan")
  expect_identical(parts[2], "0") # no static tick mark left in the pan group
  expect_gt(as.integer(parts[3]), 0) # re-drawn at the new breaks
})

test_that("VW-13: a raster widget decodes the compact index (click selects a point)", {
  skip_browser()
  set.seed(1)
  n <- 25000L
  df <- data.frame(
    x = rnorm(n),
    y = rnorm(n),
    g = sample(letters[1:4], n, TRUE),
    id = seq_len(n)
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id)
  w <- as_widget(p)
  expect_true(w$x$options$raster)
  expect_identical(w$x$elements$mark$levels, "point")
  # the right-most data point (not a legend swatch): isolated, so a click on
  # its centre picks it alone (positions from the scene: with a display list
  # the payload carries no bbox for it)
  el <- vellum::scene_model(vellum::as_vellum_scene(p))$elements
  el <- el[!is.na(el$key), ]
  i <- which.max(ifelse(startsWith(el$key, "legend:"), -Inf, el$x1))
  cx <- (el$x0[i] + el$x1[i]) / 2
  cy <- (el$y0[i] + el$y1[i]) / 2
  b <- open_widget(w)
  xy <- b$Runtime$evaluate(sprintf(
    "(function(){
    var s = document.querySelector('.vellumwidget svg'), p = s.createSVGPoint();
    p.x = %f; p.y = %f; var q = p.matrixTransform(s.getScreenCTM());
    return q.x + ',' + q.y; })()",
    cx,
    cy
  ))$result$value
  xy <- as.numeric(strsplit(xy, ",")[[1]])
  for (type in c("mouseMoved", "mousePressed", "mouseReleased")) {
    b$Input$dispatchMouseEvent(
      type = type,
      x = xy[1],
      y = xy[2],
      button = "left",
      clickCount = 1
    )
    Sys.sleep(0.1)
  }
  Sys.sleep(0.3)
  rings <- b$Runtime$evaluate(
    "document.querySelectorAll('.vellumwidget-fb-sel').length"
  )$result$value
  expect_identical(rings, 1L)
})

test_that("VW-14: a split-render raster widget zooms by axis and re-ticks", {
  skip_browser()
  skip_if_not(.split_render_supported(), "vellum without the split render")
  set.seed(1)
  n <- 25000L
  df <- data.frame(
    x = rnorm(n),
    y = rnorm(n),
    g = sample(letters[1:4], n, TRUE),
    id = seq_len(n)
  )
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id) |>
    as_widget()
  expect_true(w$x$options$raster)
  b <- open_widget(w)
  r <- panel_rect(b)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  expect_identical(
    ev(
      "document.querySelectorAll('[data-vellum-pan] use.vellumwidget-marks').length"
    ),
    1L
  )
  wheel_in(b, r)
  # the pan group carries the zoom; the frame (viewBox) and the axes stay SVG
  sx <- ev(
    "parseFloat(/matrix\\(([-\\d.eE]+)/.exec(document.querySelector('[data-vellum-pan]').getAttribute('transform'))[1])"
  )
  expect_gt(sx, 1.2)
  expect_gt(
    ev("document.querySelectorAll('.vellumwidget-retick-layer text').length"),
    2L
  )
  # the crisp canvas redraws the points, and the scaled mark image is hidden
  expect_identical(
    ev(
      "getComputedStyle(document.querySelector('.vellumwidget-canvas')).display"
    ),
    "block"
  )
  expect_true(ev("!!document.querySelector('svg.vellumwidget-marks-off')"))
  # theme_grey: re-ticked white gridlines show through
  expect_gt(white_share(b, r), 0.0005)
})

test_that("VW-15: the zoomed canvas draws each mark's own colour from the display list", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .display_list_supported(),
    "vellum without the display list"
  )
  set.seed(4)
  n <- 400L
  df <- data.frame(
    x = runif(n),
    y = runif(n),
    g = sample(letters[1:4], n, TRUE),
    id = seq_len(n)
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      color = g,
      shape = g,
      data_id = id,
      size = 4
    )
  # (detail tier off: this checks the canvas, which ~40 marks in view would replace)
  w <- as_widget(
    p,
    render = render_options(mode = "raster", detail_marks = 0),
    elementId = "w1"
  )
  expect_false(is.null(w$x$displayList))
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  pn <- w$x$panels[[1]]
  ev(sprintf(
    "HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f})",
    pn$px0 + 0.3 * (pn$px1 - pn$px0),
    pn$py0 + 0.3 * (pn$py1 - pn$py0),
    0.3 * (pn$px1 - pn$px0),
    0.3 * (pn$py1 - pn$py0)
  ))
  Sys.sleep(0.3)
  expect_identical(
    ev(
      "getComputedStyle(document.querySelector('.vellumwidget-canvas')).display"
    ),
    "block"
  )
  # every drawn mark's centre pixel on the canvas is one of the plot's paints,
  # not a colour read back from the (blurred) image
  px <- ev(
    "(function(){
    var c = document.querySelector('.vellumwidget-canvas'), x = c.getContext('2d');
    var d = x.getImageData(0, 0, c.width, c.height).data, seen = {};
    for (var i = 0; i < d.length; i += 4 * 97) if (d[i + 3] === 255) seen[d[i] + ',' + d[i + 1] + ',' + d[i + 2]] = (seen[d[i] + ',' + d[i + 1] + ',' + d[i + 2]] || 0) + 1;
    return JSON.stringify(seen); })()"
  )
  seen <- jsonlite::fromJSON(px)
  pal <- vapply(
    w$x$displayList$paints$fill,
    function(h) {
      paste(strtoi(substring(h, c(2, 4, 6), c(3, 5, 7)), 16L), collapse = ",")
    },
    ""
  )
  top <- names(sort(unlist(seen), decreasing = TRUE))[1:4]
  expect_true(all(top %in% pal))
  expect_true(ev("!!document.querySelector('svg.vellumwidget-marks-off')"))
})

test_that("VW-15: with many marks in view the exact redraw waits for the zoom to settle", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .display_list_supported(),
    "vellum without the display list"
  )
  set.seed(5)
  n <- 80000L
  df <- data.frame(x = runif(n), y = runif(n), id = seq_len(n))
  # the 2D canvas path (WebGL draws these live, F-25)
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id) |>
    as_widget(elementId = "w1", render = render_options(webgl = "never"))
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  pn <- w$x$panels[[1]]
  # a shallow zoom keeps ~70k marks in view: the image stands in at first ...
  st <- ev(sprintf(
    "(function(){ HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f});
      return getComputedStyle(document.querySelector('.vellumwidget-canvas')).display; })()",
    pn$px0 + 0.05 * (pn$px1 - pn$px0),
    pn$py0 + 0.05 * (pn$py1 - pn$py0),
    0.9 * (pn$px1 - pn$px0),
    0.9 * (pn$py1 - pn$py0)
  ))
  expect_identical(st, "none")
  # ... and the exact canvas replaces it once the view settles
  Sys.sleep(0.6)
  expect_identical(
    ev(
      "getComputedStyle(document.querySelector('.vellumwidget-canvas')).display"
    ),
    "block"
  )
  expect_true(ev("!!document.querySelector('svg.vellumwidget-marks-off')"))
})

test_that("VW-16: zooming in far enough materialises keyed SVG nodes (detail tier)", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .display_list_supported(),
    "vellum without the display list"
  )
  set.seed(6)
  n <- 25000L
  df <- data.frame(
    x = runif(n),
    y = runif(n),
    g = sample(letters[1:4], n, TRUE),
    id = seq_len(n)
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      data_id = id,
      color = vellumplot::condition("pick", g, "grey80")
    ) |>
    vellumplot::select_point("pick", on = "click")
  w <- as_widget(p, elementId = "w1")
  expect_true(w$x$options$raster)
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  pn <- w$x$panels[[1]]
  view <- function(f) {
    ev(sprintf(
      "HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f})",
      pn$px0 + (0.5 - f / 2) * (pn$px1 - pn$px0),
      pn$py0 + (0.5 - f / 2) * (pn$py1 - pn$py0),
      f * (pn$px1 - pn$px0),
      f * (pn$py1 - pn$py0)
    ))
    Sys.sleep(0.5) # past the settle delay
  }
  tier <- function() ev("HTMLWidgets.find('#w1')._test.markTier()")
  nodes <- function() {
    ev("document.querySelectorAll('.vellumwidget-detail [data-key]').length")
  }
  view(0.5)
  expect_identical(tier(), "mid")
  expect_identical(nodes(), 0L)
  view(0.25) # ~1560 of 25k uniform points in view
  expect_identical(tier(), "detail")
  expect_gt(nodes(), 1000L)
  expect_lt(nodes(), 3000L)
  expect_identical(
    ev(
      "getComputedStyle(document.querySelector('.vellumwidget-canvas')).display"
    ),
    "none"
  )
  # click a node: it is selected by class, and the condition greys the rest
  ev(
    "(function(){var n=document.querySelector('.vellumwidget-detail [data-key]'), r=n.getBoundingClientRect(); window.__xy=[r.left+r.width/2, r.top+r.height/2]; return 1})()"
  )
  xy <- as.numeric(strsplit(ev("window.__xy.join(',')"), ",")[[1]])
  for (type in c("mouseMoved", "mousePressed", "mouseReleased")) {
    b$Input$dispatchMouseEvent(
      type = type,
      x = xy[1],
      y = xy[2],
      button = "left",
      clickCount = 1
    )
    Sys.sleep(0.1)
  }
  Sys.sleep(0.3)
  expect_identical(
    ev(
      "document.querySelectorAll('.vellumwidget-detail .vellumwidget-selected').length"
    ),
    1L
  )
  expect_gt(
    ev(
      "[].filter.call(document.querySelectorAll('.vellumwidget-detail [data-key]'), function(n){ return !!n.style.fill; }).length"
    ),
    1000L
  )
  # keyboard focus: the nodes are focusable marks
  expect_gt(
    ev("document.querySelectorAll('.vellumwidget-detail [tabindex]').length"),
    1000L
  )
  # back out: the nodes go and the selection is a ring again
  view(0.6)
  expect_identical(tier(), "mid")
  expect_identical(nodes(), 0L)
  expect_identical(
    ev("document.querySelectorAll('.vellumwidget-fb-sel').length"),
    1L
  )
})

test_that("VW-22: a condition and filter_by() show in the overview and mid tiers", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .display_list_supported(),
    "vellum without the display list"
  )
  set.seed(6)
  n <- 25000L
  df <- data.frame(
    x = runif(n),
    y = runif(n),
    g = sample(letters[1:4], n, TRUE),
    id = seq_len(n)
  )
  members <- jsonlite::toJSON(as.character(df$id[df$x < 0.33]))
  # The canvas's opaque pixel colours, most frequent first.
  canvas_colours <- function(ev) {
    seen <- jsonlite::fromJSON(ev(
      "(function(){
      var c = document.querySelector('.vellumwidget-canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = {};
      for (var i = 0; i < d.length; i += 4 * 13) if (d[i + 3] === 255) { var k = d[i] + ',' + d[i + 1] + ',' + d[i + 2]; seen[k] = (seen[k] || 0) + 1; }
      return JSON.stringify(seen); })()"
    ))
    names(sort(unlist(seen), decreasing = TRUE))
  }
  shown <- function(ev) {
    ev(
      "getComputedStyle(document.querySelector('.vellumwidget-canvas')).display"
    )
  }

  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      data_id = id,
      color = vellumplot::condition("pick", g, "grey80")
    ) |>
    vellumplot::select_point("pick", on = "click")
  w <- as_widget(p, elementId = "w1")
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  expect_identical(shown(ev), "none")
  ev(sprintf("HTMLWidgets.find('#w1')._call('select', %s)", members))
  Sys.sleep(0.3)
  # overview: the canvas replaces the image, two thirds of the marks are grey80
  expect_identical(ev("HTMLWidgets.find('#w1')._test.markTier()"), "overview")
  expect_identical(shown(ev), "block")
  expect_true(ev("!!document.querySelector('svg.vellumwidget-marks-off')"))
  top <- canvas_colours(ev)
  expect_identical(top[1], "204,204,204")
  pal <- vapply(
    w$x$displayList$paints$fill,
    function(h) {
      paste(strtoi(substring(h, c(2, 4, 6), c(3, 5, 7)), 16L), collapse = ",")
    },
    ""
  )
  expect_true(any(top[2:4] %in% pal)) # the members keep their own colour
  # mid: still grey
  pn <- w$x$panels[[1]]
  ev(sprintf(
    "HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f})",
    pn$px0 + 0.25 * (pn$px1 - pn$px0),
    pn$py0 + 0.25 * (pn$py1 - pn$py0),
    0.5 * (pn$px1 - pn$px0),
    0.5 * (pn$py1 - pn$py0)
  ))
  Sys.sleep(0.5)
  expect_identical(ev("HTMLWidgets.find('#w1')._test.markTier()"), "mid")
  expect_identical(canvas_colours(ev)[1], "204,204,204")
  # clearing the selection: back to the image at the overview
  ev("HTMLWidgets.find('#w1')._call('resetZoom')")
  ev("HTMLWidgets.find('#w1')._call('clearSelection')")
  Sys.sleep(0.5)
  expect_identical(shown(ev), "none")
  b$close()

  # filter_by(): the filtered-out right two thirds leave the overview canvas
  w2 <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id, color = g) |>
    vellumplot::select_point("pick", on = "click") |>
    vellumplot::filter_by("pick") |>
    as_widget(elementId = "w1")
  b2 <- open_widget(w2)
  ev2 <- function(js) b2$Runtime$evaluate(js)$result$value
  ev2(sprintf("HTMLWidgets.find('#w1')._call('select', %s)", members))
  Sys.sleep(0.3)
  expect_identical(shown(ev2), "block")
  inked <- function(from, to) {
    ev2(sprintf(
      "(function(){
    var c = document.querySelector('.vellumwidget-canvas'), s = document.querySelector('.vellumwidget svg');
    var v = s.viewBox.baseVal, k = c.width / v.width, x0 = Math.round(k * (%f - v.x)), x1 = Math.round(k * (%f - v.x));
    var d = c.getContext('2d').getImageData(x0, 0, x1 - x0, c.height).data, n = 0;
    for (var i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n; })()",
      from,
      to
    ))
  }
  right <- inked(pn$px0 + 0.5 * (pn$px1 - pn$px0), pn$px1 - 4)
  expect_gt(inked(pn$px0 + 4, pn$px0 + 0.3 * (pn$px1 - pn$px0)), 1000L)
  expect_identical(right, 0L)
})

test_that("VW-46: a per-row if_false paints non-members in the raster tiers", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .display_list_supported(),
    "vellum without the display list"
  )
  set.seed(6)
  n <- 4000L
  df <- data.frame(
    x = runif(n),
    y = runif(n),
    g = sample(letters[1:3], n, TRUE),
    id = seq_len(n)
  )
  df$col <- ifelse(df$y > 0.5, "#ff00ff", "#00ffff")
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      data_id = id,
      color = vellumplot::condition("pick", g, col)
    ) |>
    vellumplot::select_point("pick", on = "click")
  w <- as_widget(
    p,
    elementId = "w1",
    render = render_options(mode = "raster", detail_marks = 0)
  )
  skip_if(
    is.null(w$x$elements$cond_value),
    "vellumplot without per-row if_false colours"
  )
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  colours <- function() {
    seen <- jsonlite::fromJSON(ev(
      "(function(){
      var c = document.querySelector('.vellumwidget-canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = {};
      for (var i = 0; i < d.length; i += 4 * 7) if (d[i + 3] === 255) { var k = d[i] + ',' + d[i + 1] + ',' + d[i + 2]; seen[k] = (seen[k] || 0) + 1; }
      return JSON.stringify(seen); })()"
    ))
    names(sort(unlist(seen), decreasing = TRUE))
  }
  ev(sprintf(
    "HTMLWidgets.find('#w1')._call('select', %s)",
    jsonlite::toJSON(as.character(df$id[df$x < 0.2]))
  ))
  Sys.sleep(0.4)
  expect_identical(ev("HTMLWidgets.find('#w1')._test.markTier()"), "overview")
  expect_setequal(colours()[1:2], c("255,0,255", "0,255,255"))
  pn <- w$x$panels[[1]]
  ev(sprintf(
    "HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f})",
    pn$px0 + 0.4 * (pn$px1 - pn$px0),
    pn$py0 + 0.25 * (pn$py1 - pn$py0),
    0.5 * (pn$px1 - pn$px0),
    0.5 * (pn$py1 - pn$py0)
  ))
  Sys.sleep(0.6)
  expect_identical(ev("HTMLWidgets.find('#w1')._test.markTier()"), "mid")
  expect_setequal(colours()[1:2], c("255,0,255", "0,255,255"))
})

test_that("VW-21: a reference line added after the points is drawn over them", {
  skip_browser()
  skip_if_not(.paint_order_supported(), "vellum without the paint-order split")
  set.seed(7)
  n <- 25000L
  df <- data.frame(
    x = runif(n),
    y = runif(n),
    g = sample(letters[1:4], n, TRUE),
    id = seq_len(n)
  )
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id) |>
    vellumplot::mark_rule(yintercept = 0.5, color = "red", linewidth = 2) |>
    as_widget(elementId = "w1")
  expect_true(w$x$options$raster)
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  pn <- w$x$panels[[1]]
  # Share of pure-red pixels along the rule, across the inner panel width.
  red_share <- function() {
    # the line's on-screen extent, clipped to the panel (its fixed rect)
    q <- as.numeric(strsplit(
      ev(sprintf(
        "(function(){var s=document.querySelector('.vellumwidget-svg-holder svg'),k=s.getBoundingClientRect().width/s.viewBox.baseVal.width,o=s.getBoundingClientRect(),r=document.querySelector('.vellumwidget-above-layer path[stroke=\"#ff0000\"]').getBoundingClientRect();return [o.left+k*%f,o.left+k*%f,r.top+r.height/2].join(',')})()",
        pn$px0,
        pn$px1
      )),
      ","
    )[[1]])
    shot <- b$Page$captureScreenshot(
      format = "png",
      clip = list(
        x = q[1] + 10,
        y = round(q[3]) - 3,
        width = q[2] - q[1] - 20,
        height = 7,
        scale = 1
      )
    )
    img <- png::readPNG(jsonlite::base64_dec(shot$data))
    # the best row of the band (the line's centre row)
    max(vapply(
      seq_len(dim(img)[1]),
      function(i) {
        mean(img[i, , 1] > 0.85 & img[i, , 2] < 0.25 & img[i, , 3] < 0.25)
      },
      0
    ))
  }
  expect_gt(red_share(), 0.95) # overview: over the mark image
  ev(sprintf(
    "HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f})",
    pn$px0 + 0.25 * (pn$px1 - pn$px0),
    pn$py0 + 0.25 * (pn$py1 - pn$py0),
    0.5 * (pn$px1 - pn$px0),
    0.5 * (pn$py1 - pn$py0)
  ))
  Sys.sleep(0.5)
  expect_identical(ev("HTMLWidgets.find('#w1')._test.markTier()"), "mid")
  expect_gt(red_share(), 0.95) # zoomed: over the marks canvas, moved with the panel
  # the layer never takes the pointer: a point under it is still the target
  expect_identical(
    ev(
      "getComputedStyle(document.querySelector('.vellumwidget-above-layer')).pointerEvents"
    ),
    "none"
  )
  # the toolbar's PNG export draws the line over the marks too
  ev(
    "(function(){ window.__png = null; HTMLAnchorElement.prototype.click = function(){ var a = this; if (/\\.png$/.test(a.download)) fetch(a.href).then(function(r){ return r.blob(); }).then(function(bl){ var fr = new FileReader(); fr.onload = function(){ window.__png = fr.result; }; fr.readAsDataURL(bl); }); }; document.querySelector('[data-act=\"png\"]').click(); return 1; })()"
  )
  Sys.sleep(1.5)
  png64 <- ev("window.__png")
  expect_type(png64, "character")
  img <- png::readPNG(jsonlite::base64_dec(sub(
    "^data:image/png;base64,",
    "",
    png64
  )))
  ry <- round(ev(
    "(function(){var s=document.querySelector('.vellumwidget-svg-holder svg'),p=document.querySelector('.vellumwidget-above-layer path[stroke=\"#ff0000\"]'),b=p.getBoundingClientRect(),q=s.getBoundingClientRect();return (b.top+b.height/2-q.top)/q.height*s.viewBox.baseVal.height})()"
  ))
  cols <- round(pn$px0 + 10):round(pn$px1 - 10)
  best <- max(vapply(
    (ry - 3):(ry + 3),
    function(i) {
      mean(
        img[i, cols, 1] > 0.85 & img[i, cols, 2] < 0.25 & img[i, cols, 3] < 0.25
      )
    },
    0
  ))
  expect_gt(best, 0.95)
})

test_that("VW-25: the toolbar export draws the marks as shown (condition, zoom)", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .display_list_supported(),
    "vellum without the display list"
  )
  set.seed(6)
  n <- 25000L
  df <- data.frame(
    x = runif(n),
    y = runif(n),
    g = sample(letters[1:4], n, TRUE),
    id = seq_len(n)
  )
  members <- jsonlite::toJSON(as.character(df$id[df$x < 0.33]))
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      data_id = id,
      color = vellumplot::condition("pick", g, "grey80")
    ) |>
    vellumplot::select_point("pick", on = "click")
  w <- as_widget(p, elementId = "w1")
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  pn <- w$x$panels[[1]]
  export_png <- function() {
    ev(
      "(function(){ window.__png = null; HTMLAnchorElement.prototype.click = function(){ var a = this; if (/\\.png$/.test(a.download)) fetch(a.href).then(function(r){ return r.blob(); }).then(function(bl){ var fr = new FileReader(); fr.onload = function(){ window.__png = fr.result; }; fr.readAsDataURL(bl); }); }; document.querySelector('[data-act=\"png\"]').click(); return 1; })()"
    )
    Sys.sleep(1.5)
    png64 <- ev("window.__png")
    expect_type(png64, "character")
    png::readPNG(jsonlite::base64_dec(sub(
      "^data:image/png;base64,",
      "",
      png64
    )))
  }
  # share of grey80 pixels in a band of the exported panel (scene px = export px)
  grey_share <- function(img, fx0, fx1) {
    cols <- round(pn$px0 + fx0 * (pn$px1 - pn$px0)):round(
      pn$px0 + fx1 * (pn$px1 - pn$px0)
    )
    rows <- round(pn$py0 + 10):round(pn$py1 - 10)
    r <- img[rows, cols, 1]
    g <- img[rows, cols, 2]
    bl <- img[rows, cols, 3]
    mean(abs(r - 0.8) < 0.02 & abs(g - 0.8) < 0.02 & abs(bl - 0.8) < 0.02)
  }
  ev(sprintf("HTMLWidgets.find('#w1')._call('select', %s)", members))
  Sys.sleep(0.3)
  img <- export_png()
  expect_gt(grey_share(img, 0.5, 0.95), 0.5) # non-members exported in the condition colour
  expect_lt(grey_share(img, 0.02, 0.3), 0.05) # members keep their own colour
  # zoomed (mid tier): the export is the exact redraw, so the condition holds
  ev(sprintf(
    "HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f})",
    pn$px0 + 0.2 * (pn$px1 - pn$px0),
    pn$py0 + 0.2 * (pn$py1 - pn$py0),
    0.5 * (pn$px1 - pn$px0),
    0.5 * (pn$py1 - pn$py0)
  ))
  Sys.sleep(0.5)
  expect_identical(ev("HTMLWidgets.find('#w1')._test.markTier()"), "mid")
  img <- export_png()
  expect_gt(grey_share(img, 0.5, 0.95), 0.4)
})

test_that("VW-23: gradient bars (display list v2) reach the detail tier", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .display_list_v2_supported(),
    "vellum without display list v2"
  )
  d <- data.frame(g = letters[1:6], v = c(3, 5, 2, 6, 4, 1), id = 1:6)
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_bar(
      x = g,
      y = v,
      data_id = id,
      fill = vellumplot::linear_gradient(c("gold", "purple"), x2 = 0, y2 = 1)
    )
  w <- as_widget(p, elementId = "w1", render = render_options(mode = "raster"))
  expect_identical(w$x$displayList$version, 2L)
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  pn <- w$x$panels[[1]]
  ev(sprintf(
    "HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f})",
    pn$px0 + 0.2 * (pn$px1 - pn$px0),
    pn$py0 + 0.4 * (pn$py1 - pn$py0),
    0.5 * (pn$px1 - pn$px0),
    0.5 * (pn$py1 - pn$py0)
  ))
  Sys.sleep(0.5)
  expect_identical(ev("HTMLWidgets.find('#w1')._test.markTier()"), "detail")
  expect_true(ev(
    "[].every.call(document.querySelectorAll('.vellumwidget-detail [data-key]'), function(n){ var m = /^url\\(#(.+)\\)$/.exec(n.getAttribute('fill') || ''); return !!m && document.getElementById(m[1]).tagName === 'linearGradient'; })"
  ))
  # the bars are painted: a gold-to-purple pixel range inside the panel
  r <- panel_rect(b)
  shot <- b$Page$captureScreenshot(
    format = "png",
    clip = list(x = r[1], y = r[2], width = r[3], height = r[4], scale = 1)
  )
  img <- png::readPNG(jsonlite::base64_dec(shot$data))
  expect_gt(mean(img[,, 1] > 0.8 & img[,, 3] < 0.4), 0.05) # gold-ish
})

test_that("VW-30: flagged marks are composited in paint order in the mid and detail tiers", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
  # an exact blue disc, a masked gold disc over it (flagged), an exact red disc over that
  s <- vellum::vl_scene(4, 3, dpi = 96, bg = "white") |>
    vellum::draw(vellum::circle_grob(
      0.35,
      0.5,
      r = 0.2,
      gp = vellum::vl_gpar(fill = "blue", col = NA),
      key = "a"
    )) |>
    vellum::push(vellum::vl_viewport(
      mask = vellum::as_mask(vellum::rect_grob(
        gp = vellum::vl_gpar(fill = "black")
      ))
    )) |>
    vellum::draw(vellum::circle_grob(
      0.5,
      0.5,
      r = 0.2,
      gp = vellum::vl_gpar(fill = "gold", col = NA),
      key = "m"
    )) |>
    vellum::pop() |>
    vellum::draw(vellum::circle_grob(
      0.65,
      0.5,
      r = 0.2,
      gp = vellum::vl_gpar(fill = "red", col = NA),
      key = "c"
    ))
  for (dm in c(1L, 100L)) {
    w <- as_widget(
      s,
      elementId = "w1",
      render = render_options(mode = "raster", detail_marks = dm)
    )
    b <- open_widget(w)
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    ev("HTMLWidgets.find('#w1')._test.setView({x:96,y:72,w:192,h:144})")
    Sys.sleep(0.6)
    expect_identical(
      ev("HTMLWidgets.find('#w1')._test.markTier()"),
      if (dm == 1L) "mid" else "detail"
    )
    expect_true(ev("HTMLWidgets.find('#w1')._test.runsAttached()"))
    r <- as.numeric(strsplit(
      ev(
        "(function(){var r=document.querySelector('.vellumwidget-stage').getBoundingClientRect();return [r.left,r.top,r.width,r.height].join(',')})()"
      ),
      ","
    )[[1]])
    shot <- b$Page$captureScreenshot(
      format = "png",
      clip = list(x = r[1], y = r[2], width = r[3], height = r[4], scale = 1)
    )
    img <- png::readPNG(jsonlite::base64_dec(shot$data))
    px <- function(fx, fy) {
      img[round(fy * dim(img)[1]), round(fx * dim(img)[2]), 1:3]
    }
    # scene x 0.425 (gold over blue) and 0.575 (red over gold), at the centre line;
    # the view is x 0.25..0.75, so they sit at 0.35 and 0.65 of the stage
    expect_true(all(abs(px(0.35, 0.5) - c(1, 0.84, 0)) < 0.1)) # gold, not blue
    expect_true(all(abs(px(0.65, 0.5) - c(1, 0, 0)) < 0.1)) # red, not gold
  }
})

test_that("VW-34: a run spanning a pan-group panel and a root panel is drawn once in the detail tier", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
  # cartesian labels last in cell 1 and polar labels first in cell 2 make one
  # run; the polar panel has no pan group, so its <use> goes into the root
  set.seed(1)
  df <- data.frame(x = rnorm(200), y = rnorm(200), id = paste0("p", 1:200))
  lab <- data.frame(
    x = c(-1, 0, 1),
    y = c(1, -1, 0.5),
    id = c("L1", "L2", "L3"),
    l = c("alpha", "beta", "gamma")
  )
  cart <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id) |>
    vellumplot::mark_text(data = lab, x = x, y = y, label = l, data_id = id)
  polar <- vellumplot::vplot(lab) |>
    vellumplot::mark_text(x = x, y = y, label = l, data_id = id) |>
    vellumplot::coord_polar()
  w <- as_widget(
    vellumplot::concat(cart, polar),
    elementId = "w1",
    render = render_options(mode = "raster", detail_marks = 1000)
  )
  expect_identical(w$x$displayList$runs, 1L)
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  ev("HTMLWidgets.find('#w1')._test.setView({x:40,y:40,w:300,h:200})")
  Sys.sleep(0.6)
  expect_identical(ev("HTMLWidgets.find('#w1')._test.markTier()"), "detail")
  hosts <- ev(
    "Array.from(document.querySelectorAll('use.vellumwidget-detail-run')).map(function(u){return (u.closest('[data-vellum-pan]') ? 'pan' : 'root') + (u.hasAttribute('clip-path') ? '+clip' : '')}).sort().join(',')"
  )
  # (the pan group's <use> is clipped to its panel's own area, VW-36)
  expect_identical(hosts, "pan+clip,root+clip")
})

test_that("VW-33: a filter hides a flagged mark in the mid and detail tiers and the export", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
  # an exact blue disc, a masked gold disc over it (flagged), an exact red disc over that
  s <- vellum::vl_scene(4, 3, dpi = 96, bg = "white") |>
    vellum::draw(vellum::circle_grob(
      0.35,
      0.5,
      r = 0.2,
      gp = vellum::vl_gpar(fill = "blue", col = NA),
      key = "a"
    )) |>
    vellum::push(vellum::vl_viewport(
      mask = vellum::as_mask(vellum::rect_grob(
        gp = vellum::vl_gpar(fill = "black")
      ))
    )) |>
    vellum::draw(vellum::circle_grob(
      0.5,
      0.5,
      r = 0.2,
      gp = vellum::vl_gpar(fill = "gold", col = NA),
      key = "m"
    )) |>
    vellum::pop() |>
    vellum::draw(vellum::circle_grob(
      0.65,
      0.5,
      r = 0.2,
      gp = vellum::vl_gpar(fill = "red", col = NA),
      key = "c"
    ))
  for (dm in c(1L, 100L)) {
    w <- as_widget(
      s,
      elementId = "w1",
      render = render_options(mode = "raster", detail_marks = dm)
    )
    expect_length(w$x$flagged$svg, 1L)
    b <- open_widget(w)
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    ev("HTMLWidgets.find('#w1')._test.setView({x:96,y:72,w:192,h:144})")
    Sys.sleep(0.6)
    expect_identical(
      ev("HTMLWidgets.find('#w1')._test.markTier()"),
      if (dm == 1L) "mid" else "detail"
    )
    ev("HTMLWidgets.find('#w1')._call('filter', ['a', 'c'])")
    Sys.sleep(0.6)
    r <- as.numeric(strsplit(
      ev(
        "(function(){var r=document.querySelector('.vellumwidget-stage').getBoundingClientRect();return [r.left,r.top,r.width,r.height].join(',')})()"
      ),
      ","
    )[[1]])
    shot <- b$Page$captureScreenshot(
      format = "png",
      clip = list(x = r[1], y = r[2], width = r[3], height = r[4], scale = 1)
    )
    img <- png::readPNG(jsonlite::base64_dec(shot$data))
    px <- function(fx, fy) {
      img[round(fy * dim(img)[1]), round(fx * dim(img)[2]), 1:3]
    }
    # scene x 0.425, where the gold disc covered the blue one: blue again
    expect_true(all(abs(px(0.35, 0.5) - c(0, 0, 1)) < 0.1))
    if (dm == 1L) {
      # the export redraw hides it too
      out <- ev(
        "(function(){var e=HTMLWidgets.find('#w1')._test.exportMarksImage(2); return e ? e.href.length : 0})()"
      )
      expect_gt(out, 100)
    }
    b$close()
  }
})

test_that("VW-32: a blend-mode run blends with the furniture and marks beneath it", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
  # unkeyed grey ground (furniture), an exact blue disc, a multiplied yellow disc
  s <- vellum::vl_scene(4, 3, dpi = 96, bg = "white") |>
    vellum::draw(vellum::rect_grob(
      gp = vellum::vl_gpar(fill = "#808080", col = NA)
    )) |>
    vellum::draw(vellum::circle_grob(
      0.35,
      0.5,
      r = 0.2,
      gp = vellum::vl_gpar(fill = "blue", col = NA),
      key = "a"
    )) |>
    vellum::push(vellum::vl_viewport(blend = "multiply")) |>
    vellum::draw(vellum::circle_grob(
      0.6,
      0.5,
      r = 0.2,
      gp = vellum::vl_gpar(fill = "yellow", col = NA),
      key = "m"
    )) |>
    vellum::pop()
  w0 <- as_widget(s, render = render_options(mode = "raster"))
  skip_if(is.null(w0$x$displayList$run_blend), "vellum without run_blend")
  for (dm in c(0L, 1L, 100L)) {
    w <- as_widget(
      s,
      elementId = "w1",
      render = render_options(mode = "raster", detail_marks = dm)
    )
    b <- open_widget(w)
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    expect_true(ev("HTMLWidgets.find('#w1')._test.runsAttached()"))
    if (dm > 0L) {
      ev("HTMLWidgets.find('#w1')._test.setView({x:96,y:72,w:192,h:144})")
      Sys.sleep(0.6)
      expect_identical(
        ev("HTMLWidgets.find('#w1')._test.markTier()"),
        if (dm == 1L) "mid" else "detail"
      )
    }
    r <- as.numeric(strsplit(
      ev(
        "(function(){var r=document.querySelector('.vellumwidget-stage').getBoundingClientRect();return [r.left,r.top,r.width,r.height].join(',')})()"
      ),
      ","
    )[[1]])
    shot <- b$Page$captureScreenshot(
      format = "png",
      clip = list(x = r[1], y = r[2], width = r[3], height = r[4], scale = 1)
    )
    img <- png::readPNG(jsonlite::base64_dec(shot$data))
    # scene -> stage fraction (the view is x 0.25..0.75 when zoomed)
    fx <- function(x) if (dm > 0L) (x - 0.25) / 0.5 else x
    px <- function(x, y) {
      img[round(y * dim(img)[1]), round(fx(x) * dim(img)[2]), 1:3]
    }
    # yellow over the grey ground multiplies to dark yellow, not plain yellow
    expect_true(
      all(abs(px(0.7, 0.5) - c(0.5, 0.5, 0)) < 0.08),
      info = paste("detail_marks", dm)
    )
    # yellow over the blue disc multiplies to black
    expect_true(
      all(abs(px(0.5, 0.5) - c(0, 0, 0)) < 0.08),
      info = paste("detail_marks", dm)
    )
    b$close()
  }
})

test_that("VW-38: a raster widget's hover tooltip is the plot's tooltip, byte for byte", {
  skip_browser()
  set.seed(1)
  n <- 25000L
  df <- data.frame(
    x = rnorm(n),
    y = rnorm(n),
    g = sample(letters[1:4], n, TRUE),
    id = seq_len(n)
  )
  df$tip <- paste0("<b>pt ", df$id, "</b><br>café ", df$g, " 日本")
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id, tooltip = tip)
  w <- as_widget(p, render = render_options(mode = "raster"))
  expect_false(is.null(w$x$elements$tooltip$tpl)) # the template form
  el <- vellum::scene_model(vellum::as_vellum_scene(p))$elements
  el <- el[!is.na(el$key), ]
  i <- which.max(ifelse(startsWith(el$key, "legend:"), -Inf, el$x1))
  b <- open_widget(w)
  xy <- b$Runtime$evaluate(sprintf(
    "(function(){
    var s = document.querySelector('.vellumwidget svg'), p = s.createSVGPoint();
    p.x = %f; p.y = %f; var q = p.matrixTransform(s.getScreenCTM());
    return q.x + ',' + q.y; })()",
    (el$x0[i] + el$x1[i]) / 2,
    (el$y0[i] + el$y1[i]) / 2
  ))$result$value
  xy <- as.numeric(strsplit(xy, ",")[[1]])
  b$Input$dispatchMouseEvent(type = "mouseMoved", x = xy[1], y = xy[2])
  Sys.sleep(0.5)
  html <- b$Runtime$evaluate(
    "document.querySelector('.vellumwidget-tip').innerHTML"
  )$result$value
  expect_identical(html, df$tip[as.integer(el$key[i])])
})

test_that("VW-36: a facet panned past its own data shows none of its neighbour's marks", {
  skip_browser()
  skip_if_not(.split_render_supported(), "vellum without the split render")
  # red points in panel B only; panel A is panned onto B's scene region, so
  # an unclipped copy of the mark image (or of a run spanning both panels)
  # there would show B's red marks in A
  set.seed(2)
  df <- data.frame(
    x = runif(300),
    y = runif(300),
    f = rep(c("A", "B"), each = 150),
    id = paste0("p", 1:300)
  )
  lab <- data.frame(
    x = c(0.5, 0.5),
    y = c(0.5, 0.5),
    f = c("A", "B"),
    l = c("aaaa", "bbbb"),
    id = c("LA", "LB")
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id, color = f, size = 3) |>
    vellumplot::mark_text(
      data = lab,
      x = x,
      y = y,
      label = l,
      data_id = id,
      size = 20,
      color = f
    ) |>
    vellumplot::scale_color_manual(values = c(A = "#00000000", B = "red")) |>
    vellumplot::facet_wrap(~f)
  red_in_a <- function(b) {
    r <- panel_rect(b, 1)
    shot <- b$Page$captureScreenshot(
      format = "png",
      clip = list(
        x = r[1] + 2,
        y = r[2] + 2,
        width = r[3] - 4,
        height = r[4] - 4,
        scale = 1
      )
    )
    img <- png::readPNG(jsonlite::base64_dec(shot$data))
    mean(img[,, 1] > 0.8 & img[,, 2] < 0.3 & img[,, 3] < 0.3)
  }
  for (tier in c("overview", "mid", "detail")) {
    w <- as_widget(
      p,
      elementId = "w1",
      render = render_options(
        mode = "raster",
        detail_marks = if (tier == "detail") 5000 else 0
      )
    )
    p1 <- w$x$panels[[1]]
    p2 <- w$x$panels[[2]]
    b <- open_widget(w)
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    v <- as.numeric(strsplit(
      ev("document.querySelector('#w1 svg').getAttribute('viewBox')"),
      "[ ,]+"
    )[[1]])
    z <- if (tier == "overview") 1 else 1.25
    # the reference panel's visible scene region starts at B's left edge
    vx <- p2$px0 - (p1$px0 - v[1]) / z
    ev(sprintf(
      "HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f})",
      vx,
      v[2],
      v[3] / z,
      v[4] / z
    ))
    Sys.sleep(0.6)
    expect_identical(ev("HTMLWidgets.find('#w1')._test.markTier()"), tier)
    expect_lt(red_in_a(b), 0.001)
  }
})

test_that("VW-35: flagged text keeps its pixel size under axis zoom in the mid and detail tiers", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
  set.seed(4)
  df <- data.frame(x = runif(200), y = runif(200), id = paste0("p", 1:200))
  lab <- data.frame(x = 0.5, y = 0.5, l = "MMMM", id = "L1")
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id, color = "grey80") |>
    vellumplot::mark_text(
      data = lab,
      x = x,
      y = y,
      label = l,
      data_id = id,
      size = 14,
      color = "blue"
    )
  # width (px) of the label's blue ink in the panel
  ink_w <- function(b) {
    r <- panel_rect(b, 1)
    shot <- b$Page$captureScreenshot(
      format = "png",
      clip = list(
        x = r[1] + 2,
        y = r[2] + 2,
        width = r[3] - 4,
        height = r[4] - 4,
        scale = 1
      )
    )
    img <- png::readPNG(jsonlite::base64_dec(shot$data))
    dark <- which(
      colSums(img[,, 1] < 0.4 & img[,, 2] < 0.4 & img[,, 3] > 0.6) > 0
    )
    if (length(dark)) diff(range(dark)) + 1 else 0
  }
  for (dm in c(0, 5000)) {
    w <- as_widget(
      p,
      elementId = "w1",
      render = render_options(mode = "raster", detail_marks = dm)
    )
    pn <- w$x$panels[[1]]
    b <- open_widget(w)
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    w1 <- ink_w(b)
    v <- as.numeric(strsplit(
      ev("document.querySelector('#w1 svg').getAttribute('viewBox')"),
      "[ ,]+"
    )[[1]])
    cx <- (pn$px0 + pn$px1) / 2
    cy <- (pn$py0 + pn$py1) / 2
    z <- 4
    ev(sprintf(
      "HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f})",
      cx - (cx - v[1]) / z,
      cy - (cy - v[2]) / z,
      v[3] / z,
      v[4] / z
    ))
    Sys.sleep(0.8)
    expect_identical(
      ev("HTMLWidgets.find('#w1')._test.markTier()"),
      if (dm) "detail" else "mid"
    )
    w4 <- ink_w(b)
    expect_gt(w1, 10)
    expect_lt(abs(w4 / w1 - 1), 0.15)
  }
})

test_that("VW-37: a state on one flagged label leaves the other labels' pixels as they were", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .flagged_layer_supported(),
    "vellum without layer = 'keyed_flagged'"
  )
  set.seed(8)
  df <- data.frame(x = rnorm(300), y = rnorm(300), id = paste0("p", 1:300))
  lab <- data.frame(
    x = c(-1.2, 0, 1.2),
    y = c(1, -1, 0.5),
    id = c("L1", "L2", "L3"),
    l = c("alpha label", "beta label", "gamma label")
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id, color = "grey80") |>
    vellumplot::mark_text(
      data = lab,
      x = x,
      y = y,
      label = l,
      data_id = id,
      size = 13
    )
  w <- as_widget(
    p,
    elementId = "w1",
    render = render_options(mode = "raster", detail_marks = 0)
  )
  skip_if(is.null(w$x$flagged$svg), "no run SVGs")
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  grab <- function() {
    r <- panel_rect(b, 1)
    shot <- b$Page$captureScreenshot(
      format = "png",
      clip = list(x = r[1], y = r[2], width = r[3], height = r[4], scale = 1)
    )
    png::readPNG(jsonlite::base64_dec(shot$data))[,, 1:3]
  }
  v <- as.numeric(strsplit(
    ev("document.querySelector('#w1 svg').getAttribute('viewBox')"),
    "[ ,]+"
  )[[1]])
  ev(sprintf(
    "HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f})",
    v[1] + v[3] / 6,
    v[2] + v[4] / 6,
    v[3] / 1.5,
    v[4] / 1.5
  ))
  Sys.sleep(0.8)
  expect_identical(ev("HTMLWidgets.find('#w1')._test.markTier()"), "mid")
  a <- grab()
  ev(sprintf(
    "HTMLWidgets.find('#w1')._call('filter', %s)",
    jsonlite::toJSON(c(df$id, "L2", "L3"))
  ))
  Sys.sleep(0.8)
  f <- grab()
  # the labels still shown (dark text in the filtered frame) are pixel-identical
  txt <- apply(f, c(1, 2), mean) < 0.6
  expect_gt(sum(txt), 200)
  expect_lt(max(abs(a - f)[cbind(which(txt, arr.ind = TRUE), 1)]), 1 / 255)
  # and the hidden label is gone: its dark pixels changed
  expect_gt(sum(apply(abs(a - f), c(1, 2), max) > 0.3), 100)
})

test_that("VW-44: wheeling past max_zoom stops at it, with the cursor's point held still", {
  skip_browser()
  set.seed(4)
  df <- data.frame(x = runif(200), y = runif(200), id = paste0("p", 1:200))
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id)
  for (mode in c("svg", "raster")) {
    w <- as_widget(
      p,
      elementId = "w1",
      render = render_options(mode = mode, max_zoom = 20)
    )
    b <- open_widget(w)
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    # whole client px: Chrome delivers a mouse event's clientX/Y as integers
    r <- round(panel_rect(b))
    r[3:4] <- r[3:4] - r[3:4] %% 10
    view <- function() {
      ev("JSON.stringify(HTMLWidgets.find('#w1')._test.getView())")
    }
    # the scene point under the cursor, before and after
    at <- sprintf(
      "JSON.stringify(HTMLWidgets.find('#w1')._test.toView(%d, %d))",
      as.integer(r[1] + r[3] * 0.4),
      as.integer(r[2] + r[4] * 0.5)
    )
    v0 <- jsonlite::fromJSON(view())
    p0 <- jsonlite::fromJSON(ev(at))
    wheel_in(b, r, n = 25) # 1.2^25 = 95x requested
    v1 <- jsonlite::fromJSON(view())
    expect_equal(v0$w / v1$w, 20, tolerance = 1e-9, label = paste(mode, "zoom"))
    expect_true(ev(
      "document.getElementById('w1').classList.contains('vellumwidget-zoom-max')"
    ))
    p1 <- jsonlite::fromJSON(ev(at))
    expect_equal(
      c(p1$x, p1$y),
      c(p0$x, p0$y),
      tolerance = 1e-6,
      label = paste(mode, "anchor")
    )
    wheel_in(b, r, n = 5)
    v2 <- jsonlite::fromJSON(view())
    expect_identical(v2, v1, label = paste(mode, "no jitter"))
  }
})

test_that("F-25: WebGL draws a big display list live, and falls back to the canvas", {
  skip_browser()
  skip_if_not(
    .split_render_supported() && .display_list_supported(),
    "vellum without the display list"
  )
  set.seed(5)
  n <- 80000L
  df <- data.frame(
    x = runif(n),
    y = runif(n),
    g = sample(letters[1:3], n, TRUE),
    id = seq_len(n)
  )
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id, alpha = 0.6)
  # one widget per mode, zoomed to the same shallow view and filtered alike;
  # returns its GL state, the marks canvas display and a screenshot of the panel
  run <- function(w, filter = TRUE) {
    b <- open_widget(w)
    on.exit(b$close())
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    if (!ev("!!document.createElement('canvas').getContext('webgl2')")) {
      skip("no WebGL2 in this browser")
    }
    pn <- w$x$panels[[1]]
    view <- sprintf(
      "{x:%f,y:%f,w:%f,h:%f}",
      pn$px0 + 0.05 * (pn$px1 - pn$px0),
      pn$py0 + 0.05 * (pn$py1 - pn$py0),
      0.9 * (pn$px1 - pn$px0),
      0.9 * (pn$py1 - pn$py0)
    )
    # the gl layer's display straight after the view change (no settle)
    now <- ev(sprintf(
      "(function(){ HTMLWidgets.find('#w1')._test.setView(%s);
      var g = document.querySelector('.vellumwidget-gl'); return g ? getComputedStyle(g).display : 'absent'; })()",
      view
    ))
    if (filter) {
      keys <- paste0("['", paste(seq(1, n, by = 3), collapse = "','"), "']")
      ev(sprintf("HTMLWidgets.find('#w1')._call('filter', %s)", keys))
    }
    Sys.sleep(0.8)
    st <- jsonlite::fromJSON(ev(
      "JSON.stringify(HTMLWidgets.find('#w1')._test.glState())"
    ))
    r <- jsonlite::fromJSON(ev(
      "JSON.stringify((function(){var r=document.querySelector('.vellumwidget svg').getBoundingClientRect(); return [r.left, r.top, r.width, r.height];})())"
    ))
    shot <- b$Page$captureScreenshot(
      format = "png",
      clip = list(x = r[1], y = r[2], width = r[3], height = r[4], scale = 1)
    )
    list(
      now = now,
      gl = st,
      canvas = ev(
        "getComputedStyle(document.querySelector('.vellumwidget-canvas')).display"
      ),
      img = png::readPNG(jsonlite::base64_dec(shot$data))
    )
  }
  a <- run(as_widget(p, elementId = "w1"))
  # GL draws the shallow zoom at once, where the canvas waits (VW-15) ...
  expect_identical(a$now, "block")
  expect_true(a$gl$on)
  expect_null(a$gl$why)
  expect_identical(a$canvas, "none")
  # ... and after a filter its pixels match the 2D canvas's
  c <- run(as_widget(
    p,
    elementId = "w1",
    render = render_options(webgl = "never")
  ))
  expect_identical(c$gl$why, "never")
  expect_identical(c$canvas, "block")
  expect_identical(dim(a$img), dim(c$img))
  differ <- mean(apply(abs(a$img[,, 1:3] - c$img[,, 1:3]), c(1, 2), max) > 0.12)
  expect_lt(differ, 0.03)

  # keyed lines (paths, F-29) are drawn by WebGL too, matching the canvas
  small <- data.frame(
    x = sort(runif(400)),
    y = runif(400),
    id = seq_len(400),
    grp = rep(c("p", "q"), 200)
  )
  lp <- vellumplot::vplot(small) |>
    vellumplot::mark_point(x = x, y = y, data_id = id) |>
    vellumplot::mark_line(
      x = x,
      y = y,
      data_id = grp,
      group = grp,
      linewidth = 1.2
    )
  r2 <- run(
    as_widget(
      lp,
      elementId = "w1",
      render = render_options(
        mode = "raster",
        webgl = "always",
        detail_marks = 0
      )
    ),
    filter = FALSE
  )
  expect_true(r2$gl$on)
  expect_null(r2$gl$why)
  r2c <- run(
    as_widget(
      lp,
      elementId = "w1",
      render = render_options(
        mode = "raster",
        webgl = "never",
        detail_marks = 0
      )
    ),
    filter = FALSE
  )
  differ2 <- mean(
    apply(abs(r2$img[,, 1:3] - r2c$img[,, 1:3]), c(1, 2), max) > 0.12
  )
  expect_lt(differ2, 0.05)
  # filled polygons with holes and a translucent path crossing itself: holes
  # stay empty, and the crossing is covered once (review of #125)
  sq <- function(cx, cy, r) {
    data.frame(x = cx + c(-r, r, r, -r), y = cy + c(-r, -r, r, r))
  }
  holes <- do.call(
    rbind,
    lapply(1:12, function(k) {
      rbind(
        cbind(sq(k %% 4, k %/% 4, 0.4), id = k, sub = 1),
        cbind(sq(k %% 4, k %/% 4, 0.2), id = k, sub = 2)
      )
    })
  )
  tt <- seq(0, 4 * pi, length.out = 300)
  loop <- data.frame(x = 1.5 + sin(tt) + tt / 6 - 1, y = 1 + cos(tt))
  hp <- vellumplot::vplot(holes) |>
    vellumplot::mark_polygon(
      x = x,
      y = y,
      group = id,
      subgroup = sub,
      data_id = id,
      fill = "steelblue",
      color = "black",
      alpha = 0.7
    ) |>
    vellumplot::mark_path(
      data = loop,
      x = x,
      y = y,
      data_id = "loop",
      linewidth = 5,
      alpha = 0.5,
      color = "black"
    )
  r4 <- run(
    as_widget(
      hp,
      elementId = "w1",
      render = render_options(
        mode = "raster",
        webgl = "always",
        detail_marks = 0
      )
    ),
    filter = FALSE
  )
  expect_true(r4$gl$on)
  r4c <- run(
    as_widget(
      hp,
      elementId = "w1",
      render = render_options(
        mode = "raster",
        webgl = "never",
        detail_marks = 0
      )
    ),
    filter = FALSE
  )
  differ4 <- mean(
    apply(abs(r4$img[,, 1:3] - r4c$img[,, 1:3]), c(1, 2), max) > 0.12
  )
  expect_lt(differ4, 0.02)
  # a dashed (keyed) line stays on the canvas, and says why; an unkeyed line
  # is furniture, not in the list
  w3 <- vellumplot::vplot(small) |>
    vellumplot::mark_point(x = x, y = y, data_id = id) |>
    vellumplot::mark_line(
      x = x,
      y = y,
      data_id = grp,
      group = grp,
      linetype = "dashed"
    ) |>
    as_widget(
      elementId = "w1",
      render = render_options(
        mode = "raster",
        webgl = "always",
        detail_marks = 0
      )
    )
  r3 <- run(w3, filter = FALSE)
  expect_identical(r3$gl$why, "dashes")
  expect_false(r3$gl$on)
  expect_identical(r3$canvas, "block")
})

test_that("VW-87: wheel zoom moves every panel of an inset over a plot with marginals", {
  skip_browser()
  mt <- transform(mtcars, id = rownames(mtcars), cyl = factor(cyl))
  a <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = wt, y = mpg, color = cyl, data_id = id) |>
    vellumplot::add_marginal()
  bb <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = hp, y = qsec, data_id = id)
  x <- vellumplot::inset(a, bb, left = 0.6, bottom = 0.6, right = 1, top = 1)
  for (mode in c("svg", "raster")) {
    # (the inset is too short for its x-axis title)
    w <- suppressWarnings(as_widget(
      x,
      elementId = "w1",
      render = render_options(mode = mode)
    ))
    b <- open_widget(w)
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    expect_true(
      ev("HTMLWidgets.find('#w1')._test.axisZoomActive()"),
      label = mode
    )
    wheel_in(b, round(panel_rect(b)))
    tf <- ev(
      "JSON.stringify([].map.call(document.querySelectorAll('#w1 [data-vellum-pan]'), function(g){return g.getAttribute('transform')||''}))"
    )
    tf <- jsonlite::fromJSON(tf)
    expect_length(tf, 2L)
    # each panel's own pan transform scales up
    sx <- as.numeric(sub("^matrix\\(([-0-9.e]+) .*", "\\1", tf))
    expect_true(all(sx > 1.1), label = paste(mode, paste(tf, collapse = " ")))
  }
})

test_that("VW-94: marginal strips follow their panel's axis zoom", {
  skip_browser()
  mt <- transform(mtcars, id = rownames(mtcars))
  base <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = id)
  # a histogram draws each bar in its own clip group: every bar moves
  for (type in c("density", "histogram")) {
    p <- vellumplot::add_marginal(base, type = type)
    for (mode in c("svg", "raster")) {
      lab <- paste(type, mode)
      w <- as_widget(p, elementId = "w1", render = render_options(mode = mode))
      b <- open_widget(w)
      ev <- function(js) b$Runtime$evaluate(js)$result$value
      expect_true(
        ev("HTMLWidgets.find('#w1')._test.axisZoomActive()"),
        label = lab
      )
      wheel_in(b, round(panel_rect(b)))
      num <- function(t) {
        as.numeric(strsplit(gsub("matrix\\(|\\)", "", t), " ")[[1]])
      }
      # the transforms of every drawn piece of a strip, and whether each sits
      # in a moved wrapper inside its clip group
      strip <- function(side) {
        jsonlite::fromJSON(ev(sprintf(
          "(function(){var s=document.querySelector('#w1 svg [data-vellum-panel=\"marginal-%s\"]');return JSON.stringify([].map.call(s.querySelectorAll('path'),function(n){var g=n.closest('.vellumwidget-marginal-pan');return g&&g.parentNode.closest('[clip-path]')?g.getAttribute('transform')||'':'none'}))})()",
          side
        )))
      }
      pan <- num(ev(
        "document.querySelector('#w1 [data-vellum-pan=\"panel-1-1\"]').getAttribute('transform')"
      ))
      expect_gt(pan[1], 1.1)
      top <- strip("top")
      right <- strip("right")
      if (type == "histogram") {
        expect_gt(length(top), 3L)
      }
      # every piece of a strip moves the same way
      expect_length(unique(top), 1L)
      expect_length(unique(right), 1L)
      top <- num(top[1])
      right <- num(right[1])
      # the top strip moves along x as the panel does, and not along y
      expect_equal(top[c(1, 5)], pan[c(1, 5)], tolerance = 1e-6, label = lab)
      expect_equal(top[c(4, 6)], c(1, 0), label = lab)
      # the right strip along y
      expect_equal(right[c(4, 6)], pan[c(4, 6)], tolerance = 1e-6, label = lab)
      expect_equal(right[c(1, 5)], c(1, 0), label = lab)
    }
  }
})

test_that("VW-94: raster mode with no keyed marks zooms by axis", {
  skip_browser()
  p <- vellumplot::vplot(faithful) |>
    vellumplot::mark_point(x = eruptions, y = waiting)
  w <- as_widget(p, elementId = "w1", render = render_options(mode = "raster"))
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  expect_true(ev("HTMLWidgets.find('#w1')._test.axisZoomActive()"))
  vb0 <- ev("document.querySelector('#w1 svg').getAttribute('viewBox')")
  wheel_in(b, round(panel_rect(b)))
  # the frame holds still (no viewBox zoom); the panel's pan group scales
  expect_identical(
    ev("document.querySelector('#w1 svg').getAttribute('viewBox')"),
    vb0
  )
  tf <- ev(
    "document.querySelector('#w1 [data-vellum-pan=\"panel-1-1\"]').getAttribute('transform')"
  )
  expect_gt(as.numeric(sub("^matrix\\(([-0-9.e]+) .*", "\\1", tf)), 1.1)
})

test_that("VW-93: a value label passes hover to its bar and never shows its key", {
  skip_browser()
  d <- data.frame(x = c("a", "b", "c"), y = c(3, 5, 4))
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_bar(x = x, y = y, tooltip = paste("bar", x)) |>
    vellumplot::mark_text(x = x, y = y / 2, label = y) |>
    vellumplot::mark_text(x = x, y = y + 0.6, label = x) |>
    vellumplot::mark_text(
      x = x,
      y = y / 4,
      label = x,
      data_id = paste0("id-", x)
    ) |>
    vellumplot::select_point("s")
  for (mode in c("svg", "raster")) {
    w <- as_widget(p, elementId = "w1", render = render_options(mode = mode))
    b <- open_widget(w)
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    ev(
      "window.__calls=[]; HTMLWidgets.shinyMode=true; window.Shiny={setInputValue:function(n,v){window.__calls.push([n.split(':')[0],v])}}; 1"
    )
    # client centre of a mark from its scene box
    centre <- function(key) {
      as.numeric(strsplit(
        ev(sprintf(
          "(function(){var s=document.querySelector('#w1 svg'),r=s.getBoundingClientRect(),vb=s.viewBox.baseVal,k=Math.min(r.width/vb.width,r.height/vb.height),m=HTMLWidgets.find('#w1')._test.meta('%s');return [r.left+(r.width-vb.width*k)/2+((m.x0+m.x1)/2-vb.x)*k, r.top+(r.height-vb.height*k)/2+((m.y0+m.y1)/2-vb.y)*k].join(',')})()",
          key
        )),
        ","
      )[[1]])
    }
    tip <- function(key) {
      p <- centre(key)
      b$Input$dispatchMouseEvent(
        type = "mouseMoved",
        x = p[1] - 30,
        y = p[2] - 30
      )
      Sys.sleep(0.1)
      b$Input$dispatchMouseEvent(type = "mouseMoved", x = p[1], y = p[2])
      Sys.sleep(0.4)
      ev(
        "(function(){var t=document.querySelector('#w1 .vellumwidget-tip');return t.classList.contains('vellumwidget-show')?t.textContent:''})()"
      )
    }
    # the value label inside bar 2: the bar's tooltip
    expect_identical(tip("p1-1:l2:2"), "bar b", label = mode)
    # the category label above bar 2, over nothing: no tooltip, never its key
    expect_identical(tip("p1-1:l3:2"), "", label = mode)
    # a label with a data_id is hovered itself and shows its key, as before
    expect_identical(tip("id-b"), "id-b", label = mode)
    # and `input$<id>_hover` reports it
    expect_identical(
      ev(
        "JSON.stringify(window.__calls.filter(function(c){return c[0]==='w1_hover'}).pop()[1])"
      ),
      '"id-b"',
      label = mode
    )
    # a value label in bar 2 reports the bar
    tip("p1-1:l2:2")
    expect_identical(
      ev(
        "JSON.stringify(window.__calls.filter(function(c){return c[0]==='w1_hover'}).pop()[1])"
      ),
      '"p1-1:l1:2"',
      label = mode
    )
  }
})

# Bars with tooltips, a value label and a label box inside each bar, and a
# text label and a label box above it (over nothing), none with a tooltip or
# a data_id: layers 2-5 are tip-less labels keyed by vellumplot's made-up key.
tipless_label_plot <- function() {
  d <- data.frame(x = c("a", "b", "c"), y = c(3, 5, 4))
  vellumplot::vplot(d) |>
    vellumplot::mark_bar(x = x, y = y, tooltip = paste("bar", x)) |>
    vellumplot::mark_text(x = x, y = y / 2, label = y) |>
    vellumplot::mark_text(x = x, y = y + 0.5, label = x) |>
    vellumplot::mark_label(x = x, y = y * 0.8, label = paste0("L", x)) |>
    vellumplot::mark_label(x = x, y = y + 1.2, label = paste0("T", x)) |>
    vellumplot::select_point("s")
}

# Client centre of a mark, from its scene box.
mark_centre <- function(b, key) {
  as.numeric(strsplit(
    b$Runtime$evaluate(sprintf(
      "(function(){var s=document.querySelector('#w1 svg'),r=s.getBoundingClientRect(),vb=s.viewBox.baseVal,k=Math.min(r.width/vb.width,r.height/vb.height),m=HTMLWidgets.find('#w1')._test.meta('%s');return [r.left+(r.width-vb.width*k)/2+((m.x0+m.x1)/2-vb.x)*k, r.top+(r.height-vb.height*k)/2+((m.y0+m.y1)/2-vb.y)*k].join(',')})()",
      key
    ))$result$value,
    ","
  )[[1]])
}

test_that("VW-96: a label box without a tooltip passes hover to its bar and never shows its key", {
  skip_browser()
  for (mode in c("svg", "raster")) {
    w <- as_widget(
      tipless_label_plot(),
      elementId = "w1",
      render = render_options(mode = mode)
    )
    b <- open_widget(w)
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    tip <- function(key) {
      p <- mark_centre(b, key)
      b$Input$dispatchMouseEvent(
        type = "mouseMoved",
        x = p[1] - 30,
        y = p[2] - 30
      )
      Sys.sleep(0.1)
      b$Input$dispatchMouseEvent(type = "mouseMoved", x = p[1], y = p[2])
      Sys.sleep(0.4)
      ev(
        "(function(){var t=document.querySelector('#w1 .vellumwidget-tip');return t.classList.contains('vellumwidget-show')?t.textContent:''})()"
      )
    }
    expect_identical(
      ev("HTMLWidgets.find('#w1')._test.meta('p1-1:l4:2').mark"),
      "roundrect",
      label = mode
    )
    # the label box inside bar 2: the bar's tooltip
    expect_identical(tip("p1-1:l4:2"), "bar b", label = mode)
    # the label box above bar 2, over nothing: no tooltip, never its key
    expect_identical(tip("p1-1:l5:2"), "", label = mode)
  }
})

test_that("VW-95: screen readers read a tip-less label's text, never its key", {
  skip_browser()
  w <- as_widget(tipless_label_plot(), elementId = "w1")
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  name <- function(key) {
    ev(sprintf(
      "document.querySelector('#w1 svg [data-key=\"%s\"]').getAttribute('aria-label')",
      key
    ))
  }
  expect_identical(name("p1-1:l1:2"), "bar b")
  expect_identical(name("p1-1:l2:2"), "5") # a text mark: its text
  expect_identical(name("p1-1:l3:2"), "b")
  expect_identical(name("p1-1:l4:2"), "Lb") # a label box: the text it holds
  expect_identical(name("p1-1:l5:2"), "Tb")
  # no name, data-table row or cell reads a made-up key of a label layer
  texts <- jsonlite::fromJSON(ev(
    "JSON.stringify([].map.call(document.querySelectorAll('#w1 [aria-label]'),function(n){return n.getAttribute('aria-label')}).concat([].map.call(document.querySelectorAll('#w1 table.vellumwidget-data-table th, #w1 table.vellumwidget-data-table td'),function(n){return n.textContent})))"
  ))
  expect_false(any(grepl("p1-1:l[2-5]:", texts)))
  expect_true(all(c("Lb", "Tb", "5") %in% texts))
  # Enter on a focused tip-less label selects what a click on it selects:
  # the bar beneath the value label, the label itself over nothing (VW-97)
  enter <- function(key) {
    jsonlite::fromJSON(ev(sprintf(
      "(function(){var w=document.querySelector('#w1'),n=w.querySelector('svg [data-key=\"%s\"]');n.focus();w.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));var s=JSON.stringify(HTMLWidgets.find('#w1')._test.selectedKeys());w.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return s})()",
      key
    )))
  }
  expect_identical(enter("p1-1:l2:2"), "p1-1:l1:2")
  expect_identical(enter("p1-1:l4:2"), "p1-1:l1:2")
  expect_identical(enter("p1-1:l5:2"), "p1-1:l5:2")
})

test_that("VW-95: a widget drawn while hidden still names its label boxes", {
  skip_browser()
  w <- as_widget(tipless_label_plot(), elementId = "w1")
  w <- htmlwidgets::prependContent(
    w,
    htmltools::tags$style("#htmlwidget_container{display:none}")
  )
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  name <- function(key) {
    ev(sprintf(
      "document.querySelector('#w1 svg [data-key=\"%s\"]').getAttribute('aria-label')",
      key
    ))
  }
  expect_identical(name("p1-1:l4:2"), "Lb")
  ev(
    "document.getElementById('htmlwidget_container').style.display='block'; window.dispatchEvent(new Event('resize')); 1"
  )
  Sys.sleep(0.7)
  expect_identical(name("p1-1:l4:2"), "Lb")
  expect_identical(name("p1-1:l5:2"), "Tb")
})

test_that("VW-97: a click on a tip-less label selects the bar beneath it", {
  skip_browser()
  for (mode in c("svg", "raster")) {
    w <- as_widget(
      tipless_label_plot(),
      elementId = "w1",
      render = render_options(mode = mode)
    )
    b <- open_widget(w)
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    click <- function(key) {
      p <- mark_centre(b, key)
      b$Input$dispatchMouseEvent(type = "mouseMoved", x = p[1], y = p[2])
      for (ty in c("mousePressed", "mouseReleased")) {
        b$Input$dispatchMouseEvent(
          type = ty,
          x = p[1],
          y = p[2],
          button = "left",
          clickCount = 1
        )
      }
      Sys.sleep(0.3)
      sel <- ev(
        "JSON.stringify(HTMLWidgets.find('#w1')._test.selectedKeys())"
      )
      # clear for the next click
      ev(
        "HTMLWidgets.find('#w1')._test.selectedKeys().length && document.querySelector('#w1 svg').dispatchEvent(new MouseEvent('click',{bubbles:true}))"
      )
      Sys.sleep(0.3)
      jsonlite::fromJSON(sel)
    }
    # the value label and the label box inside bar 2 select the bar
    expect_identical(click("p1-1:l2:2"), "p1-1:l1:2", label = mode)
    expect_identical(click("p1-1:l4:2"), "p1-1:l1:2", label = mode)
    # a label over nothing is clicked itself
    expect_identical(click("p1-1:l3:2"), "p1-1:l3:2", label = mode)
  }
})

test_that("VW-99: a hover lookup pending at pointerleave does not hover after it", {
  skip_browser()
  for (mode in c("svg", "raster")) {
    w <- as_widget(
      tipless_label_plot(),
      elementId = "w1",
      render = render_options(mode = mode)
    )
    b <- open_widget(w)
    # a pointermove whose lookup waits for the next frame (over a tip-less
    # label in SVG mode, or in open space just right of bar 2), then, in the
    # same task, a pointerleave (`leave = false`: no leave, the control)
    hovered <- function(over_label, leave) {
      b$Runtime$evaluate(
        sprintf(
          "(function(){var w=document.querySelector('#w1'),s=w.querySelector('svg'),m=HTMLWidgets.find('#w1')._test.meta('p1-1:l1:2'),r=s.getBoundingClientRect(),vb=s.viewBox.baseVal,k=Math.min(r.width/vb.width,r.height/vb.height);var cx=r.left+(r.width-vb.width*k)/2+(m.x1+3-vb.x)*k,cy=r.top+(r.height-vb.height*k)/2+((m.y0+m.y1)/2-vb.y)*k,t=s;var n=%s?s.querySelector('[data-key=\"p1-1:l2:2\"]'):null;if(n){var q=n.getBoundingClientRect();cx=q.left+q.width/2;cy=q.top+q.height/2;t=n;}t.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:cx,clientY:cy}));if(%s)s.dispatchEvent(new PointerEvent('pointerleave'));return new Promise(function(res){requestAnimationFrame(function(){requestAnimationFrame(function(){var h=HTMLWidgets.find('#w1')._test.hovering();s.dispatchEvent(new PointerEvent('pointerleave'));res(h)})})})})()",
          if (over_label) "true" else "false",
          if (leave) "true" else "false"
        ),
        awaitPromise = TRUE
      )$result$value
    }
    paths <- if (mode == "svg") c(TRUE, FALSE) else FALSE
    for (over_label in paths) {
      lab <- paste(mode, if (over_label) "label" else "open space")
      expect_true(hovered(over_label, leave = FALSE), label = lab)
      expect_false(hovered(over_label, leave = TRUE), label = lab)
      # and the next lookup still runs (the pending state was reset)
      expect_true(hovered(over_label, leave = FALSE), label = lab)
    }
  }
})

test_that("VW-98: marginal strips carry no keyed marks to hit-test under zoom", {
  skip_browser()
  mt <- transform(mtcars, id = rownames(mtcars))
  p <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = id, tooltip = id) |>
    vellumplot::select_point("s")
  for (type in c("density", "histogram")) {
    for (mode in c("svg", "raster")) {
      lab <- paste(type, mode)
      w <- as_widget(
        vellumplot::add_marginal(p, type = type),
        elementId = "w1",
        render = render_options(mode = mode)
      )
      b <- open_widget(w)
      ev <- function(js) b$Runtime$evaluate(js)$result$value
      wheel_in(b, round(panel_rect(b)))
      # vellumplot keys no marginal mark: the strips hold no keyed node, and
      # every hit-testable element is one of the scatter's points, whose
      # picking follows the panel's own transform
      expect_identical(
        ev(
          "document.querySelectorAll('#w1 [data-vellum-panel*=\"marginal-\"] [data-key]').length"
        ),
        0L,
        label = lab
      )
      expect_identical(
        ev("HTMLWidgets.find('#w1')._test.indexSize()"),
        nrow(mt),
        label = lab
      )
    }
  }
})

test_that("VW-100: re-ticked labels keep the plot's labeller, or its static ticks", {
  skip_browser()
  rot <- function(p) {
    vellumplot::theme(
      p,
      axis.text.x = vellumplot::element_text(angle = 90, hjust = 1)
    )
  }
  base <- vellumplot::vplot(mtcars) |>
    vellumplot::mark_point(x = wt, y = mpg)
  custom <- base |>
    vellumplot::scale_x_continuous(labels = function(x) paste0(x, " t")) |>
    vellumplot::scale_y_continuous(labels = function(x) paste0("$", x)) |>
    rot()
  letters_ <- base |>
    vellumplot::scale_x_continuous(
      labels = function(x) letters[seq_along(x)]
    ) |>
    rot()
  for (mode in c("svg", "raster")) {
    # the re-ticked labels: x (rotated) and y
    labels <- function(b) {
      jsonlite::fromJSON(
        b$Runtime$evaluate(
          "JSON.stringify((function(){var o={x:[],y:[]};[].forEach.call(document.querySelectorAll('#w1 .vellumwidget-retick-layer text'),function(t){(/rotate/.test(t.getAttribute('transform')||'')?o.x:o.y).push(t.textContent)});return o})())"
        )$result$value
      )
    }
    b <- open_widget(as_widget(
      custom,
      elementId = "w1",
      render = render_options(mode = mode)
    ))
    wheel_in(b, round(panel_rect(b)))
    got <- labels(b)
    expect_gt(length(got$x), 1L)
    expect_gt(length(got$y), 1L)
    expect_true(all(grepl("^[0-9.]+ t$", got$x)), label = paste(mode, "x"))
    expect_true(all(grepl("^\\$[0-9.]+$", got$y)), label = paste(mode, "y"))
    # it re-ticked: a break the static axis did not have
    expect_true(
      any(!got$x %in% paste(2:5, "t")),
      label = paste(mode, paste(got$x, collapse = ","))
    )
    # a labeller it can't reproduce keeps its static ticks, re-positioned
    b <- open_widget(as_widget(
      letters_,
      elementId = "w1",
      render = render_options(mode = mode)
    ))
    wheel_in(b, round(panel_rect(b)))
    got <- labels(b)
    expect_gt(length(got$x), 0L)
    expect_true(all(got$x %in% letters[1:4]), label = paste(mode, "letters"))
  }
})

test_that("VW-104: a deep zoom keeps gridlines under a labeller it can't reproduce", {
  skip_browser()
  p <- vellumplot::vplot(mtcars) |>
    vellumplot::mark_point(x = wt, y = mpg) |>
    vellumplot::scale_x_continuous(labels = function(x) x + 1900) |>
    vellumplot::theme(
      axis.text.x = vellumplot::element_text(angle = 90, hjust = 1)
    )
  for (mode in c("svg", "raster")) {
    b <- open_widget(as_widget(
      p,
      elementId = "w1",
      render = render_options(mode = mode)
    ))
    # zoomed in until no static break (2, 3, 4, 5) is in view
    wheel_in(b, round(panel_rect(b)), n = 24)
    got <- jsonlite::fromJSON(
      b$Runtime$evaluate(
        "JSON.stringify((function(){var w=document.querySelector('#w1');return {v:[].filter.call(w.querySelectorAll('.vellumwidget-retick-grid line'),function(l){return l.getAttribute('x1')===l.getAttribute('x2')}).length,x:[].filter.call(w.querySelectorAll('.vellumwidget-retick-layer text'),function(t){return /rotate/.test(t.getAttribute('transform')||'')}).map(function(t){return t.textContent})}})())"
      )$result$value
    )
    expect_gt(got$v, 1L, label = mode)
    # no label reads a number the labeller never wrote (85 for 1985)
    expect_true(
      all(got$x == ""),
      label = paste(mode, paste(got$x, collapse = ","))
    )
  }
})

test_that("VW-101: screen readers and the data table never read a made-up key", {
  skip_browser()
  d <- data.frame(x = c("a", "b", "c"), y = c(3, 5, 4), g = c("u", "v", "u"))
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_bar(x = x, y = y, fill = g) |>
    vellumplot::mark_point(x = x, y = y) |>
    vellumplot::select_point("s")
  b <- open_widget(as_widget(p, elementId = "w1"))
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  texts <- jsonlite::fromJSON(ev(
    "JSON.stringify([].map.call(document.querySelectorAll('#w1 svg [aria-label]'),function(n){return n.getAttribute('aria-label')}).concat([].map.call(document.querySelectorAll('#w1 table.vellumwidget-data-table th, #w1 table.vellumwidget-data-table td'),function(n){return n.textContent})))"
  ))
  expect_false(any(grepl("p1-1:l[0-9]+:", texts)))
  expect_true("bar 2, x b, y 0 to 5, color v" %in% texts)
  expect_true("point 1, x a, y 3" %in% texts)
})

test_that("VW-86: a brush in the facet gap under axis zoom clears the selection", {
  skip_browser()
  mt <- transform(mtcars, id = rownames(mtcars))
  p <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(
      x = wt,
      y = mpg,
      data_id = id,
      color = vellumplot::condition("br", "red", "grey80")
    ) |>
    vellumplot::facet_wrap(~am) |>
    vellumplot::select_interval("br", encodings = c("x", "y"))
  for (mode in c("svg", "raster")) {
    w <- as_widget(p, elementId = "w1", render = render_options(mode = mode))
    b <- open_widget(w)
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    # Shiny's inputs, captured (the widget reads shinyMode and Shiny lazily)
    ev(
      "window.__calls=[]; HTMLWidgets.shinyMode=true; window.Shiny={setInputValue:function(n,v){window.__calls.push([n.split(':')[0],v])}}; 1"
    )
    # the scene's device px -> client px
    s2c <- function(x, y) {
      as.numeric(strsplit(
        ev(sprintf(
          "(function(){var s=document.querySelector('#w1 svg');var r=s.getBoundingClientRect();var vb=s.viewBox.baseVal;var k=Math.min(r.width/vb.width,r.height/vb.height);return [r.left+(r.width-vb.width*k)/2+(%f-vb.x)*k, r.top+(r.height-vb.height*k)/2+(%f-vb.y)*k].join(',')})()",
          x,
          y
        )),
        ","
      )[[1]])
    }
    drag <- function(a, z) {
      mv <- function(type, p, buttons = 0) {
        b$Input$dispatchMouseEvent(
          type = type,
          x = p[1],
          y = p[2],
          button = "left",
          buttons = buttons,
          clickCount = 1
        )
      }
      mv("mouseMoved", a)
      mv("mousePressed", a, 1)
      for (t in seq(0.25, 1, by = 0.25)) {
        mv("mouseMoved", a + t * (z - a), 1)
      }
      mv("mouseReleased", z)
      Sys.sleep(0.3)
    }
    p1 <- w$x$panels[[1]]
    p2 <- w$x$panels[[2]]
    wheel_in(b, round(panel_rect(b)), n = 1)
    drag(
      s2c(p1$px0 + 10, p1$py0 + 10),
      s2c((p1$px0 + p1$px1) / 2, (p1$py0 + p1$py1) / 2)
    )
    expect_gt(
      length(jsonlite::fromJSON(ev(
        "JSON.stringify(HTMLWidgets.find('#w1')._test.intervals())"
      ))),
      0,
      label = mode
    )
    ev("window.__calls=[]; 1")
    drag(s2c(p1$px1 + 0.5, p1$py0 + 20), s2c(p2$px0 - 0.5, p1$py1 - 20))
    expect_identical(
      ev("JSON.stringify(HTMLWidgets.find('#w1')._test.intervals())"),
      "{}",
      label = mode
    )
    expect_identical(
      ev("HTMLWidgets.find('#w1')._test.intervalBands().length"),
      0L,
      label = mode
    )
    # `_brush` turns NULL
    expect_identical(
      ev(
        "JSON.stringify(window.__calls.filter(function(c){return c[0]==='w1_brush'}))"
      ),
      '[["w1_brush",null]]',
      label = mode
    )
    if (mode == "svg") {
      greys <- ev(
        "[].filter.call(document.querySelectorAll('#w1 svg [data-key]'), function(e){return /204, 204, 204/.test(getComputedStyle(e).fill)}).length"
      )
      expect_identical(greys, 0L)
    }
  }
})

test_that("VW-91: a lone plot hosting a plot-as-mark reports data_ids, a composition adds elements", {
  skip_browser()
  mt <- transform(mtcars, id = rownames(mtcars))
  inner <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = hp, y = qsec, data_id = id)
  host <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = id) |>
    vellumplot::annotate(
      "grob",
      x = 4.5,
      y = 30,
      grob = inner,
      width = 40,
      height = 30
    )
  click_input <- function(x, key) {
    b <- open_widget(as_widget(x, elementId = "w1"))
    ev <- function(js) b$Runtime$evaluate(js)$result$value
    ev(
      "window.__calls=[]; HTMLWidgets.shinyMode=true; window.Shiny={setInputValue:function(n,v){window.__calls.push([n.split(':')[0],v])}}; 1"
    )
    # the first mark with the key prefix whose centre is not covered by
    # another mark: its key and centre
    found <- ev(sprintf(
      "(function(){var ns=document.querySelectorAll('#w1 svg [data-key^=\"%s\"]');for(var i=0;i<ns.length;i++){var r=ns[i].getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,t=document.elementFromPoint(x,y);if(t&&t.closest('[data-key]')===ns[i])return [ns[i].getAttribute('data-key'),x,y].join('|');}return ''})()",
      key
    ))
    # no mark to click: say so, rather than fail on the CDP call (X-19)
    if (!is.character(found) || !nzchar(found)) {
      stop(
        sprintf(
          "click_input(): no mark whose key starts with \"%s\" is uncovered at its centre.",
          key
        ),
        call. = FALSE
      )
    }
    hit <- strsplit(found, "|", fixed = TRUE)[[1]]
    r <- as.numeric(hit[2:3])
    b$Input$dispatchMouseEvent(
      type = "mousePressed",
      x = r[1],
      y = r[2],
      button = "left",
      buttons = 1,
      clickCount = 1
    )
    b$Input$dispatchMouseEvent(
      type = "mouseReleased",
      x = r[1],
      y = r[2],
      button = "left",
      clickCount = 1
    )
    Sys.sleep(0.3)
    last <- function(id) {
      ev(sprintf(
        "JSON.stringify(window.__calls.filter(function(c){return c[0]==='%s'}).pop()[1])",
        id
      ))
    }
    list(key = hit[1], click = last("w1_click"), selected = last("w1_selected"))
  }
  # the inner plot's mark: its data_id, no element
  r <- click_input(host, "mark-1:")
  id <- sub("^mark-1:", "", r$key)
  expect_identical(
    r$click,
    as.character(jsonlite::toJSON(list(key = id), auto_unbox = TRUE))
  )
  expect_identical(r$selected, paste0('["', id, '"]'))
  # the host's own mark
  r <- click_input(host, "Mazda RX4")
  expect_identical(
    r$click,
    as.character(jsonlite::toJSON(list(key = r$key), auto_unbox = TRUE))
  )
  # a real composition keeps `element`
  comp <- vellumplot::hconcat(inner, inner)
  r <- click_input(comp, "cell-2:")
  expect_identical(
    r$click,
    as.character(jsonlite::toJSON(
      list(key = sub("^cell-2:", "", r$key), element = r$key),
      auto_unbox = TRUE
    ))
  )
  # no mark to click is a clear error, not a CDP failure (X-19)
  expect_error(
    click_input(host, "no-such-key"),
    'no mark whose key starts with "no-such-key"',
    fixed = TRUE
  )
})

test_that("VW-89: a real double-click on a swatch isolates its series without hiding it", {
  skip_browser()
  d <- data.frame(x = 1:30, y = 1:30, g = rep(c("a", "b", "c"), 10), id = 1:30)
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id)
  w <- as_widget(p, elementId = "w1", legend_click = "hide")
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  r <- as.numeric(strsplit(
    ev(
      "(function(){var r=document.querySelector('#w1 [data-key=\"legend:color:a\"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2].join(',')})()"
    ),
    ","
  )[[1]])
  hidden <- function() {
    ev(
      "[].filter.call(document.querySelectorAll('#w1 .vellumwidget-legend-hidden'), function(e){return !/^legend:/.test(e.getAttribute('data-key'))}).length"
    )
  }
  # record whether series a was ever hidden while the double-click lands
  ev(
    "window.__blink=0; new MutationObserver(function(){ if (document.querySelector('#w1 [data-key=\"1\"]').classList.contains('vellumwidget-legend-hidden')) window.__blink++; }).observe(document.getElementById('w1'), {attributes:true, subtree:true, attributeFilter:['class']}); 1"
  )
  for (n in 1:2) {
    b$Input$dispatchMouseEvent(
      type = "mousePressed",
      x = r[1],
      y = r[2],
      button = "left",
      buttons = 1,
      clickCount = n
    )
    b$Input$dispatchMouseEvent(
      type = "mouseReleased",
      x = r[1],
      y = r[2],
      button = "left",
      clickCount = n
    )
  }
  Sys.sleep(0.6)
  expect_identical(ev("window.__blink"), 0L)
  expect_identical(
    ev("HTMLWidgets.find('#w1')._test.legendOff().sort().join()"),
    "color:b,color:c"
  )
  expect_identical(hidden(), 20L)
  # a single click toggles after the double-click window
  b$Input$dispatchMouseEvent(
    type = "mousePressed",
    x = r[1],
    y = r[2],
    button = "left",
    buttons = 1,
    clickCount = 1
  )
  b$Input$dispatchMouseEvent(
    type = "mouseReleased",
    x = r[1],
    y = r[2],
    button = "left",
    clickCount = 1
  )
  Sys.sleep(0.6)
  expect_identical(
    ev("HTMLWidgets.find('#w1')._test.legendOff().sort().join()"),
    "color:a,color:b,color:c"
  )
  # two quick clicks on two swatches toggle both
  r2 <- as.numeric(strsplit(
    ev(
      "(function(){var r=document.querySelector('#w1 [data-key=\"legend:color:b\"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2].join(',')})()"
    ),
    ","
  )[[1]])
  for (p in list(r, r2)) {
    b$Input$dispatchMouseEvent(
      type = "mousePressed",
      x = p[1],
      y = p[2],
      button = "left",
      buttons = 1,
      clickCount = 1
    )
    b$Input$dispatchMouseEvent(
      type = "mouseReleased",
      x = p[1],
      y = p[2],
      button = "left",
      clickCount = 1
    )
  }
  Sys.sleep(0.6)
  expect_identical(
    ev("HTMLWidgets.find('#w1')._test.legendOff().sort().join()"),
    "color:c"
  )
})

test_that("VW-92: a panel missing from the scene model leaves the others zooming", {
  skip_browser()
  mt <- transform(mtcars, id = rownames(mtcars))
  a <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = id)
  bb <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = hp, y = qsec, data_id = id)
  x <- vellumplot::inset(a, bb, left = 0.6, bottom = 0.6, right = 1, top = 1)
  w <- suppressWarnings(as_widget(x, elementId = "w1"))
  # a hand-built payload: the inset's panel is left out of the scene model,
  # as an inset squeezed away upstream once was, and the model names a
  # panel the scene does not draw
  nm <- vapply(w$x$panels, `[[`, "", "name")
  inset <- grep("inset", nm)
  expect_length(inset, 1L)
  ghost <- w$x$panels[[setdiff(seq_along(nm), inset)[1]]]
  ghost$name <- "cell-9-panel-1-1"
  w$x$panels <- c(w$x$panels[-inset], list(ghost))
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  # before, either turned axis zoom off for the whole widget
  expect_true(ev("HTMLWidgets.find('#w1')._test.axisZoomActive()"))
  # the skipped inset keeps its static tick labels and gridlines; the zoomed
  # panel's are hidden (re-ticked instead)
  shown <- function(sel) {
    ev(sprintf(
      paste0(
        "Array.from(document.querySelectorAll('#w1 svg %s')).map(function (e) {",
        " for (var n = e; n && n.nodeType === 1; n = n.parentNode)",
        " if (getComputedStyle(n).display === 'none') return false;",
        " return true; }).join(',')"
      ),
      sel
    ))
  }
  inset_text <- shown(
    '[data-vellum-panel*=\"inset\"][data-vellum-panel*=\"axis-\"] text'
  )
  expect_true(nzchar(inset_text))
  expect_false(grepl("false", inset_text))
  inset_grid <- shown(sprintf(
    '[data-vellum-panel=\"%s\"] [role=\"grid\"]',
    nm[inset]
  ))
  expect_true(nzchar(inset_grid))
  expect_false(grepl("false", inset_grid))
  for (ax in c("x", "y")) {
    main_text <- shown(sprintf(
      '[data-vellum-panel^=\"cell-1-axis-%s\"] text',
      ax
    ))
    expect_true(nzchar(main_text))
    expect_false(grepl("true", main_text))
  }
  wheel_in(b, round(panel_rect(b)))
  main <- ev(sprintf(
    "document.querySelector('#w1 [data-vellum-pan=\"%s\"]').getAttribute('transform')||''",
    nm[setdiff(seq_along(nm), inset)[1]]
  ))
  expect_gt(as.numeric(sub("^matrix\\(([-0-9.e]+) .*", "\\1", main)), 1.1)
})

test_that("VP-362: secondary-axis ticks keep each re-tick on its own edge", {
  skip_browser()
  p <- vellumplot::vplot(mtcars, width = 5, height = 4) |>
    vellumplot::mark_point(x = wt, y = mpg) |>
    vellumplot::scale_y_continuous(
      sec.axis = vellumplot::sec_axis(~ . * 1.8 + 3)
    ) |>
    vellumplot::scale_x_continuous(sec.axis = vellumplot::dup_axis())
  # (a vellumplot that draws secondary ticks: four tick groups in the panel)
  svg <- vellum::scene_svg(vellum::as_vellum_scene(p))
  sec <- lengths(regmatches(
    svg,
    gregexpr('<g role="presentation"><path', svg, fixed = TRUE)
  )) >=
    4L
  b <- open_widget(as_widget(p))
  # re-ticked tick marks per panel edge: left, right, top, bottom
  edges <- function() {
    js <- "(function(){var bg=document.querySelector('[data-vw-panel-bg]').getBBox();
      var c={l:0,r:0,t:0,b:0};
      [].forEach.call(document.querySelectorAll('.vellumwidget-retick-tick'),function(l){
        var x1=+l.getAttribute('x1'),x2=+l.getAttribute('x2'),y1=+l.getAttribute('y1');
        if(Math.abs(x1-x2)<1e-6){if(Math.abs(y1-bg.y-bg.height)<1)c.b++;else if(Math.abs(y1-bg.y)<1)c.t++;}
        else{if(Math.abs(x1-bg.x)<1)c.l++;else if(Math.abs(x1-bg.x-bg.width)<1)c.r++;}});
      return [c.l,c.r,c.t,c.b].join(',')})()"
    stats::setNames(
      as.numeric(strsplit(b$Runtime$evaluate(js)$result$value, ",")[[1]]),
      c("left", "right", "top", "bottom")
    )
  }
  for (zoomed in c(FALSE, TRUE)) {
    if (zoomed) {
      wheel_in(b, panel_rect(b))
    }
    e <- edges()
    # the primary ticks stay on the left and bottom edges
    expect_gt(e[["left"]], 0)
    expect_gt(e[["bottom"]], 0)
    if (sec) {
      # and the secondary ones are re-drawn on the right and top
      expect_gt(e[["right"]], 0)
      expect_gt(e[["top"]], 0)
    }
  }
})
