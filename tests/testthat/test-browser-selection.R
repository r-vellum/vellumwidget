# Real-browser checks of selection: reported data_ids and legend double-click.
# Helpers in helper-browser.R.

test_that("a lone plot hosting a plot-as-mark reports data_ids, a composition adds elements", {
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
    page_eval(
      b,
      "window.__calls=[]; HTMLWidgets.shinyMode=true; window.Shiny={setInputValue:function(n,v){window.__calls.push([n.split(':')[0],v])}}; 1"
    )
    # the first mark with the key prefix whose centre is not covered by
    # another mark: its key and centre
    found <- page_eval(
      b,
      sprintf(
        "(function(){var ns=document.querySelectorAll('#w1 svg [data-key^=\"%s\"]');for(var i=0;i<ns.length;i++){var r=ns[i].getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,t=document.elementFromPoint(x,y);if(t&&t.closest('[data-key]')===ns[i])return [ns[i].getAttribute('data-key'),x,y].join('|');}return ''})()",
        key
      )
    )
    # no mark to click: say so, rather than fail on the CDP call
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
    page_wait(b, 0.3)
    last <- function(id) {
      page_eval(
        b,
        sprintf(
          "JSON.stringify(window.__calls.filter(function(c){return c[0]==='%s'}).pop()[1])",
          id
        )
      )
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
  # no mark to click is a clear error, not a CDP failure
  expect_error(
    click_input(host, "no-such-key"),
    'no mark whose key starts with "no-such-key"',
    fixed = TRUE
  )
})

test_that("a real double-click on a swatch isolates its series without hiding it", {
  skip_browser()
  d <- data.frame(x = 1:30, y = 1:30, g = rep(c("a", "b", "c"), 10), id = 1:30)
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = x, y = y, color = g, data_id = id)
  w <- as_widget(p, elementId = "w1", legend_click = "hide")
  b <- open_widget(w)
  r <- as.numeric(strsplit(
    page_eval(
      b,
      "(function(){var r=document.querySelector('#w1 [data-key=\"legend:color:a\"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2].join(',')})()"
    ),
    ","
  )[[1]])
  hidden <- function() {
    page_eval(
      b,
      "[].filter.call(document.querySelectorAll('#w1 .vellumwidget-legend-hidden'), function(e){return !/^legend:/.test(e.getAttribute('data-key'))}).length"
    )
  }
  # record whether series a was ever hidden while the double-click lands
  page_eval(
    b,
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
  page_wait(b, 0.6)
  expect_identical(page_eval(b, "window.__blink"), 0L)
  expect_identical(
    page_eval(b, "HTMLWidgets.find('#w1')._test.legendOff().sort().join()"),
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
  page_wait(b, 0.6)
  expect_identical(
    page_eval(b, "HTMLWidgets.find('#w1')._test.legendOff().sort().join()"),
    "color:a,color:b,color:c"
  )
  # two quick clicks on two swatches toggle both
  r2 <- as.numeric(strsplit(
    page_eval(
      b,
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
  page_wait(b, 0.6)
  expect_identical(
    page_eval(b, "HTMLWidgets.find('#w1')._test.legendOff().sort().join()"),
    "color:c"
  )
})

test_that("a click on a binned size legend key hides the marks in its bin", {
  skip_browser()
  skip_if_not(vellumplot_keys_size_legends(), "vellumplot keys no size legends")
  d <- data.frame(x = 1:30, y = 1:30, v = 1:30, id = 1:30)
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = x, y = y, size = v, data_id = id) |>
    vellumplot::guides(size = vellumplot::guide_bins())
  w <- as_widget(p, elementId = "w1", legend_click = "hide")
  el <- .decode_elements_r(w$x$elements)
  swatch <- el$key[!is.na(el$legend_for)][[1]]
  series <- el$legend_for[match(swatch, el$key)]
  members <- el$key[!is.na(el$legend) & el$legend == series]
  expect_gt(length(members), 0)
  b <- open_widget(w)
  r <- mark_centre(b, swatch)
  for (type in c("mousePressed", "mouseReleased")) {
    b$Input$dispatchMouseEvent(
      type = type,
      x = r[1],
      y = r[2],
      button = "left",
      buttons = 1,
      clickCount = 1
    )
  }
  page_wait(b, 0.6)
  expect_identical(
    page_eval(b, "HTMLWidgets.find('#w1')._test.legendOff().join()"),
    series
  )
  hidden <- jsonlite::fromJSON(page_eval(
    b,
    "JSON.stringify([].filter.call(document.querySelectorAll('#w1 .vellumwidget-legend-hidden'), function(e){return !/^legend:/.test(e.getAttribute('data-key'))}).map(function(e){return e.getAttribute('data-key')}))"
  ))
  expect_setequal(hidden, members)
})

test_that("the shipped minified bundle renders and selects in a browser", {
  skip_browser()
  df <- data.frame(x = c(1, 2, 3), y = c(1, 3, 2), id = c("a", "b", "c"))
  w <- vellumplot::vplot(df) |>
    vellumplot::mark_point(
      x = x,
      y = y,
      data_id = id,
      tooltip = id,
      size = 6
    ) |>
    as_widget(elementId = "w1")
  b <- open_widget(w, bundle = "shipped")
  expect_identical(
    page_eval(b, "typeof HTMLWidgets.find('#w1')._test"),
    "undefined"
  )
  expect_identical(
    page_eval(b, "document.querySelector('#w1 svg').getAttribute('role')"),
    "graphics-document"
  )
  xy <- as.numeric(strsplit(
    page_eval(
      b,
      "(function(){var r=document.querySelector('#w1 svg [data-key=\"b\"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2].join(',')})()"
    ),
    ","
  )[[1]])
  for (type in c("mousePressed", "mouseReleased")) {
    b$Input$dispatchMouseEvent(
      type = type,
      x = xy[1],
      y = xy[2],
      button = "left",
      clickCount = 1
    )
  }
  page_wait(b, 0.3)
  expect_true(page_eval(
    b,
    "document.querySelector('#w1 svg [data-key=\"b\"]').classList.contains('vellumwidget-selected')"
  ))
})

test_that("a proxy call in the same Shiny cycle as a re-render applies to the new render", {
  skip_browser()
  d <- data.frame(x = 1:3, y = 1:3, id = c("a", "b", "c"))
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_point(x = x, y = y, data_id = id)
  b <- open_widget(as_widget(p, elementId = "w1"))
  # A Shiny-like page: Shiny with its custom-message handlers, the jQuery
  # shiny:busy event, and the widget's payload to re-render it with.
  page_eval(
    b,
    paste0(
      "window.__h={}; window.__busy=null; HTMLWidgets.shinyMode=true;",
      "window.Shiny={setInputValue:function(){},addCustomMessageHandler:function(t,cb){window.__h[t]=cb}};",
      "window.jQuery=function(t){return {on:function(e,cb){if(t===document&&e==='shiny:busy')window.__busy=cb}}};",
      "window.__x=JSON.parse(document.querySelector('script[data-for=\"w1\"]').textContent).x;",
      "HTMLWidgets.find('#w1').renderValue(window.__x); 1"
    )
  )
  # Each step is one websocket message, handled in its own task, in the
  # order a Shiny app sends them: busy, the observer's vw_select() (written
  # at once), idle, then the output's new value (written after the cycle).
  busy <- function() {
    page_eval(
      b,
      "document.documentElement.classList.add('shiny-busy'); window.__busy(); 1"
    )
  }
  call <- function(key) {
    page_eval(
      b,
      sprintf(
        "window.__h['vellumwidget-calls']({id:'w1',method:'select',args:['%s']}); 1",
        key
      )
    )
  }
  idle <- function() {
    page_eval(b, "document.documentElement.classList.remove('shiny-busy'); 1")
  }
  rerender <- function() {
    page_eval(b, "HTMLWidgets.find('#w1').renderValue(window.__x); 1")
  }
  selected <- function() {
    page_eval(b, "HTMLWidgets.find('#w1')._test.selectedKeys().join(',')")
  }
  expect_identical(page_eval(b, "typeof window.__busy"), "function")
  busy()
  call("b")
  idle()
  rerender()
  expect_identical(selected(), "b")
  expect_true(page_eval(
    b,
    "document.querySelector('#w1 [data-key=\"b\"]').classList.contains('vellumwidget-selected')"
  ))
  # a later cycle's re-render starts with nothing selected
  busy()
  idle()
  rerender()
  expect_identical(selected(), "")
})
