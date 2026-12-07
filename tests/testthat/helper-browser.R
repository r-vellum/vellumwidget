# Helpers for the real-browser checks (test-browser-*.R), which run headless
# Chrome through chromote. They catch what jsdom cannot: paint order and
# layout. Skipped on CRAN, wherever chromote or a Chrome binary is missing,
# and on CI except in the browser-tests job, which sets
# VELLUMWIDGET_BROWSER_TESTS=true (R CMD check's job stays fast).

skip_browser <- function() {
  skip_on_cran()
  if (!identical(Sys.getenv("VELLUMWIDGET_BROWSER_TESTS"), "true")) {
    skip_on_ci()
  }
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

# The page's pixels inside the client rect `r` (left, top, width, height).
screenshot_png <- function(b, r) {
  shot <- b$Page$captureScreenshot(
    format = "png",
    clip = list(x = r[1], y = r[2], width = r[3], height = r[4], scale = 1)
  )
  png::readPNG(jsonlite::base64_dec(shot$data))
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

# Zoom widget #w1 in session `b` to a window of payload panel `pn` whose left
# and top sit at fractions `x` and `y` of the panel and whose size is `w` x `h`
# of it.
set_view <- function(b, pn, x, y, w, h) {
  b$Runtime$evaluate(sprintf(
    "HTMLWidgets.find('#w1')._test.setView({x:%f,y:%f,w:%f,h:%f})",
    pn$px0 + x * (pn$px1 - pn$px0),
    pn$py0 + y * (pn$py1 - pn$py0),
    w * (pn$px1 - pn$px0),
    h * (pn$py1 - pn$py0)
  ))
  invisible()
}
