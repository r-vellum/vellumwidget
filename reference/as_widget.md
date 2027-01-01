# Turn a vellum scene (or vellumplot plot) into an interactive widget

`as_widget()` is the terminal verb of the interactivity pipeline: it
compiles its input to a `vellum` scene, emits the SVG (with per-element
`data-key`s) and the
[`vellum::vl_scene_model()`](https://r-vellum.github.io/vellum/reference/vl_scene_model.html)
element table, and bundles them with the `vellumwidget` JavaScript
runtime into a self-contained
[`htmlwidgets::createWidget()`](https://rdrr.io/pkg/htmlwidgets/man/createWidget.html)
widget. The result does hover tooltips, hover highlighting, and click
selection entirely client-side — no Shiny, no server round-trip.
Pan/zoom, brush, and selection work with mouse, touch (drag to pan,
two-finger pinch to zoom), and keyboard input: the arrows pan and
`+`/`-`/`0` zoom and reset, except that with accessibility on (the
default) the arrows move between marks while one is focused — see the
`a11y` argument.

## Usage

``` r
as_widget(
  x,
  width = NULL,
  height = NULL,
  toolbar = TRUE,
  navigator = FALSE,
  hover_mode = c("closest", "x", "y"),
  crosshair = FALSE,
  legend_click = c("select", "hide", "mute"),
  a11y = TRUE,
  alt = NULL,
  tooltip = tooltip_options(),
  export = export_options(),
  group = NULL,
  crosstalk = NULL,
  select_mode = c("multiple", "single"),
  render = render_options(),
  elementId = NULL,
  ...
)
```

## Arguments

- x:

  A `vellumplot` plot (a `PlotSpec` / `PlotComposition`) or a `vellum`
  scene — anything
  [`vellum::as_vellum_scene()`](https://r-vellum.github.io/vellum/reference/as_vellum_scene.html)
  accepts. Also a keyframe animation from
  [`vellumplot::animate()`](https://r-vellum.github.io/vellumplot/reference/animate.html),
  embedded as a self-contained animated SVG (no per-element interaction,
  and no zoom, pan or brush: the wheel scrolls the page over it). It
  autoplays and loops (set
  `render = render_options(autoplay = FALSE, loop = FALSE)` to change
  either), with playback controls in a row below the plot, where they
  never cover it: a play/pause button and a frame scrubber. Dragging the
  scrubber pauses on the chosen frame. When the reader's system asks for
  reduced motion (`prefers-reduced-motion`), the animation starts paused
  on its still frame; the button still plays it. Without JavaScript (the
  SVG on its own) it loops as before. An animation uses `width`,
  `height`, `alt`, `a11y`, `elementId` and `render`; it warns about any
  other argument set away from its default.

- width, height:

  Widget size (any valid CSS size, or `NULL` to size from the scene).
  Passed to
  [`htmlwidgets::createWidget()`](https://rdrr.io/pkg/htmlwidgets/man/createWidget.html).
  The plot scales down to fit a narrower page; with `height = NULL` the
  widget's height then follows the plot's, so no blank band is left
  under it.

- toolbar:

  Show the on-hover toolbar (default `TRUE`). Hover tooltip, highlight,
  click-select, brush, lasso, pan/zoom, and axis-aware zoom are **on by
  default** (interactive-by-default) and have no per-widget toggles;
  per-mark hover/select styling and selection-driven behaviour are
  declared in the plot spec instead (see
  [`vellumplot::condition()`](https://r-vellum.github.io/vellumplot/reference/condition.html)
  /
  [`vellumplot::select_point()`](https://r-vellum.github.io/vellumplot/reference/select_point.html)).

- navigator:

  Show an overview **range navigator** below the plot (default `FALSE`):
  a full-width strip rendering the whole scene in miniature, with a
  draggable, resizable window marking the visible x-range. Drag the
  window to pan, drag a handle to zoom; it stays two-way in sync with
  the main view (wheel/keyboard/brush and linked-group changes all move
  it). Useful for long series. `TRUE` shows it with the defaults; pass
  [`navigator_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md)
  to show it and set its height.

- hover_mode:

  How hover gathers marks into the tooltip. `"closest"` (default) shows
  the single nearest mark. `"x"` (or `"y"`) gives a *unified* hover:
  every mark sharing the hovered x (or y) position is highlighted and
  listed together in one box — the shared readout multi-series line and
  time-series charts expect. Unified mode always snaps along its axis,
  so the readout tracks the cursor regardless of `nearest`. The mark
  positions come from the element index, so no axis metadata is
  required; the box lists each mark's `tooltip` (one row per series)
  without a value-axis header.

- crosshair:

  Draw a guide rule at the hovered position (default `FALSE`): a
  vertical rule at the shared x when `hover_mode = "x"`, a horizontal
  rule when `"y"`, and a full cross through the mark when `"closest"`.
  Colour is the `--vellumwidget-crosshair-stroke` CSS variable (a muted
  grey by default).

- legend_click:

  What clicking a key of a discrete or binned legend (colour, fill,
  shape, size, alpha, line width, line type or pattern) does. `"select"`
  (default) selects the swatch's whole series (the established
  behaviour). `"hide"` makes the legend a visibility toggle — a single
  click hides/shows the series, a double-click isolates it (hides every
  other series; double-click again to restore all) — the reflexive
  legend interaction in plotly / ECharts / Highcharts. `"mute"` is the
  same but dims the series instead of removing it (its layout is kept).
  A single click toggles once the double-click window (300 ms) has
  passed, so a double-click never hides the series it isolates. A slower
  double-click (an operating system may allow up to about 500 ms) still
  isolates the series, but the first click's toggle runs first, so the
  series disappears for a moment before it is isolated. Hovering a
  swatch still highlights its series under every policy. Applies only
  where the plot draws an interactive legend (a discrete `color` /
  `shape` scale in `vellumplot`). In Shiny, `input$<id>_click` and
  `input$<id>_hover` report the swatch's own key (`"legend:color:s"`),
  as they report whatever element is under the pointer;
  `input$<id>_selected`, crosstalk and linked widgets get only the
  series' data keys.

- a11y:

  Accessibility (default `TRUE`). Makes the widget a keyboard- and
  screen-reader-navigable chart: the SVG is labelled as an interactive
  chart (`role="graphics-document"`), each mark is a focusable
  `graphics-symbol` with a roving tabindex (arrow keys move between
  marks, Enter/Space select, Escape exits), a polite `aria-live` region
  announces the focused/selected mark, and a visually-hidden data table
  lists the marks for assistive tech (the first 500, then a row counting
  the rest, which the arrow keys reach). `FALSE` restores the previous
  behaviour (no chart semantics, marks not focusable).

- alt:

  Accessible label (alt text) for the chart as a whole. Defaults to the
  scene's own title/description — which `vellumplot` sets automatically
  from the plot title and
  [`vellumplot::plot_alt()`](https://r-vellum.github.io/vellumplot/reference/plot_alt.html)
  — so an explicit value is only needed for a raw `vellum` scene or to
  override.

- tooltip:

  Tooltip behaviour and style, from
  [`tooltip_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md):
  the show delay, whether the box follows the cursor, whether it is
  sticky, and the box style. `NULL` is the same as
  [`tooltip_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md).

- export:

  The toolbar's SVG/PNG download settings, from
  [`export_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md):
  the filename and PNG scale. `NULL` is the same as
  [`export_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md).

- group:

  Optional linking group name. Widgets sharing a `group` link
  client-side: selecting (or brushing) in one highlights the same data
  keys in the others, and panning/zooming one **pans/zooms the others**
  to the same relative view — no Shiny, no crosstalk. Selection projects
  by `hover_group` when the marks declare it (select one, select the
  whole series). Linked pan/zoom shares the view as a *fraction* of each
  widget's own extent, so it links correctly even across
  differently-sized plots (e.g. small multiples).

- crosstalk:

  Optional
  [crosstalk::SharedData](https://rdrr.io/pkg/crosstalk/man/SharedData.html)
  (or a crosstalk group name string) to link this widget with the
  crosstalk ecosystem (plotly, leaflet, DT, and crosstalk's `filter_*`
  inputs); a group name needs the crosstalk package installed. The
  widget's `data_id`s must match the SharedData's keys. A crosstalk
  filter hides the non-matching elements (display-tier cross-filter). A
  line, path or polygon series drawn from several rows stays while any
  of its rows is kept; a selection of any of its rows selects it, and
  selecting it (a click, or an interval brush over any part of it) sends
  all its rows to the linked views and to `input$<id>_selected`. This
  needs a vellumplot that lists each series' rows (`row_keys`), which it
  does up to 1000 runs of keys (`r1` to `r20000`, in any order, is one
  run); a series beyond that cap is matched by its first row only. A
  legend swatch's own key is never sent. In a composition
  ([`hconcat()`](https://r-vellum.github.io/vellumplot/reference/concat.html),
  [`vconcat()`](https://r-vellum.github.io/vellumplot/reference/concat.html),
  [`wrap_plots()`](https://r-vellum.github.io/vellumplot/reference/concat.html))
  the widget sends and matches each mark's `data_id` as given, without
  the cell prefix its key carries (`"p1"`, not `"cell-1:p1"`), so a
  filter or selection reaches that row in every cell. A click selects
  only the mark in its own cell but sends `"p1"`, so linked views (and
  this widget, should the selection come back) select `"p1"` in every
  cell. A plot that is not a composition sends its marks' keys as they
  are. A widget on both a linking `group` and a crosstalk group hears a
  linked vellumwidget's selection once, and passes a selection that
  reaches it on one channel on to the other, so a widget on the `group`
  alone hears a crosstalk peer (a DT table, say) and a crosstalk peer
  hears a widget on the `group` alone. A selection made in a widget on
  the `group` alone thus also sets `SharedData$selection()` and selects
  in crosstalk peers such as DT, and clearing it clears theirs. Such
  widgets merge the selections of the groups they join: a linking
  `group` that holds widgets on crosstalk groups `"X"` and `"Y"` makes
  `"X"` and `"Y"` one selection (and two linking groups bridged by one
  crosstalk group likewise). Filters are not passed on. In raster mode
  without the display list (more marks than
  `render_options(max_marks)`), the image can't hide marks, so a filter
  leaves them all visible and pickable, as
  [`vellumplot::filter_by()`](https://r-vellum.github.io/vellumplot/reference/filter_by.html)
  does. Requires the crosstalk package.

- select_mode:

  `"multiple"` (default; click toggles each element) or `"single"`
  (click replaces the selection).

- render:

  How the marks are drawn, from
  [`render_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md):
  per-element SVG or a single raster image (`mode`), the element count
  at which `"auto"` switches to the image (`raster_threshold`), and how
  SVG text is written (`text`). `NULL` is the same as
  [`render_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md).

- elementId:

  Optional explicit widget DOM id.

- ...:

  Deprecated flat arguments, still accepted with a lifecycle deprecation
  warning: `tooltip_delay`, `tooltip_follow`, `tooltip_sticky` and
  `tooltip_style` (now `tooltip = tooltip_options()`), `export_filename`
  and `export_scale` (now `export = export_options()`),
  `navigator_height` (now `navigator = navigator_options()`), and
  `mode`, `raster_threshold` and `text` (now
  `render = render_options()`).

## Value

An htmlwidget of class `"vellumwidget"`.

## Details

Interactivity is driven by the keys/metadata a plot declares. In
`vellumplot` these come from the reserved `data_id` / `tooltip` /
`hover_group` mark arguments; a plot that declares none renders as a
static (but still embeddable) SVG. A hovered element with a `data_id`
but no `tooltip` shows its key.

Graph
([`vgraph()`](https://r-vellum.github.io/vellumplot/reference/vgraph.html))
plots that declare
[`vellumplot::select_neighbours()`](https://r-vellum.github.io/vellumplot/reference/select_neighbours.html)
are enacted here: hovering a node spotlights its neighbourhood (the
node, its incident edges, and its adjacent nodes) and dims the rest, and
hovering an edge spotlights its two endpoints. The adjacency is
reconstructed from the endpoint identity each edge carries — no extra
configuration.

The scene metadata `vellumwidget` reads — the
[`vellum::vl_scene_model()`](https://r-vellum.github.io/vellum/reference/vl_scene_model.html)
element table and the SVG `data-key` / `data-vellum-*` attributes — is
specified in vellum's [scene contract
article](https://r-vellum.github.io/vellum/articles/scene-contract.html).

## Saving and knitting

The widget is an htmlwidget, so
[`htmlwidgets::saveWidget()`](https://rdrr.io/pkg/htmlwidgets/man/saveWidget.html)
writes it to an HTML page that runs in any browser with no R behind it:
`htmlwidgets::saveWidget(as_widget(p), "plot.html")`. With
`selfcontained = TRUE` (its default) the JavaScript is inlined into that
one file, which needs pandoc (RStudio and Quarto ship it); with
`selfcontained = FALSE` it goes into a `_files` folder that must travel
with the page. `vellumplot::render_plot(p, "plot.html")` does the same
from a plot, as one of the formats it picks by extension (also from the
next vellumplot release).

In an HTML knitr or Quarto document, printing an `as_widget()` result
embeds the widget. From the next vellumplot release, vellumplot also
knits a plot that declares interactivity (a `tooltip` or `data_id`, a
selection, a filter, a
[`condition()`](https://r-vellum.github.io/vellumplot/reference/condition.html)
or a scale bind) as this widget on its own, and a plot that declares
none as an inline SVG. `options(vellumplot.knit_widget = FALSE)`, or the
chunk option `vellumplot.knit_widget: false`, keeps a plot an inline
SVG.

## See also

[`tooltip_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md),
[`export_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md),
[`navigator_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md)
and
[`render_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md)
for the grouped settings.

## Examples

``` r
if (FALSE) { # \dontrun{
library(vellumplot)
df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg, model = rownames(mtcars))
vplot(df) |>
  mark_point(x = wt, y = mpg, tooltip = model, data_id = model) |>
  as_widget()

# Grouped options
vplot(df) |>
  mark_point(x = wt, y = mpg, tooltip = model, data_id = model) |>
  as_widget(
    tooltip = tooltip_options(delay = 250, style = list(background = "#1d3557")),
    export = export_options(filename = "mtcars", scale = 2),
    render = render_options(mode = "svg")
  )
} # }
```
