# Proxy verbs: drive a rendered widget from the server

Pipe a
[`vellumwidget_proxy()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget_proxy.md)
handle through these to change what an already-rendered widget shows,
without re-rendering it. Each sends one message to the browser and
returns the proxy invisibly, so they chain.

## Usage

``` r
vw_select(proxy, keys)

vw_clear_selection(proxy)

vw_filter(proxy, keys)

vw_clear_filter(proxy)

vw_zoom(proxy, keys)

vw_reset_zoom(proxy)

vw_zoom_range(proxy, x = NULL, y = NULL, panel = NULL)

vw_brush(proxy, x = NULL, y = NULL, panel = NULL)

vw_clear_brush(proxy)

vw_legend_hide(proxy, series)

vw_legend_mute(proxy, series)

vw_legend_show(proxy, series = NULL)

vw_color_range(proxy, range)

vw_anim_play(proxy)

vw_anim_pause(proxy)

vw_anim_seek(proxy, frame)
```

## Arguments

- proxy:

  A
  [`vellumwidget_proxy()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget_proxy.md).

- keys:

  Character vector of element **data keys** (the `data_id`s a
  `vellumplot` mark declares). For `vw_select()`/`vw_filter()` an empty
  vector is meaningful (select nothing / hide everything); use
  `vw_clear_selection()` / `vw_clear_filter()` to *remove* a selection
  or filter. For `vw_zoom()` an empty vector resets to the full view.
  `vw_select()` and `vw_zoom()` read keys the same way: in a composition
  a `data_id` stands for its mark in every cell, and a row's key for the
  line, path or polygon that draws it.

- x, y:

  Ranges in data units on the plot's `x` and `y` aesthetics (an
  aesthetic left `NULL` spans the whole panel): a length-2 numeric,
  `Date` or `POSIXct` `c(lo, hi)` on a continuous, date or date-time
  axis, or the levels to cover (a character vector or factor, any
  length) on a discrete one. Discrete levels are matched as text: give
  them as character (a numeric vector is read as a continuous range, so
  `c(4, 6)` on a factor axis of `cyl` does nothing; use `c("4", "6")`).
  Under
  [`coord_flip()`](https://r-vellum.github.io/vellumplot/reference/coord_cartesian.html)
  `x` is still the `x` aesthetic, drawn vertically. Give at least one.

- panel:

  The panel the ranges apply to, by its id as `input$<id>_zoom$panels`
  and `input$<id>_brush$panel` name it (`"panel-1-1"`,
  `"cell-2-panel-1-1"`, ...). `NULL` (default) takes the first panel the
  ranges map onto.

- series:

  Legend series: `"<aesthetic>:<value>"` (`"colour:4"` is written
  `"color:4"`), or a bare value, which stands for that value in every
  legend. For `vw_legend_show()` `NULL` (default) shows every series.

- range:

  A length-2 numeric `c(lo, hi)` in the colour scale's data units,
  clamped to the colourbar; `NULL` resets the filter to the whole bar.

- frame:

  The animation frame to show, counting from 1 (clamped to the frames
  there are). Seeking pauses playback.

## Value

The `proxy`, invisibly (for piping).

## Details

`vw_brush()` brushes as a drag over that range would: when the plot
declares a
[`vellumplot::select_interval()`](https://r-vellum.github.io/vellumplot/reference/select_interval.html)
the selection takes the range by data value (and drives its conditions,
filters and binds); otherwise the marks inside the range are selected.
`input$<id>_selected` follows, but `input$<id>_brush` reports only the
user's own brushes, so an observer of it can call `vw_brush()` without
looping. `vw_clear_brush()` clears the brush and the selection, as a
click on empty space does.

`vw_zoom_range()` shows exactly the given range (an aesthetic without
one keeps its full extent), within `render_options(max_zoom =)`.

The legend verbs work under every `legend_click` policy of
[`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md):
a hidden series' marks are removed, a muted one's faded, and its swatch
is dimmed. A user's click on the swatch then toggles it under the
widget's policy. `input$<id>_legend` reports the state per legend (see
[vellumwidget-shiny](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-shiny.md))
once the observer's reactive cycle is done, so legend verbs chained in
one observer (`vw_legend_show() |> vw_legend_hide("6")`) report the
state the last of them leaves, once. Should the page never hear that the
cycle ended, the report goes out at the start of the next cycle, or
after 10 seconds at the latest.

`vw_color_range()` needs the interactive colourbar of an SVG-mode widget
with a continuous colour legend; it updates `input$<id>_colorfilter`.
The animation verbs act on an animated widget
([`vellumplot::animate()`](https://r-vellum.github.io/vellumplot/reference/animate.html))
and do nothing on any other.

## See also

[`vellumwidget_proxy()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget_proxy.md)
