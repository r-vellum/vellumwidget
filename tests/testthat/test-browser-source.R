# Real-browser checks of the click-to-source popover: its layout, which jsdom
# does not compute.

test_that("the hover source popover shows every row it lists, and the count of the rest", {
  skip_browser()
  h <- hover_source_popover(data.frame(x = 1:30, y = sin(1:30), v = 1:30))
  pop <- h$pop
  expect_true(wait_until(h$b, pop))
  expect_identical(
    page_eval(h$b, paste0(pop, ".querySelectorAll('tbody tr').length")),
    8L
  )
  expect_identical(
    page_eval(h$b, paste0(pop, ".querySelector('.vw-src-more').textContent")),
    "and 22 more"
  )
  # nothing is cut off: the popover is as tall as what it holds
  expect_true(page_eval(
    h$b,
    paste0(pop, ".scrollHeight <= ", pop, ".clientHeight + 1")
  ))
})

test_that("a wide hover source table wraps inside the popover", {
  skip_browser()
  d <- data.frame(x = 1:5, y = 1:5)
  for (f in letters[1:8]) {
    d[[paste0("field_", f)]] <- strrep(toupper(f), 40)
  }
  h <- hover_source_popover(d)
  pop <- h$pop
  expect_true(wait_until(h$b, pop))
  # the table ends inside the popover's border, and nothing scrolls sideways
  expect_true(page_eval(
    h$b,
    paste0(
      "(function(){var p=",
      pop,
      ",t=p.querySelector('table');",
      "return t.getBoundingClientRect().right <= p.getBoundingClientRect().right + 0.5",
      " && p.scrollWidth <= p.clientWidth + 1})()"
    )
  ))
})
