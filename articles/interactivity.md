# Interactive widgets: a tour

`vellumwidget` turns a `vellum` scene, or more usually a `vellumplot`
plot, into a self-contained, client-side interactive HTML widget. There
is one verb,
[`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md),
and it works the same in the RStudio/Positron viewer, a knitr/Quarto
document, and a Shiny app. No Shiny server and no round-trip are
required; every interaction runs in the browser.

Interactivity is *declared in the grammar*: a mark’s `data_id`,
`tooltip`, and `hover_group` arguments flow through the scene as
per-element metadata that the widget reads. A plot that declares none
still renders as a static (but embeddable) SVG.

The widget itself draws nothing. `vellum` hands it the rendered SVG plus
`vl_scene_model()`, one row per drawn element carrying that element’s
data key and its resolved device-pixel box, and everything below is that
table plus event handlers. Two things follow. What you interact with is
the *same* scene as the static figure, not a second rendering of your
plot. And gestures that need geometry rather than styling — brushing a
rectangle, zooming to a region, stepping between marks with the arrow
keys — are table lookups rather than new drawing code.

Everything here scales to a few thousand marks on the per-element SVG
path. Past that, the widget switches to raster mode so a 100k-point
scatter stays navigable. Hover, selection, brushing, zoom, legends and
the declarative interactions below keep working there. Accessibility is
reduced: marks are focusable from the keyboard only once you zoom in far
enough for them to become SVG nodes, and there is no hidden data table.
See [Very large
scenes](https://r-vellum.github.io/vellumwidget/articles/big-data.md).

``` r

library(vellumplot)
df <- data.frame(
  wt = mtcars$wt, mpg = mtcars$mpg,
  model = rownames(mtcars), cyl = factor(mtcars$cyl)
)
```

## Hover: tooltips and highlighting

Map `tooltip` and `data_id` and hover a point: it shows a tooltip and
dims the others. `data_id` is the join key; `tooltip` is what the box
says.

``` r

vplot(df) |>
  mark_point(x = wt, y = mpg, color = cyl, tooltip = model, data_id = model) |>
  as_widget()
```

### HTML tooltips

Tooltip text is rendered as **safe HTML**: build a multi-line, formatted
string in `tooltip =` (here with `glue`) using `<b>` and `<br>`. Data
values are escaped, and only inert tags (`<b>`, `<i>`, `<em>`,
`<strong>`, `<br>`, `<span>`) and links are honoured, so there is no
injection risk. Style the box with `tooltip_options(style =)`.

``` r

df$label <- glue::glue("<b>{df$model}</b><br>{df$mpg} mpg · {df$wt}k lbs")
vplot(df) |>
  mark_point(x = wt, y = mpg, tooltip = label, data_id = model) |>
  as_widget(
    tooltip = tooltip_options(
      style = list(background = "#1d3557", fontsize = "13px")
    )
  )
```

Tune its behaviour in the same
[`tooltip_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md)
call: `delay` waits a beat before showing (calmer on a dense scatter),
`follow = FALSE` anchors it above the mark instead of tracking the
cursor, and `sticky = TRUE` lets you move into the tooltip, so you can
click a link in it. The box auto-flips below the cursor near the top
edge and stays within the widget.

### Links: in tooltips and on marks

A tooltip may hold a link, `<a href="...">`, with the `href` as its only
attribute. Its URL must be `http://`, `https://` or relative; any other
scheme (`javascript:`, `data:`, …) leaves the tag shown as text. A link
always opens in a new tab, without giving the new page a handle on yours
(`rel="noopener noreferrer"`). Buttons and other tags stay text. Make
the tooltip sticky so the pointer can reach the link:

``` r

df$wiki <- paste0(
  "<b>", df$model, "</b><br>",
  "<a href=\"https://en.wikipedia.org/wiki/Special:Search?search=",
  utils::URLencode(df$model, reserved = TRUE), "\">Look it up</a>"
)
vplot(df) |>
  mark_point(x = wt, y = mpg, tooltip = wiki, data_id = model) |>
  as_widget(tooltip = tooltip_options(sticky = TRUE))
```

To make the mark itself a link, map `href =` in the plot (a column, or
one URL for every mark). Clicking the mark, or pressing Enter while it
has keyboard focus, opens the URL in a new tab under the same rules, and
the mark shows a pointer cursor. The click still selects the mark and
still reaches Shiny as `input$<id>_click`. A click (or Enter) with
Shift, Ctrl or Cmd held never follows the link; it selects the mark
(unless selection is off) and still reaches Shiny.

``` r

df$url <- paste0(
  "https://en.wikipedia.org/wiki/Special:Search?search=",
  utils::URLencode(df$model, reserved = TRUE)
)
vplot(df) |>
  mark_point(x = wt, y = mpg, tooltip = model, data_id = model, href = url) |>
  as_widget()
```

### Shared tooltips and a crosshair

On a single scatter, hovering the nearest point is what you want. On a
multi-series line or time-series chart you usually want the opposite:
*every* series’ value at the cursor’s x, in one box. Set
`hover_mode = "x"` for that unified hover — every mark sharing the
hovered x highlights together and its tooltip joins one combined box.
`"y"` does the same along y; `"closest"` (the default) keeps the
single-nearest behaviour. Turn on `crosshair = TRUE` to drop a guide
rule at the hovered position (vertical in `"x"` mode, horizontal in
`"y"`, a full cross in `"closest"`).

``` r

long <- data.frame(
  t = rep(1:12, 2),
  y = c(cumsum(rnorm(12, 1)), cumsum(rnorm(12, 0.5))),
  series = rep(c("A", "B"), each = 12)
)
vplot(long) |>
  mark_line(x = t, y = y, color = series) |>
  mark_point(x = t, y = y, color = series, tooltip = y, data_id = interaction(series, t)) |>
  as_widget(hover_mode = "x", crosshair = TRUE)
```

Unified hover reads the mark positions straight from the element index —
no axis metadata is needed — so it works on any keyed plot and in raster
mode. It snaps along its axis, so the shared readout tracks the cursor
anywhere in the plot. In Shiny, `input$<id>_hover` still reports the
single nearest mark.

## Select and brush

Click a mark to select it (every mark sharing its `data_id` toggles
together); drag a rectangle to brush-select. `select_mode = "single"`
makes a click replace the selection instead of toggling. There is also a
freehand **lasso** — switch to it with the toolbar’s mode button (which
cycles brush → lasso → pan) and drag a loop; every mark whose centre
falls inside is selected. Hover, click-select, brush, and lasso are all
on by default.

While a selection is active, its marks are drawn above the unselected
marks of their own layer, so a later neighbour can’t cover part of a
selected point. They never rise above another layer (a line or text
drawn after the points), and clearing the selection puts the original
order back.

``` r

vplot(df) |>
  mark_point(x = wt, y = mpg, data_id = model, selected_color = "#e63946") |>
  as_widget()
```

This works for *every* keyed mark, not just points. A statistical mark
draws several shapes that share one key — an error bar is a bar plus two
caps, a boxplot box is a rectangle plus median and whiskers — so
hovering, selecting, or brushing any part lights up and toggles the
whole mark as a unit (a boxplot’s outliers stay individually
addressable). Declare `data_id`/`tooltip` on
[`mark_errorbar()`](https://r-vellum.github.io/vellumplot/reference/mark_boxplot.html),
[`mark_linerange()`](https://r-vellum.github.io/vellumplot/reference/mark_boxplot.html),
or
[`mark_boxplot()`](https://r-vellum.github.io/vellumplot/reference/mark_boxplot.html)
the same way.

``` r

df2 <- data.frame(g = c("A", "B", "C"), y = c(20, 26, 23), lo = c(17, 24, 21), hi = c(23, 28, 25))
vplot(df2) |>
  mark_errorbar(x = g, ymin = lo, ymax = hi, data_id = g, tooltip = g) |>
  as_widget()
```

## Interactive legends

A discrete `color`, `fill`, `shape`, `size`, `alpha`, `linetype` or
`pattern` scale draws an interactive legend automatically: hover a key
to highlight its series, click to select it. A binned legend
([`scale_size_binned()`](https://r-vellum.github.io/vellumplot/reference/scale_size.html),
[`scale_color_binned()`](https://r-vellum.github.io/vellumplot/reference/scale_fill_binned.html),
or
[`guide_bins()`](https://r-vellum.github.io/vellumplot/reference/guide_bins.html)
on a continuous `size`, `alpha` or `linewidth` scale) works the same
way, each key standing for the marks in its bin. A continuous `size`,
`alpha` or `linewidth` legend’s keys sit at its breaks, which no mark
need fall on, so they stay static: use
[`guide_bins()`](https://r-vellum.github.io/vellumplot/reference/guide_bins.html)
to make one interactive. Set `legend_click = "hide"` to make the legend
a **visibility toggle** instead — a single click hides or shows a
series, and a double-click **isolates** it (hides every other series).
Double-click the isolated series’ swatch again to bring every series
back. This is the reflexive legend interaction from plotly and friends.
`"mute"` dims the series rather than removing it, keeping the layout
steady; double-click isolates and restores in the same way.

``` r

vplot(df) |>
  mark_point(x = wt, y = mpg, color = cyl, data_id = model) |>
  as_widget(legend_click = "hide")
```

Hovering a swatch still highlights its series under every policy, and a
hidden series drops out of hover and tooltip hit-testing. It works from
the keyboard too (Tab to a swatch, Enter/Space to toggle) and is
independent of any crosstalk cross-filter.

### Filtering by a continuous colorbar

When a plot maps a **continuous** `color` scale, its colorbar becomes an
interactive filter: drag the two handles to a value range and marks
outside it fade out (and stop responding to hover/brush); double-click
the bar to reset. In Shiny the range arrives as
`input$<id>_colorfilter`. It’s automatic — no argument — whenever
there’s a continuous colorbar.

``` r

vplot(df) |>
  mark_point(x = wt, y = mpg, color = mpg, data_id = model) |>
  as_widget()
```

## Pan, zoom, and the toolbar

Zoom with the mouse wheel, drag to pan (the toolbar’s mode button cycles
brush → lasso → pan). On a touch device, drag pans and a two-finger
pinch zooms; with the widget focused, the arrow keys pan, `+`/`-` zoom,
and `0` resets. The on-hover toolbar adds zoom-to-selection, reset,
SVG/PNG download, copy-to-clipboard (where supported), and fullscreen.

The wheel zooms by how far it turns, so a trackpad zooms as smoothly as
a mouse wheel; a sideways scroll does not zoom. Zooming out with the
wheel, pinch or `-` key stops at the full view.

Zoom stops at `render_options(max_zoom =)` times the full view, per axis
(default `100`). Every way of zooming respects it: the wheel, pinch,
keys, box zoom, zoom-to-selection,
[`vw_zoom()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md),
linked views and
[`bind_scale()`](https://r-vellum.github.io/vellumplot/reference/bind_scale.html).
Past about 100x the marks would start to drift off their gridlines,
because vellum writes SVG coordinates on a 0.01 px grid. Lower it to
keep readers near the data’s scale:

``` r

vplot(df) |>
  mark_point(x = wt, y = mpg, tooltip = model) |>
  as_widget(render = render_options(max_zoom = 4))
```

### Axis-aware zoom

Zoom scales only the plot’s data region and **re-ticks the axes** for
the visible range, holding the frame — axes, titles, legend — in place,
the way a charting library zooms (rather than scaling the whole scene
like an image, where the tick labels grow and blur). Hover, brush, the
crosshair, and the reported data range all follow the zoomed region.
This is on by default:

``` r

vplot(df) |>
  mark_point(x = wt, y = mpg, tooltip = model) |>
  as_widget()
```

Each axis type re-ticks in its own way:

- **linear** (and `reverse`/`sqrt`) axes get round 1-2-5 steps for the
  visible range;
- **log10** axes tick whole decades, adding 1-3 or 1-2-5 subdivisions as
  you zoom in, labelled the way vellumplot labels the static axis;
- **date and datetime** axes tick on calendar boundaries (years, months,
  weeks, days, hours, minutes, seconds). Labels keep the axis’s own
  `date_labels` format while it is fine enough for the step, then switch
  to a finer one (zooming a `"%b %Y"` axis down to days shows
  `2020-05-04`);
- **discrete and binned** axes keep their categories or bin edges,
  showing only the ones still in view.

Re-ticked labels follow the plot’s labeller when the widget can tell how
it writes numbers (a `"$"` or `"CHF "` prefix, a percent scale,
thousands commas, cents). A labeller it can’t reproduce keeps its static
breaks, moved with the zoom. Zoomed in between two of them, a numeric
axis (`label_bytes()`, an offset such as `x + 1900`) shows unlabelled
gridlines, and a date axis with a custom labeller re-ticks with
ISO-style dates.

Faceted plots zoom every panel together: a zoom in one panel zooms the
others about the matching point, and each panel re-ticks its own axes
(with free scales, each for its own range). Raster mode zooms by axis in
the same way: its axes are real SVG, and the marks are redrawn for the
zoomed view (see [Very large
scenes](https://r-vellum.github.io/vellumwidget/articles/big-data.md)).
A scene with a panel the widget can’t re-tick (a polar panel in a
composition, a void panel such as a graph, an axis with a custom
transform and no breaks) silently falls back to the whole-scene zoom, so
it is always safe.

Glyph marks (points, circles, hexagons) keep a **constant pixel size**
as you zoom — only their positions re-map, so points stay round and
never stretch into ellipses. Bars, error bars, and lines still scale
with the data (their extent *is* data); only their stroke width is held
constant.

### Overview navigator

For long series, `navigator = TRUE` (or `navigator_options(height =)` to
size the strip) adds a strip below the plot showing the whole scene in
miniature, with a draggable, resizable window marking the visible
x-range. Drag the window to pan, drag a handle to zoom — it stays in
sync with the main view (wheel, keyboard, brush, and linked-group
changes all move it).

The navigator is an **x-range** tool, so zoom is one-dimensional: the
selected x-range fills the width while the **full y-range stays on
screen** (values never scroll off the top or bottom), the way a
time-series range selector behaves. With axis-aware zoom on (the
default), the x-axis re-ticks crisply as you scrub; on a plot that falls
back to whole-scene zoom the view stretches horizontally instead (so
point marks scale anisotropically) — the navigator is aimed at
line/area/series charts.

``` r

long <- data.frame(t = 1:200, y = cumsum(rnorm(200)))
vplot(long) |>
  mark_line(x = t, y = y) |>
  as_widget(navigator = TRUE)
```

Export captures the *current* view, so a zoomed-in region exports as
shown. Set the download name and a hi-res PNG scale:

``` r

vplot(df) |>
  mark_point(x = wt, y = mpg, data_id = model) |>
  as_widget(export = export_options(filename = "mtcars", scale = 2))
```

## Accessibility

Accessibility is on by default (`a11y = TRUE`). The widget announces
itself as an interactive chart, and every mark is focusable: **Tab**
into the chart, use the **arrow keys** to move between marks (each
announced through a polite live region), **Enter**/**Space** to select,
and **Escape** to leave traversal mode. A visually-hidden data table
lists the marks for screen-reader users (up to 500 of them; past that
its last row says how many it leaves out, and the arrow keys still reach
every mark); a mark with neither a `tooltip` nor a `data_id` is named
from its data (its kind, its place on each axis and its legend series).
The chart’s accessible name and description come from the plot’s title
and alt text (which `vellumplot` sets automatically) or an explicit
`as_widget(alt =)`.

Selecting a mark with Enter keeps keyboard focus on it, even though the
selected mark is moved above its layer: the focus ring stays, the arrow
keys carry on from that mark, and the live region announces it as
selected.

See the [vellumplot *Accessibility*
article](https://r-vellum.github.io/vellumplot/articles/accessibility.html)
for the full cross-package story (alt text, accessible SVG/PDF, and this
widget).

## Linked views

Widgets sharing a `group` link client-side: selecting or brushing in one
highlights the same data keys in the others, and **panning or zooming
one moves the others to the same relative view** — with no Shiny and no
crosstalk. Selection projects by `hover_group` when the marks declare
it. Linked pan/zoom shares the view as a *fraction* of each widget’s own
extent, so it stays aligned even when the linked plots are different
sizes (small multiples). Try zooming one below — the other follows.

``` r

p <- vplot(df) |> mark_point(x = wt, y = mpg, data_id = model, hover_group = cyl)
htmltools::tagList(
  as_widget(p, group = "cars", width = 320, height = 240),
  as_widget(vplot(df) |> mark_point(x = wt, y = mpg, data_id = model, hover_group = cyl),
            group = "cars", width = 320, height = 240)
)
```

For interop with plotly / leaflet / DT and crosstalk’s `filter_*`
controls, pass a
[`crosstalk::SharedData`](https://rdrr.io/pkg/crosstalk/man/SharedData.html)
(or a group name) to `crosstalk =` instead — see [Linking views with
crosstalk](https://r-vellum.github.io/vellumwidget/articles/crosstalk.md).

## Declarative interactivity (in the plot spec)

The interactions above are the widget’s built-in defaults. For
interaction that is *part of the plot* — travelling with the spec,
portable, and composable across views — declare it in `vellumplot`
itself. A **selection** is a named set of elements defined by a gesture;
refer to it from
[`condition()`](https://r-vellum.github.io/vellumplot/reference/condition.html)
(style by membership),
[`filter_by()`](https://r-vellum.github.io/vellumplot/reference/filter_by.html)
(show only members), or across views for cross-filtering. No
[`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
flags are involved.

**Highlight on hover** — colour by group, but dim everything except the
hovered point’s group:

``` r

library(vellumplot)
vplot(df) |>
  mark_point(x = wt, y = mpg, color = condition("hi", cyl, "grey85")) |>
  select_point("hi", on = "hover") |>
  as_widget()
```

**Brush a data range** —
[`select_interval()`](https://r-vellum.github.io/vellumplot/reference/select_interval.html)
turns the brush into a named selection. The widget converts the brushed
pixels to a data range through the panel’s scale and selects every
element whose data value lies inside it, so it works the same on
continuous, log, date and discrete axes. `encodings = "x"` (the default)
brushes a full-height band; `"y"` and `c("x", "y")` are also accepted.
Click empty space or press `Escape` to clear it:

``` r

vplot(df) |>
  mark_point(x = wt, y = mpg, color = condition("range", cyl, "grey85")) |>
  select_interval("range", encodings = "x") |>
  as_widget()
```

Under Shiny the members arrive in `input$<id>_selected`, and
`input$<id>_brush` carries the selection name and its data range
(`interval$x`, a `c(lo, hi)` pair or, on a discrete axis, the brushed
levels). Clearing the brush resets `input$<id>_brush` to `NULL`.

**Cross-filter** — brush one view, a linked view narrows to those rows
while the source stays full:

``` r

sel <- select_interval("brush", on = "xy")
hconcat(
  vplot(df) |> mark_point(x = wt, y = mpg) |> add_selection(sel),
  vplot(df) |> mark_point(x = mpg, y = wt) |> filter_by(sel)
) |>
  as_widget()
```

### Overview + detail

[`bind_scale()`](https://r-vellum.github.io/vellumplot/reference/bind_scale.html)
ties a view’s scale to an interval selection made in another view. Brush
the small overview below and the detail above zooms to the brushed
x-range, re-ticking its axes; clear the brush (click empty space or
press `Escape`) and it zooms back out. The view the brush is drawn in
never zooms itself.

``` r

series <- data.frame(t = 1:300, y = cumsum(rnorm(300)))
brush <- select_interval("brush", encodings = "x")
detail <- vplot(series) |>
  mark_line(x = t, y = y) |>
  bind_scale(brush, aes = "x")
overview <- vplot(series) |>
  mark_area(x = t, y = y, alpha = 0.5) |>
  add_selection(brush) |>
  labs(x = NULL, y = NULL)
concat(detail, overview, ncol = 1, heights = c(3, 1)) |>
  as_widget()
```

`select_interval(bind = "scales")` is the other half: no brush is drawn,
and the selection is the view’s own pan/zoom range. Zoom or pan the left
view and the right one follows, through its
[`bind_scale()`](https://r-vellum.github.io/vellumplot/reference/bind_scale.html).
In such a view the default drag pans instead of brushing, and resetting
the zoom empties the selection.

``` r

zoom <- select_interval("zoom", encodings = "x", bind = "scales")
series$z <- cumsum(rnorm(300))
hconcat(
  vplot(series) |> mark_line(x = t, y = y) |> add_selection(zoom),
  vplot(series) |> mark_line(x = t, y = z) |> bind_scale(zoom)
) |>
  as_widget()
```

Both work in SVG and raster mode, and Shiny receives the bound range in
`input$<id>_zoom$panels`.

This is the intended long-term home for interaction: it is declared
once, in the plot, and any capable host enacts it. See the `vellumplot`
reference for
[`select_point()`](https://r-vellum.github.io/vellumplot/reference/select_point.html)
/
[`select_interval()`](https://r-vellum.github.io/vellumplot/reference/select_interval.html)
/
[`condition()`](https://r-vellum.github.io/vellumplot/reference/condition.html)
/
[`filter_by()`](https://r-vellum.github.io/vellumplot/reference/filter_by.html)
/
[`bind_scale()`](https://r-vellum.github.io/vellumplot/reference/bind_scale.html).

## Animated widgets

[`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
also takes a `vellumplot` animation (from
[`animate()`](https://r-vellum.github.io/vellumplot/reference/animate.html))
and embeds it as a self-contained animated SVG. The widget adds playback
controls in a row of their own below the plot, so they never cover it: a
play/pause button and a frame scrubber. Dragging the scrubber pauses on
that frame, and play resumes from it. Both are real form controls,
reachable with Tab and labelled for screen readers. An animation has no
hover or selection: its marks move every frame. It does not zoom, pan or
brush either, so the mouse wheel scrolls the page over it.

``` r

frames <- data.frame(
  x = rep(1:5, 3),
  y = c(1, 3, 2, 5, 4, 2, 2, 4, 3, 5, 5, 1, 3, 2, 4),
  step = rep(c("a", "b", "c"), each = 5)
)
vplot(frames) |>
  mark_point(x = x, y = y, size = 4) |>
  transition_states(step) |>
  animate(nframes = 30, fps = 10) |>
  as_widget(render = render_options(autoplay = FALSE))
```

By default it starts playing as soon as it is shown and loops.
`render_options(autoplay = FALSE)`, as above, starts it paused on the
first frame for the reader to press play, and `loop = FALSE` plays it
once and stops on the last frame (pressing play there starts it over). A
reader whose system asks for reduced motion always gets it paused. The
animated SVG on its own, without JavaScript, always plays and loops.

## Styling

`tooltip_options(style =)` themes the tooltip box (above). Per-mark
hover/selected outlines are declared in `vellumplot`
(`mark_*(hover_color =, selected_color =)`); richer per-element styling
by selection membership uses
[`condition()`](https://r-vellum.github.io/vellumplot/reference/condition.html)
(above).

## Shiny

[`vellumwidgetOutput()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-shiny.md)
/
[`renderVellumwidget()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-shiny.md)
embed a widget in a Shiny app, and the widget reports the user’s
selection, clicks, hovers, brush, and current view back to the server as
reactive inputs. For a `vellumplot` plot the brush and the view also
report **data-space** coordinates (not just pixels) — e.g.
`input$plot_brush$x0d`/`x1d` and `input$plot_zoom$data$x` — so the
server can act on data ranges directly. See the [Shiny
article](https://r-vellum.github.io/vellumwidget/articles/shiny.md) and
`?vellumwidget-shiny`.
