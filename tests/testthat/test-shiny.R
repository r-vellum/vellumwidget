test_that("renderVellumwidget() renders a widget, a vellumplot plot or a vellum scene", {
  skip_if_not_installed("shiny")
  skip_if_not_installed("vellumplot")
  skip_if_not_installed("jsonlite")
  session <- shiny::MockShinySession$new()
  on.exit(session$close(), add = TRUE)
  rendered <- function(render) {
    out <- shiny::withReactiveDomain(session, {
      shiny::isolate(render(shinysession = session, name = "plot"))
    })
    if (is.null(out)) out else jsonlite::fromJSON(out, simplifyVector = FALSE)
  }
  p <- vellumplot::vplot(data.frame(x = 1:3, y = 1:3)) |>
    vellumplot::mark_point(x = x, y = y)
  from_plot <- rendered(renderVellumwidget(p))
  expect_type(from_plot$x$svg, "character")
  expect_match(from_plot$x$svg, "<svg")
  from_scene <- rendered(renderVellumwidget(two_point_scene()))
  expect_match(from_scene$x$svg, "<svg")
  from_widget <- rendered(renderVellumwidget(as_widget(two_point_scene())))
  expect_identical(from_widget$x$svg, from_scene$x$svg)
  expect_no_error(rendered(renderVellumwidget(NULL)))
})

test_that("renderVellumwidget() takes a quoted expression", {
  skip_if_not_installed("shiny")
  skip_if_not_installed("jsonlite")
  session <- shiny::MockShinySession$new()
  on.exit(session$close(), add = TRUE)
  render <- renderVellumwidget(quote(two_point_scene()), quoted = TRUE)
  out <- shiny::withReactiveDomain(session, {
    shiny::isolate(render(shinysession = session, name = "plot"))
  })
  expect_match(jsonlite::fromJSON(out, simplifyVector = FALSE)$x$svg, "<svg")
})
