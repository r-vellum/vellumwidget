# Real-browser checks of zoom: re-ticked axes, max zoom, insets, marginals and
# facets. Helpers in helper-browser.R.

test_that("zoomed re-ticked gridlines paint over the panel background", {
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
    var redrawn = document.querySelectorAll('.vellumwidget-retick-tick').length;
    return order + '|' + ticks + '|' + redrawn; })()"
  )$result$value
  parts <- strsplit(state, "|", fixed = TRUE)[[1]]
  expect_identical(parts[1], "bg,vellumwidget-retick-grid,pan")
  expect_identical(parts[2], "0") # no static tick mark left in the pan group
  expect_gt(as.integer(parts[3]), 0) # re-drawn at the new breaks
})

test_that("wheeling past max_zoom stops at it, with the cursor's point held still", {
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

test_that("wheel zoom moves every panel of an inset over a plot with marginals", {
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

test_that("marginal strips follow their panel's axis zoom", {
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

test_that("raster mode with no keyed marks zooms by axis", {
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

test_that("marginal strips carry no keyed marks to hit-test under zoom", {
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

test_that("re-ticked labels keep the plot's labeller, or its static ticks", {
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

test_that("a deep zoom keeps gridlines under a labeller it can't reproduce", {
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

test_that("a brush in the facet gap under axis zoom clears the selection", {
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
      page_wait(b, 0.3)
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

test_that("a panel missing from the scene model leaves the others zooming", {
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

test_that("secondary-axis ticks keep each re-tick on its own edge", {
  skip_browser()
  p <- vellumplot::vplot(mtcars, width = 5, height = 4) |>
    vellumplot::mark_point(x = wt, y = mpg) |>
    vellumplot::scale_y_continuous(
      sec.axis = vellumplot::sec_axis(~ . * 1.8 + 3)
    ) |>
    vellumplot::scale_x_continuous(sec.axis = vellumplot::dup_axis())
  # (a vellumplot that draws secondary ticks: four tick groups in the panel)
  svg <- vellum::vl_scene_svg(vellum::as_vellum_scene(p))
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

test_that("the navigator's mini-map draws the plot's marks in SVG and raster mode", {
  skip_browser()
  set.seed(3)
  df <- data.frame(x = runif(200), y = runif(200), id = 1:200)
  p <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = x, y = y, data_id = id, color = "red", size = 4)
  for (mode in c("svg", "raster")) {
    b <- open_widget(as_widget(
      p,
      navigator = TRUE,
      render = render_options(mode = mode)
    ))
    js <- "(function(){var i=document.querySelector('.vellumwidget-nav-mini img');
      var r=document.querySelector('.vellumwidget-nav').getBoundingClientRect();
      return [i && i.complete ? i.naturalWidth : 0,
        document.querySelectorAll('.vellumwidget-nav-mini *').length,
        r.left, r.top, r.width, r.height].join(',')})()"
    v <- as.numeric(strsplit(b$Runtime$evaluate(js)$result$value, ",")[[1]])
    expect_gt(v[1], 0, label = paste(mode, "mini-map image loaded"))
    expect_identical(v[2], 1, label = paste(mode, "mini-map nodes"))
    img <- screenshot_png(b, v[3:6])
    red <- mean(img[,, 1] > 0.8 & img[,, 2] < 0.5 & img[,, 3] < 0.5)
    expect_gt(red, 0.005, label = paste(mode, "share of red mini-map pixels"))
  }
})

test_that("zoomed axes keep their ticks, pointing the way vellumplot drew them", {
  skip_browser()
  df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg, model = rownames(mtcars))
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = model) |>
    as_widget()
  # A vellumplot that draws ticks outward, as ggplot2 does, puts them in
  # the axis groups; an older one draws them inward, in the pan group.
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  out <- ev(
    "document.querySelectorAll('[data-vellum-panel^=\"axis-\"] > g[role=presentation]').length > 0"
  )
  wheel_in(b, panel_rect(b))
  # each re-tick on the bottom / left edge: +1 pointing out of the panel,
  # -1 into it; and whether it is drawn where the panel clip can't cut it
  res <- jsonlite::fromJSON(ev(
    "JSON.stringify((function(){var bg=document.querySelector('[data-vw-panel-bg]').getBBox();
      var o={dir:[],layer:[]};
      [].forEach.call(document.querySelectorAll('.vellumwidget-retick-tick'),function(l){
        var x1=+l.getAttribute('x1'),x2=+l.getAttribute('x2'),y1=+l.getAttribute('y1'),y2=+l.getAttribute('y2');
        var d=null;
        if(Math.abs(x1-x2)<1e-6&&Math.abs(y1-bg.y-bg.height)<1)d=y2>y1?1:-1;
        else if(Math.abs(y1-y2)<1e-6&&Math.abs(x1-bg.x)<1)d=x2<x1?1:-1;
        if(d===null)return;
        o.dir.push(d);o.layer.push(!!l.closest('.vellumwidget-retick-layer'));});
      return o})())"
  ))
  expect_gt(length(res$dir), 0)
  if (out) {
    expect_true(all(res$dir == 1))
    expect_true(all(res$layer))
  } else {
    expect_true(all(res$dir == -1))
    expect_false(any(res$layer))
  }
})
