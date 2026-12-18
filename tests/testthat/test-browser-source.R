# Real-browser checks of the click-to-source popover: its layout, which jsdom
# does not compute.

test_that("the hover source popover shows every row it lists, and the count of the rest", {
  skip_browser()
  d <- data.frame(x = 1:30, y = sin(1:30), v = 1:30)
  p <- vellumplot::vplot(d) |>
    vellumplot::mark_line(x = x, y = y) |>
    vellumplot::inspect_source(on = "hover", values = TRUE)
  w <- as_widget(p, elementId = "w1")
  b <- open_widget(w)
  ev <- function(js) b$Runtime$evaluate(js)$result$value
  # hover along the line until the popover opens
  path <- ev(
    "(function(){var p=document.querySelector('#w1 svg [data-vellum-id^=\"layer-1\"] path')||document.querySelector('#w1 svg [data-vellum-id^=\"layer-1\"]');
      var r=p.getBoundingClientRect();return [r.left,r.top,r.width,r.height].join(',')})()"
  )
  r <- as.numeric(strsplit(path, ",")[[1]])
  pop <- "document.querySelector('#w1 .vellumwidget-source')"
  for (f in seq(0.1, 0.9, by = 0.05)) {
    b$Input$dispatchMouseEvent(
      type = "mouseMoved",
      x = r[1] + f * r[3],
      y = r[2] + r[4] / 2
    )
    page_wait(b, 0.1)
    if (isTRUE(ev(paste0("!!", pop)))) break
  }
  expect_true(wait_until(b, pop))
  expect_identical(ev(paste0(pop, ".querySelectorAll('tbody tr').length")), 8L)
  expect_identical(
    ev(paste0(pop, ".querySelector('.vw-src-more').textContent")),
    "and 22 more"
  )
  # nothing is cut off: the popover is as tall as what it holds
  expect_true(ev(paste0(pop, ".scrollHeight <= ", pop, ".clientHeight + 1")))
})
