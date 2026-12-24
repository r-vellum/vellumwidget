# vellumwidget_proxy(): a server-side handle that drives an already-rendered widget
# by sending "vellumwidget-calls" custom messages. Tested against a fake Shiny
# session that captures the messages (no live Shiny needed).

# A minimal stand-in for a ShinySession: `ns()` namespaces an id and
# `sendCustomMessage()` records what would go to the browser.
fake_session <- function(prefix = NULL) {
  sent <- list()
  list(
    ns = function(id) if (is.null(prefix)) id else paste0(prefix, "-", id),
    sendCustomMessage = function(type, message) {
      sent[[length(sent) + 1L]] <<- list(type = type, message = message)
      invisible(NULL)
    },
    .sent = function() sent
  )
}

test_that("vellumwidget_proxy() captures the (namespaced) output id and session", {
  s <- fake_session()
  p <- vellumwidget_proxy("plot", session = s)
  expect_s3_class(p, "vellumwidget_proxy")
  expect_equal(p$id, "plot")
  expect_identical(p$session, s)

  # inside a module, session$ns() prepends the namespace
  sm <- fake_session(prefix = "mod")
  expect_equal(vellumwidget_proxy("plot", session = sm)$id, "mod-plot")
})

test_that("vellumwidget_proxy() errors without a session / reactive domain", {
  expect_error(vellumwidget_proxy("plot", session = NULL), "Shiny session")
  expect_error(vellumwidget_proxy(1, session = fake_session()), "output id")
})

test_that("vw_select() sends a select message with the keys as args", {
  s <- fake_session()
  p <- vellumwidget_proxy("plot", session = s)
  out <- vw_select(p, c("a", "b"))
  expect_identical(out, p) # returns the proxy invisibly for piping

  sent <- s$.sent()
  expect_length(sent, 1L)
  expect_equal(sent[[1]]$type, "vellumwidget-calls")
  expect_equal(sent[[1]]$message$id, "plot")
  expect_equal(sent[[1]]$message$method, "select")
  expect_equal(sent[[1]]$message$args, c("a", "b"))
})

test_that("vw_select() coerces keys to character and keeps an empty vector", {
  s <- fake_session()
  p <- vellumwidget_proxy("plot", session = s)
  vw_select(p, 1:3)
  vw_select(p, character(0))
  sent <- s$.sent()
  expect_equal(sent[[1]]$message$args, c("1", "2", "3"))
  expect_equal(sent[[2]]$message$args, character(0))
})

test_that("clear/reset verbs send a bare method with no args", {
  s <- fake_session()
  p <- vellumwidget_proxy("plot", session = s)
  vw_clear_selection(p)
  vw_clear_filter(p)
  vw_reset_zoom(p)
  sent <- s$.sent()
  methods <- vapply(sent, function(m) m$message$method, character(1))
  expect_equal(methods, c("clearSelection", "clearFilter", "resetZoom"))
  # no `args` key at all (distinguishes clear-filter from filter([]))
  for (m in sent) {
    expect_null(m$message$args)
  }
})

test_that("vw_filter() and vw_zoom() send their keys", {
  s <- fake_session()
  p <- vellumwidget_proxy("plot", session = s)
  vw_filter(p, c("x", "y"))
  vw_zoom(p, "x")
  sent <- s$.sent()
  expect_equal(sent[[1]]$message$method, "filter")
  expect_equal(sent[[1]]$message$args, c("x", "y"))
  expect_equal(sent[[2]]$message$method, "zoom")
  expect_equal(sent[[2]]$message$args, "x")
})

test_that("the proxy verbs reject a non-proxy first argument", {
  expect_error(vw_select(list(), "a"), "vellumwidget_proxy")
  expect_error(vw_clear_selection("nope"), "vellumwidget_proxy")
})

# The one message a verb sends, for the payload tests below.
sent_by <- function(verb) {
  s <- fake_session()
  p <- vellumwidget_proxy("plot", session = s)
  expect_identical(verb(p), p)
  sent <- s$.sent()
  expect_length(sent, 1L)
  sent[[1]]$message
}

test_that("vw_zoom_range() and vw_brush() send ranges in data units", {
  m <- sent_by(function(p) vw_zoom_range(p, x = c(4, 2)))
  expect_equal(m$method, "zoomRange")
  expect_equal(m$args, list(x = list(lo = 2, hi = 4)))

  m <- sent_by(function(p) {
    vw_brush(p, x = c(1, 2), y = c(10, 30), panel = "panel-1-2")
  })
  expect_equal(m$method, "brush")
  expect_equal(
    m$args,
    list(
      x = list(lo = 1, hi = 2),
      y = list(lo = 10, hi = 30),
      panel = "panel-1-2"
    )
  )
})

test_that("a date, date-time or discrete range carries its unit or levels", {
  d <- as.Date(c("2020-01-01", "2020-03-01"))
  m <- sent_by(function(p) vw_brush(p, x = d))
  expect_equal(
    m$args$x,
    list(lo = as.numeric(d[1]), hi = as.numeric(d[2]), unit = "day")
  )
  t <- as.POSIXct(c("2020-01-01 10:00", "2020-01-01 12:00"), tz = "UTC")
  m <- sent_by(function(p) vw_zoom_range(p, y = t))
  expect_equal(m$args$y$unit, "second")
  expect_equal(m$args$y$hi - m$args$y$lo, 7200)
  m <- sent_by(function(p) vw_brush(p, x = factor("b")))
  expect_equal(unclass(m$args$x$levels), "b")
  expect_s3_class(m$args$x$levels, "AsIs") # stays a JSON array
})

test_that("the range verbs refuse a missing or malformed range", {
  p <- vellumwidget_proxy("plot", session = fake_session())
  expect_error(vw_brush(p), "range in")
  expect_error(vw_zoom_range(p, x = 1), "length-2")
  expect_error(vw_zoom_range(p, x = c(1, NA)), "length-2")
  expect_error(vw_brush(p, x = character(0)), "one or more values")
  expect_error(vw_brush(p, x = c(1, 2), panel = 1), "panel")
  # the error names the verb the user called
  err <- tryCatch(vw_zoom_range(p, x = 1), error = identity)
  expect_identical(conditionCall(err)[[1]], quote(vw_zoom_range))
  err <- tryCatch(vw_legend_hide(p, NA), error = identity)
  expect_identical(conditionCall(err)[[1]], quote(vw_legend_hide))
})

test_that("vw_clear_brush() sends a bare clearBrush", {
  m <- sent_by(vw_clear_brush)
  expect_equal(m$method, "clearBrush")
  expect_null(m$args)
})

test_that("the legend verbs send the series and the state", {
  m <- sent_by(function(p) vw_legend_hide(p, "color:4"))
  expect_equal(m$method, "legend")
  expect_equal(unclass(m$args$series), "color:4")
  expect_equal(m$args$state, "hidden")
  m <- sent_by(function(p) vw_legend_mute(p, c(6, 8)))
  expect_equal(unclass(m$args$series), c("6", "8"))
  expect_equal(m$args$state, "muted")
  # with no series, show names every series
  m <- sent_by(vw_legend_show)
  expect_equal(m$args, list(state = "shown"))
  p <- vellumwidget_proxy("plot", session = fake_session())
  expect_error(vw_legend_hide(p, NULL), "series")
  expect_error(vw_legend_mute(p, NA), "series")
})

test_that("vw_color_range() sends an ordered range, or none to reset", {
  m <- sent_by(function(p) vw_color_range(p, c(30, 10)))
  expect_equal(m$method, "colorRange")
  expect_equal(m$args, c(10, 30))
  m <- sent_by(function(p) vw_color_range(p, NULL))
  expect_null(m$args)
  p <- vellumwidget_proxy("plot", session = fake_session())
  expect_error(vw_color_range(p, 1), "length-2")
})

test_that("the animation verbs play, pause and seek from frame 1", {
  expect_equal(sent_by(vw_anim_play)$args, TRUE)
  expect_equal(sent_by(vw_anim_pause)$args, FALSE)
  m <- sent_by(function(p) vw_anim_seek(p, 3))
  expect_equal(m$method, "animSeek")
  expect_equal(m$args, 2) # the runtime counts from 0
  p <- vellumwidget_proxy("plot", session = fake_session())
  expect_error(vw_anim_seek(p, 0), "at least 1")
})
