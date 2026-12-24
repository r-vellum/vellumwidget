# Using vellumwidget in Shiny

A `vellumwidget` widget is interactive on its own (hover, select, brush,
pan/zoom) with no server round-trip. Inside Shiny it also **reports
those interactions back** as reactive inputs, so an app can respond to
what the user does on the plot: filter a table to the brushed points,
show details for the hovered mark, drive another output from the
selection.

## The two bindings

Render a widget with the standard htmlwidgets pair, exactly like
`plotly` or `DT`:

``` r

library(shiny)
library(vellumplot)
library(vellumwidget)

ui <- fluidPage(
  vellumwidgetOutput("plot", height = "500px"),
  verbatimTextOutput("info")
)

server <- function(input, output) {
  output$plot <- renderVellumwidget({
    vplot(mtcars) |>
      mark_point(
        x = wt, y = mpg,
        tooltip = rownames(mtcars),
        data_id = rownames(mtcars) # <- the key each interaction reports
      ) |>
      as_widget()
  })

  output$info <- renderPrint({
    input$plot_selected # the keys currently selected
  })
}

shinyApp(ui, server)
```

## What the widget reports

The inputs are named `<outputId>_<event>`, so for
`vellumwidgetOutput("plot")` they are `input$plot_selected`,
`input$plot_click`, `input$plot_hover`, `input$plot_brush`, and
`input$plot_zoom`. **Every selection value is expressed in element
keys** (the `data_id` you set on the mark), so you map back to your data
by that key.

| Input | Value | Kind |
|----|----|----|
| `input$plot_selected` | character vector of selected keys (`character(0)` if none) | state |
| `input$plot_click` | `list(key=)` — `key` is `NULL` for an empty-space click | event |
| `input$plot_hover` | the hovered key, or `NULL` on leave | state |
| `input$plot_brush` | `list(keys=, x0=, y0=, x1=, y1=)` — keys + region rectangle (device px); a lasso adds `lasso=TRUE`; a cartesian plot adds `panels`, one `list(panel=, x0d=, y0d=, x1d=, y1d=)` per panel the region covers (the data-space bounds of its part in that panel), and the same `panel` + `x0d,y0d,x1d,y1d` at the top level when the region belongs to one panel | event |
| `input$plot_zoom` | `list(x=, y=, w=, h=, zoomed=)` — the current view (viewBox, device px) + a zoomed flag; a cartesian plot adds `panels`, keyed by panel id, each `list(x=, y=, panel=)` (that panel’s visible range in data coordinates; facets zoom per panel); a single-panel plot also keeps `data`, the same range | state |
| `input$plot_colorfilter` | `c(lo, hi)` — value range selected on a continuous colorbar; `NULL` at the full range | state |
| `input$plot_legend` | one entry per legend, named by its aesthetic, each `list(hidden=, muted=)`: the values of the series hidden or muted by a legend click or a proxy verb; `NULL` for a plot without legend series | state |

Data-space fields (`x0d`/…, `zoom$data` and `zoom$panels`) appear only
when the plot carries a cartesian scale (any `vellumplot` plot); a raw
`vellum` scene reports device-pixel fields only. They describe the
**visual** axes — `x0d`/`x1d` is the horizontal axis, which under
[`coord_flip()`](https://r-vellum.github.io/vellumplot/reference/coord_cartesian.html)
is the plot’s `y` aesthetic. Date/time axes report the numeric epoch
(days for `Date`, seconds for `POSIXct`) — map back with
[`as.Date()`](https://rdrr.io/r/base/as.Date.html) /
[`.POSIXct()`](https://rdrr.io/r/base/base-internal.html). A discrete
axis reports fractional band positions, and an axis with a custom
`scales::transform_*()` (beyond identity / log10 / sqrt / reverse) is
omitted from the data-space fields.

In a faceted plot or a composition the brush can cover several panels,
each with its own scales. `input$plot_brush$panels` then lists every
panel it touches, with the bounds of the part inside that panel (through
its current zoom), so a brush across two facets with free scales reports
two ranges. The top-level `x0d`/… and `panel` are present only when one
panel owns the brush: the topmost panel holding all of it, such as an
inset, or the only panel it touches. Panels under the owner are left
out. A brush in the gap between panels reports no data-space fields, and
with several panels the part of a brush in the margin is clipped off (a
single-panel plot extrapolates instead).

A declared
[`select_interval()`](https://r-vellum.github.io/vellumplot/reference/select_interval.html)
follows the same rule. `intervals` holds the range per panel, and
`interval` the owner’s range, present exactly when the top-level `panel`
is. An owned brush selects by data value in every panel, as a linked
brush does. A brush shared by several panels applies each panel’s range
only to that panel’s marks, so free facet scales do not leak into one
another. A
[`bind_scale()`](https://r-vellum.github.io/vellumplot/reference/bind_scale.html)
follows the owner’s range, or for a shared brush the panel holding most
of it (the first drawn on a tie).

``` r

observeEvent(input$plot_brush, {
  for (p in input$plot_brush$panels) {
    message(p$panel, ": x ", p$x0d, " to ", p$x1d)
  }
})
```

**State vs event.** *State* inputs (`_selected`, `_hover`, `_zoom`)
update only when the value changes, so re-selecting the same set (or
settling on the same view) does not re-fire; pair them with
[`observe()`](https://rdrr.io/pkg/shiny/man/observe.html) /
[`reactive()`](https://rdrr.io/pkg/shiny/man/reactive.html). *Event*
inputs (`_click`, `_brush`) fire on every occurrence, even a repeat;
pair them with
[`observeEvent()`](https://rdrr.io/pkg/shiny/man/observeEvent.html).

## Reacting to interactions

Because everything is keyed, the common patterns are one-liners. Filter
a table to the brushed points:

``` r

output$table <- renderTable({
  keys <- input$plot_brush$keys
  if (length(keys)) mtcars[rownames(mtcars) %in% keys, ] else mtcars[0, ]
})
```

Show the hovered car:

``` r

output$detail <- renderText({
  k <- input$plot_hover
  if (is.null(k)) "Hover a point" else paste(k, "-", mtcars[k, "hp"], "hp")
})
```

Respond to each click:

``` r

observeEvent(input$plot_click, {
  key <- input$plot_click$key
  if (!is.null(key)) showNotification(paste("clicked", key))
})
```

## Driving the widget from the server

Reading interactions is one direction; the other is the server
*changing* what the widget shows.
[`vellumwidget_proxy()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget_proxy.md)
gives you a handle to a widget that is **already on the page** and
drives it **without re-rendering** — the SVG is not rebuilt, so the
current pan/zoom and the smooth feel are preserved. It works exactly
like `leaflet::leafletProxy()`, `DT::dataTableProxy()`, or
`plotly::plotlyProxy()`.

Call it with the same `outputId` you gave
[`vellumwidgetOutput()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-shiny.md),
then pipe the handle through the verbs:

| Verb | Effect |
|----|----|
| `vw_select(keys)` / [`vw_clear_selection()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md) | set / clear the selection |
| `vw_filter(keys)` / [`vw_clear_filter()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md) | cross-filter to `keys` (dim the rest) / remove the filter |
| `vw_zoom(keys)` / [`vw_reset_zoom()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md) | frame `keys` / restore the full view |
| `vw_zoom_range(x, y)` | zoom to a range in data units |
| `vw_brush(x, y)` / [`vw_clear_brush()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md) | brush a range in data units, as a drag would / clear it |
| `vw_legend_hide(series)` / `vw_legend_mute(series)` / `vw_legend_show(series)` | hide, mute or show legend series |
| `vw_color_range(range)` | set the colourbar filter’s range (`NULL` resets it) |
| [`vw_anim_play()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md) / [`vw_anim_pause()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md) / `vw_anim_seek(frame)` | drive an animated widget |

All `keys` are the element `data_id`s — the very same identifiers you
get back through `input$plot_selected`. For example, a `selectInput`
that highlights cars on the plot, and a button that clears everything:

``` r

ui <- fluidPage(
  selectInput("pick", "Highlight", choices = rownames(mtcars), multiple = TRUE),
  actionButton("reset", "Reset"),
  vellumwidgetOutput("plot", height = "500px")
)

server <- function(input, output, session) {
  output$plot <- renderVellumwidget({
    vplot(mtcars) |>
      mark_point(x = wt, y = mpg, data_id = rownames(mtcars)) |>
      as_widget()
  })

  # server -> client: highlight and zoom to the picked cars, no re-render
  observeEvent(input$pick, ignoreNULL = FALSE, {
    vellumwidget_proxy("plot") |>
      vw_select(input$pick) |>
      vw_zoom(input$pick) # empty selection resets the view
  })

  observeEvent(input$reset, {
    vellumwidget_proxy("plot") |>
      vw_clear_selection() |>
      vw_reset_zoom()
  })
}
```

A server-driven
[`vw_select()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
behaves just like a user click: it projects across a mark’s
`hover_group`, propagates to any linked / crosstalk widgets, and updates
`input$plot_selected`. If you also *observe* `input$plot_selected` and
call
[`vw_select()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
from there, guard against the echo (e.g. only act when the value
actually differs) to avoid a feedback loop — the usual Shiny proxy
caution.
[`vw_brush()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
updates `input$plot_selected` too, but not `input$plot_brush`, which
reports only the user’s own brushes.

Ranges are in the plot’s data units: `vw_zoom_range(x = c(2, 4))` shows
`wt` from 2 to 4 at the full `mpg` range, a `Date` or `POSIXct` pair
works on a date axis, and a vector of levels covers those levels on a
discrete axis. Legend series are `"<aesthetic>:<value>"`, or a bare
value for that value in every legend, so the state `input$plot_legend`
reports goes straight back:

``` r

observeEvent(input$only_four, {
  vellumwidget_proxy("plot") |>
    vw_legend_show() |>
    vw_legend_hide(c("6", "8"))
})
observe({
  hidden <- input$plot_legend$color$hidden # e.g. c("6", "8")
})
```

## Notes

- The `data_id` (mark key) is what everything reports; without it the
  marks are drawn but carry no identity to report. `tooltip` is
  independent; it is what the hover box shows, not what the input
  carries.
- The inputs fire only inside a live Shiny session. A static render
  (knitr, pkgdown,
  [`htmltools::save_html()`](https://rstudio.github.io/htmltools/reference/save_html.html))
  is byte-for-byte identical and emits nothing.
- The same keys are what a
  [crosstalk](https://rstudio.github.io/crosstalk/) `SharedData` uses,
  so a vellumwidget widget can link to `DT`, `plotly`, or `leaflet`
  client-side *without* Shiny. See `as_widget(crosstalk=)`. Shiny inputs
  and crosstalk are complementary: use Shiny when the server needs to
  react, crosstalk for pure client-side linking.
- Driving the widget *from* the server — selection, filter, zoom — is
  [`vellumwidget_proxy()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget_proxy.md),
  above. Shiny inputs (client → server), crosstalk (client ↔︎ client),
  and the proxy (server → client) are the three linking directions.

See the [interactive widgets
tour](https://r-vellum.github.io/vellumwidget/articles/interactivity.md)
for the full set of client-side interactions, and the [accessibility
article](https://r-vellum.github.io/vellumplot/articles/accessibility.html)
for the keyboard and screen-reader model.
