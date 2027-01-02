# Real-browser checks of the proxy verbs end to end: the message an R verb
# sends, serialised as Shiny serialises it, applied by the runtime to a real
# vellumplot widget. Helpers in helper-browser.R.

test_that("proxy legend, zoom-range and brush messages act on a real widget", {
  skip_browser()
  mt <- transform(mtcars, id = rownames(mtcars), cyl = factor(cyl))
  w <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = wt, y = mpg, color = cyl, data_id = id) |>
    as_widget(elementId = "w1")
  b <- open_widget(w)
  page_eval(
    b,
    "window.__calls=[]; HTMLWidgets.shinyMode=true; window.Shiny={setInputValue:function(n,v){window.__calls.push([n.split(':')[0],v])}}; 1"
  )
  # Every message a verb sends, as Shiny's sendCustomMessage() writes it.
  sent <- list()
  session <- list(
    ns = function(id) id,
    sendCustomMessage = function(type, message) {
      sent[[length(sent) + 1L]] <<- message
    }
  )
  p <- vellumwidget_proxy("w1", session = session)
  apply_sent <- function() {
    for (m in sent) {
      json <- jsonlite::toJSON(m, auto_unbox = TRUE, null = "null", digits = NA)
      page_eval(
        b,
        sprintf(
          "(function(m){HTMLWidgets.find('#w1')._call(m.method, m.args); return 1})(%s)",
          json
        )
      )
    }
    sent <<- list()
    page_wait(b, 0.3)
  }
  last <- function(name) {
    page_eval(
      b,
      sprintf(
        "JSON.stringify((window.__calls.filter(function(c){return c[0]==='w1_%s'}).pop()||[])[1])",
        name
      )
    )
  }

  vw_legend_hide(p, "6")
  apply_sent()
  six <- mt$id[mt$cyl == "6"]
  hidden <- page_eval(
    b,
    "JSON.stringify(Array.prototype.map.call(document.querySelectorAll('#w1 .vellumwidget-legend-hidden'), function(n){return n.getAttribute('data-key')}))"
  )
  expect_setequal(jsonlite::fromJSON(hidden), six)
  expect_equal(
    jsonlite::fromJSON(last("legend"))$color$hidden,
    "6"
  )

  vw_legend_show(p)
  vw_zoom_range(p, x = c(2, 3))
  apply_sent()
  zoom <- jsonlite::fromJSON(last("zoom"))
  expect_equal(zoom$data$x, c(2, 3), tolerance = 1e-6)

  vw_reset_zoom(p)
  vw_brush(p, x = c(2, 3))
  apply_sent()
  selected <- jsonlite::fromJSON(last("selected"))
  expect_true(all(mt$id[mt$wt > 2.1 & mt$wt < 2.9] %in% selected))
  expect_true(all(
    mt$wt[mt$id %in% selected] > 1.9 & mt$wt[mt$id %in% selected] < 3.1
  ))
})

test_that("a proxy zoom to a data range frames that range in the named facet", {
  skip_browser()
  mt <- transform(mtcars, id = rownames(mtcars))
  w <- vellumplot::vplot(mt) |>
    vellumplot::mark_point(x = wt, y = mpg, data_id = id) |>
    vellumplot::facet_wrap(~am) |>
    as_widget(elementId = "w1")
  b <- open_widget(w)
  page_eval(
    b,
    "window.__calls=[]; HTMLWidgets.shinyMode=true; window.Shiny={setInputValue:function(n,v){window.__calls.push([n.split(':')[0],v])}}; 1"
  )
  sent <- NULL
  session <- list(
    ns = function(id) id,
    sendCustomMessage = function(type, message) sent <<- message
  )
  vellumwidget_proxy("w1", session = session) |>
    vw_zoom_range(x = c(3, 4), y = c(15, 20), panel = "panel-1-2")
  page_eval(
    b,
    sprintf(
      "(function(m){HTMLWidgets.find('#w1')._call(m.method, m.args); return 1})(%s)",
      jsonlite::toJSON(sent, auto_unbox = TRUE, null = "null", digits = NA)
    )
  )
  page_wait(b, 0.3)
  zoom <- jsonlite::fromJSON(
    page_eval(
      b,
      "JSON.stringify(window.__calls.filter(function(c){return c[0]==='w1_zoom'}).pop()[1])"
    ),
    simplifyVector = FALSE
  )
  p12 <- zoom$panels[["panel-1-2"]]
  expect_equal(unlist(p12$x), c(3, 4), tolerance = 1e-6)
  expect_equal(unlist(p12$y), c(15, 20), tolerance = 1e-6)
})
