#' Turn a vellum scene (or vellumplot plot) into an interactive widget
#'
#' `as_widget()` is the terminal verb of the interactivity pipeline: it compiles
#' its input to a `vellum` scene, emits the SVG (with per-element `data-key`s) and
#' the [`vellum::scene_model()`] element table, and bundles them with the `vellumwidget`
#' JavaScript runtime into a self-contained [htmlwidgets::createWidget()] widget.
#' The result does hover tooltips, hover highlighting, and click selection
#' entirely client-side --- no Shiny, no server round-trip. Pan/zoom, brush, and
#' selection work with mouse, touch (drag to pan, two-finger pinch to zoom), and
#' keyboard input: the arrows pan and `+`/`-`/`0` zoom and reset, except that with
#' accessibility on (the default) the arrows move between marks while one is
#' focused --- see the `a11y` argument.
#'
#' Interactivity is driven by the keys/metadata a plot declares. In `vellumplot` these
#' come from the reserved `data_id` / `tooltip` / `hover_group` mark arguments; a
#' plot that declares none renders as a static (but still embeddable) SVG. A
#' hovered element with a `data_id` but no `tooltip` shows its key.
#'
#' Graph (`vgraph()`) plots that declare `vellumplot::select_neighbours()` are
#' enacted here: hovering a node spotlights its neighbourhood (the node, its
#' incident edges, and its adjacent nodes) and dims the rest, and hovering an edge
#' spotlights its two endpoints. The adjacency is reconstructed from the endpoint
#' identity each edge carries --- no extra configuration.
#'
#' The scene metadata `vellumwidget` reads --- the [`vellum::scene_model()`] element
#' table and the SVG `data-key` / `data-vellum-*` attributes --- is specified in
#' vellum's "The scene contract" vignette
#' (`vignette("scene-contract", package = "vellum")`).
#'
#' @param x A `vellumplot` plot (a `PlotSpec` / `PlotComposition`) or a `vellum`
#'   scene --- anything [vellum::as_vellum_scene()] accepts. Also a keyframe
#'   animation from `vellumplot::animate()`, embedded as a self-contained animated
#'   SVG (no per-element interaction, and no zoom, pan or brush: the wheel
#'   scrolls the page over it). It autoplays and loops (set
#'   `render = render_options(autoplay = FALSE, loop = FALSE)` to change
#'   either), with playback controls in a row below the plot, where they never
#'   cover it: a play/pause button and a frame scrubber. Dragging the scrubber
#'   pauses on the chosen frame. When the reader's system asks for reduced
#'   motion (`prefers-reduced-motion`), the animation starts paused on its
#'   still frame; the button still plays it. Without JavaScript (the SVG on
#'   its own) it loops as before. An animation uses `width`, `height`, `alt`,
#'   `a11y`, `elementId` and `render`; it warns about any other argument set
#'   away from its default.
#' @param width,height Widget size (any valid CSS size, or `NULL` to size from the
#'   scene). Passed to [htmlwidgets::createWidget()]. The plot scales down to
#'   fit a narrower page; with `height = NULL` the widget's height then follows
#'   the plot's, so no blank band is left under it.
#' @param toolbar Show the on-hover toolbar (default `TRUE`). Hover tooltip,
#'   highlight, click-select, brush, lasso, pan/zoom, and axis-aware zoom are
#'   **on by default** (interactive-by-default) and have no per-widget
#'   toggles; per-mark hover/select styling and selection-driven behaviour are
#'   declared in the plot spec instead (see `vellumplot::condition()` /
#'   `vellumplot::select_point()`).
#' @param navigator Show an overview **range navigator** below the plot (default
#'   `FALSE`): a full-width strip rendering the whole scene in miniature, with a
#'   draggable, resizable window marking the visible x-range. Drag the window to
#'   pan, drag a handle to zoom; it stays two-way in sync with the main view
#'   (wheel/keyboard/brush and linked-group changes all move it). Useful for long
#'   series. `TRUE` shows it with the defaults; pass [navigator_options()] to
#'   show it and set its height.
#' @param hover_mode How hover gathers marks into the tooltip. `"closest"`
#'   (default) shows the single nearest mark. `"x"` (or `"y"`) gives a *unified*
#'   hover: every mark sharing the hovered x (or y) position is highlighted and
#'   listed together in one box — the shared readout multi-series line and
#'   time-series charts expect. Unified mode always snaps along its axis, so the
#'   readout tracks the cursor regardless of `nearest`. The mark positions come
#'   from the element index, so no axis metadata is required; the box lists each
#'   mark's `tooltip` (one row per series) without a value-axis header.
#' @param crosshair Draw a guide rule at the hovered position (default `FALSE`):
#'   a vertical rule at the shared x when `hover_mode = "x"`, a horizontal rule
#'   when `"y"`, and a full cross through the mark when `"closest"`. Colour is the
#'   `--vellumwidget-crosshair-stroke` CSS variable (a muted grey by default).
#' @param legend_click What clicking a discrete-legend swatch does. `"select"`
#'   (default) selects the swatch's whole series (the established behaviour).
#'   `"hide"` makes the legend a visibility toggle — a single click hides/shows
#'   the series, a double-click isolates it (hides every other series; double-click
#'   again to restore all) — the reflexive legend interaction in plotly / ECharts /
#'   Highcharts. `"mute"` is the same but dims the series instead of removing it
#'   (its layout is kept). A single click toggles once the double-click window
#'   (300 ms) has passed, so a double-click never hides the series it isolates.
#'   A slower double-click (an operating system may allow up to about 500 ms)
#'   still isolates the series, but the first click's toggle runs first, so
#'   the series disappears for a moment before it is isolated.
#'   Hovering a swatch still highlights its series under every
#'   policy. Applies only where the plot draws an interactive legend (a discrete
#'   `color` / `shape` scale in `vellumplot`). In Shiny, `input$<id>_click` and
#'   `input$<id>_hover` report the swatch's own key (`"legend:color:s"`), as
#'   they report whatever element is under the pointer; `input$<id>_selected`,
#'   crosstalk and linked widgets get only the series' data keys.
#' @param a11y Accessibility (default `TRUE`). Makes the widget a keyboard- and
#'   screen-reader-navigable chart: the SVG is labelled as an interactive chart
#'   (`role="graphics-document"`), each mark is a focusable `graphics-symbol` with
#'   a roving tabindex (arrow keys move between marks, Enter/Space select, Escape
#'   exits), a polite `aria-live` region announces the focused/selected mark, and
#'   a visually-hidden data table lists every mark for assistive tech. `FALSE`
#'   restores the previous behaviour (no chart semantics, marks not focusable).
#' @param alt Accessible label (alt text) for the chart as a whole. Defaults to
#'   the scene's own title/description — which `vellumplot` sets automatically from the
#'   plot title and [vellumplot::plot_alt()] — so an explicit value is only needed for
#'   a raw `vellum` scene or to override.
#' @param tooltip Tooltip behaviour and style, from [tooltip_options()]: the
#'   show delay, whether the box follows the cursor, whether it is sticky, and the
#'   box style. `NULL` is the same as `tooltip_options()`.
#' @param export The toolbar's SVG/PNG download settings, from
#'   [export_options()]: the filename and PNG scale. `NULL` is the same as
#'   `export_options()`.
#' @param select_mode `"multiple"` (default; click toggles each element) or
#'   `"single"` (click replaces the selection).
#' @param group Optional linking group name. Widgets sharing a `group` link
#'   client-side: selecting (or brushing) in one highlights the same data keys in
#'   the others, and panning/zooming one **pans/zooms the others** to the same
#'   relative view — no Shiny, no crosstalk. Selection projects by `hover_group`
#'   when the marks declare it (select one, select the whole series). Linked
#'   pan/zoom shares the view as a *fraction* of each widget's own extent, so it
#'   links correctly even across differently-sized plots (e.g. small multiples).
#' @param crosstalk Optional [crosstalk::SharedData] (or a crosstalk group name
#'   string) to link this widget with the crosstalk ecosystem (plotly, leaflet,
#'   DT, and crosstalk's `filter_*` inputs); a group name needs the crosstalk
#'   package installed. The widget's `data_id`s must match the
#'   SharedData's keys. A crosstalk filter hides the non-matching elements
#'   (display-tier cross-filter). A line, path or polygon series drawn from
#'   several rows stays while any of its rows is kept; a selection of any of
#'   its rows selects it, and selecting it (a click, or an interval brush over
#'   any part of it) sends all its rows to the linked views and to
#'   `input$<id>_selected`. This needs a vellumplot that lists each series'
#'   rows (`row_keys`), which it does up to 1000 runs of keys (`r1` to
#'   `r20000`, in any order, is one run); a series beyond that cap is matched
#'   by its first row only. A legend swatch's own key is never sent. In a
#'   composition (`hconcat()`, `vconcat()`, `wrap_plots()`) the widget sends
#'   and matches each mark's `data_id` as given, without the cell prefix its
#'   key carries (`"p1"`, not `"cell-1:p1"`), so a filter or selection reaches
#'   that row in every cell. A click selects only the mark in its own cell
#'   but sends `"p1"`, so linked views (and this widget, should the selection
#'   come back) select `"p1"` in every cell. A plot that is not a composition
#'   sends its marks' keys as they are. A widget on both a linking `group` and a
#'   crosstalk group hears a linked vellumwidget's selection once, and passes
#'   a selection that reaches it on one channel on to the other, so a widget
#'   on the `group` alone hears a crosstalk peer (a DT table, say) and a
#'   crosstalk peer hears a widget on the `group` alone. A selection made in a
#'   widget on the `group` alone thus also sets `SharedData$selection()` and
#'   selects in crosstalk peers such as DT, and clearing it clears theirs.
#'   Such widgets merge the selections of the groups they join: a linking
#'   `group` that holds widgets on crosstalk groups `"X"` and `"Y"` makes
#'   `"X"` and `"Y"` one selection (and two linking groups bridged by one
#'   crosstalk group likewise). Filters are not passed on. In raster mode without
#'   the display list (an older vellum, or more marks than
#'   `render_options(max_marks)`), the image can't hide marks, so a filter
#'   leaves them all visible and pickable, as `vellumplot::filter_by()` does.
#'   Requires the crosstalk package.
#' @param render How the marks are drawn, from [render_options()]: per-element
#'   SVG or a single raster image (`mode`), the element count at which `"auto"`
#'   switches to the image (`raster_threshold`), and how SVG text is written
#'   (`text`). `NULL` is the same as `render_options()`.
#' @param elementId Optional explicit widget DOM id.
#' @param ... Deprecated flat arguments, still accepted with a once-per-session
#'   warning: `tooltip_delay`, `tooltip_follow`, `tooltip_sticky` and
#'   `tooltip_style` (now `tooltip = tooltip_options()`), `export_filename` and
#'   `export_scale` (now `export = export_options()`), `navigator_height` (now
#'   `navigator = navigator_options()`), and `mode`, `raster_threshold` and
#'   `text` (now `render = render_options()`).
#' @return An htmlwidget of class `"vellumwidget"`.
#' @examples
#' \dontrun{
#' library(vellumplot)
#' df <- data.frame(wt = mtcars$wt, mpg = mtcars$mpg, model = rownames(mtcars))
#' vplot(df) |>
#'   mark_point(x = wt, y = mpg, tooltip = model, data_id = model) |>
#'   as_widget()
#'
#' # Grouped options
#' vplot(df) |>
#'   mark_point(x = wt, y = mpg, tooltip = model, data_id = model) |>
#'   as_widget(
#'     tooltip = tooltip_options(delay = 250, style = list(background = "#1d3557")),
#'     export = export_options(filename = "mtcars", scale = 2),
#'     render = render_options(mode = "svg")
#'   )
#' }
#' @seealso [tooltip_options()], [export_options()], [navigator_options()] and
#'   [render_options()] for the grouped settings.
#' @export
# NOTE (agents/maintainers): `as_widget()` already carries many behaviour flags.
# Before adding another interaction argument, consider whether the behaviour
# belongs in the vellumplot *spec* (declarative interactivity) rather than as one
# more imperative widget flag. See CLAUDE.md, "Interactivity: prefer the spec over
# new as_widget() flags". Related settings are grouped into option helpers
# (R/options.R); a new setting in one of those families belongs in its helper.
# A tripwire test (test-as-widget.R) guards this count.
as_widget <- function(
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
) {
  width <- .check_css_size(width, "width")
  height <- .check_css_size(height, "height")
  toolbar <- .check_bool(toolbar, "toolbar")
  hover_mode <- .check_choice(hover_mode, c("closest", "x", "y"), "hover_mode")
  crosshair <- .check_bool(crosshair, "crosshair")
  legend_click <- .check_choice(
    legend_click,
    c("select", "hide", "mute"),
    "legend_click"
  )
  a11y <- .check_bool(a11y, "a11y")
  alt <- .check_string(alt, "alt", allow_null = TRUE)
  group <- .check_string(group, "group", allow_null = TRUE, allow_empty = FALSE)
  select_mode <- .check_choice(
    select_mode,
    c("multiple", "single"),
    "select_mode"
  )
  elementId <- .check_string(elementId, "elementId", allow_null = TRUE)

  # Which option objects the caller passed explicitly (read before any of them
  # is reassigned, which would make missing() FALSE).
  supplied <- c(
    if (!missing(tooltip)) "tooltip",
    if (!missing(export)) "export",
    if (!missing(render)) "render",
    if (!is.logical(navigator)) "navigator"
  )

  # The grouped options. `navigator` is TRUE/FALSE or a navigator_options();
  # the others take their helper's object (NULL = the defaults).
  if (!is.logical(navigator)) {
    navigator <- .check_options(
      navigator,
      "navigator",
      "vellumwidget_navigator_options",
      "navigator_options"
    )
  }
  tooltip <- .check_options(
    tooltip,
    "tooltip",
    "vellumwidget_tooltip_options",
    "tooltip_options"
  )
  export <- .check_options(
    export,
    "export",
    "vellumwidget_export_options",
    "export_options"
  )
  render <- .check_options(
    render,
    "render",
    "vellumwidget_render_options",
    "render_options"
  )
  # The deprecated flat arguments (tooltip_delay, mode, ...) arrive in `...`
  # and are folded into the option objects. A logical `navigator` combines with
  # the old `navigator_height` (as it always did); an explicit option object
  # does not mix with its own deprecated flat arguments.
  dep <- .fold_deprecated(list(...), supplied)
  tooltip <- dep$tooltip %||% tooltip
  export <- dep$export %||% export
  render <- dep$render %||% render
  if (is.logical(navigator)) {
    navigator <- .check_bool(navigator, "navigator")
    navigator <- if (!navigator) {
      NULL
    } else {
      dep$navigator %||% navigator_options()
    }
  }

  # A keyframe animation (from vellumplot::animate()) becomes an embedded animated
  # SVG that plays on its own -- its marks move every frame, so there is no stable
  # per-element geometry to hover, and the interactive machinery is skipped.
  if (.is_animation(x)) {
    .warn_animation_ignores(list(
      toolbar = !isTRUE(toolbar),
      navigator = !is.null(navigator),
      hover_mode = hover_mode != "closest",
      crosshair = isTRUE(crosshair),
      legend_click = legend_click != "select",
      tooltip = !identical(tooltip, tooltip_options()),
      export = !identical(export, export_options()),
      group = !is.null(group),
      crosstalk = !is.null(crosstalk),
      select_mode = select_mode != "multiple"
    ))
    return(.animation_widget(x, width, height, elementId, alt, a11y, render))
  }
  scene <- vellum::as_vellum_scene(x)
  # Meta as columns: one vector per field, never a record per element.
  model <- vellum::scene_model(scene, meta = "columns")
  ct_group <- .crosstalk_group(crosstalk)

  # Above `raster_threshold` keyed elements a per-element SVG (one DOM node each)
  # is too heavy to build, ship, and hover; the raster path draws the scene once as
  # a single embedded image and drives all interaction from the element index
  # (bboxes + keys) client-side instead. `mode` forces either path.
  n_keyed <- if (is.null(model$elements) || !nrow(model$elements)) {
    0L
  } else {
    sum(!is.na(model$elements$key))
  }
  use_raster <- switch(
    render$mode,
    raster = TRUE,
    svg = FALSE,
    auto = n_keyed > render$raster_threshold
  )
  marks <- NULL
  dlist <- NULL
  mark_colors <- NULL
  # Raster mode ships the compact wire encoding, which wants single-valued
  # ragged columns (legend, cond, filt) flat.
  elements <- .vellumwidget_elements(model, flat_ragged = use_raster)
  above <- NULL
  flagged <- NULL
  if (use_raster && .split_render_supported()) {
    # Split render (vellum >= 0.9.0.9000): the furniture (axes, gridlines,
    # legend, text) stays real SVG, so axis zoom can re-tick it, and only the heavy
    # keyed mark layer is a PNG, which the runtime places inside each panel's pan
    # group. Restricting the mark layer to the data panels keeps the legend's
    # keyed swatches in the furniture as real nodes.
    panel_names <- .scene_panel_names(model)
    # Paint-order split: with a vellum that splits the furniture by
    # paint order, what was drawn after the marks (a reference line or an
    # annotation added after the points, the title) ships as its own SVG that
    # the runtime stacks above the marks; the rest stays below them.
    split <- .paint_order_supported()
    svg <- vellum::scene_svg(
      scene,
      text = render$text,
      layer = if (split) "unkeyed_below" else "unkeyed",
      panels = panel_names
    )
    if (split) {
      above <- .svg_drawn_or_null(vellum::scene_svg(
        scene,
        text = render$text,
        layer = "unkeyed_above",
        panels = panel_names
      ))
    }
    dims <- .svg_dims(svg)
    marks <- .raster_marks(scene, panel_names)
    # The list's records index the element table's keys, so the
    # payload carries each key once.
    dlist <- .raster_display_list(
      scene,
      model,
      panel_names,
      render$max_marks,
      keys = elements$key,
      precision = render$precision
    )
    # Above `max_marks` (no list), the dots the runtime zooms into still take
    # each mark's own colour.
    mark_colors <- if (is.null(dlist)) {
      .fallback_mark_colors(
        scene,
        model,
        panel_names,
        render$max_marks,
        keys = elements$key
      )
    }
    # The mixed tier: the marks the display list flags, as one PNG per
    # run in paint order, so the runtime draws the rest exactly around them.
    flagged <- .raster_flagged(scene, panel_names, dlist, marks, render$text)
  } else if (use_raster) {
    # Raster mode bakes the marks (text included) into a single PNG, so the SVG
    # `text` control has nothing to act on. Flag it only when the caller asked
    # explicitly, so the drop is visible rather than silent.
    if (isTRUE(render$text_set)) {
      warning(
        "`text` is ignored in raster mode; text is rendered into the base image.",
        call. = FALSE
      )
    }
    r <- .raster_svg(scene)
    svg <- r$svg
    dims <- list(width = r$width, height = r$height)
  } else {
    svg <- vellum::scene_svg(scene, text = render$text)
    dims <- .svg_dims(svg)
  }

  interactions <- .vellumwidget_interactions(x)
  panels <- .vellumwidget_panels(model)

  payload <- list(
    svg = svg,
    # Raster mode is the big-N path, where the element index is most of the
    # payload: ship it in the compact wire encoding (`.encode_elements()`).
    elements = if (use_raster) {
      .encode_elements(.drop_listed_bboxes(elements, dlist))
    } else {
      elements
    },
    # Raster mode with a display list: the keys the list draws exactly take
    # their shapes from it at runtime, so their vertices don't ship twice.
    geometry = .drop_listed_geometry(
      .vellumwidget_geometry(scene),
      dlist,
      elements$key
    ),
    panels = panels,
    panelRects = .vellumwidget_panel_rects(model, panels),
    colorbar = .vellumwidget_colorbar(model),
    # The split render's mark layer (raster mode), or NULL.
    marks = marks,
    # The marks-only display list (raster mode), or NULL.
    displayList = dlist,
    # The furniture painted after the marks (raster mode), or NULL.
    above = above,
    # The flagged keyed marks, one PNG per run (raster mode), or NULL.
    flagged = flagged,
    interactions = interactions,
    options = list(
      raster = use_raster,
      # Raster detail tier threshold: SVG nodes below this many visible marks.
      detailMarks = render$detail_marks,
      # WebGL2 drawing of the raster mid tier.
      webgl = render$webgl %||% "auto",
      # The most a view zooms in, per axis.
      maxZoom = render$max_zoom %||% 100,
      # Sized from the scene (no explicit height): the root follows the svg's
      # height when the page is narrower than the scene.
      fitHeight = is.null(height),
      # Hover tooltip, highlight, click-select, brush, lasso, pan/zoom, and
      # axis-aware zoom are on by default (interactive-by-default): the runtime
      # supplies the defaults, so they need no per-widget flags. Per-mark
      # hover/select styling comes from the plot spec via `condition()`.
      navigator = !is.null(navigator),
      navigatorHeight = navigator$height,
      toolbar = toolbar,
      hoverMode = hover_mode,
      crosshair = crosshair,
      legendClick = legend_click,
      tooltipDelay = tooltip$delay,
      tooltipFollow = tooltip$follow,
      tooltipSticky = tooltip$sticky,
      a11y = a11y,
      alt = alt,
      selectMode = select_mode,
      group = group,
      crosstalk = ct_group,
      style = .tooltip_style(tooltip$style),
      export = list(
        filename = export$filename,
        scale = export$scale
      )
    )
  )

  # Above `max_marks`: each element's colour for the fallback dots.
  # Only when there is one, so every other payload is unchanged.
  if (!is.null(mark_colors)) {
    payload$markColors <- mark_colors
  }

  # Click-to-source (from vellumplot::inspect_source()): attach the per-grob
  # source-row payload only when the spec opted in, so an ordinary widget carries
  # no extra weight. Keyed by data-vellum-id, which the SVG already carries.
  if (!is.null(interactions) && !is.null(interactions$source)) {
    payload$provenance <- .vellumwidget_provenance(x, interactions$source)
  }

  # Load crosstalk's client library only when a SharedData/group is used, so a
  # plain widget carries no crosstalk dependency.
  deps <- if (!is.null(ct_group) && .has_crosstalk()) {
    crosstalk::crosstalkLibs()
  } else {
    NULL
  }

  htmlwidgets::createWidget(
    name = "vellumwidget",
    x = payload,
    width = width %||% dims$width,
    height = height %||% dims$height,
    package = "vellumwidget",
    dependencies = deps,
    elementId = elementId,
    sizingPolicy = htmlwidgets::sizingPolicy(
      defaultWidth = dims$width,
      defaultHeight = dims$height,
      browser.fill = FALSE,
      viewer.fill = FALSE,
      knitr.figure = FALSE,
      padding = 0
    )
  )
}

# Is `x` a vellumplot keyframe animation? Detected by its S7 class name so no
# hard dependency on vellumplot is needed (the class is not exported anyway).
.is_animation <- function(x) {
  inherits(x, "vellumplot::vellum_animation")
}

# Build a widget that embeds a self-contained animated SVG (from
# vellumplot::anim_save() to a `.svg`). The SVG carries its own CSS frame
# animation and prefers-reduced-motion fallback, so it plays natively once the
# runtime injects it (`holder.innerHTML = x.svg`) -- no interaction index, no
# raster canvas. Vector-only: an animated SVG is the resolution-independent path.
# `options$animated` tells the runtime to add its play/pause button and frame
# scrubber (srcts/features/anim.ts).
.animation_widget <- function(
  x,
  width,
  height,
  elementId,
  alt,
  a11y,
  render = render_options()
) {
  if (!requireNamespace("vellumplot", quietly = TRUE)) {
    stop(
      "Rendering an animation as a widget needs the 'vellumplot' package.",
      call. = FALSE
    )
  }
  f <- tempfile(fileext = ".svg")
  on.exit(unlink(f), add = TRUE)
  anim_save <- getExportedValue("vellumplot", "anim_save")
  anim_save(f, x)
  svg <- paste(readLines(f, warn = FALSE), collapse = "\n")
  dims <- .svg_dims(svg)

  payload <- list(
    svg = svg,
    elements = list(),
    panels = list(),
    colorbar = NULL,
    options = list(
      animated = TRUE,
      autoplay = !isFALSE(render$autoplay),
      loop = !isFALSE(render$loop),
      raster = FALSE,
      toolbar = FALSE,
      # No wheel/pinch zoom, pan or brush on a moving picture: there is
      # nothing to inspect and no toolbar to reset it.
      zoom = FALSE,
      brush = FALSE,
      lasso = FALSE,
      fitHeight = is.null(height),
      a11y = isTRUE(a11y),
      alt = if (is.null(alt)) NULL else as.character(alt)
    )
  )
  # The playback bar has a row of its own below the plot.
  bar_h <- .ANIM_BAR_PX

  htmlwidgets::createWidget(
    name = "vellumwidget",
    x = payload,
    width = width %||% dims$width,
    height = height %||% (dims$height + bar_h),
    package = "vellumwidget",
    elementId = elementId,
    sizingPolicy = htmlwidgets::sizingPolicy(
      defaultWidth = dims$width,
      defaultHeight = dims$height + bar_h,
      browser.fill = FALSE,
      viewer.fill = FALSE,
      knitr.figure = FALSE,
      padding = 0
    )
  )
}

# An animation plays as an embedded SVG with no interaction index, so the
# interaction and host options have nothing to act on. `changed` flags, per
# argument, whether the caller set it away from its default; one warning
# names every such argument.
.warn_animation_ignores <- function(changed, call = parent.frame()) {
  ignored <- names(changed)[vapply(changed, isTRUE, logical(1))]
  if (!length(ignored)) {
    return(invisible())
  }
  cli::cli_warn(
    c(
      "An animation ignores {.arg {ignored}}.",
      i = "It plays as an embedded SVG with no hover, selection, toolbar or linking."
    ),
    call = call
  )
  invisible()
}

# Height of the animation playback bar's row below the plot, in px: a 26px
# bar plus its 4px top margin (srcts/css.ts, `.vellumwidget-anim`).
.ANIM_BAR_PX <- 30

# Normalise a `tooltip_style` list (background/color/fontsize/max_width) into the
# JS `style` fields (tipBg/tipFg/tipFontSize/tipMaxWidth). Colours are CSS-
# normalised; sizes pass through as CSS length strings. NULL -> no entries.
.tooltip_style <- function(ts) {
  if (is.null(ts)) {
    return(list())
  }
  drop_null(list(
    tipBg = .css_color(ts$background),
    tipFg = .css_color(ts$color),
    tipFontSize = if (is.null(ts$fontsize)) NULL else as.character(ts$fontsize),
    tipMaxWidth = if (is.null(ts$max_width)) {
      NULL
    } else {
      as.character(ts$max_width)
    }
  ))
}

# Validate a `tooltip_style` list: `NULL`, or a named list whose names are among
# background/color/fontsize/max_width and whose entries are single values.
# Colours are checked by `.css_color()` when the payload is built.
.tooltip_style_fields <- c("background", "color", "fontsize", "max_width")

.check_tooltip_style <- function(
  ts,
  arg = "tooltip_style",
  call = parent.frame()
) {
  if (is.null(ts)) {
    return(NULL)
  }
  nms <- names(ts)
  if (!is.list(ts) || (length(ts) && (is.null(nms) || !all(nzchar(nms))))) {
    cli::cli_abort(
      c(
        "{.arg {arg}} must be a named list, not {.obj_type_friendly {ts}}.",
        i = "Known fields are {.val {(.tooltip_style_fields)}}."
      ),
      call = call
    )
  }
  bad <- setdiff(nms, .tooltip_style_fields)
  if (length(bad)) {
    cli::cli_abort(
      c(
        "{.arg {arg}} has unknown field{?s} {.val {bad}}.",
        i = "Known fields are {.val {(.tooltip_style_fields)}}."
      ),
      call = call
    )
  }
  for (nm in nms) {
    v <- ts[[nm]]
    if (
      !is.null(v) &&
        (!(is.character(v) || is.numeric(v)) || length(v) != 1L || is.na(v))
    ) {
      cli::cli_abort(
        "{.code {arg}${nm}} must be a single string or number, not {.obj_type_friendly {v}}.",
        call = call
      )
    }
  }
  ts
}

# Drop NULL entries from a list (so unset style fields don't reach the payload).
drop_null <- function(x) x[!vapply(x, is.null, logical(1))]

# The declarative-interactivity block a vellumplot spec carries (selections,
# conditional encodings, filters, scale binds). Read straight off the plot object
# via vellumplot::interaction_model(); NULL for a raw vellum scene or a plot with
# no declared interaction (so the payload field is simply absent). An invalid
# declaration (an undeclared selection, one name declared two ways) is an
# error, not swallowed here: swallowing it would silently drop every
# interaction from the widget. `interaction_model()` itself returns NULL for
# an object that has no interaction model (a raw vellum scene).
.vellumwidget_interactions <- function(x) {
  if (!requireNamespace("vellumplot", quietly = TRUE)) {
    return(NULL)
  }
  im <- getExportedValue("vellumplot", "interaction_model")
  ix <- tryCatch(im(x), error = function(e) {
    cli::cli_abort(
      "The plot's interaction declarations are invalid.",
      parent = e,
      call = quote(as_widget())
    )
  })
  # A colour condition's `if_false` is an R colour ("grey80"), which the
  # runtime sets as a CSS fill/stroke: normalise it to hex, or the browser
  # drops it. A value R does not know (a CSS-only name) passes through. Other
  # aesthetics keep their value (an alpha, a size, a shape name), which the
  # runtime routes by `aes`.
  if (!is.null(ix) && length(ix$conditions)) {
    ix$conditions <- lapply(ix$conditions, function(c) {
      v <- c$if_false
      if (
        .is_colour_aes(c$aes) && is.character(v) && length(v) == 1L && !is.na(v)
      ) {
        c$if_false <- tryCatch(.css_color(v), error = function(e) v) %||% v
      }
      c
    })
  }
  ix
}

# A colour aesthetic, as the runtime's `isColorAes()` reads one: color,
# colour, fill, stroke, or a prefixed one (`edge_color`). No `aes` counts as
# colour, as before.
.is_colour_aes <- function(aes) {
  if (!is.character(aes) || length(aes) != 1L || is.na(aes) || !nzchar(aes)) {
    return(TRUE)
  }
  grepl("(^|_)(colou?r|fill|stroke)$", aes)
}

# Build the click-to-source payload for the JS runtime: source rows per grob id
# (`data-vellum-id`), plus the field names and -- when inspect_source(values=)
# asked -- the data rows themselves. Delegates to vellumplot::provenance_payload()
# so vellumwidget needs no drawing or data logic of its own. `src` is the
# interaction model's `source` block (`on`, `values`).
#
# Payload shape (backward compatible with the plot-data-only runtime):
#   byId     id -> 1-based rows into the element's source table
#   fields   plot-data field names        (top level, as before)
#   values   plot-data rows, if values=   (top level, as before)
#   sourceOf id -> source name, ONLY for elements not drawn from the plot data
#            (a layer's own `data =`, tagged "layer:<i>"); absent means "plot"
#   sources  source name -> list(fields, values), ONLY for those non-plot tables
#            (the plot table is the top-level fields/values, not repeated)
# An untagged element (older vellumplot, no `source`) is the plot data.
.vellumwidget_provenance <- function(x, src) {
  if (!requireNamespace("vellumplot", quietly = TRUE)) {
    return(NULL)
  }
  with_values <- isTRUE(src$values)
  provenance_payload <- getExportedValue("vellumplot", "provenance_payload")
  # Click-to-source is an inspection aid on top of the plot: when its payload
  # can't be built the plot still renders, without it, and says why.
  pl <- tryCatch(
    provenance_payload(x, values = with_values),
    error = function(e) {
      cli::cli_warn(
        "Can't build the click-to-source payload; the widget has none.",
        parent = e,
        call = quote(as_widget())
      )
      NULL
    }
  )
  if (is.null(pl) || !length(pl$elements)) {
    return(NULL)
  }
  by_id <- list()
  source_of <- list()
  used <- character()
  for (e in pl$elements) {
    s <- e$source %||% "plot"
    if (is.na(s)) {
      s <- "plot"
    }
    if (s != "plot") {
      # A layer table the payload does not describe cannot be shown correctly;
      # leave the element out rather than index the wrong table.
      if (is.null(pl$sources[[s]])) {
        next
      }
      source_of[[e$id]] <- s
      used <- union(used, s)
    }
    # I() so a single-row group serialises as a JSON array ([1]), not a scalar
    # (htmlwidgets auto-unboxes length-1 vectors, which would break rows.length
    # in the runtime).
    by_id[[e$id]] <- I(as.integer(e$rows))
  }
  out <- list(
    on = src$on %||% "click",
    byId = by_id,
    fields = I(as.character(unlist(pl$fields)))
  )
  if (with_values) {
    out$values <- pl$data
  }
  if (length(source_of)) {
    out$sourceOf <- source_of
    out$sources <- list()
    for (s in used) {
      tbl <- pl$sources[[s]]
      rec <- list(fields = I(as.character(unlist(tbl$fields))))
      if (with_values) {
        rec$values <- tbl$data
      }
      out$sources[[s]] <- rec
    }
  }
  out
}

# Whether the crosstalk package is installed (a seam for the tests).
.has_crosstalk <- function() {
  requireNamespace("crosstalk", quietly = TRUE)
}

# Resolve the crosstalk group name from `crosstalk`: a crosstalk::SharedData (use
# its group), a group-name string, or NULL (no crosstalk).
.crosstalk_group <- function(crosstalk, call = parent.frame()) {
  if (is.null(crosstalk)) {
    return(NULL)
  }
  if (inherits(crosstalk, "SharedData")) {
    return(crosstalk$groupName())
  }
  if (
    is.character(crosstalk) &&
      length(crosstalk) == 1L &&
      !is.na(crosstalk) &&
      nzchar(crosstalk)
  ) {
    # The group links only through crosstalk's client library, which the
    # widget can load only when the package is installed.
    if (!.has_crosstalk()) {
      cli::cli_abort(
        c(
          "{.arg crosstalk} needs the {.pkg crosstalk} package.",
          i = "Install it with {.code install.packages(\"crosstalk\")}, or link widgets with {.arg group} instead."
        ),
        call = call
      )
    }
    return(crosstalk)
  }
  cli::cli_abort(
    "{.arg crosstalk} must be a {.cls SharedData}, a group-name string, or {.code NULL}, not {.obj_type_friendly {crosstalk}}.",
    call = call
  )
}

# The keyed elements the JS runtime needs: for each drawn, keyed element, its
# tooltip / hover-group / styling and its device-px bounding box (in the SVG's
# viewBox coordinate space, so brush/nearest hit-testing needs no rescaling).
# Elements without a key (panel background, gridlines, legend glyphs) are dropped
# -- they are not interactive. Not deduplicated: `scene_model()` already yields one
# row per datum, and the brush needs every element's geometry.
#
# The result is a **columnar** structure -- a named list of equal-length vectors
# (`key`, `x0`, `y0`, `x1`, `y1`, and any present meta column), one entry per
# element, rather than a list of per-element records. This is a pure wire-format
# change: the JS runtime reconstructs the same per-element view on ingestion. It
# matters because htmlwidgets serialises the payload to JSON, and serialising N
# small objects is O(N) allocations of tiny lists on the R side and dominates for
# large N: measured on a 150k-point keyed scatter, the old per-record payload took
# ~24 s / 89 MB to build+serialise (htmlwidgets JSON), the columnar form
# ~0.4 s / 12 MB (~60x faster, ~7x smaller).
# Absent meta columns are omitted entirely; within a present column, elements
# lacking that field carry `NA` (serialised as `null`). `legend` is ragged (a mark
# may belong to several series) so it stays a list-column.
.vellumwidget_elements <- function(model, flat_ragged = FALSE) {
  el <- model$elements
  if (is.null(el) || !nrow(el)) {
    return(list())
  }
  keep <- !is.na(el$key)
  if (!any(keep)) {
    return(list())
  }
  # `scene_model(meta = "columns")`: `meta` is a data frame, one column per
  # field, `NA` (or a `NULL` list entry) where an element lacks the field.
  meta <- el$meta
  if (!is.data.frame(meta)) {
    cli::cli_abort(
      "Internal error: the scene model must carry {.code meta = \"columns\"}."
    )
  }
  all_keyed <- all(keep)
  meta <- if (all_keyed) as.list(meta) else lapply(meta, `[`, keep)
  el <- if (all_keyed) {
    el
  } else {
    el[keep, setdiff(names(el), "meta"), drop = FALSE]
  }
  # Exact field names (no partial matching: `legend` is not `legend_for`).
  field <- function(f) if (f %in% names(meta)) meta[[f]]
  meta_col <- function(f, transform = as.character) {
    .meta_chr(field(f), transform)
  }

  cols <- list(
    key = as.character(el$key),
    # The mark kind (point/circle/rect/segment/...), forwarded so the runtime can
    # keep glyph marks a constant pixel size under axis-aware zoom while positional
    # marks (bars, segments, lines) scale with the data. Already computed by
    # `scene_model()`; NULL only if the column is somehow absent.
    mark = if (!is.null(el$mark)) as.character(el$mark) else NULL,
    x0 = as.numeric(el$x0),
    y0 = as.numeric(el$y0),
    x1 = as.numeric(el$x1),
    y1 = as.numeric(el$y1),
    tooltip = meta_col("tooltip"),
    hover_group = meta_col("hover_group"),
    # Per-element grammar styling (Option 2), normalised to CSS colours.
    hover_color = meta_col("hover_color", .css_color),
    selected_color = meta_col("selected_color", .css_color),
    # A legend swatch's series it drives.
    legend_for = meta_col("legend_for"),
    # Graph edge endpoints: the two node keys this edge joins, so the runtime can
    # reconstruct node<->edge adjacency for neighbour highlighting. Absent for
    # non-edge elements / non-graph plots.
    source = meta_col("source"),
    target = meta_col("target"),
    # Legend membership: the series a mark belongs to. A mark may belong to
    # several (one per legend aesthetic), so this is ragged -- a list-column of
    # character vectors, `character(0)` for none.
    legend = .meta_ragged(field("legend"), flat_ragged),
    # Conditional-encoding tags ("<sel>:<aes>") this element participates in --
    # ragged like `legend`. The JS runtime styles non-members of an active
    # selection by these tags.
    cond = .meta_ragged(field("cond"), flat_ragged),
    # A per-row `if_false` per condition tag: a named list, tag -> one
    # CSS colour per element (`NA` where the element has none), or for an
    # alpha condition one opacity per element, which the runtime
    # applies to a non-member in place of the condition's constant `if_false`
    # / theme dim.
    cond_value = .meta_cond_value(field("cond_value")),
    # Filter selection tags (a view filtered by `filter_by()`) -- ragged like
    # `cond`. The runtime hides a tagged element when its `join` is not in the
    # filtering selection's members, scoped to this view.
    filt = .meta_ragged(field("filt"), flat_ragged),
    # Cross-view join id (a composition cell's original id; keys are per-cell
    # unique). Absent for a single plot.
    join = meta_col("join"),
    # Continuous colorbar filter value, kept numeric so the runtime can
    # range-test it.
    filter_value = .meta_num(field("filter_value")),
    # The row keys a multi-row mark (a line, path or polygon series) draws:
    # vellum keys it by its first row, so a crosstalk filter or
    # selection matches its other rows through these. Sparse, each element's
    # keys as integer runs (`.meta_row_keys()`).
    row_keys = .meta_row_keys(field("row_keys")),
    # ... and their cross-view joins (a composition or facet), which a
    # filter_by() in another view matches.
    row_joins = .meta_row_keys(field("row_joins"))
  )
  # Interval-selection data values (from a vellumplot `select_interval()`): the
  # element's value on each brushed position channel -- numeric `ix`/`iy` (with
  # `ixh`/`iyh` the upper end when the element is a series spanning a range), or
  # the category label `ixd`/`iyd` on a discrete axis. The runtime tests these
  # against the brushed data range.
  for (f in c("ix", "ixh", "iy", "iyh")) {
    cols[[f]] <- .meta_num(field(f))
  }
  cols$ixd <- meta_col("ixd")
  cols$iyd <- meta_col("iyd")

  # Drop the absent (NULL) meta columns; the always-present key/bbox columns stay.
  cols[!vapply(cols, is.null, logical(1))]
}

# Compact wire encoding of the columnar element table, used in raster mode where
# the index (not the PNG) is the bulk of the payload. It is a pure wire-format
# step: the runtime's `normalizeElements()` decodes it back to the same
# per-element records. Per column:
#
# - **sparse** `{at, v}`: a column set on under 10% of elements (e.g. `tooltip` /
#   `legend_for`, carried only by the legend swatches of a big scatter) ships just
#   the 0-based indices that carry a value and those values. Absent elsewhere.
# - **dictionary** `{levels, cb}`: a string column with few distinct values
#   (`mark`, a one-series `legend`, `hover_group`, repeated tooltips, ...) ships
#   each level once and per element its code + 1 (0 for `NA`) as a typed
#   column (`cb`, see `.uint_column()`; the runtime also reads `codes`, a
#   JSON array), or, when the codes come in few long runs, `{levels, rv,
#   rl}`: run codes (-1 for `NA`) and lengths.
# - **template** `{tpl, tc, tn}`: a string column of mostly distinct
#   values that share a few shapes once their integers are taken out ("pt 1",
#   "pt 2", ...), when that is clearly smaller; see `.encode_template()`.
# - the bbox columns are rounded outward to 1/100 px (a 0.01 px larger box is
#   invisible to brush / nearest hit-testing, and it halves their JSON).
#   When most of a big table has a box (no display list: above `max_marks`,
#   or an older vellum), the four ship as one integer `bbox` (see
#   `.encode_bbox()`), the same 1/100 px values in about a fifth of the bytes.
#
# A ragged list-column (`legend`, `cond`, `filt`) whose entries all hold at most
# one value is first flattened to a character column (`NA` for empty), which the
# runtime already reads as "one value" / "none"; one with several values somewhere
# can still go sparse, or a dictionary of value sets (`.encode_ragged_dict()`).
# (`as_widget()` builds such columns flat in raster mode,
# `.vellumwidget_elements(flat_ragged = TRUE)`, so this is for callers
# that hand over the list form.)
.encode_elements <- function(cols) {
  n <- length(cols$key)
  if (!n) {
    return(cols)
  }
  for (f in c("x0", "y0", "x1", "y1")) {
    v <- cols[[f]]
    if (is.null(v)) {
      next
    }
    cols[[f]] <- if (f %in% c("x0", "y0")) {
      floor(v * 100) / 100
    } else {
      ceiling(v * 100) / 100
    }
  }
  bbox <- .encode_bbox(cols)
  if (!is.null(bbox)) {
    cols[c("x0", "y0", "x1", "y1")] <- NULL
    cols$bbox <- bbox
  }
  keys <- cols$key
  kpos <- .key_int_pos(keys)
  cols$key <- .encode_keys(keys, kpos)
  # `row_keys` / `row_joins` are already compact (`.meta_row_keys()`).
  for (f in setdiff(names(cols), c("key", "bbox", "row_keys", "row_joins"))) {
    v <- cols[[f]]
    # `cond_value`: one CSS colour (or opacity) column per tag, each
    # encoded as a column of its own (a tag on few elements goes sparse).
    if (f == "cond_value") {
      cv <- lapply(v, function(x) {
        enc <- .encode_column(x, n, keys, kpos)
        if (is.null(enc)) {
          x
        } else if (identical(enc, "drop")) {
          NULL
        } else {
          enc
        }
      })
      cv <- cv[!vapply(cv, is.null, logical(1))]
      cols[[f]] <- if (length(cv)) cv
      next
    }
    # A single-valued ragged column built flat: its list form ships
    # when neither compact form applies, as for a list-column below.
    ragged <- isTRUE(attr(v, "ragged"))
    if (ragged) {
      attr(v, "ragged") <- NULL
    }
    if (is.list(v)) {
      flat <- if (all(lengths(v) <= 1L)) .meta_flatten(v, NA_character_)
      if (!is.null(flat)) {
        v <- as.character(flat)
      } else if (all(lengths(v) <= 1L)) {
        v <- vapply(
          v,
          function(e) if (length(e)) as.character(e) else NA_character_,
          character(1)
        )
      } else {
        # Ragged with several values somewhere: sparse when few elements
        # carry one, else a dictionary of the distinct value sets.
        set <- lengths(v) > 0L
        if (sum(set) < 0.1 * n) {
          cols[[f]] <- list(at = which(set) - 1L, v = v[set])
        } else {
          cols[[f]] <- .encode_ragged_dict(v, n) %||% v
        }
        next
      }
    }
    enc <- .encode_column(v, n, keys, kpos)
    if (identical(enc, "drop")) {
      cols[[f]] <- NULL
      next
    }
    if (!is.null(enc)) {
      cols[[f]] <- enc
      next
    }
    set <- !is.na(v)
    if (ragged) {
      out <- rep(list(character(0)), n)
      out[set] <- as.list(v[set])
      cols[[f]] <- out
    }
  }
  cols
}

# A ragged list-column with several values on some elements (`legend` with
# two legend aesthetics, `cond` with two conditions) as a dictionary whose
# levels are the distinct value *sets*: `{levels, cb}` or
# `{levels, rv, rl}` exactly as `.encode_column()` ships a string column, but
# each level a character vector (an element with none codes as 0, `null`).
# The runtime's dictionary decoder hands each element its level, the same
# array the list form carried, so nothing downstream changes. With
# `color = g, shape = g` on 600k points the list form was 13 MB of a 17 MB
# payload; the sets number a handful. NULL when the sets are too many (over a
# quarter of the elements) or a value holds the separator.
.encode_ragged_dict <- function(v, n) {
  sep <- "\x1f"
  flat <- unlist(v, use.names = FALSE)
  if (any(grepl(sep, flat, fixed = TRUE))) {
    return(NULL)
  }
  joined <- vapply(v, paste, character(1), collapse = sep)
  joined[lengths(v) == 0L] <- NA_character_
  if (length(unique(joined[!is.na(joined)])) > n / 4) {
    return(NULL)
  }
  enc <- .encode_column(joined, n, NULL, NULL)
  enc$levels <- strsplit(enc$levels, sep, fixed = TRUE)
  enc
}

# One atomic element column in its compact form (`.encode_elements()`): the
# sparse `{at, v}`, a dictionary or a template, `"drop"` when no element has
# a value, or NULL when the plain column is as good.
.encode_column <- function(v, n, keys, kpos) {
  set <- !is.na(v)
  if (!any(set)) {
    return("drop")
  }
  if (sum(set) < 0.1 * n) {
    return(list(at = which(set) - 1L, v = v[set]))
  }
  if (is.character(v)) {
    lv <- unique(v[set])
    if (length(lv) <= n / 4) {
      codes <- match(v, lv)
      codes[is.na(codes)] <- 0L
      # Long runs of one value (every mark a "point", a series drawn in
      # one go) ship as runs: `rv` codes (-1 for none) and `rl` lengths.
      r <- rle(codes - 1L)
      return(
        if (length(r$lengths) < n / 10) {
          list(levels = lv, rv = r$values, rl = r$lengths)
        } else {
          list(levels = lv, cb = .uint_column(codes, pack = TRUE))
        }
      )
    }
    return(
      .encode_template(v, set, keys, kpos) %||%
        .encode_template(v, set, keys, kpos, re = .TEMPLATE_RUN)
    )
  }
  NULL
}

# The bbox columns of a big element table as integers on the 1/100 px grid,
# or NULL when the plain columns are as good: fewer than
# `.BBOX_INT_MIN` boxes, or boxes on under half the elements (a display list
# covers the rest, and the few left ship sparse). `x0`/`y0` are the boxes'
# floored corners in 1/100 px less their minimum (`lo[1:2]`), `w`/`h` the
# ceiled far corner less the floored near one, less their minimum (`lo[3:4]`),
# each a typed column (`.uint_column(pack = TRUE)`: a scatter's near-constant
# sizes take a bit or two, its corners 16-17 bits). The runtime rebuilds
# `x0 = (lo[1] + x0[i]) / 100`, `x1 = (lo[1] + x0[i] + lo[3] + w[i]) / 100`,
# the very doubles the plain columns carry. `na`: 0-based rows with no box;
# `ex`: rows whose extent would widen `w`/`h` for all (`at`, 0-based) with
# their plain boxes.
.BBOX_INT_MIN <- 1000L

.encode_bbox <- function(cols) {
  n <- length(cols$key)
  bb <- cols[c("x0", "y0", "x1", "y1")]
  if (n < .BBOX_INT_MIN || any(vapply(bb, is.null, logical(1)))) {
    return(NULL)
  }
  set <- !(is.na(bb$x0) | is.na(bb$y0) | is.na(bb$x1) | is.na(bb$y1))
  if (sum(set) < max(.BBOX_INT_MIN, n / 2)) {
    return(NULL)
  }
  # (Already rounded to the grid by .encode_elements(); round() undoes the
  # multiplication's last-bit error.)
  x0 <- round(bb$x0[set] * 100)
  y0 <- round(bb$y0[set] * 100)
  w <- round(bb$x1[set] * 100) - x0
  h <- round(bb$y1[set] * 100) - y0
  lo <- c(min(x0), min(y0), min(w), min(h))
  span <- c(max(x0), max(y0), max(w), max(h)) - lo
  # Integers past 2^31 (a box ~21 million px out) would not survive the
  # typed column; keep the plain form there.
  if (!all(is.finite(span)) || any(span >= 2^31) || any(abs(lo) >= 2^52)) {
    return(NULL)
  }
  # A few odd extents (a legend swatch among a million dots) would widen every
  # row's `w`/`h`: rows past the cheapest width ship plain in `ex` instead.
  dw <- w - lo[3]
  dh <- h - lo[4]
  k_max <- ceiling(log2(max(dw, dh) + 1))
  cost <- vapply(
    0:k_max,
    function(k) {
      2 * length(dw) * k + 320 * sum(dw >= 2^k | dh >= 2^k)
    },
    numeric(1)
  )
  k <- (0:k_max)[which.min(cost)]
  odd <- dw >= 2^k | dh >= 2^k
  dw[odd] <- 0
  dh[odd] <- 0
  int_col <- function(v) {
    out <- integer(n)
    out[set] <- as.integer(v)
    .uint_column(out, pack = TRUE)
  }
  out <- list(
    n = n,
    lo = lo,
    x0 = int_col(x0 - lo[1]),
    y0 = int_col(y0 - lo[2]),
    w = int_col(dw),
    h = int_col(dh)
  )
  if (!all(set)) {
    out$na <- I(which(!set) - 1L)
  }
  if (any(odd)) {
    rows <- which(set)[odd]
    out$ex <- list(
      at = I(rows - 1L),
      x0 = I(bb$x0[rows]),
      y0 = I(bb$y0[rows]),
      x1 = I(bb$x1[rows]),
      y1 = I(bb$y1[rows])
    )
  }
  out
}

# A column of non-negative integers as the runtime's typed column
# (`dlColumn()`, the display list's encoding): `list(type, n, data)` with
# base64 little-endian u8 / u16 / u32 values, or `rle = list(values, lengths)`
# when the values come in few runs. With `pack = TRUE`, values that need a
# bit width other than 8, 16 or 32 are bit-packed instead (`bits`):
# each value in `bits` bits, least significant first, from the low bit of the
# first byte on.
.uint_column <- function(x, pack = FALSE) {
  x <- as.integer(x)
  n <- length(x)
  top <- max(x, 0L)
  type <- if (top <= 255L) {
    "u8"
  } else if (top <= 65535L) {
    "u16"
  } else {
    "u32"
  }
  # (Count the runs before building them: most columns have many.)
  if (!n || (n > 1L && (sum(x[-1L] != x[-n], na.rm = TRUE) + 1L) * 8L <= n)) {
    r <- rle(x)
    return(list(
      type = type,
      n = n,
      rle = list(values = r$values, lengths = r$lengths)
    ))
  }
  bits <- max(1L, as.integer(ceiling(log2(top + 1))))
  if (pack && !bits %in% c(8L, 16L, 32L)) {
    # One row per bit plane, so each value's bits are consecutive, LSB first.
    b <- do.call(
      rbind,
      lapply(seq_len(bits), function(j) {
        as.raw(bitwAnd(bitwShiftR(x, j - 1L), 1L))
      })
    )
    b <- as.vector(b)
    bytes <- packBits(c(b, raw((-length(b)) %% 8L)), "raw")
    return(list(
      type = type,
      n = n,
      bits = bits,
      data = base64enc::base64encode(bytes)
    ))
  }
  size <- switch(type, u8 = 1L, u16 = 2L, u32 = 4L)
  bytes <- if (size == 1L) {
    as.raw(x)
  } else {
    writeBin(x, raw(), size = size, endian = "little")
  }
  list(type = type, n = n, data = base64enc::base64encode(bytes))
}

# The integers a string template takes out: maximal runs of digits written as
# a canonical integer of at most 9 digits (no leading zero), so they round-trip
# exactly through a JSON number. Other digit runs stay in the template.
.TEMPLATE_INT <- "(?<![0-9])(0|[1-9][0-9]{0,8})(?![0-9])"

# The second try, when templating by `.TEMPLATE_INT` fails: every
# maximal run of at most 9 digits, so "00042" and the "05" of "0.05" become
# numbers too. A run with leading zeros ships its width, and the runtime pads
# it back; longer runs stay in the template. A decimal or scientific number
# is then several runs around its literal "." / "e-" / "-". (Tried second
# because where canonical integers already template a column, the widths
# would only add bytes.)
.TEMPLATE_RUN <- "(?<![0-9])[0-9]{1,9}(?![0-9])"

# The template form of a string column, or NULL when it would not be
# clearly smaller than the plain strings. Each set value (`set`) becomes a
# template -- the string with its integers (`re`) taken out -- and
# those integers. The column ships the distinct templates once, as their
# literal parts (`tpl`), each element's template (`tc`, index + 1, 0 = none,
# a typed column) and one number stream per slot position (`tn`): in element
# order, the integers of the elements whose template has that slot, as
# differences (`d`, or binary `db`/`dx`/`dv` as for the keys, see
# `.encode_deltas()`) or values (`v`, or a typed column `vb`), whichever is
# shortest, or `"key"` when each is the element key's trailing integer (the
# "pt N" tooltip of a plot keyed by N; `list(key = 1, w)` when it is
# zero-padded). A stream whose digit runs are not all canonical (a leading
# zero) carries their widths: `w`, one width for all, or a typed column of one
# width per value. The runtime pastes the parts and the
# zero-padded numbers back together, so the strings come back byte for byte.
.encode_template <- function(
  v,
  set,
  keys,
  kpos = .key_int_pos(keys),
  re = .TEMPLATE_INT
) {
  s <- v[set]
  if (!length(s) || any(grepl("\001", s, fixed = TRUE))) {
    return(NULL)
  }
  # (A string the regex engine refuses, e.g. invalid UTF-8, ships plain.)
  untemplate <- function(x) {
    tryCatch(gsub(re, "\001", x, perl = TRUE), error = function(e) NULL)
  }
  # Free text (names, sentences) has nearly as many shapes as values: tell
  # from a sample before templating every string.
  if (length(s) > 4000L) {
    smp <- untemplate(s[unique(round(seq(1, length(s), length.out = 2000L)))])
    if (is.null(smp) || length(unique(smp)) > length(smp) / 4) {
      return(NULL)
    }
    # One shape around the key itself (`tooltip = paste("pt", id)` keyed by
    # `id`): confirm it by pasting it back together, without templating each
    # string. The few that don't fit (a legend swatch's tooltip) ship as
    # templates without a slot, i.e. as themselves.
    shapes <- unique(smp)
    shape <- shapes[which.max(tabulate(match(smp, shapes)))]
    if (!is.null(keys)) {
      pq <- strsplit(paste0(shape, "\002"), "\001", fixed = TRUE)[[1L]]
      if (length(pq) == 2L) {
        pq[2L] <- sub("\002$", "", pq[2L])
        idx <- which(set)
        fit <- kpos[idx] == 1L
        fit[fit] <- paste0(pq[1L], keys[idx[fit]], pq[2L]) == s[fit]
        rest <- s[!fit]
        if (length(rest) <= length(s) / 100) {
          lit <- unique(rest)
          tc <- integer(length(v))
          tc[idx[fit]] <- 1L
          tc[idx[!fit]] <- 1L + match(rest, lit)
          return(list(
            tpl = c(list(pq), as.list(lit)),
            tc = .uint_column(tc),
            tn = list("key")
          ))
        }
      }
    }
  }
  tpl <- untemplate(s)
  if (is.null(tpl)) {
    return(NULL)
  }
  ut <- unique(tpl)
  if (length(ut) > length(s) / 4) {
    return(NULL)
  }
  nslot <- nchar(ut, type = "bytes") -
    nchar(gsub("\001", "", ut, fixed = TRUE), type = "bytes")
  if (!any(nslot > 0L)) {
    return(NULL)
  }
  code <- match(tpl, ut)
  ns <- nslot[code]
  parts <- lapply(seq_along(ut), function(i) {
    p <- strsplit(ut[[i]], "\001", fixed = TRUE)[[1L]]
    c(p, rep("", nslot[[i]] + 1L - length(p)))
  })
  # The integers, slot by slot (`digits[[j]]`: the j-th integer of each
  # element with at least j). With one slot at most, each is what lies
  # between its template's two parts.
  digits <- if (max(nslot) == 1L) {
    one <- ns == 1L
    pre <- vapply(parts, function(p) nchar(p[[1L]]), 0L)
    post <- vapply(
      parts,
      function(p) if (length(p) > 1L) nchar(p[[2L]]) else 0L,
      0L
    )
    s1 <- s[one]
    c1 <- code[one]
    list(substr(s1, pre[c1] + 1L, nchar(s1) - post[c1]))
  } else {
    # Fence each number with the placeholder and split on it: the numbers
    # are every second piece (a string that starts with one starts with "").
    fenced <- gsub(paste0("(", re, ")"), "\001\\1\001", s, perl = TRUE)
    pieces <- strsplit(fenced, "\001", fixed = TRUE)
    pos <- sequence(lengths(pieces))
    all <- unlist(pieces, use.names = FALSE)
    even <- pos %% 2L == 0L
    unname(split(all[even], pos[even] %/% 2L))
  }
  tn <- lapply(seq_along(digits), function(j) {
    d <- digits[[j]]
    if (j == 1L && !is.null(keys)) {
      k <- keys[set][ns >= 1L]
      kp <- kpos[set][ns >= 1L]
      # Keys that are these integers (`data_id = N`), or end in them.
      if (identical(k, d) || (all(kp > 0L) && identical(substring(k, kp), d))) {
        return("key")
      }
      # The keys' integers zero-padded ("id 000042" keyed by 42).
      if (
        all(kp > 0L) &&
          identical(substring(k, kp), sub("^0+(?=[0-9])", "", d, perl = TRUE))
      ) {
        w <- nchar(d)
        return(list(
          key = 1L,
          w = if (all(w == w[1L])) w[1L] else .uint_column(w, pack = TRUE)
        ))
      }
    }
    x <- as.integer(d)
    # Differences or values, as JSON or binary: whichever is smallest.
    dd <- .encode_deltas(c(x[1L], diff(x)))
    if (!is.null(dd$delta)) {
      dd <- list(d = dd$delta)
    }
    forms <- list(dd, list(v = x), list(vb = .uint_column(x, pack = TRUE)))
    st <- forms[[which.min(vapply(forms, .json_bytes, 0))]]
    w <- nchar(d)
    if (any(w != nchar(x))) {
      st$w <- if (all(w == w[1L])) w[1L] else .uint_column(w, pack = TRUE)
    }
    st
  })
  tc <- integer(length(v))
  tc[set] <- code
  out <- list(tpl = parts, tc = .uint_column(tc), tn = tn)
  # Worth it only when clearly smaller than the plain strings (JSON bytes,
  # roughly: each string quoted and comma-separated).
  plain <- sum(nchar(s, type = "bytes")) + 3 * length(s) + 5 * sum(!set)
  size <- .json_bytes(out)
  if (size >= 0.8 * plain) NULL else out
}

# Roughly the JSON bytes of `x` as htmlwidgets writes it (numbers as whole
# numbers, strings quoted, lists as arrays or objects).
.json_bytes <- function(x) {
  if (is.null(x)) {
    return(4)
  }
  if (is.list(x)) {
    return(
      sum(vapply(x, .json_bytes, 0)) + 4 * length(x) + sum(nchar(names(x))) + 2
    )
  }
  if (is.character(x)) {
    return(sum(nchar(x, type = "bytes")) + 3 * length(x) + 2)
  }
  sum(floor(log10(pmax(abs(x), 1))) + 1 + (x < 0)) + length(x) + 2
}

# Where each key's trailing integer starts (`regexpr()`, -1 for none): the
# runtime reads the same integer (`KEY_INT` in srcts/elements.ts).
.key_int_pos <- function(key) {
  regexpr("(0|[1-9][0-9]{0,14})$", key)
}

# The key column, compactly when most keys end in an integer (row-numbered
# keys, the usual big-scatter case): the integer suffixes as a first value
# plus successive differences (see `.encode_deltas()`: binary `db`/`dx`/`dv`,
# or the JSON `delta`), and the other keys (legend swatches, say) sparse at
# their 0-based positions (`at`, `v`). When the integers carry a text prefix
# -- vellumplot's default keys, "p1-1:l2:7" -- the prefixes ride
# along as runs in `pre` (`{levels, rv, rl}`, one entry per integer key), so
# a layer's keys cost one level plus its deltas. Otherwise (keys that are not
# mostly integers, or integers of more than 15 digits) the plain character
# vector.
.encode_keys <- function(key, pos = .key_int_pos(key)) {
  n <- length(key)
  int <- !is.na(key) & pos > 0L
  if (n < 2L || sum(int) < 0.9 * n) {
    return(key)
  }
  ki <- key[int]
  at_num <- pos[int]
  v <- as.numeric(substring(ki, at_num))
  out <- c(
    .encode_deltas(c(v[[1]], diff(v))),
    list(at = which(!int) - 1L, v = key[!int])
  )
  pre <- substr(ki, 1L, at_num - 1L)
  if (any(nzchar(pre))) {
    lv <- unique(pre)
    r <- rle(match(pre, lv) - 1L)
    if (length(r$lengths) >= length(pre) / 10) {
      return(key)
    }
    out$pre <- list(levels = lv, rv = r$values, rl = r$lengths)
  }
  out
}

# The key column's integer differences (`d`, whole numbers of up to 15
# digits), as the smaller of two forms. Binary: `db`, a bit-packed
# typed column (`.uint_column()`) of every difference that fits in `b` bits,
# 0 for the rest, which follow as `dx` (their 0-based positions) and `dv`
# (their values: negative jumps, where the keys restart, and big gaps). `b`
# is the width that makes the whole smallest; a plot drawn grouped by colour
# has mostly small positive steps, so a few bits each. Or the plain JSON
# array `delta`, when that is smaller (a short column).
.encode_deltas <- function(d) {
  m <- length(d)
  plain <- list(delta = d)
  if (m < 16L) {
    return(plain)
  }
  # Characters of each whole number as JSON (digits, sign).
  digits <- function(x) floor(log10(pmax(abs(x), 1))) + 1 + (x < 0)
  nd <- digits(d)
  json <- sum(nd) + m
  # The bits each difference needs (25: does not fit, negative or wide).
  need <- findInterval(d, 2^(1:24)) + 1L
  need[d < 0] <- 25L
  # JSON bytes of each difference as an exception: position (at most), value,
  # commas.
  cost <- nd + digits(m) + 2
  by_need <- numeric(25)
  agg <- rowsum(cost, need)
  by_need[as.integer(rownames(agg))] <- agg[, 1]
  size <- vapply(
    1:24,
    function(b) ceiling(m * b / 8) * 4 / 3 + sum(by_need[(b + 1L):25]),
    0
  )
  b <- which.min(size)
  if (size[[b]] >= json) {
    return(plain)
  }
  exc <- need > b
  dz <- d
  dz[exc] <- 0
  list(db = .uint_column(dz, pack = TRUE), dx = which(exc) - 1L, dv = d[exc])
}

# Per-element meta fields, read from `scene_model(meta = "columns")`.
# Each takes one meta column -- a plain vector (`NA` where absent) or a list
# (`NULL` where absent) -- or NULL when no element has the field. vellumplot
# writes the meta as columns and vellum hands them on, so a big plot never
# builds a per-element list.

# Whether a list-column holds only plain (non-factor) atomic values of length
# 0 or 1, so it can be unlisted in one call.
.meta_scalar_list <- function(v) {
  all(lengths(v) <= 1L) &&
    all(vapply(v, is.atomic, logical(1)) | vapply(v, is.null, logical(1))) &&
    !any(vapply(v, is.object, logical(1)))
}

# A list-column as a plain vector of its first values (`NA` where empty), or
# NULL when it holds anything else.
.meta_flatten <- function(v, na) {
  if (!.meta_scalar_list(v)) {
    return(NULL)
  }
  out <- rep(na, length(v))
  set <- lengths(v) == 1L
  out[set] <- unlist(v[set], use.names = FALSE)
  out
}

# One character meta field (`NA` where absent), or NULL when no element carries
# it. `transform` maps present values (e.g. a colour name -> CSS hex) and must
# be vectorised.
.meta_chr <- function(v, transform = as.character) {
  if (is.null(v)) {
    return(NULL)
  }
  if (is.list(v)) {
    flat <- .meta_flatten(v, NA_character_)
    if (is.null(flat)) {
      set <- lengths(v) > 0L
      out <- rep(NA_character_, length(v))
      out[set] <- vapply(
        v[set],
        function(x) as.character(transform(x))[[1L]],
        character(1)
      )
      return(if (any(set)) out else NULL)
    }
    v <- flat
  }
  set <- !is.na(v)
  if (!any(set)) {
    return(NULL)
  }
  out <- rep(NA_character_, length(v))
  out[set] <- as.character(transform(as.character(v[set])))
  out
}

# The `row_keys` meta field: for each multi-row mark, the keys of the
# rows it draws. Few elements carry it (one per line series) but each can hold
# many keys, so it ships sparse, `{at, v}` (0-based element indices and their
# entries), and each entry compacts its keys into runs (`.compact_row_keys()`).
# NULL when no element carries it.
.meta_row_keys <- function(v) {
  if (is.null(v) || !is.list(v)) {
    return(NULL)
  }
  set <- which(lengths(v) > 0L)
  if (!length(set)) {
    return(NULL)
  }
  list(
    at = set - 1L,
    v = lapply(v[set], function(k) .compact_row_keys(as.character(k)))
  )
}

# One element's row keys as a list of tokens: a run of keys that share a text
# prefix and count up by one from an integer suffix is `list(prefix, first,
# count)` ("r1".."r10" -> ["r", 1, 10]); any other key is itself, a string.
# The runtime expands each run to `paste0(prefix, first + 0:(count - 1))`, so
# a suffix is only taken when that gives back the key exactly (no leading
# zero, at most 9 digits). The keys are a set (the runtime never reads their
# order), so they are sorted by prefix and number first: shuffled ids pack
# as well as ordered ones.
.compact_row_keys <- function(k) {
  k <- unique(k[!is.na(k)])
  n <- length(k)
  if (!n) {
    return(list())
  }
  m <- regexpr("(0|[1-9][0-9]{0,8})$", k)
  num <- rep(NA_real_, n)
  pre <- rep(NA_character_, n)
  hit <- m > 0L
  num[hit] <- as.numeric(substring(k[hit], m[hit]))
  pre[hit] <- substring(k[hit], 1L, m[hit] - 1L)
  o <- order(!hit, pre, num, k, method = "radix")
  k <- k[o]
  num <- num[o]
  pre <- pre[o]
  hit <- hit[o]
  # a new run starts wherever a key does not continue the previous one
  cont <- c(
    FALSE,
    hit[-1L] &
      hit[-n] &
      pre[-1L] == pre[-n] &
      num[-1L] == num[-n] + 1
  )
  cont[is.na(cont)] <- FALSE
  start <- which(!cont)
  len <- diff(c(start, n + 1L))
  lapply(seq_along(start), function(r) {
    i <- start[[r]]
    # (a key without a suffix never continues a run, so its run is itself)
    if (len[[r]] < 2L) k[[i]] else list(pre[[i]], num[[i]], len[[r]])
  })
}

# One numeric meta field (`NA` where absent or empty), or NULL when no element
# carries it.
.meta_num <- function(v) {
  if (is.null(v)) {
    return(NULL)
  }
  if (is.list(v)) {
    flat <- .meta_flatten(v, NA)
    v <- if (is.null(flat)) {
      vapply(
        v,
        function(x) if (length(x)) as.numeric(x)[[1L]] else NA_real_,
        numeric(1)
      )
    } else {
      flat
    }
  }
  v <- as.numeric(v)
  if (all(is.na(v))) NULL else v
}

# The `cond_value` meta field (a list-column, each entry a named list
# tag -> that element's per-row `if_false`) as one column per tag, or
# NULL when no element has a value the runtime can apply. A colour tag's
# column holds CSS colours (`NA` where an element has none or its value is not
# a colour); an alpha tag's (its aesthetic read off the tag) holds the
# opacities in [0, 1] as strings, so a few distinct values take the compact
# dictionary/run encodings (`NA` elsewhere). Built from one `unlist()`, never a
# pass per element. A number on any other aesthetic (an `if_false` for `size`,
# say) is dropped, though `col2rgb()` would read it as a palette index.
.meta_cond_value <- function(v) {
  if (!is.list(v)) {
    return(NULL)
  }
  len <- lengths(v)
  if (!any(len > 0L)) {
    return(NULL)
  }
  vals <- unlist(v, use.names = TRUE)
  if (
    !is.atomic(vals) ||
      (!is.character(vals) && !is.factor(vals) && !is.numeric(vals))
  ) {
    return(NULL)
  }
  tags <- names(vals)
  num <- is.numeric(vals)
  vals <- as.character(vals)
  if (is.null(tags) || length(vals) != sum(len)) {
    return(NULL)
  }
  at <- rep.int(seq_along(v), len)
  alpha <- .cond_tag_is_alpha(tags)
  out <- list()
  # alpha tags: opacities (a number, or a numeric string after unlist() met a
  # colour column of another tag)
  if (any(alpha)) {
    a <- suppressWarnings(as.numeric(vals[alpha]))
    ok <- !is.na(a) & a >= 0 & a <= 1
    ta <- tags[alpha]
    aa <- at[alpha]
    for (t in unique(ta[ok])) {
      hit <- ta == t & ok
      col <- rep(NA_character_, length(v))
      col[aa[hit]] <- as.character(a[hit])
      out[[t]] <- col
    }
  }
  # colour tags: CSS colours (numbers are no colours here)
  if (!num && !all(alpha)) {
    vc <- vals[!alpha]
    tc <- tags[!alpha]
    ac <- at[!alpha]
    lv <- unique(vc[!is.na(vc)])
    hex <- vapply(
      lv,
      function(x) {
        if (grepl("^[-+0-9.eE]+$", x)) {
          return(NA_character_)
        }
        tryCatch(.css_color(x) %||% NA_character_, error = function(e) {
          NA_character_
        })
      },
      character(1),
      USE.NAMES = FALSE
    )
    css <- hex[match(vc, lv)]
    for (t in unique(tc[!is.na(css)])) {
      hit <- tc == t & !is.na(css)
      col <- rep(NA_character_, length(v))
      col[ac[hit]] <- css[hit]
      out[[t]] <- col
    }
  }
  if (length(out)) out else NULL
}

# Is a condition tag ("[<cell>:]<sel>:<aes>[@<layer>]") an alpha condition's?
# Its aesthetic is the part after the last ":" (less any "@<layer>").
.cond_tag_is_alpha <- function(tags) {
  aes <- sub("@[0-9]+$", "", sub("^.*:", "", tags))
  grepl("(^|_)(alpha|opacity)$", aes)
}

# A ragged meta field as a list-column of character vectors (`character(0)`
# for none), or NULL when no element carries it. With `flat = TRUE` (raster
# mode) a field whose every element holds at most one value comes as a
# character vector instead (`NA` for none): the form `.encode_elements()`
# would flatten the list-column to, built directly. It carries
# `attr(, "ragged")`, so `.encode_elements()` can still ship the list form
# when no compact form applies.
.meta_ragged <- function(v, flat = FALSE) {
  if (is.null(v)) {
    return(NULL)
  }
  if (is.list(v)) {
    if (!any(lengths(v) > 0L)) {
      return(NULL)
    }
    one <- all(lengths(v) <= 1L)
    scalar <- if (one) .meta_flatten(v, NA_character_)
    if (is.null(scalar)) {
      if (flat && one) {
        out <- vapply(
          v,
          function(x) if (length(x)) as.character(x) else NA_character_,
          character(1)
        )
        return(structure(out, ragged = TRUE))
      }
      return(lapply(v, function(x) {
        if (is.null(x)) character(0) else as.character(x)
      }))
    }
    v <- scalar
  }
  set <- !is.na(v)
  if (!any(set)) {
    return(NULL)
  }
  if (flat) {
    out <- rep(NA_character_, length(v))
    out[set] <- as.character(v[set])
    return(structure(out, ragged = TRUE))
  }
  out <- rep(list(character(0)), length(v))
  out[set] <- as.list(as.character(v[set]))
  out
}

# The interactive colorbar descriptor (continuous colour scales): the gradient
# bar's device-px rectangle plus its value domain/orientation, carried on the
# (unkeyed) bar element's `colorbar` meta by vellumplot. NULL when the scene has no
# continuous colorbar. The runtime overlays a value-range filter on this rect and
# hides marks whose `filter_value` falls outside the dragged range.
.vellumwidget_colorbar <- function(model) {
  el <- model$elements
  cb_col <- if (is.data.frame(el$meta)) el$meta[["colorbar"]]
  if (!is.list(cb_col)) {
    return(NULL)
  }
  for (i in which(lengths(cb_col) > 0L)) {
    cb <- cb_col[[i]]
    rect <- c(el$x0[i], el$y0[i], el$x1[i], el$y1[i])
    if (anyNA(rect) || !all(is.finite(rect))) {
      next
    }
    return(drop_null(list(
      x0 = as.numeric(el$x0[i]),
      y0 = as.numeric(el$y0[i]),
      x1 = as.numeric(el$x1[i]),
      y1 = as.numeric(el$y1[i]),
      lo = as.numeric(cb$lo),
      hi = as.numeric(cb$hi),
      orientation = as.character(cb$orientation),
      reverse = isTRUE(cb$reverse)
    )))
  }
  NULL
}

# The true geometry of every keyed element, for exact client-side hit-testing.
#
# `scene_model()` reports bounding boxes, which are right for a rectangular brush
# and misleading for anything diagonal or thin: a rising line's box is the whole
# rectangle its endpoints span, so a box-distance "what is nearest" matches it
# from anywhere in that rectangle. `vellum::element_geometry()` returns the shape
# the box was standing in for -- vertices in device px, y down, the same space as
# the boxes and the SVG -- once, at build time. The runtime keeps the R-tree over
# boxes to shortlist candidates and then ranks them by true distance.
#
# Deliberately NOT `vl_nearest()`: that asks the engine per query, and a browser
# cannot call R on pointermove. This ships the geometry once instead.
#
# Only the kinds whose shape is not their box are shipped. For a `rect`, `text`
# or `roundrect` the geometry IS the two corners of the bbox, so sending it would
# be duplicating a column the payload already has; for a `point` the bbox's
# centre and half-extent give the disc exactly, which is what the runtime
# reconstructs. That leaves the kinds where the box genuinely lies -- and it
# keeps the block near-free for the dense scatter, the case where payload size
# actually bites (150k keyed points would otherwise add ~2 MB of centres the
# bboxes already imply).
.GEOMETRY_KINDS <- c("segment", "line", "polygon", "path", "hexagon", "sector")

# Wire format, columnar for the same reason `.vellumwidget_elements()` is:
#   key  -- one per geometry element (NOT unique: a key can own several)
#   kind -- one per element, which is what says how to measure to it
#   n    -- vertex count per element; the x/y runs are laid end to end
#   x, y -- sum(n) coordinates, rounded to 0.01 px (far below a pixel, and it
#           roughly halves the JSON)
#   nr   -- rings per element,
#   rl   -- each ring's vertex count, laid end to end, and
#   eo   -- per element, 1 when it is filled under the even-odd rule, else 0
#
# `nr`/`rl` are the ring boundaries of a multi-ring `path` (a polygon with a
# hole, a multipart feature). Without them the concatenated vertices are lossy:
# the runtime has to treat the whole run as ONE closed ring, which invents a
# phantom edge from each ring's last vertex to the next ring's first, and closes
# the last ring back to the very first vertex. Exact for a single-ring path, an
# approximation otherwise.
#
# Both are OMITTED when every element is a single ring, which is the common case
# (a plain sf polygon, every non-path kind) -- so the usual payload does not grow
# at all, and an older runtime, or a payload from an older build, keeps working
# on the one-ring reading.
#
# `eo` is the fill rule the runtime decides containment with, so a point in a
# hole is not a hit (vellum's `pick_table` does the same). It is OMITTED unless
# some element is even-odd: absent means nonzero, the engine's default, and an
# engine older than the `rule` column (vellum < 0.7.2) ships none.
# NULL when the scene has no such elements, or when the vertex count exceeds
# `.GEOMETRY_MAX_VERTICES` -- above that the payload cost outweighs the picking
# accuracy and the runtime falls back to boxes, as it does for an older payload.
.GEOMETRY_MAX_VERTICES <- 500000L

.vellumwidget_geometry <- function(scene) {
  g <- vellum::element_geometry(scene)
  if (is.null(g) || !nrow(g)) {
    return(NULL)
  }
  g <- g[g$kind %in% .GEOMETRY_KINDS, , drop = FALSE]
  if (!nrow(g)) {
    return(NULL)
  }
  if (nrow(g) > .GEOMETRY_MAX_VERTICES) {
    message(
      "scene geometry is ",
      nrow(g),
      " vertices (limit ",
      .GEOMETRY_MAX_VERTICES,
      "); hit-testing falls back to bounding boxes for this widget."
    )
    return(NULL)
  }
  # `element_geometry()` is one row per vertex with `vertex` restarting at 1 for
  # each element, so the starts are exactly where it is 1. A key may own several
  # elements (the same datum drawn as a fill and a stroke; a series' line and its
  # end label) -- they stay separate here and the runtime takes the minimum.
  starts <- which(g$vertex == 1L)
  if (!length(starts)) {
    return(NULL)
  }
  n <- diff(c(starts, nrow(g) + 1L))
  # Ring runs: a new run wherever the element changes or the ring index does.
  # `ring` arrives from vellum (>= 0.7.0); tolerate its absence rather than
  # requiring it, so this stays readable against an older engine.
  ring <- if (is.null(g$ring)) rep(1L, nrow(g)) else as.integer(g$ring)
  el <- rep.int(seq_along(starts), n)
  m <- length(el)
  chg <- c(TRUE, el[-1L] != el[-m] | ring[-1L] != ring[-m])
  rl <- diff(c(which(chg), m + 1L))
  nr <- tabulate(el[chg], nbins = length(starts))
  multi <- any(nr > 1L)
  eo <- if (is.null(g$rule)) {
    logical(length(starts))
  } else {
    g$rule[starts] %in% "evenodd"
  }
  drop_null(list(
    key = as.character(g$key[starts]),
    kind = as.character(g$kind[starts]),
    n = as.integer(n),
    x = round(as.numeric(g$x), 2),
    y = round(as.numeric(g$y), 2),
    nr = if (multi) as.integer(nr),
    rl = if (multi) as.integer(rl),
    eo = if (any(eo)) as.integer(eo)
  ))
}

# Drop from the geometry block every element whose key the raster display list
# draws exactly (no flagged record) with at least one path record: the runtime
# derives those keys' shapes from the list's paths instead (`geometryFromList()`
# in picking.ts), so the vertices don't ship twice. For line-heavy
# plots the block was most of the payload (spirals 1.40 of 2.39 MB, a world
# map 1.41 of 2.15 MB). The list's paths are what is drawn: the same vertices
# to within its coordinate precision, with a ribbon's outline for a tapered
# line and the renderer's simplified outline for a dense density curve. The
# block keeps the rest and gains `dl = 1`, which tells the runtime to look in
# the list; an older runtime, which ignores it, falls back to boxes for the
# dropped keys.
.drop_listed_geometry <- function(geom, dl, keys) {
  if (is.null(geom) || is.null(dl) || !dl$n) {
    return(geom)
  }
  kt <- .dl_key_table(dl, keys)
  rk <- kt[.dl_col(dl$record$key) + 1L]
  paths <- unique(rk[.dl_col(dl$record$kind) == 2L])
  listed <- intersect(.dl_exact_keys(dl, keys), paths)
  drop <- geom$key %in% listed
  if (!any(drop)) {
    return(geom)
  }
  n <- geom$n
  keep_v <- rep.int(!drop, n)
  out <- list(
    key = geom$key[!drop],
    kind = geom$kind[!drop],
    n = n[!drop],
    x = geom$x[keep_v],
    y = geom$y[keep_v]
  )
  if (!is.null(geom$nr)) {
    nr <- geom$nr
    out$nr <- nr[!drop]
    # each element owns `max(nr, 1)` ring lengths in `rl`
    out$rl <- geom$rl[rep.int(!drop, pmax(nr, 1L))]
    if (all(out$nr <= 1L)) {
      out$nr <- out$rl <- NULL
    }
  }
  if (!is.null(geom$eo)) {
    out$eo <- geom$eo[!drop]
    if (!any(out$eo == 1L)) out$eo <- NULL
  }
  out$dl <- 1L
  out
}

# The per-panel geometry + scale descriptors the runtime needs to map device
# pixels back to data values (data-space brush + view reporting). Only cartesian
# data panels that carry a `scales` meta (from vellumplot) are emitted; a scene
# with none (raw vellum, or non-cartesian coords) yields NULL and the widget stays
# pixel-only. Each panel carries its resolved device-px rectangle and, per axis, a
# compact scale descriptor (type / transform / data + native domains / time unit)
# --- enough to invert px -> native -> data --- plus the static `breaks` (native
# positions) and their `labels`, which axis-aware zoom re-positions on discrete /
# binned axes and reads to match a date axis's label format. Both stay arrays
# (`I()`) so a one-break axis isn't unboxed to a scalar. `scene_model()$panels` is specified in
# vellum's "The scene contract" vignette.
.vellumwidget_panels <- function(model) {
  p <- model$panels
  if (is.null(p) || !nrow(p) || is.null(p$meta)) {
    return(NULL)
  }
  axis <- function(a) {
    if (is.null(a)) {
      return(NULL)
    }
    drop_null(list(
      type = as.character(a$type),
      transform = as.character(a$transform %||% "identity"),
      data_lo = as.numeric(a$data_lo),
      data_hi = as.numeric(a$data_hi),
      native_lo = as.numeric(a$native_lo),
      native_hi = as.numeric(a$native_hi),
      time_unit = if (is.null(a$time_unit)) NULL else as.character(a$time_unit),
      breaks = if (is.null(a$breaks)) NULL else I(as.numeric(a$breaks)),
      labels = if (is.null(a$labels)) NULL else I(as.character(a$labels)),
      # The aesthetic the axis shows (swapped under coord_flip) and a discrete
      # axis's levels in position order, for interval-selection membership. A
      # list keeps a one-level axis a JSON array.
      aes = if (is.null(a$aesthetic)) NULL else as.character(a$aesthetic),
      levels = if (is.null(a$levels)) NULL else as.list(as.character(a$levels)),
      # Which gridlines the static panel drew along this axis (vellumplot's
      # theme panel.grid.*), so the re-ticked grid matches.
      grid = if (is.null(a$grid)) {
        NULL
      } else {
        list(major = isTRUE(a$grid$major), minor = isTRUE(a$grid$minor))
      }
    ))
  }
  out <- list()
  for (i in seq_len(nrow(p))) {
    sc <- p$meta[[i]]$scales
    if (is.null(sc) || !isTRUE(sc$cartesian)) {
      next
    }
    # A finite device-px rectangle is required to invert pixels; skip a panel whose
    # viewport geometry wasn't resolved (px* NA) rather than ship a rect the runtime
    # would mis-handle as JSON nulls.
    rect <- c(p$px0[i], p$py0[i], p$px1[i], p$py1[i])
    if (
      anyNA(rect) ||
        !all(is.finite(rect)) ||
        p$px1[i] == p$px0[i] ||
        p$py1[i] == p$py0[i]
    ) {
      next
    }
    cell <- p$meta[[i]]$cell
    out[[length(out) + 1L]] <- drop_null(list(
      name = as.character(p$name[i]),
      # The composition cell the panel belongs to (vellumplot >= 0.14.1.9000),
      # which scopes a bind_scale() to its own cell. Absent for a lone plot.
      cell = if (is.null(cell)) NULL else as.character(cell),
      px0 = as.numeric(p$px0[i]),
      py0 = as.numeric(p$py0[i]),
      px1 = as.numeric(p$px1[i]),
      py1 = as.numeric(p$py1[i]),
      x = axis(sc$x),
      y = axis(sc$y)
    ))
  }
  if (!length(out)) NULL else out
}

# The panels of the scene model that `.vellumwidget_panels()` leaves out (a
# polar or scale-less panel, which axis-aware zoom skips), with their finite,
# non-empty device-px rects to 0.01 px, as columns. Axis-aware zoom finds a
# skipped panel by this rect, not by its drawn background, which a blank
# `panel.background` leaves out. The plot background and the strips are no
# panels an axis belongs to. NULL when there is none.
.vellumwidget_panel_rects <- function(model, described = NULL) {
  p <- model$panels
  if (is.null(p) || !nrow(p) || is.null(p$px0)) {
    return(NULL)
  }
  name <- as.character(p$name)
  px0 <- as.numeric(p$px0)
  py0 <- as.numeric(p$py0)
  px1 <- as.numeric(p$px1)
  py1 <- as.numeric(p$py1)
  known <- vapply(described, function(d) as.character(d$name), "")
  ok <- is.finite(px0) &
    is.finite(py0) &
    is.finite(px1) &
    is.finite(py1) &
    px1 > px0 &
    py1 > py0 &
    !name %in% known &
    !grepl("(^|-)(plot-background|strip-[0-9]+-[0-9]+)$", name)
  if (!any(ok)) {
    return(NULL)
  }
  list(
    name = I(name[ok]),
    px0 = I(round(px0[ok], 2)),
    py0 = I(round(py0[ok], 2)),
    px1 = I(round(px1[ok], 2)),
    py1 = I(round(py1[ok], 2))
  )
}

# Pixel width/height declared on the emitted <svg> (its intrinsic size), used to
# size the widget container. Falls back to NULL (let htmlwidgets decide).
.svg_dims <- function(svg) {
  head <- substr(svg, 1L, 400L)
  grab <- function(attr) {
    m <- regmatches(head, regexpr(sprintf('%s="[0-9.]+"', attr), head))
    if (!length(m)) {
      return(NULL)
    }
    as.numeric(sub(sprintf('%s="([0-9.]+)"', attr), "\\1", m))
  }
  list(width = grab("width"), height = grab("height"))
}

`%||%` <- function(a, b) if (is.null(a)) b else a

# Escape the XML metacharacters for embedding a scene title/description in the
# raster shell's <title>/<desc>. Kept tiny (no dependency); attribute-safe too.
.xml_escape <- function(s) {
  s <- gsub("&", "&amp;", s, fixed = TRUE)
  s <- gsub("<", "&lt;", s, fixed = TRUE)
  s <- gsub(">", "&gt;", s, fixed = TRUE)
  s
}

# Read a PNG's pixel dimensions from its IHDR chunk (bytes 17-24, big-endian),
# dependency-free — the ground truth for the raster shell's viewBox so the element
# bboxes (in the same device-px space) line up with the image. Takes the encoded
# bytes, since `scene_png()` hands them over without touching disk.
.png_dims <- function(bytes) {
  if (length(bytes) < 24L) {
    return(NULL)
  }
  be <- function(v) sum(as.integer(v) * 256^(3:0))
  list(width = be(bytes[17:20]), height = be(bytes[21:24]))
}

# Resolution multiplier for the raster base image. `scene_png(scale=)` multiplies
# dpi while holding physical size, so the image carries this many pixels per
# device pixel -- the retina idiom. A widget is *always* viewed at screen
# resolution, and often on a HiDPI screen, where a 1x base is visibly soft.
#
# Fixed rather than an argument: raster mode is chosen precisely when the SVG
# alternative would be enormous, so the extra bytes are noise against what they
# replace. Measured at 30k keyed points: 446 KB -> 877 KB, versus a 14.7 MB SVG.
# The dense case is *cheaper* at 2x, not dearer -- a saturated canvas compresses
# better (150k points: 51 KB -> 12 KB) -- so the worst case is the middle of the
# range, and it is bounded at roughly double.
.RASTER_SCALE <- 2

# The scene's size in device pixels -- the space the element bboxes, the panel
# rectangles and the SVG's own coordinates all live in.
#
# It cannot be read back off a scaled PNG: the engine rounds the scaled pixel
# dimensions, so halving a 2x image re-rounds and drifts by a pixel on any
# fractional size (a 5.333in page at 97 dpi is 517.3 px, ships as 517 at 1x and
# 1035 at 2x, and 1035/2 rounds to 518). A pixel of disagreement between the
# frame and the bbox space is small but it is a *systematic* offset, so it is
# worth asking rather than inferring. `vl_convert()` answers exactly, without
# rendering anything.
#
# `png` is the fallback for a scene `vl_convert()` cannot measure: at scale 1 it
# is exactly right, and above it, a pixel out is better than nothing.
.scene_dims <- function(scene, png) {
  ask <- function(axis) {
    tryCatch(
      as.numeric(vellum::vl_convert(1, to = "px", scene = scene, axis = axis)),
      error = function(e) NA_real_
    )
  }
  w <- ask("x")
  h <- ask("y")
  if (is.na(w) || is.na(h) || w <= 0 || h <= 0) {
    return(list(
      width = as.integer(round(png$width / .RASTER_SCALE)),
      height = as.integer(round(png$height / .RASTER_SCALE))
    ))
  }
  list(width = as.integer(round(w)), height = as.integer(round(h)))
}

# Render the scene to a PNG and wrap it as a self-contained `<svg><image></svg>`
# shell in the scene's device-px viewBox space, so the client can pan/zoom it via
# the viewBox and hit-test element bboxes against it without any rescaling. The
# scene's title/description (if any) ride along as `<title>`/`<desc>` so the chart
# keeps an accessible name. The image is a base64 data URI (self-contained widget).
.raster_svg <- function(scene) {
  png <- vellum::scene_png(scene, scale = .RASTER_SCALE)
  d <- .png_dims(png)
  if (is.null(d)) {
    stop("could not read the rendered raster dimensions", call. = FALSE)
  }
  # The PNG is `.RASTER_SCALE` times the scene's device pixels; the shell stays in
  # device pixels. That is the whole point: the element bboxes and the panel
  # rectangles are device px, so the viewBox has to be too, and the browser gets
  # more image pixels than CSS pixels to draw into. Dividing here rather than
  # asking the scene keeps the image and the frame from ever disagreeing.
  d <- .scene_dims(scene, d)
  title <- tryCatch(scene@title, error = function(e) NULL)
  desc <- tryCatch(scene@desc, error = function(e) NULL)
  head <- ""
  ids <- character(0)
  if (!is.null(title) && nzchar(title)) {
    head <- paste0(
      head,
      sprintf('<title id="vw-t">%s</title>', .xml_escape(title))
    )
    ids <- c(ids, "vw-t")
  }
  if (!is.null(desc) && nzchar(desc)) {
    head <- paste0(
      head,
      sprintf('<desc id="vw-d">%s</desc>', .xml_escape(desc))
    )
    ids <- c(ids, "vw-d")
  }
  a11y <- if (length(ids)) {
    sprintf(' role="img" aria-labelledby="%s"', paste(ids, collapse = " "))
  } else {
    ""
  }
  uri <- paste0("data:image/png;base64,", base64enc::base64encode(png))
  svg <- sprintf(
    paste0(
      '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d"%s>',
      "%s",
      '<image width="%d" height="%d" preserveAspectRatio="none" href="%s"/></svg>'
    ),
    d$width,
    d$height,
    d$width,
    d$height,
    a11y,
    head,
    d$width,
    d$height,
    uri
  )
  list(svg = svg, width = d$width, height = d$height)
}

# Does the installed vellum have the split render (`layer =` / `panels =` on
# `scene_svg()` and `scene_png()`)? Older vellum (0.9.0) does not, and raster mode
# then falls back to one PNG of the whole scene (`.raster_svg()`).
.split_render_supported <- function() {
  all(c("layer", "panels") %in% names(formals(vellum::scene_svg))) &&
    all(c("layer", "panels") %in% names(formals(vellum::scene_png)))
}

# Does the installed vellum split the furniture by paint order relative to the
# marks (`layer = "unkeyed_below"` / `"unkeyed_above"`)?
.paint_order_supported <- function() {
  .split_render_supported() &&
    all(
      c("unkeyed_below", "unkeyed_above") %in%
        eval(formals(vellum::scene_svg)$layer)
    ) &&
    "unkeyed_above" %in% eval(formals(vellum::scene_png)$layer)
}

# An SVG document, or NULL when it draws nothing (only empty groups, defs and
# the title/description), so a plot with nothing above its marks ships no layer.
.svg_drawn_or_null <- function(svg) {
  body <- gsub(
    "<defs>.*?</defs>|<title[^>]*>.*?</title>|<desc[^>]*>.*?</desc>",
    "",
    svg,
    perl = TRUE
  )
  drawn <- "<(path|text|rect|circle|ellipse|line|polyline|polygon|image|use)[\\s>/]"
  if (grepl(drawn, body, perl = TRUE)) svg else NULL
}

# Does the installed vellum have the marks-only display list?
.display_list_supported <- function() {
  is.function(tryCatch(
    getExportedValue("vellum", "scene_display_list"),
    error = function(e) NULL
  ))
}

# Can its records index a key table the widget already ships (`keys =`)?
# Then the list carries only the keys the element table lacks.
.display_list_keys_supported <- function() {
  .display_list_v2_supported() &&
    "keys" %in% names(formals(getExportedValue("vellum", "scene_display_list")))
}

# Can it ship the geometry as quantised integer columns (`precision =`)?
.display_list_precision_supported <- function() {
  .display_list_keys_supported() &&
    "precision" %in%
      names(formals(getExportedValue("vellum", "scene_display_list")))
}

# The coordinate error `render_options(precision = "compact")` asks vellum
# for, in device px: half the 0.01 px grid of vellum's SVG coordinates, so
# the display list's marks are as precise as SVG mode's and as the axes and
# gridlines drawn around them (16 bits for a column up to 655 px across).
.COMPACT_COORD_ERROR <- 0.005

# Does it list gradients, path clips and opacity groups exactly (display list
# version 2)? Older vellum has no `version` argument.
.display_list_v2_supported <- function() {
  .display_list_supported() &&
    "version" %in%
      names(formals(getExportedValue("vellum", "scene_display_list")))
}

# Does the installed vellum render the display list's flagged marks as their
# own layer, run by run (`layer = "keyed_flagged"`, `run =`)?
.flagged_layer_supported <- function() {
  "keyed_flagged" %in%
    eval(formals(vellum::scene_png)$layer) &&
    "run" %in% names(formals(vellum::scene_png))
}

# More runs than this (flagged marks interleaved with exact ones many times)
# keep today's behaviour: every mark stays on the PNG.
.MAX_FLAGGED_RUNS <- 8L

# The runs' SVGs ship only up to this many characters in all: past
# it, the flagged marks keep their own look under interactive state.
.MAX_FLAGGED_SVG_CHARS <- 4e6

# The flagged keyed marks for the mixed tier: when the display list
# flags some marks (masks, blend modes, effects, hatches, patterns, repeating
# gradients, gradient strokes, text) and numbers them into runs, one PNG of
# each run at `.RASTER_SCALE`, in the mark layer's frame. The runtime draws
# the exact marks itself and composites each run where it falls in paint
# order. NULL with no flagged mark, an older vellum, a list without runs, or
# more than `.MAX_FLAGGED_RUNS` runs.
#
# Each run also ships as SVG (`svg`): the same layer as vector nodes
# carrying their `data-key`s. A run's PNG bakes its marks' look in; the
# runtime applies a condition(), a filter, dimming or a legend hide/mute to
# the run's SVG instead and draws that, so the state reaches the flagged
# marks in every raster tier and in exports. Past `.MAX_FLAGGED_SVG_CHARS`
# the SVGs are dropped, with a message.
.raster_flagged <- function(scene, panels, dl, marks, text = "native") {
  if (is.null(dl) || is.null(marks) || !.flagged_layer_supported()) {
    return(NULL)
  }
  runs <- dl$runs
  if (is.null(runs) || is.null(dl$record$run) || runs < 1L) {
    return(NULL)
  }
  # Too many runs, or (below) a run that can't be composited: the list stays
  # inexact, so the marks stay one image and per-key state reaches none of
  # them. Say so, as the too-big-SVG path below does.
  if (runs > .MAX_FLAGGED_RUNS) {
    .inform_flagged_inexact(sprintf(
      "Its masked, patterned or blended marks and text are interleaved with the others in %d stretches (more than %d).",
      runs,
      .MAX_FLAGGED_RUNS
    ))
    return(NULL)
  }
  # A mark under a blend mode (flag 32) mixes with what is beneath it. Its
  # run, rendered on its own, is its marks unblended, so the runtime can
  # composite it only with the run's blend mode: with a vellum that reports
  # it (`run_blend`) and a mode it knows. Otherwise keep the PNG path.
  if (!.run_blend_ok(dl, runs)) {
    .inform_flagged_inexact(
      "It has marks with a blend mode the browser can't composite on its own."
    )
    return(NULL)
  }
  hrefs <- vapply(
    seq_len(runs),
    function(k) {
      png <- vellum::scene_png(
        scene,
        scale = .RASTER_SCALE,
        layer = "keyed_flagged",
        panels = panels,
        run = k
      )
      paste0("data:image/png;base64,", base64enc::base64encode(png))
    },
    character(1)
  )
  svgs <- vapply(
    seq_len(runs),
    function(k) {
      vellum::scene_svg(
        scene,
        text = text,
        layer = "keyed_flagged",
        panels = panels,
        run = k
      )
    },
    character(1)
  )
  if (sum(nchar(svgs, type = "bytes")) > .MAX_FLAGGED_SVG_CHARS) {
    cli::cli_inform(c(
      "i" = "The marks this widget draws from images (masked, patterned or blended marks, text) are too many to restyle in the browser.",
      "*" = "Conditions, filters, dimming and legend hide/mute will not change how they look; the other marks follow them as usual."
    ))
    svgs <- NULL
  }
  list(
    runs = I(hrefs),
    svg = if (is.null(svgs)) NULL else I(svgs),
    width = marks$width,
    height = marks$height
  )
}

# The flagged marks can't be drawn apart from the rest: the raster
# marks stay one image, so per-key state shows on none of them.
.inform_flagged_inexact <- function(why) {
  cli::cli_inform(c(
    "i" = "This raster widget draws its marks as one image. {why}",
    "*" = "Conditions, filters, dimming and legend hide/mute will not show on any mark, at any zoom, and there is no detail tier.",
    "*" = "Use {.code render_options(mode = \"svg\")} if you need them."
  ))
}

# The CSS blend modes the runtime composites a run with.
.BLEND_MODES <- c(
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity"
)

# Can every run be composited from its own raster? Without a blended mark,
# always. With one, only when the list says per run how (`run_blend`)
# and every mode is "normal" or one the runtime knows.
.run_blend_ok <- function(dl, runs) {
  rb <- dl$run_blend
  if (
    !is.null(rb) &&
      (length(rb) != runs || !all(rb %in% c("normal", .BLEND_MODES)))
  ) {
    return(FALSE)
  }
  blended <- any(bitwAnd(as.integer(.dl_col(dl$record$flags)), 32L) > 0L)
  !blended || !is.null(rb)
}

# The marks-only display list for raster mode: each keyed mark of the
# data panels with its exact device-px geometry, paint and key, as vellum's
# private columnar payload. The runtime draws the zoomed-in tier from it and
# derives the hit-test bboxes, so the covered marks ship no bbox. NULL with an
# older vellum, or above `max_marks` (with a message: the list would be big,
# and a plot that size reads better as density). `keys`: the element table's
# key column; with a vellum that takes it the records index it
# (`keys_given`) instead of a key table of the list's own. `precision`
# (`render_options()`): `"compact"` asks a vellum that can for
# quantised coordinates; `"f32"`, or an older vellum, ships floats.
.raster_display_list <- function(
  scene,
  model,
  panels,
  max_marks,
  keys = NULL,
  precision = "compact"
) {
  if (!.display_list_supported()) {
    return(NULL)
  }
  el <- model$elements
  keyed <- !is.na(el$key)
  if (!is.null(panels) && !is.null(el$panel)) {
    keyed <- keyed & el$panel %in% panels
  }
  n <- sum(keyed)
  if (!n) {
    return(NULL)
  }
  if (n > max_marks) {
    cli::cli_inform(c(
      "i" = "This plot has {n} marks, more than {.code max_marks} ({max_marks}): the widget ships a bounding-box index instead of the exact marks, so zoomed-in marks are drawn as plain dots in their own colours, and conditions, filters and legend hide/mute are not shown on the marks.",
      "*" = "A plot this big reads better as density: try {.fn vellumplot::mark_datashade} or {.fn vellumplot::mark_hex}.",
      "*" = "Or raise the cap with {.code render_options(max_marks = )}."
    ))
    return(NULL)
  }
  given <- !is.null(keys) && length(keys) && .display_list_keys_supported()
  # (A vellum with `precision` has `keys` and version 2 too.)
  if (identical(precision, "compact") && .display_list_precision_supported()) {
    return(vellum::scene_display_list(
      scene,
      what = "keyed",
      panels = panels,
      version = 2L,
      keys = if (given) keys,
      precision = .COMPACT_COORD_ERROR
    ))
  }
  if (given) {
    return(vellum::scene_display_list(
      scene,
      what = "keyed",
      panels = panels,
      version = 2L,
      keys = keys
    ))
  }
  if (.display_list_v2_supported()) {
    return(vellum::scene_display_list(
      scene,
      what = "keyed",
      panels = panels,
      version = 2L
    ))
  }
  vellum::scene_display_list(scene, what = "keyed", panels = panels)
}

# The colour of each element-table row's mark, for the dots the runtime draws
# in place of the exact marks above `max_marks`. Sampling the mark PNG
# under each mark's centre, as the runtime otherwise does, reads back whichever
# mark was painted last there: in a dense scatter drawn one colour group after
# another, the last group's colour for nearly every mark. The display list
# knows each mark's paint, so it is built here for its colours only (it costs
# little to build next to the scene model; it was the payload that was big):
# a palette of `#rrggbbaa` strings and a bit-packed 1-based index per row, 0
# where a row has no keyed mark or its fill is a gradient (the runtime samples
# the pixel for those). The fill, or the stroke when the fill is transparent.
# When some point mark is not a circle, `shape` is each row's point
# marker as 1 + vellum's shape code (0 circle, 1 square, 2 triangle, 3 diamond,
# 4 plus, 5 cross, 6 triangle down, 7 star), bit-packed like `idx`, 0 where a
# row is no point (the runtime draws a round dot there); absent
# when every point is a circle, so such a payload is unchanged. (The size
# needs nothing: a marker's box is 2r wide whatever its shape.) `hollow`,
# present when some mark is stroke-only (a transparent fill), is 1 for
# such a row and 0 elsewhere, bit-packed: the runtime strokes that dot.
# NULL at or under `max_marks` (the list itself ships) or without a vellum
# whose list indexes the element keys.
.fallback_mark_colors <- function(scene, model, panels, max_marks, keys) {
  el <- model$elements
  if (!.display_list_keys_supported() || !length(keys) || is.null(el)) {
    return(NULL)
  }
  keyed <- !is.na(el$key)
  if (!is.null(panels) && !is.null(el$panel)) {
    keyed <- keyed & el$panel %in% panels
  }
  if (sum(keyed) <= max_marks) {
    return(NULL)
  }
  dl <- vellum::scene_display_list(
    scene,
    what = "keyed",
    panels = panels,
    version = 2L,
    keys = keys
  )
  if (!dl$n) {
    return(NULL)
  }
  rk <- .dl_col(dl$record$key) + 1L
  rp <- .dl_col(dl$record$paint) + 1L
  # Each record's point marker (-1 for a record that is no point): the point
  # table holds the point records' rows in record order.
  kind <- .dl_col(dl$record$kind)
  rs <- rep(-1L, length(kind))
  if (!is.null(dl$point$shape) && any(kind == 0L)) {
    sh <- .dl_col(dl$point$shape)
    if (length(sh) == sum(kind == 0L)) {
      rs[kind == 0L] <- as.integer(sh)
    }
  }
  # The first record of each mark: a filled-and-stroked point is one record,
  # and a mark of several records is painted mostly by its first.
  first <- !duplicated(rk)
  rk <- rk[first]
  rp <- rp[first]
  rs <- rs[first]
  pt <- dl$paints
  clear <- function(v) is.na(v) | grepl("^#[0-9A-Fa-f]{6}00$", v)
  col <- ifelse(clear(pt$fill), pt$stroke, pt$fill)
  col[(!clear(pt$fill) & pt$fill_gradient != 0L) | clear(col)] <- NA_character_
  pal <- unique(col[!is.na(col)])
  if (!length(pal)) {
    return(NULL)
  }
  idx <- integer(length(keys))
  # Keys past `keys_given` are the list's own (marks the table lacks): skip.
  own <- rk <= length(keys)
  idx[rk[own]] <- match(col[rp[own]], pal, nomatch = 0L)
  out <- list(pal = pal, idx = .uint_column(idx, pack = TRUE))
  if (any(rs[own] > 0L)) {
    shape <- integer(length(keys))
    shape[rk[own]] <- rs[own] + 1L
    out$shape <- .uint_column(shape, pack = TRUE)
  }
  # Hollow marks: a transparent fill under a visible stroke, as a
  # hollow point shape draws. The runtime strokes those dots rather than
  # filling them with the stroke colour.
  hol <- clear(pt$fill) & !clear(pt$stroke)
  if (any(hol[rp[own]])) {
    hollow <- integer(length(keys))
    hollow[rk[own]] <- as.integer(hol[rp[own]])
    out$hollow <- .uint_column(hollow, pack = TRUE)
  }
  out
}

# One display-list column (`list(type, n, data | const | seq | rle)`) as an R
# vector; the runtime's `dlColumn()` is the same in JS. Reads every form
# `.uint_column()` writes, the bit-packed one (`bits`) included.
.dl_col <- function(col) {
  n <- col$n
  if (!n) {
    return(numeric(0))
  }
  if (!is.null(col$const)) {
    return(rep(col$const, n))
  }
  if (!is.null(col$seq)) {
    return(col$seq[[1]] + col$seq[[2]] * (seq_len(n) - 1))
  }
  if (!is.null(col$rle)) {
    return(rep(col$rle$values, col$rle$lengths))
  }
  raw <- base64enc::base64decode(col$data)
  if (!is.null(col$bits)) {
    # each value in `bits` bits, least significant first, from the low bit of
    # the first byte on
    k <- col$bits
    b <- as.integer(rawToBits(raw))[seq_len(n * k)]
    v <- colSums(matrix(b, nrow = k) * 2^(seq_len(k) - 1L))
    return(if (k < 32L) as.integer(v) else v)
  }
  if (!is.null(col$step)) {
    # Quantised coordinates: lo + u * step, u of 1, 2 or 3 bytes.
    w <- switch(col$type, u8 = 1L, u16 = 2L, u24 = 3L)
    u <- colSums(matrix(as.integer(raw), nrow = w) * 256^(seq_len(w) - 1L))
    return(col$lo + u * col$step)
  }
  switch(
    col$type,
    f32 = readBin(raw, "double", n, size = 4, endian = "little"),
    u8 = as.integer(raw),
    u16 = readBin(
      raw,
      "integer",
      n,
      size = 2,
      signed = FALSE,
      endian = "little"
    ),
    u32 = {
      v <- readBin(raw, "integer", n, size = 4, endian = "little")
      as.numeric(v) + ifelse(v < 0, 2^32, 0)
    }
  )
}

# The display list's key table: its own `keys`, after the element table's
# keys (`given`) when its records index those (`keys_given`).
.dl_key_table <- function(dl, given = NULL) {
  own <- if (is.list(dl$keys)) {
    # Integer keys: as text without scientific notation ("100000", not
    # "1e+05").
    format(.dl_col(dl$keys), scientific = FALSE, trim = TRUE)
  } else {
    as.character(dl$keys)
  }
  if (is.null(dl$keys_given)) {
    return(own)
  }
  if (length(given) != dl$keys_given) {
    cli::cli_abort(
      "Internal error: the display list indexes a different key table."
    )
  }
  c(as.character(given), own)
}

# The keys whose every display-list record is drawn exactly (no flag, or only
# pick-only, 16: it paints nothing): the runtime derives their bboxes from the
# list, so they ship none. `given`: the element keys the list indexes.
.dl_exact_keys <- function(dl, given = NULL) {
  keys <- .dl_key_table(dl, given)
  k <- keys[.dl_col(dl$record$key) + 1L]
  flagged <- .dl_col(dl$record$flags) %% 16 != 0
  setdiff(unique(k[!flagged]), unique(k[flagged]))
}

# Blank the bboxes of the marks the display list covers exactly (the runtime
# fills them back in from the list). With most marks covered the bbox columns
# then go sparse in `.encode_elements()`.
.drop_listed_bboxes <- function(cols, dl) {
  if (is.null(dl) || !length(cols$key)) {
    return(cols)
  }
  hit <- cols$key %in% .dl_exact_keys(dl, cols$key)
  for (f in c("x0", "y0", "x1", "y1")) {
    if (!is.null(cols[[f]])) cols[[f]][hit] <- NA_real_
  }
  cols
}

# The panels whose keyed marks go into the mark layer: every panel that holds a
# keyed mark, except the legends (their interactive swatches stay in the
# furniture as real nodes). A legend panel is any name with a "legend" segment:
# "legend", "legend-bottom" (a guide placed off the theme position),
# "legend-panel-1-2", and their cell / inset scoped forms ("cell-2-legend").
# NULL -- every keyed mark -- when the scene names no panels (a
# raw vellum scene) or a keyed mark sits outside every panel; the runtime then
# lays the mark layer over the whole scene instead of into the pan groups.
#
# A scene with no keyed mark at all (a plot without tooltips or ids) has an
# empty mark layer, but it still goes into the data panels' pan groups: the
# runtime zooms by axis only when it does, and otherwise falls back to viewBox
# zoom, which magnifies the axes, titles and legend with the marks.
.scene_panel_names <- function(model) {
  el <- model$elements
  keyed <- if (is.null(el$key)) logical(0) else !is.na(el$key)
  if (!any(keyed)) {
    p <- .vellumwidget_panels(model)
    return(.mark_layer_panels(vapply(p, `[[`, "", "name")))
  }
  if (is.null(el$panel)) {
    return(NULL)
  }
  pn <- as.character(el$panel[keyed])
  if (anyNA(pn)) {
    return(NULL)
  }
  .mark_layer_panels(unique(pn))
}

# Panel names minus the legends and the marginal strips. A marginal plot's
# strip ("marginal-top", "cell-1-marginal-right") has no pan group: a keyed
# mark there would leave the runtime no panel to place the mark layer in, and
# the split render would lose axis zoom. Its marks stay furniture, like the
# legend's swatches. NULL when none is left.
.mark_layer_panels <- function(nm) {
  nm <- nm[!grepl("(^|-)legend(-|$)", nm)]
  nm <- nm[!grepl("(^|-)marginal-(top|bottom|left|right)$", nm)]
  if (length(nm)) nm else NULL
}

# The split render's mark layer: the keyed marks alone, on a transparent page at
# `.RASTER_SCALE`, as a data URI plus the scene's device-px size (the frame the
# runtime places it in, like `.raster_svg()`).
.raster_marks <- function(scene, panels) {
  png <- vellum::scene_png(
    scene,
    scale = .RASTER_SCALE,
    layer = "keyed",
    panels = panels
  )
  d <- .png_dims(png)
  if (is.null(d)) {
    stop("could not read the rendered raster dimensions", call. = FALSE)
  }
  d <- .scene_dims(scene, d)
  list(
    href = paste0("data:image/png;base64,", base64enc::base64encode(png)),
    width = d$width,
    height = d$height,
    panels = if (is.null(panels)) NULL else I(panels)
  )
}

# Normalise an R or CSS colour to a CSS colour string (hex, with alpha when
# present), so users can pass R colour names ("steelblue", "grey35") or numbers.
# NULL/NA -> NULL (no override). Vectorised (for per-element colours).
.css_color <- function(x) {
  if (is.null(x)) {
    return(NULL)
  }
  out <- rep(NA_character_, length(x))
  ok <- !is.na(x)
  if (any(ok)) {
    m <- grDevices::col2rgb(x[ok], alpha = TRUE)
    hex <- ifelse(
      m[4L, ] < 255L,
      sprintf("#%02x%02x%02x%02x", m[1L, ], m[2L, ], m[3L, ], m[4L, ]),
      sprintf("#%02x%02x%02x", m[1L, ], m[2L, ], m[3L, ])
    )
    out[ok] <- hex
  }
  if (length(out) == 1L) {
    if (is.na(out)) NULL else out
  } else {
    out
  }
}

#' Shiny bindings for vellumwidget widgets
#'
#' Standard [htmlwidgets] output/render helpers so a `vellumwidget` widget can appear in
#' a Shiny app or an interactive R Markdown document.
#'
#' # Reading interactions server-side
#'
#' A widget rendered as `vellumwidgetOutput("plot")` reports the user's interactions back
#' to the server as reactive inputs, keyed by the output id. All values are the
#' element **data keys** (the `data_id` a `vellumplot` mark declares); map them back to
#' your data by that key. An array in an input arrives as an atomic vector
#' (`keys`, a range `c(lo, hi)`); an array of records (`panels`, `intervals`)
#' as a list of named lists.
#'
#' \describe{
#'   \item{`input$plot_selected`}{Character vector of the currently selected keys
#'     (click / brush / keyboard, and any selection arriving from a linked widget).
#'     A selected line, path or polygon series reports all its rows' keys, as
#'     crosstalk and linked widgets get them; a legend swatch's key is never
#'     reported. In a composition the keys are the marks' `data_id`s without
#'     their cell prefix. After a selection from a linked widget or crosstalk
#'     it holds the keys that arrived and that this widget draws (a mark's key,
#'     or a row of a line it draws); keys it has no mark for are left out. So
#'     a line widget that hears one row reports that row, not every row of the
#'     line it selects. A state input: the widget may send the same set again,
#'     and Shiny ignores a value equal to the current one, so observers don't
#'     re-run.
#'     `character(0)` when nothing is selected.}
#'   \item{`input$plot_click`}{A list `list(key=)` for each click; `key` is `NULL`
#'     for a click on empty space. An event input — fires on every click, even the
#'     same mark twice. In a composition `key` is the mark's `data_id` without
#'     its cell prefix (`"p1"`), as in `_selected`, and the list also carries
#'     `element`, the mark's own key (`"cell-2:p1"`), so you can tell which
#'     cell was clicked; [vw_select()] takes either. A line, path or polygon
#'     series' `element` is its series key, its first row's key and the layer
#'     after U+241F (`"cell-2:r1\u241fs1"`), which [vw_select()] also takes.}
#'   \item{`input$plot_hover`}{The hovered key, or `NULL` when the pointer leaves a
#'     mark. Updates as state (re-fires only when the hovered key changes). In
#'     a composition it is the mark's `data_id` without its cell prefix, so
#'     hovering `"p1"` in one cell and then in another does not re-fire.}
#'   \item{Legend swatches in `_click` and `_hover`}{These two report the
#'     element under the pointer, so a click on or hover over a legend swatch
#'     reports the swatch's own key (`"legend:<aes>:<value>"`, e.g.
#'     `"legend:color:s"`). Tell it apart from a data key by that prefix.
#'     `_selected`, crosstalk and linked widgets never carry it.}
#'   \item{`input$plot_brush`}{A list `list(keys=, x0=, y0=, x1=, y1=)` when a
#'     brush (or lasso) gesture completes: the selected keys and the region's
#'     bounding rectangle in the scene's device-pixel (viewBox) coordinates. A
#'     lasso gesture also carries `lasso = TRUE`. `keys` are the brushed
#'     marks' keys as `_click` reports them, each once (a line as its first
#'     row's key), and never a legend swatch's. In a composition they are the
#'     marks' `data_id`s without their cell prefix, and `elements` lists the
#'     brushed marks' own keys (a series key for a line, as in
#'     `_click$element`). When the plot carries a cartesian
#'     scale (a `vellumplot` plot), it *also* carries `panels`, one entry per
#'     panel the region covers, each `list(panel=, x0d=, y0d=, x1d=, y1d=)`: the
#'     **data-space** bounds of the part of the region inside that panel,
#'     through that panel's own scales (and its current zoom). When one panel
#'     owns the region, that panel's `panel` and `x0d,y0d,x1d,y1d` are also
#'     given at the top level. A panel owns the region when it is the topmost
#'     panel holding all of it (such as an inset), or the only panel it
#'     touches. Panels under the owner are left out: a brush inside an inset
#'     never reaches the plot beneath it. A region across several facets or
#'     composition cells has only `panels`, and one in the gap between panels
#'     has no data-space fields. With several panels, the part of a region
#'     that runs into the margin is clipped off; a single-panel plot keeps the
#'     whole region at the top level and extrapolates its scales past the
#'     panel edge. When the plot declares a `vellumplot::select_interval()`,
#'     the event also carries `selection` (the selection's name), `intervals`
#'     (one `list(panel=, x=, y=)` per panel, each encoding's brushed data
#'     range `c(lo, hi)`, or the brushed levels on a discrete axis) and, when a
#'     panel owns the brush, that panel's ranges as `interval`: `interval` and
#'     the top-level `panel` are always present together and describe the same
#'     panel. An owned brush selects by data value across every panel, as a
#'     linked brush does; a brush shared by several panels applies each panel's
#'     range only to the marks drawn in that panel. A brush owned by a panel in
#'     a cell that does not register the selection leaves it alone. The range
#'     a `vellumplot::bind_scale()` follows is the owner's; for a shared brush,
#'     the panel holding the largest part of it (the first drawn on a tie).
#'     Clearing the brush, or a re-render, sets the input to `NULL`. An event
#'     input.}
#'   \item{`input$plot_colorfilter`}{A length-2 numeric `c(lo, hi)` — the value
#'     range selected on a continuous colorbar (see the interactive colorbar
#'     filter); `NULL` when the full range is shown. State input.}
#'   \item{`input$plot_zoom`}{A list `list(x=, y=, w=, h=, zoomed=)` — the current
#'     view (the SVG `viewBox` in device-pixel coordinates) plus a `zoomed` flag
#'     (is the view narrower/shorter than the full extent). A cartesian plot
#'     also carries `panels`, a list keyed by panel id (`"panel-1-1"`, ...) with
#'     each panel's visible range in **data** coordinates,
#'     `list(x=c(lo,hi), y=c(lo,hi), panel=)`, or `NULL` for a panel scrolled out
#'     of view. Facets zoom per panel, so read `panels` for a faceted plot. A
#'     single-panel plot keeps the older `data` field, the same range as its one
#'     `panels` entry. A composition names its panels per cell
#'     (`"cell-1-panel-1-1"`, `"cell-2-panel-1-1"`, ...). When a
#'     `vellumplot::bind_scale()` zooms a panel to an interval selection, the
#'     panel's entry is its bound range and `bound` maps each bound panel id to
#'     the selection driving it. With binds in a composition each cell zooms
#'     on its own (a wheel or pan moves only the cell under the pointer, and a
#'     bound axis follows its selection), so `x`..`h` are the last-zoomed
#'     cell's view and `zoomed` is `TRUE` while any cell is zoomed in. Binds
#'     are enacted in SVG mode, and in raster mode with a vellum that has the
#'     split render (`render_options(mode = "raster")`, or `"auto"` above the
#'     threshold); with an older vellum a raster render ignores them. Updates as state when a zoom/pan
#'     settles (wheel, drag-pan release, pinch, keyboard, reset, zoom-to-selection,
#'     a proxy [vw_zoom()], or a brush that moves a bound panel). A re-render
#'     starts at the full view and resets it to `NULL`.}
#' }
#'
#' Data-space coordinates (`x0d`/…, `zoom$data` and `zoom$panels`) come from the per-panel scale
#' descriptors `vellumplot` attaches to the scene; a raw `vellum` scene or a
#' non-cartesian coordinate system carries none, and only the device-pixel fields
#' are reported. Some specifics:
#' * They describe the **visual** axes: `x0d`/`x1d` (and `zoom$data$x`) are the
#'   *horizontal* axis. Under `coord_flip()` that is the plot's `y` aesthetic.
#' * **Date/time** axes report the numeric epoch (days for `Date`, seconds for
#'   `POSIXct`); map back with `as.Date()` / `.POSIXct()`.
#' * A **discrete** axis reports fractional band positions (category *i* sits at
#'   `i`), not the level labels.
#' * Axes built with a custom `scales::transform_*()` object (anything beyond
#'   identity / log10 / sqrt / reverse) can't be inverted client-side, so that axis
#'   is omitted from the data-space fields (device-pixel fields still report).
#'
#' These are emitted only inside a live Shiny session; a static render (knitr,
#' pkgdown, `htmltools::save_html()`) produces identical output and no input
#' traffic. To drive the widget *from* the server — set the selection, cross-filter
#' it, or zoom it without a re-render — use [vellumwidget_proxy()].
#'
#' @param outputId Shiny output slot id.
#' @param width,height Widget size.
#' @param expr An expression producing a `vellumwidget` widget, or anything
#'   [as_widget()] takes (a `vellumplot` plot, a `vellum` scene), which it is
#'   passed through with the default arguments.
#' @param env,quoted Standard non-standard-evaluation plumbing.
#' @return `vellumwidgetOutput()`: a Shiny output UI element. `renderVellumwidget()`: a Shiny
#'   render function.
#' @seealso [as_widget()]
#' @name vellumwidget-shiny
#' @export
vellumwidgetOutput <- function(outputId, width = "100%", height = "400px") {
  htmlwidgets::shinyWidgetOutput(
    outputId,
    "vellumwidget",
    width,
    height,
    package = "vellumwidget"
  )
}

#' @rdname vellumwidget-shiny
#' @export
renderVellumwidget <- function(expr, env = parent.frame(), quoted = FALSE) {
  if (!quoted) {
    expr <- substitute(expr)
  }
  # The expression's value goes through as_widget() unless it already is a
  # widget, so a plot or scene renders as it prints. The function object is
  # inlined in the call, so `env` need not see the package's internals.
  expr <- as.call(list(.as_rendered_widget, expr))
  htmlwidgets::shinyRenderWidget(expr, vellumwidgetOutput, env, quoted = TRUE)
}

# renderVellumwidget()'s value: a widget (or NULL, which renders nothing) as
# it is, anything else through as_widget().
.as_rendered_widget <- function(x) {
  if (is.null(x) || inherits(x, "htmlwidget")) {
    return(x)
  }
  as_widget(x)
}
