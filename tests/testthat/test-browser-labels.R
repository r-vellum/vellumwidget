# Real-browser checks of labels: hover passes through tip-less labels, and
# screen readers read their text. Helpers in helper-browser.R.

test_that("a value label passes hover to its bar and never shows its key", {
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
      page_wait(b, 0.1)
      b$Input$dispatchMouseEvent(type = "mouseMoved", x = p[1], y = p[2])
      page_wait(b, 0.4)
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

test_that("a label box without a tooltip passes hover to its bar and never shows its key", {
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
      page_wait(b, 0.1)
      b$Input$dispatchMouseEvent(type = "mouseMoved", x = p[1], y = p[2])
      page_wait(b, 0.4)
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

test_that("screen readers read a tip-less label's text, never its key", {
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
  # the bar beneath the value label, the label itself over nothing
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

test_that("a widget drawn while hidden still names its label boxes", {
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
  page_wait(b, 0.7)
  expect_identical(name("p1-1:l4:2"), "Lb")
  expect_identical(name("p1-1:l5:2"), "Tb")
})

test_that("a click on a tip-less label selects the bar beneath it", {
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
      page_wait(b, 0.3)
      sel <- ev(
        "JSON.stringify(HTMLWidgets.find('#w1')._test.selectedKeys())"
      )
      # clear for the next click
      ev(
        "HTMLWidgets.find('#w1')._test.selectedKeys().length && document.querySelector('#w1 svg').dispatchEvent(new MouseEvent('click',{bubbles:true}))"
      )
      page_wait(b, 0.3)
      jsonlite::fromJSON(sel)
    }
    # the value label and the label box inside bar 2 select the bar
    expect_identical(click("p1-1:l2:2"), "p1-1:l1:2", label = mode)
    expect_identical(click("p1-1:l4:2"), "p1-1:l1:2", label = mode)
    # a label over nothing is clicked itself
    expect_identical(click("p1-1:l3:2"), "p1-1:l3:2", label = mode)
  }
})

test_that("a hover lookup pending at pointerleave does not hover after it", {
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

test_that("screen readers and the data table never read a made-up key", {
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
  # (a fill legend's series reads "fill v"; a vellumplot that tags fill
  # legends "color:" reads "color v")
  expect_true(any(
    c("bar 2, x b, y 0 to 5, fill v", "bar 2, x b, y 0 to 5, color v") %in%
      texts
  ))
  expect_true("point 1, x a, y 3" %in% texts)
})

test_that("screen readers call tiles tiles and name the layer of a repeated kind", {
  skip_browser()
  d <- data.frame(x = c("a", "b"), y = c("p", "q"), g = c("u", "v"))
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_tile(x = x, y = y, fill = g) |>
    vellumplot::mark_point(x = x, y = y) |>
    vellumplot::mark_point(x = x, y = y, shape = 2) |>
    vellumplot::select_point("s")
  b <- open_widget(as_widget(p, elementId = "w1"))
  texts <- jsonlite::fromJSON(
    b$Runtime$evaluate(
      "JSON.stringify([].map.call(document.querySelectorAll('#w1 svg [aria-label]'),function(n){return n.getAttribute('aria-label')}))"
    )$result$value
  )
  expect_true(any(grepl("^tile 1, x a, y p, (fill|color) u$", texts)))
  expect_false(any(grepl("^bar ", texts)))
  expect_true("point 1, layer 2, x a, y p" %in% texts)
  expect_true("point 1, layer 3, x a, y p" %in% texts)
})
