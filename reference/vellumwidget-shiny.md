# Shiny bindings for vellumwidget widgets

Standard
[htmlwidgets](https://rdrr.io/pkg/htmlwidgets/man/htmlwidgets-package.html)
output/render helpers so a `vellumwidget` widget can appear in a Shiny
app or an interactive R Markdown document.

## Usage

``` r
vellumwidgetOutput(outputId, width = "100%", height = "400px")

renderVellumwidget(expr, env = parent.frame(), quoted = FALSE)
```

## Arguments

- outputId:

  Shiny output slot id.

- width, height:

  Widget size.

- expr:

  An expression producing a `vellumwidget` widget, or anything
  [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  takes (a `vellumplot` plot, a `vellum` scene), which it is passed
  through with the default arguments.

- env, quoted:

  Standard non-standard-evaluation plumbing.

## Value

`vellumwidgetOutput()`: a Shiny output UI element.
`renderVellumwidget()`: a Shiny render function.

## Reading interactions server-side

A widget rendered as `vellumwidgetOutput("plot")` reports the user's
interactions back to the server as reactive inputs, keyed by the output
id. All values are the element **data keys** (the `data_id` a
`vellumplot` mark declares); map them back to your data by that key. An
array in an input arrives as an atomic vector (`keys`, a range
`c(lo, hi)`); an array of records (`panels`, `intervals`) as a list of
named lists.

- `input$plot_selected`:

  Character vector of the currently selected keys (click / brush /
  keyboard, and any selection arriving from a linked widget). A selected
  line, path or polygon series reports all its rows' keys, as crosstalk
  and linked widgets get them; a legend swatch's key is never reported.
  In a composition the keys are the marks' `data_id`s without their cell
  prefix. After a selection from a linked widget or crosstalk it holds
  the keys that arrived and that this widget draws (a mark's key, or a
  row of a line it draws); keys it has no mark for are left out. So a
  line widget that hears one row reports that row, not every row of the
  line it selects. A state input: the widget may send the same set
  again, and Shiny ignores a value equal to the current one, so
  observers don't re-run. `character(0)` when nothing is selected.

- `input$plot_click`:

  A list `list(key=)` for each click; `key` is `NULL` for a click on
  empty space. An event input — fires on every click, even the same mark
  twice. In a composition `key` is the mark's `data_id` without its cell
  prefix (`"p1"`), as in `_selected`, and the list also carries
  `element`, the mark's own key (`"cell-2:p1"`), so you can tell which
  cell was clicked;
  [`vw_select()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
  takes either. A line, path or polygon series' `element` is its series
  key, its first row's key and the layer after U+241F
  (`"cell-2:r1\u241fs1"`), which
  [`vw_select()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
  also takes.

- `input$plot_hover`:

  The hovered key, or `NULL` when the pointer leaves a mark. Updates as
  state (re-fires only when the hovered key changes). In a composition
  it is the mark's `data_id` without its cell prefix, so hovering `"p1"`
  in one cell and then in another does not re-fire.

- Legend swatches in `_click` and `_hover`:

  These two report the element under the pointer, so a click on or hover
  over a legend swatch reports the swatch's own key
  (`"legend:<aes>:<value>"`, e.g. `"legend:color:s"`). Tell it apart
  from a data key by that prefix, unless your own `data_id`s start with
  `"legend:"`: those are data like any other. `_selected`, crosstalk and
  linked widgets never carry a swatch's key.

- `input$plot_brush`:

  A list `list(keys=, x0=, y0=, x1=, y1=)` when a brush (or lasso)
  gesture completes: the selected keys and the region's bounding
  rectangle in the scene's device-pixel (viewBox) coordinates. A lasso
  gesture also carries `lasso = TRUE`. `keys` are the brushed marks'
  keys as `_click` reports them, each once (a line as its first row's
  key), and never a legend swatch's. In a composition they are the
  marks' `data_id`s without their cell prefix, and `elements` lists the
  brushed marks' own keys (a series key for a line, as in
  `_click$element`). When the plot carries a cartesian scale (a
  `vellumplot` plot), it *also* carries `panels`, one entry per panel
  the region covers, each `list(panel=, x0d=, y0d=, x1d=, y1d=)`: the
  **data-space** bounds of the part of the region inside that panel,
  through that panel's own scales (and its current zoom). When one panel
  owns the region, that panel's `panel` and `x0d,y0d,x1d,y1d` are also
  given at the top level. A panel owns the region when it is the topmost
  panel holding all of it (such as an inset), or the only panel it
  touches. Panels under the owner are left out: a brush inside an inset
  never reaches the plot beneath it. A region across several facets or
  composition cells has only `panels`, and one in the gap between panels
  has no data-space fields. With several panels, the part of a region
  that runs into the margin is clipped off; a single-panel plot keeps
  the whole region at the top level and extrapolates its scales past the
  panel edge. When the plot declares a
  [`vellumplot::select_interval()`](https://r-vellum.github.io/vellumplot/reference/select_interval.html),
  the event also carries `selection` (the selection's name), `intervals`
  (one `list(panel=, x=, y=)` per panel, each encoding's brushed data
  range `c(lo, hi)`, or the brushed levels on a discrete axis) and, when
  a panel owns the brush, that panel's ranges as `interval`: `interval`
  and the top-level `panel` are always present together and describe the
  same panel. An owned brush selects by data value across every panel,
  as a linked brush does; a brush shared by several panels applies each
  panel's range only to the marks drawn in that panel. A brush owned by
  a panel in a cell that does not register the selection leaves it
  alone. The range a
  [`vellumplot::bind_scale()`](https://r-vellum.github.io/vellumplot/reference/bind_scale.html)
  follows is the owner's; for a shared brush, the panel holding the
  largest part of it (the first drawn on a tie). Clearing the brush, or
  a re-render, sets the input to `NULL`. An event input.

- `input$plot_colorfilter`:

  A length-2 numeric `c(lo, hi)` — the value range selected on a
  continuous colorbar (see the interactive colorbar filter); `NULL` when
  the full range is shown. State input.

- `input$plot_legend`:

  The legend state: one entry per legend, named by its aesthetic
  (`color`, `shape`, ...), each `list(hidden =, muted =)` holding the
  values of the series that are hidden or muted, by a legend click (see
  `legend_click` in
  [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md))
  or by
  [`vw_legend_hide()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
  and friends. `NULL` for a plot without legend series. Sent on each
  change and on every render. State input.

- `input$plot_zoom`:

  A list `list(x=, y=, w=, h=, zoomed=)` — the current view (the SVG
  `viewBox` in device-pixel coordinates) plus a `zoomed` flag (is the
  view narrower/shorter than the full extent). A cartesian plot also
  carries `panels`, a list keyed by panel id (`"panel-1-1"`, ...) with
  each panel's visible range in **data** coordinates,
  `list(x=c(lo,hi), y=c(lo,hi), panel=)`, or `NULL` for a panel scrolled
  out of view. Facets zoom per panel, so read `panels` for a faceted
  plot. A single-panel plot keeps the older `data` field, the same range
  as its one `panels` entry. A composition names its panels per cell
  (`"cell-1-panel-1-1"`, `"cell-2-panel-1-1"`, ...). When a
  [`vellumplot::bind_scale()`](https://r-vellum.github.io/vellumplot/reference/bind_scale.html)
  zooms a panel to an interval selection, the panel's entry is its bound
  range and `bound` maps each bound panel id to the selection driving
  it. With binds in a composition each cell zooms on its own (a wheel or
  pan moves only the cell under the pointer, and a bound axis follows
  its selection), so `x`..`h` are the last-zoomed cell's view and
  `zoomed` is `TRUE` while any cell is zoomed in. Binds are enacted in
  SVG and raster mode alike. Updates as state when a zoom/pan settles
  (wheel, drag-pan release, pinch, keyboard, reset, zoom-to-selection, a
  proxy
  [`vw_zoom()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md),
  or a brush that moves a bound panel). A re-render starts at the full
  view and resets it to `NULL`.

Data-space coordinates (`x0d`/…, `zoom$data` and `zoom$panels`) come
from the per-panel scale descriptors `vellumplot` attaches to the scene;
a raw `vellum` scene or a non-cartesian coordinate system carries none,
and only the device-pixel fields are reported. Some specifics:

- They describe the **visual** axes: `x0d`/`x1d` (and `zoom$data$x`) are
  the *horizontal* axis. Under
  [`coord_flip()`](https://r-vellum.github.io/vellumplot/reference/coord_cartesian.html)
  that is the plot's `y` aesthetic.

- **Date/time** axes report the numeric epoch (days for `Date`, seconds
  for `POSIXct`); map back with
  [`as.Date()`](https://rdrr.io/r/base/as.Date.html) /
  [`.POSIXct()`](https://rdrr.io/r/base/base-internal.html).

- A **discrete** axis reports fractional band positions (category *i*
  sits at `i`), not the level labels.

- Axes built with a custom `scales::transform_*()` object (anything
  beyond identity / log10 / sqrt / reverse) can't be inverted
  client-side, so that axis is omitted from the data-space fields
  (device-pixel fields still report).

These are emitted only inside a live Shiny session; a static render
(knitr, pkgdown,
[`htmltools::save_html()`](https://rstudio.github.io/htmltools/reference/save_html.html))
produces identical output and no input traffic. To drive the widget
*from* the server — set the selection, cross-filter it, or zoom it
without a re-render — use
[`vellumwidget_proxy()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget_proxy.md).

## See also

[`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
