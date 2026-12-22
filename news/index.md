# Changelog

## vellumwidget (development version)

## vellumwidget 0.22.1

### Bug fixes

- Hover picks a turned box or a rotated label by its own outline, not
  its upright bounding box
  ([\#179](https://github.com/r-vellum/vellumwidget/issues/179)).

## vellumwidget 0.22.0

### Breaking changes

- Breaking change:
  [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  reports arguments it cannot honour instead of ignoring them silently
  ([\#155](https://github.com/r-vellum/vellumwidget/issues/155)).

### Features

- [`renderVellumwidget()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-shiny.md)
  accepts a vellumplot plot or a vellum scene
  ([\#152](https://github.com/r-vellum/vellumwidget/issues/152)).

### Bug fixes

- Click-to-source returns the rows of the clicked mark, not of its whole
  layer ([\#173](https://github.com/r-vellum/vellumwidget/issues/173)).

- Hover snaps past hidden marks to the nearest visible one, and
  `inspect_source(on = "hover")` reports rows on hover
  ([\#174](https://github.com/r-vellum/vellumwidget/issues/174)).

- The hover source popover lists at most 8 rows, grows to fit them with
  a line counting the rest, and wraps a wide table inside its border
  ([\#176](https://github.com/r-vellum/vellumwidget/issues/176),
  [\#178](https://github.com/r-vellum/vellumwidget/issues/178)).

- A zoomed date axis steps its minor gridlines by the axis’s
  `date_minor_breaks` interval, and zoomed axes keep their ticks when
  vellumplot draws them outward
  ([\#163](https://github.com/r-vellum/vellumwidget/issues/163),
  [\#177](https://github.com/r-vellum/vellumwidget/issues/177)).

- [`vw_zoom()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
  accepts composition data ids and row keys, as
  [`vw_select()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
  does ([\#153](https://github.com/r-vellum/vellumwidget/issues/153)).

- [`vellumwidget_proxy()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget_proxy.md)
  calls sent before the widget first renders apply once it renders, and
  [`vw_select()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md),
  [`vw_filter()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
  or
  [`vw_zoom()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
  sent in the same Shiny cycle as a re-render apply to the new render
  ([\#154](https://github.com/r-vellum/vellumwidget/issues/154),
  [\#166](https://github.com/r-vellum/vellumwidget/issues/166)).

- A re-render drops the old scene’s
  [`bind_scale()`](https://r-vellum.github.io/vellumplot/reference/bind_scale.html)
  zoom, hover and source popover
  ([\#150](https://github.com/r-vellum/vellumwidget/issues/150)).

- A widget taken off the page and put back links again over its `group`
  and `crosstalk`
  ([\#167](https://github.com/r-vellum/vellumwidget/issues/167)).

- Removed widgets release their WebGL context, and WebGL recovers after
  a lost context
  ([\#151](https://github.com/r-vellum/vellumwidget/issues/151)).

- vellumwidget credits the copyright holders of the JavaScript libraries
  it bundles, on its package help page too
  ([\#157](https://github.com/r-vellum/vellumwidget/issues/157),
  [\#169](https://github.com/r-vellum/vellumwidget/issues/169)).

- R CMD check no longer notes the JavaScript sources as non-standard
  top-level files
  ([\#170](https://github.com/r-vellum/vellumwidget/issues/170)).

### Performance

- [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  ships a far smaller element index in SVG mode and its JavaScript
  minified, so saved widget pages are smaller
  ([\#159](https://github.com/r-vellum/vellumwidget/issues/159),
  [\#162](https://github.com/r-vellum/vellumwidget/issues/162)).

- The `as_widget(navigator = TRUE)` mini-map is one image instead of a
  second copy of the plot
  ([\#161](https://github.com/r-vellum/vellumwidget/issues/161)).

- The hidden data table of an
  [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  chart lists the first 500 marks and counts the rest
  ([\#160](https://github.com/r-vellum/vellumwidget/issues/160)).

### Build system, external dependencies

- vellumwidget requires vellum 0.20.0 or later
  ([\#156](https://github.com/r-vellum/vellumwidget/issues/156)).

## vellumwidget 0.21.0

### Breaking changes

- `input$<id>_selected` is `character(0)`, not `NULL`, when nothing is
  selected, also at start-up and after a clear. Test for “no selection”
  with `length(x) == 0` instead of
  [`is.null()`](https://rdrr.io/r/base/NULL.html).

- In a composition, `input$<id>_hover`, `input$<id>_click` and
  `input$<id>_brush$keys` report a mark’s `data_id` without its cell
  prefix (`"p1"`, not `"cell-2:p1"`). `_click$element` and
  `_brush$elements` carry the scoped keys, which
  [`vw_select()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
  accepts.

- When several panels share a brush, `input$<id>_brush` drops its
  top-level `panel` and `x0d`..`y1d`, and
  [`select_interval()`](https://r-vellum.github.io/vellumplot/reference/select_interval.html)
  events drop `interval`; read the per-panel `panels` and `intervals`
  instead.

### New features

- `input$<id>_brush` gains `panels`, the brush’s data-space range in
  each panel it covers, instead of stretching one panel’s scale across
  its neighbours.

- [`select_interval()`](https://r-vellum.github.io/vellumplot/reference/select_interval.html)
  events carry `intervals`, one range per panel. A brush shared by
  several panels applies each panel’s range to the marks drawn in that
  panel.

- A widget on both a linking `group` and a crosstalk group passes a
  selection arriving on one channel on to the other, so a selection in a
  widget on the `group` alone also reaches crosstalk peers such as DT,
  and vice versa.

- Crosstalk filters,
  [`vw_filter()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
  and linked selections treat a line, path or polygon drawn from several
  rows as all its rows: it stays while any row is kept, and selecting it
  sends every row to crosstalk, linked widgets and
  `input$<id>_selected`.

- Matching a series by all its rows needs a vellumplot that ships each
  series’ row keys; above 1000 runs of keys, or with an older
  vellumplot, a series is matched by its first row.

- A point layer keyed by the same `data_id` as a line no longer shares
  the line’s key, so filtering or selecting its first point leaves the
  line alone.

### Minor improvements and fixes

- Re-ticked axis labels after a zoom keep the plot’s labeller when the
  widget can reproduce it (prefix, suffix, thousands commas, percent,
  fixed decimals, unicode minus). Other labellers, including a comma
  decimal mark, keep the static breaks and labels, moved with the zoom.

- Integer breaks under a word (`"Q1"`, `"Week 3"`) re-tick on whole
  numbers only.

- Zoomed in between two static breaks of a labeller the widget can’t
  reproduce, the axis keeps unlabelled ticks and gridlines instead of
  showing an empty panel.

- A date or datetime labeller the widget doesn’t recognise keeps its
  static breaks and labels under zoom, with ISO-style dates between
  them. Zoomed out past what a format can tell apart, re-ticks switch to
  a coarser format.

- A currency prefix written as an ISO 4217 code
  (`label_currency(prefix = "CHF ")`) re-ticks between whole units, and
  currency labels gain cents once a step is under one unit. A scaled
  currency (`"$2.2M"`) gets no cents.

- Whole-number labels from a fractional multiplier
  (`round(x * 2.20462)`) keep their static ticks instead of re-ticking
  slightly off.

- Axis-aware zoom skips a panel the scene model doesn’t describe, or
  that the scene doesn’t draw, instead of turning off for the whole
  widget. An axis whose tick labels all thinned away is matched to its
  panel by its marks, so it hides or stays with the right panel.

- Under axis-aware zoom, primary re-ticks stay on the bottom and left
  edges and secondary-axis ticks follow the re-ticked secondary breaks.

- Axis-aware zoom finds axis groups scoped to a composition cell or
  inset (`"cell-2-axis-x-3"`), so compositions re-tick their axes again.

- A marginal plot’s strips
  ([`vellumplot::add_marginal()`](https://r-vellum.github.io/vellumplot/reference/add_marginal.html))
  pan and zoom with the panel along the axis they share.

- In raster mode, a plot with no keyed marks zooms by axis, and the
  keyed marks of marginal strips stay in the furniture, so axis zoom
  stays on.

- In raster mode, legends placed off the theme’s position, per-panel
  legends and cell- or inset-scoped legends stay in the furniture
  instead of the mark layer.

- The selection ink follows a composition cell’s plot background; an
  inset’s background never sets it.

- A brush or wheel over an
  [`inset()`](https://r-vellum.github.io/vellumplot/reference/inset.html)
  acts on the inset, the topmost panel, not on the plot under it.

- A brush that runs into the plot margin is clipped to the panels when
  the plot has several.

- A
  [`select_interval()`](https://r-vellum.github.io/vellumplot/reference/select_interval.html)
  brush wholly in the gap between facets clears the selection, as a
  click on empty space does.

- `input$<id>_brush$keys` reports each brushed mark’s key once, as
  `_click` does, and never a legend swatch’s key.

- A text mark or
  [`mark_label()`](https://r-vellum.github.io/vellumplot/reference/mark_text.html)
  box with neither a tooltip nor a `data_id` no longer shows its
  generated key as a tooltip. Hovering or clicking one drawn over a bar
  hovers or selects the bar.

- A click on a
  [`mark_label()`](https://r-vellum.github.io/vellumplot/reference/mark_text.html)’s
  text reaches its box instead of counting as a click on empty space and
  clearing the selection.

- Screen readers and the hidden data table name a mark without a tooltip
  or `data_id` by its text (labels) or its data
  (`"bar 2, x b, y 0 to 5"`) instead of its generated key.

- A label whose text can’t be found (outlined text, the raster detail
  tier) is left out of the keyboard traversal and the hidden data table.

- A pending hover lookup is dropped when the pointer leaves the plot, so
  no mark is hovered for a frame after the leave.

- Shiny inputs arrive with their arrays as atomic vectors
  (`input$<id>_brush$keys`, `_zoom` ranges, `_source` rows), as
  `?vellumwidget-shiny` documents; arrays of records stay lists.

- [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  errors when the plot’s interaction declarations are invalid, instead
  of building a widget with no interactivity.

- A lone plot that draws another plot as a mark no longer reports the
  composition fields `element` and `elements` in `_click` and `_brush`.

- Crosstalk and linked selections work in compositions
  ([`hconcat()`](https://r-vellum.github.io/vellumplot/reference/concat.html),
  [`vconcat()`](https://r-vellum.github.io/vellumplot/reference/concat.html),
  [`wrap_plots()`](https://r-vellum.github.io/vellumplot/reference/concat.html)):
  marks are matched by their `data_id` without the cell prefix.

- [`condition()`](https://r-vellum.github.io/vellumplot/reference/condition.html)
  in one cell of a composition reacts to a selection made in another, so
  an overview’s brush styles the detail view’s marks.

- A widget on both a linking `group` and a crosstalk group applies a
  selection once, so `input$<id>_selected` no longer fires twice.

- After a selection from a linked widget or crosstalk,
  `input$<id>_selected` holds only the keys this widget draws.

- Clicking a legend swatch no longer sends the swatch’s own key to
  crosstalk, linked widgets or `input$<id>_selected`.

- A crosstalk filter no longer hides the legend swatches. A swatch whose
  whole series is filtered out is dimmed and inert.

- In raster mode without a display list, a crosstalk filter or
  [`vw_filter()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
  leaves the marks visible and pickable, as
  [`vellumplot::filter_by()`](https://r-vellum.github.io/vellumplot/reference/filter_by.html)
  does.

- In raster mode, the sharp zoomed redraw no longer paints marks over
  labels drawn after them.

- A raster widget says with a message when its flagged marks keep every
  mark in one image, so conditions, filters and legend hide/mute won’t
  show.

- Under `legend_click = "hide"` or `"mute"`, a double-click on a swatch
  isolates the series without hiding it first; a single click waits out
  the 300 ms double-click window
  ([\#34](https://github.com/r-vellum/vellumwidget/issues/34)).

- A widget sized from its scene takes the plot’s height when the page is
  narrower than the scene, instead of leaving a blank band under it.

- Wheel and pinch zoom, pan and the brush are off for animated widgets,
  so the page scrolls over them.

- Axis zoom reads a labeller that scales by a half step (`x 2.5`,
  `x 0.5`) from whole-number labels and re-ticks the axis in its units,
  instead of keeping the static ticks.

- `label_bytes()` axes keep their static ticks under zoom instead of
  re-ticking as `"101.2 B"`.

- `label_scientific()` axes re-tick in scientific notation (`"3.0e+04"`)
  instead of plain numbers.

- Datetime re-ticks finer than a day use one format: across several days
  every tick shows its day (`"Jan 16 12:00"`), within one day only
  times.

- Zoomed onto a single static break of a labeller the widget can’t
  reproduce, the axis keeps that break among unlabelled gridlines
  instead of a lone tick; a date axis switches to calendar re-ticks.

- Screen readers call a heatmap’s tiles “tile” (a
  [`mark_rect()`](https://r-vellum.github.io/vellumplot/reference/mark_rect.html)
  “rect”, a box plot’s box “box”) instead of “bar”.

- Screen readers name the layer when two layers draw the same kind of
  mark (“point 1, layer 3”), so their marks no longer share a name.

- Partial axis zoom finds a skipped panel by its rect in the payload, so
  a blank `panel.background` no longer lets a label-less axis of that
  panel hide with the zoomed one.

### Documentation

- [`?as_widget`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  says what a double-click slower than the 300 ms window does under
  `legend_click`.

- [`render_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md)
  documents what the display list covers in each `mode`, with
  re-measured `precision`, `max_marks` and `webgl` figures.

- [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  and `?vellumwidget-shiny` say that `input$<id>_click` and
  `input$<id>_hover` report a legend swatch’s own key.

## vellumwidget 0.20.1

- Under `legend_click = "hide"` or `"mute"`, double-clicking the
  isolated series’ swatch again restores every series, as documented.

- The hover highlight no longer paints past the plot when zoomed.

- Double-clicking a legend swatch, or brushing across labels, no longer
  selects the chart’s text in the browser.

## vellumwidget 0.20.0

- Raster mode draws zoomed-in points, rectangles, lines and polygons
  with WebGL2 when the display list has 50,000 marks or more, so pan,
  zoom and restyling stay live. `render_options(webgl =)` picks `"auto"`
  (default), `"always"` or `"never"`.

- Dashed strokes, gradients, grouped marks and run images stay on the 2D
  canvas, as does everything without WebGL2 or after a lost context.

## vellumwidget 0.19.1

- Axis-aware zoom draws each panel’s own gridlines, minor ones included,
  with the stroke the static panel used.

- At the unzoomed view the re-ticked axes show the static render’s
  breaks and labels, so a widget opens identical to the static plot.

## vellumwidget 0.19.0

- Requires vellumplot (\>= 0.20.0).

- With two legend aesthetics, legend membership ships as a dictionary of
  distinct value sets, which shrinks large raster payloads.

- Above `max_marks`, hollow marks are drawn as stroked dots in the
  fallback dots, not filled in their stroke colour.

## vellumwidget 0.18.0

- Requires vellum (\>= 0.14.0) and vellumplot (\>= 0.19.0).

### New features

- Animated widgets have playback controls: a play/pause button and a
  frame scrubber in a row below the plot, which adds 30 px to the
  default height. Under `prefers-reduced-motion` the animation starts
  paused.

- `render_options(autoplay =, loop =)` start an animation paused on its
  first frame or play it once.

- The fallback dots above `max_marks` are drawn with each mark’s own
  marker shape.

### Minor improvements and fixes

- Selecting a mark from the keyboard keeps its focus, so the arrow keys
  keep walking the marks.

- Under axis zoom, long re-ticked y labels drop decimals when the y
  title can’t move further out.

- A per-row alpha `if_false` (`alpha = condition(sel, 1, af)`) is
  applied, in SVG mode and every raster tier.

## vellumwidget 0.17.0

### New features

- A per-row `if_false` colour (`color = condition(sel, if_true, col)`)
  is applied in SVG mode and every raster tier.

### Minor improvements and fixes

- While a selection is active, its marks draw above the rest of their
  layer, in SVG mode, every raster tier and exports.

- The large-scene hover clone follows a zoom.

- A condition’s constant `if_false` is applied by its aesthetic: colours
  recolour, `alpha` sets opacity, and size or shape leave marks as
  drawn.

- A zoomed y axis moves its title out of the way of longer re-ticked
  labels.

- Above `max_marks`, the zoomed-in dots keep each mark’s colour instead
  of the colour of the pixel under its centre.

- Raster mode no longer ships line and polygon vertices twice, which
  shrinks line-heavy payloads.

- Brush and lasso test constant-size marks where they are drawn, and a
  large scene’s hover clone keeps its mark’s size under zoom.

- Raster selection rings follow an axis zoom and are clipped to their
  panel.

## vellumwidget 0.16.0

- Requires vellum (\>= 0.13.0).

### New features

- `render_options(max_zoom = 100)` caps the zoom per axis on every path
  (wheel, pinch, keys, box zoom,
  [`vw_zoom()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md),
  linked views); the root takes the class `vellumwidget-zoom-max` at the
  cap.

- `render_options(precision =)`: raster display-list coordinates ship as
  quantised integers by default; `precision = "f32"` keeps 32-bit
  floats.

- In raster mode, flagged text and glyphs keep their pixel size under
  axis zoom.

### Minor improvements and fixes

- `max_marks` defaults to `2000000` (was `500000`), and the bounding-box
  index above it ships bit-packed, about a quarter of the bytes.

- Raster payloads ship keys and numbered tooltips more compactly,
  including zero-padded and decimal numbers.

- Legend swatches keep their boxes in raster mode, so hit-testing finds
  them.

- Constant-size marks under axis zoom are hit and ringed where they are
  drawn.

- Two layers’ conditions on one selection keep apart: each takes its own
  `if_false`.

- Rotated text and rotated axis tick labels keep their rotation under
  axis zoom.

- A blend-mode layer in a plain group composites with its mode in raster
  mode.

- State on one flagged mark re-renders only that mark’s box, leaving the
  rest of its run untouched.

- Facets panned past their data stay empty in raster mode.

## vellumwidget 0.15.0

- Requires vellum (\>= 0.12.0).

- Raster payloads ship patterned tooltips as templates and repeated
  values bit-packed.

- Raster widget builds are faster: legend membership and condition and
  filter tags are built in their final form, and element meta is read as
  columns.

- Each key ships once in raster payloads.

## vellumwidget 0.14.1

- Raster mode: a blend mode no longer keeps the whole plot on the mark
  image; a blended run is drawn on its own layer with its
  `mix-blend-mode`.

- Raster mode: conditions, filters, dimming and legend hide/mute reach
  the marks drawn from images. Run SVGs over 4 MB are left out, with a
  message.

- Raster mode: a flagged run’s image is placed once per panel.

## vellumwidget 0.14.0

### New features

- Raster mode: one mark the display list can’t draw (masks, effects,
  hatches, patterns, keyed text) no longer keeps every mark on the PNG.

- Raster mode: gradients, path clips and translucent groups are drawn
  exactly in the zoomed tiers.

- Raster exports redraw the marks at export resolution with their
  current style when the display list covers every mark.

### Minor improvements and fixes

- SVG and PNG exports from SVG mode show condition dimming and selection
  outlines.

- Under axis zoom, unkeyed panel furniture (reference rules, annotation
  text, unkeyed points) keeps its size, as keyed marks do.

- The navigator’s mini-map draws gridlines, ticks and reference lines
  visibly, and shows furniture painted after the marks.

- Raster mode: under viewBox zoom (no axis zoom), a point keeps its size
  when zooming crosses from the canvas tier to the SVG detail tier, so
  dense raw-scene scatters show bigger dots at mid zoom.

- Keyed marks that paint nothing no longer make the display list
  inexact.

- The detail tier builds marks only partly in view, so they no longer
  vanish on deep zoom.

- Zooming a raster plot whose display list has one paint with no fill no
  longer throws.

- PNG exports at `export_options(scale)` above 1 keep non-scaling
  strokes at their on-screen weight.

## vellumwidget 0.13.1

- Raster widgets ship vellumplot’s default keys (`"p1-1:l2:7"`) as
  compactly as plain row numbers.

## vellumwidget 0.13.0

### New features

- Raster mode keeps real SVG axes, gridlines and legends, so axis zoom,
  the navigator and linked zoom work on big plots.

- Zoomed-in big plots are drawn exactly from vellum’s display list, from
  a smaller payload; `render_options(max_marks =)` sets the limit.

- Zoomed in far enough, a raster plot’s marks become interactive SVG
  nodes; `render_options(detail_marks =)` sets the threshold (default
  3,000).

- [`condition()`](https://r-vellum.github.io/vellumplot/reference/condition.html),
  [`filter_by()`](https://r-vellum.github.io/vellumplot/reference/filter_by.html)
  and selection dimming show at every zoom in raster mode.

### Minor improvements and fixes

- Building a big widget is faster: element meta columns are read
  column-wise.

- Raster widgets ship less than half the data, in a compact column
  encoding.

- In raster mode, a reference line or annotation added after the points
  is drawn over them again.

- A
  [`condition()`](https://r-vellum.github.io/vellumplot/reference/condition.html)’s
  `if_false` given as an R colour name (`"grey80"`) is sent to the
  browser as hex, so it styles the marks.

## vellumwidget 0.12.0

### New features

- [`vellumplot::bind_scale()`](https://r-vellum.github.io/vellumplot/reference/bind_scale.html)
  is enacted: brushing an overview zooms the bound panels to the brushed
  range, and `input$<id>_zoom` names them in `bound`. SVG mode with
  axis-aware zoom only.

- `vellumplot::select_interval(bind = "scales")` makes the view’s own
  pan/zoom the selection, for linked zoom.

- Compositions get axis-aware zoom, with each cell’s panels zooming and
  reporting individually.

### Minor improvements and fixes

- Selection rings contrast with the plot’s background, not the OS colour
  scheme.

- A brush no longer selects a line it only partly covers; the line stays
  an interval member for
  [`condition()`](https://r-vellum.github.io/vellumplot/reference/condition.html)
  and
  [`filter_by()`](https://r-vellum.github.io/vellumplot/reference/filter_by.html).

- Linked views in a composition zoom per cell.

- Zoomed axes show their gridlines and tick marks.

- Selection, hover and focus rings show in full on a point drawn as one
  element.

## vellumwidget 0.11.0

### Breaking changes

- [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)’s
  settings move into
  [`tooltip_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md),
  [`export_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md),
  [`navigator_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md)
  and
  [`render_options()`](https://r-vellum.github.io/vellumwidget/reference/widget-options.md).
  The old arguments still work but are deprecated, each warning once per
  session. Passing an option object together with its own old argument
  names is an error.

### New features

- `input$<id>_zoom` gains `panels`, each panel’s visible data range.

- Axis-aware zoom re-ticks secondary axes
  ([`sec_axis()`](https://r-vellum.github.io/vellumplot/reference/sec_axis.html),
  [`dup_axis()`](https://r-vellum.github.io/vellumplot/reference/sec_axis.html)).

- Datetime ticks follow daylight-saving changes in the axis’s time zone.

### Minor improvements and fixes

- [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  checks every argument up front and errors with the argument’s name. An
  unknown `tooltip_style` field is an error instead of being dropped.

- [`vellumwidget_proxy()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget_proxy.md)
  works with module ids containing `.` or `:`.

- Linked widgets follow a changed `group` and leave the bus when
  removed.

- Hover in open space finds the right mark when zoomed or faceted.

- Hover is cheaper while the pointer stays on one mark.

## vellumwidget 0.10.0

- Interval selections:
  [`vellumplot::select_interval()`](https://r-vellum.github.io/vellumplot/reference/select_interval.html)
  turns the brush into a data-range selection that
  [`condition()`](https://r-vellum.github.io/vellumplot/reference/condition.html)
  and
  [`filter_by()`](https://r-vellum.github.io/vellumplot/reference/filter_by.html)
  react to.

- `input$<id>_brush` gains `selection` and `interval` and goes to `NULL`
  when the brush clears. Without invertible scales (a raw scene, a
  composition, a custom transform), the brush selects what it covers on
  screen.

- Axis-aware zoom re-ticks log, date, datetime and discrete axes, and
  works on faceted plots.

- Under axis-aware zoom, wheel and pinch zooms stay anchored under the
  cursor once the view is zoomed.

## vellumwidget 0.9.1

- Hovering or clicking a polygon’s hole no longer hits the polygon.

- Hexagons and pie or donut sectors hover and click by their outline.

- Click-to-source shows each mark’s own rows, including marks from a
  layer with its own data; `input$<id>_source` gains `source`.

## vellumwidget 0.9.0

- Security fix: the click-to-source popover shows field names and values
  as literal text instead of parsing them as HTML.

- Click-to-source leaves out marks from a layer with its own data
  instead of showing the wrong rows.

- A polygon with a hole or several parts is hit-tested exactly, ring by
  ring.

- Data marks are no longer drawn offset from their coordinates under
  constant-size zoom.

## vellumwidget 0.8.0

- Requires vellum (\>= 0.6.6).

### New features

- [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  accepts animations from
  [`vellumplot::animate()`](https://r-vellum.github.io/vellumplot/reference/animate.html)
  and embeds them as animated SVG.

- Click-to-source: with
  [`vellumplot::inspect_source()`](https://r-vellum.github.io/vellumplot/reference/inspect_source.html),
  clicking a mark shows its source rows, fires a `vellum:source` event
  and sets `input$<id>_source`.

### Minor improvements and fixes

- Hit-testing measures to the mark’s shape, not its bounding box, so
  lines and graph edges are hoverable.

- The raster base image is rendered at 2x for HiDPI screens.

- Raster widgets no longer write temporary files.

- Click-to-source works for marks backed by a single row.

## vellumwidget 0.7.0

- Requires vellumplot (\>= 0.6.0.9000).

### Breaking changes

- Interaction is declared in the plot, not on
  [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md):
  `hover_color`, `selected_color`, `dim_opacity` and the interaction
  toggles are removed, and interaction is on by default.

### New features

- Conditional encodings:
  [`vellumplot::condition()`](https://r-vellum.github.io/vellumplot/reference/condition.html)
  styles selection members and non-members.

- Filters:
  [`vellumplot::filter_by()`](https://r-vellum.github.io/vellumplot/reference/filter_by.html)
  hides everything outside a selection, also across the cells of a
  composition.

### Minor improvements and fixes

- Hover no longer snaps to the wrong mark on a scaled plot.

## vellumwidget 0.6.0

### New features

- Axis-aware zoom (`axis_zoom`) scales only the data region and re-ticks
  the axes for single linear cartesian panels.

- `zoom_marks = "fixed"` keeps glyph marks at their pixel size under
  zoom.

- A continuous colorbar is a range filter, reported as
  `input$<id>_colorfilter`.

- [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  gains `tooltip_delay`, `tooltip_follow` and `tooltip_sticky`, and
  tooltips flip and clamp to stay inside the widget.

- `navigator = TRUE` adds an overview strip for x-range panning and
  zooming; `navigator_height` sets its height.

- Widgets sharing a `group` link pan and zoom.

- `input$<id>_brush` and `input$<id>_zoom` report data-space
  coordinates.

- Freehand lasso selection, turned off with `as_widget(lasso = FALSE)`;
  it reports through `input$<id>_brush` with a `lasso = TRUE` flag.

- `input$<id>_zoom` reports the current view.

- `legend_click = "hide"` or `"mute"` turns the legend into a visibility
  toggle, with double-click to isolate.

- `hover_mode = "x"` or `"y"` gives unified tooltips; `crosshair` draws
  a guide rule.

### Minor improvements and fixes

- Legend swatches no longer jump off-screen under axis-aware zoom.

- Cross-filtered and legend-hidden marks are no longer hit-testable.

- Hover and selection rings are no longer drawn offset from the mark.

## vellumwidget 0.5.0

### New features

- `as_widget(text =)` chooses native or outlined text in the SVG
  ([\#1](https://github.com/r-vellum/vellumwidget/issues/1)).

- Raster mode: `mode` and `raster_threshold` draw very large scenes as
  one image with client-side interaction. Adds a dependency on
  base64enc.

- Raster mode redraws points sharply on a canvas when zoomed in.

### Minor improvements and fixes

- Hover and brush use a spatial index, and hovering dims large plots
  more cheaply.

- The element table is serialised column-wise, which builds large
  payloads much faster.

- Error bars and boxplots hover, select and brush as units.

### Documentation

- New articles on linking with crosstalk and on very large scenes.

## vellumwidget 0.4.0

- [`vellumwidget_proxy()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget_proxy.md)
  drives a rendered widget from the Shiny server with
  [`vw_select()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md),
  [`vw_clear_selection()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md),
  [`vw_filter()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md),
  [`vw_clear_filter()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md),
  [`vw_zoom()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md)
  and
  [`vw_reset_zoom()`](https://r-vellum.github.io/vellumwidget/reference/vellumwidget-proxy-verbs.md).

## vellumwidget 0.3.0

- Shiny input read-back: `input$<id>_selected`, `_click`, `_hover` and
  `_brush`.

- Accessibility (`a11y = TRUE`, default): keyboard navigation,
  screen-reader labels, a live region and a hidden data table.

- Adopts vellum’s renamed `vl_*` primitives.

## vellumwidget 0.2.0

- Tooltips render safe HTML (`<b>`, `<i>`, `<br>`), and
  `as_widget(tooltip_style =)` themes the tooltip box.

- Pointer events drive mouse, touch and pen; pinch zooms, and the
  keyboard pans and zooms.

- `as_widget(export_filename =, export_scale =)` configure exports, and
  a toolbar button copies a PNG to the clipboard.

- Hover and selection highlighting are faster on large plots.

- New article: “Interactive widgets: a tour”.

## vellumwidget 0.1.0

### New features

- First release.
  [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  turns a vellumplot plot or a vellum scene into a client-side
  interactive htmlwidget.

- Hover tooltips and highlighting, with nearest-mark snapping.

- Click and brush selection, pan and zoom, and a toolbar with export and
  fullscreen.

- Legend swatches hover and select their series.

- Linked views with `as_widget(group =)` and crosstalk.

- `hover_color`, `selected_color` and `dim_opacity` style interaction,
  with per-element overrides from vellumplot.

- Each interaction can be turned off with an
  [`as_widget()`](https://r-vellum.github.io/vellumwidget/reference/as_widget.md)
  argument.
