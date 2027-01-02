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

# The test bundle (`node esbuild.js --test`, in the JS project under
# tools/js): the shipped bundle is
# minified and has no test seams, which these checks read and drive. Built
# here, once per session, when the dev dependencies are installed; the
# checks skip without it, and warn when a bundle they could not rebuild is
# older than the source.
.test_bundle_built <- new.env()
test_bundle <- function() {
  if (!is.null(.test_bundle_built$path)) {
    return(.test_bundle_built$path)
  }
  root <- testthat::test_path("..", "..", "tools", "js")
  out <- file.path(root, "tests", "bundle", "vellumwidget.test.js")
  node <- Sys.which("node")
  if (nzchar(node) && dir.exists(file.path(root, "node_modules", "esbuild"))) {
    log <- suppressWarnings(system2(
      node,
      c(shQuote(file.path(root, "esbuild.js")), "--test"),
      stdout = TRUE,
      stderr = TRUE
    ))
    status <- attr(log, "status") %||% 0L
    if (status != 0L) {
      message(
        "esbuild could not build the test bundle:\n",
        paste(log, collapse = "\n")
      )
      return(NULL)
    }
  } else if (file.exists(out)) {
    src <- list.files(
      file.path(root, "srcts"),
      recursive = TRUE,
      full.names = TRUE
    )
    if (length(src) && max(file.mtime(src)) > file.mtime(out)) {
      warning(
        "tools/js/tests/bundle/vellumwidget.test.js is older than ",
        "tools/js/srcts/: rebuild it with `node esbuild.js --test` in tools/js",
        call. = FALSE
      )
    }
  }
  if (file.exists(out)) {
    .test_bundle_built$path <- out
  }
  .test_bundle_built$path
}

# Save `w` and open it in headless Chrome. `bundle = "test"` (the default)
# swaps the test bundle in for the shipped one; `"shipped"` keeps the
# minified bundle the package installs, for checks that use no seams. The
# page and its files go when `envir` (the caller, by default) exits.
open_widget <- function(
  w,
  bundle = c("test", "shipped"),
  envir = parent.frame()
) {
  bundle <- match.arg(bundle)
  js <- NULL
  if (bundle == "test") {
    js <- test_bundle()
    if (is.null(js)) {
      # The browser-tests job must not pass by skipping them all.
      if (identical(Sys.getenv("VELLUMWIDGET_BROWSER_TESTS"), "true")) {
        stop(
          "no test bundle: run `npm ci && node esbuild.js --test` in tools/js"
        )
      }
      skip(
        "no test bundle (run `npm ci && node esbuild.js --test` in tools/js)"
      )
    }
  }
  dir <- withr::local_tempdir(.local_envir = envir)
  path <- file.path(dir, "w.html")
  htmlwidgets::saveWidget(w, path, selfcontained = FALSE, libdir = "lib")
  if (!is.null(js)) {
    shipped <- list.files(
      file.path(dir, "lib"),
      pattern = "^vellumwidget\\.js$",
      recursive = TRUE,
      full.names = TRUE
    )
    stopifnot(length(shipped) == 1L)
    file.copy(js, shipped, overwrite = TRUE)
  }
  b <- chromote::ChromoteSession$new(width = 900, height = 700)
  # chromote gives each command 10 s; on a loaded machine a screenshot or an
  # input event can take longer than that to come back, though nothing is wrong
  b$default_timeout <- 60
  withr::defer(b$close(), envir = envir)
  loaded <- b$Page$loadEventFired(wait_ = FALSE)
  b$Page$navigate(paste0("file://", normalizePath(path)), wait_ = FALSE)
  b$wait_for(loaded)
  wait_until(b, "document.querySelector('.vellumwidget svg')")
  page_wait(b, 0.5)
  b
}

# The value of the JavaScript expression `js` evaluated in page `b` (a
# chromote session from open_widget()).
page_eval <- function(b, js) b$Runtime$evaluate(js)$result$value

# Let the page run what it has queued: every timer due within `seconds` of
# now (the widget's settle and double-click delays among them), then two
# animation frames, so the result is painted. A loaded machine can run the page
# behind R's clock, where a Sys.sleep() would end before the page had acted on
# the events it was sent; this waits on the page's own event loop.
page_wait <- function(b, seconds = 0) {
  b$Runtime$evaluate(
    sprintf(
      "new Promise(function(r){setTimeout(function(){requestAnimationFrame(function(){requestAnimationFrame(function(){r(1)})})},%d)})",
      as.integer(round(seconds * 1000))
    ),
    awaitPromise = TRUE
  )
  invisible()
}

# Poll the page until the JavaScript expression `js` is truthy, for at most
# `timeout` seconds; returns (invisibly) whether it became true, and the
# check that follows reports a timeout.
wait_until <- function(b, js, timeout = 60) {
  deadline <- Sys.time() + timeout
  repeat {
    ok <- b$Runtime$evaluate(paste0("!!(", js, ")"))$result$value
    if (isTRUE(ok) || Sys.time() > deadline) {
      return(invisible(isTRUE(ok)))
    }
    Sys.sleep(0.05)
  }
}

# The client rect (left, top, width, height) of the widget's `i`th panel.
# In vector mode that is the panel group's own rect. In raster mode the panel
# group holds the plot's image, which spans the whole widget, axis labels
# included, so the panel's box in the payload (`x$panels`, scene px) is mapped
# through the svg's viewBox instead.
panel_rect <- function(b, i = 1) {
  js <- sprintf(
    "(function(){
      var i=%d,g=document.querySelectorAll('[data-vellum-panel] > [data-vellum-pan]')[i].parentNode,
        d=JSON.parse(document.querySelector('script[type=\"application/json\"][data-for]').textContent).x,
        p=d.panels&&d.panels[i];
      if(d.options&&d.options.raster&&p){
        var s=g.ownerSVGElement,r=s.getBoundingClientRect(),vb=s.viewBox.baseVal,
          k=Math.min(r.width/vb.width,r.height/vb.height),
          ox=r.left+(r.width-vb.width*k)/2,oy=r.top+(r.height-vb.height*k)/2;
        return [ox+(p.px0-vb.x)*k,oy+(p.py0-vb.y)*k,(p.px1-p.px0)*k,(p.py1-p.py0)*k].join(',');
      }
      var r=g.getBoundingClientRect();return [r.left,r.top,r.width,r.height].join(',')})()",
    i - 1
  )
  as.numeric(strsplit(page_eval(b, js), ",")[[1]])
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
    page_wait(b, 0.1)
  }
  page_wait(b, 0.5)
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

# Plot a line of `d` under inspect_source(on = "hover") and move the pointer
# along it until the source popover opens. Returns the session and a JS
# expression for the popover. The page closes when the caller exits.
hover_source_popover <- function(d) {
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_line(x = x, y = y) |>
    vellumplot::inspect_source(on = "hover", values = TRUE)
  b <- open_widget(as_widget(p, elementId = "w1"), envir = parent.frame())
  rect <- b$Runtime$evaluate(
    "(function(){var p=document.querySelector('#w1 svg [data-vellum-id^=\"layer-1\"] path')||document.querySelector('#w1 svg [data-vellum-id^=\"layer-1\"]');
      var r=p.getBoundingClientRect();return [r.left,r.top,r.width,r.height].join(',')})()"
  )$result$value
  r <- as.numeric(strsplit(rect, ",")[[1]])
  pop <- "document.querySelector('#w1 .vellumwidget-source')"
  for (f in seq(0.1, 0.9, by = 0.05)) {
    b$Input$dispatchMouseEvent(
      type = "mouseMoved",
      x = r[1] + f * r[3],
      y = r[2] + r[4] / 2
    )
    page_wait(b, 0.1)
    if (isTRUE(b$Runtime$evaluate(paste0("!!", pop))$result$value)) break
  }
  list(b = b, pop = pop)
}
