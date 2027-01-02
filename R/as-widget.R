#' Turn a vellum scene (or vellumplot plot) into an interactive widget
#'
#' `as_widget()` is the terminal verb of the interactivity pipeline: it compiles
#' its input to a `vellum` scene, emits the SVG (with per-element `data-key`s) and
#' the [`vellum::vl_scene_model()`] element table, and bundles them with the `vellumwidget`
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
#' The scene metadata `vellumwidget` reads --- the [`vellum::vl_scene_model()`] element
#' table and the SVG `data-key` / `data-vellum-*` attributes --- is specified in
#' vellum's [scene contract article](https://r-vellum.github.io/vellum/articles/scene-contract.html).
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
#' @param legend_click What clicking a key of a discrete or binned legend
#'   (colour, fill, shape, size, alpha, line width, line type or pattern)
#'   does.
#'   `"select"` (default) selects the swatch's whole series (the established
#'   behaviour).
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
#'   a visually-hidden data table lists the marks for assistive tech (the
#'   first 500, then a row counting the rest, which the arrow keys reach). `FALSE`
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
#'   the display list (more marks than `render_options(max_marks)`), the image can't hide marks, so a filter
#'   leaves them all visible and pickable, as `vellumplot::filter_by()` does.
#'   Requires the crosstalk package.
#' @param render How the marks are drawn, from [render_options()]: per-element
#'   SVG or a single raster image (`mode`), the element count at which `"auto"`
#'   switches to the image (`raster_threshold`), and how SVG text is written
#'   (`text`). `NULL` is the same as `render_options()`.
#' @param elementId Optional explicit widget DOM id.
#' @param ... Deprecated flat arguments, still accepted with a lifecycle
#'   deprecation warning: `tooltip_delay`, `tooltip_follow`, `tooltip_sticky` and
#'   `tooltip_style` (now `tooltip = tooltip_options()`), `export_filename` and
#'   `export_scale` (now `export = export_options()`), `navigator_height` (now
#'   `navigator = navigator_options()`), and `mode`, `raster_threshold` and
#'   `text` (now `render = render_options()`).
#' @section Saving and knitting:
#' The widget is an htmlwidget, so [htmlwidgets::saveWidget()] writes it to an
#' HTML page that runs in any browser with no R behind it:
#' `htmlwidgets::saveWidget(as_widget(p), "plot.html")`. With
#' `selfcontained = TRUE` (its default) the JavaScript is inlined into that
#' one file, which needs pandoc (RStudio and Quarto ship it); with
#' `selfcontained = FALSE` it goes into a `_files` folder that must travel
#' with the page. `vellumplot::render_plot(p, "plot.html")` does the same from
#' a plot, as one of the formats it picks by extension (also from the next
#' vellumplot release).
#'
#' In an HTML knitr or Quarto document, printing an `as_widget()` result
#' embeds the widget. From the next vellumplot release, vellumplot also knits
#' a plot that declares interactivity (a `tooltip` or `data_id`, a
#' selection, a filter, a `condition()` or a scale bind) as this widget on
#' its own, and a plot that declares none as an inline SVG.
#' `options(vellumplot.knit_widget = FALSE)`, or the chunk option
#' `vellumplot.knit_widget: false`, keeps a plot an inline SVG.
#'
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
  group <- .check_nonempty_string(group, "group", allow_null = TRUE)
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
  dep <- .fold_deprecated(list(...), supplied, user_env = parent.frame())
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
    return(vellum::vl_render_scope(
      .animation_widget(x, width, height, elementId, alt, a11y, render)
    ))
  }
  # Compiling the plot, querying its scene and rendering the SVG and PNG
  # layers are one render: its warnings (a font that is not installed) show
  # once per widget.
  vellum::vl_render_scope({
    scene0 <- vellum::as_vellum_scene(x)
    scene <- .with_id_prefix(scene0, render$id_prefix)
    # Meta as columns: one vector per field, never a record per element.
    model <- vellum::vl_scene_model(scene, meta = "columns")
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
    # The compact wire encoding wants single-valued ragged columns (legend,
    # cond, filt) flat.
    elements <- .vellumwidget_elements(model, flat_ragged = TRUE)
    above <- NULL
    flagged <- NULL
    if (use_raster) {
      # Split render: the furniture (axes, gridlines, legend, text) stays real
      # SVG, so axis zoom can re-tick it, and only the heavy keyed mark layer is
      # a PNG, which the runtime places inside each panel's pan group.
      # Restricting the mark layer to the data panels keeps the legend's keyed
      # swatches in the furniture as real nodes.
      panel_names <- .scene_panel_names(model)
      # Paint-order split: what was drawn after the marks (a reference line or
      # an annotation added after the points, the title) ships as its own SVG
      # that the runtime stacks above the marks; the rest stays below them.
      svg <- vellum::vl_scene_svg(
        scene,
        text = render$text,
        layer = "unkeyed_below",
        panels = panel_names
      )
      # (its ids apart from the layer below's, as both sit in one page)
      above <- .svg_drawn_or_null(vellum::vl_scene_svg(
        .with_id_prefix(scene0, render$id_prefix, "-a"),
        text = render$text,
        layer = "unkeyed_above",
        panels = panel_names
      ))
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
    } else {
      svg <- vellum::vl_scene_svg(scene, text = render$text)
      dims <- .svg_dims(svg)
    }
  })

  interactions <- .vellumwidget_interactions(x)
  panels <- .vellumwidget_panels(model)

  payload <- list(
    svg = svg,
    # The element index in the compact wire encoding (`.encode_elements()`),
    # in either mode: plain columns are many times bigger (a bbox column per
    # corner, an all-null column per absent field), and in SVG mode just
    # under the raster threshold the index is a large share of the widget.
    # Only raster mode has a display list to take the bboxes from.
    elements = .encode_elements(.drop_listed_bboxes(elements, dlist)),
    # Raster mode with a display list: the keys the list draws exactly take
    # their shapes from it at runtime, so their vertices don't ship twice.
    geometry = .vellumwidget_geometry(
      scene,
      .listed_geometry_keys(dlist, elements$key)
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
    payload$provenance <- .vellumwidget_provenance(
      x,
      interactions$source,
      element_ids = .keyed_element_ids(model),
      scene = scene0
    )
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

# `scene` with the SVG id prefix `prefix` (`render_options(id_prefix =)`),
# `suffix` added, unless the scene sets its own (`vellum::vl_describe()`):
# NULL keeps the ids derived from the SVG's content.
.with_id_prefix <- function(scene, prefix, suffix = "") {
  if (is.null(prefix) || !is.null(scene@a11y_prefix)) {
    return(scene)
  }
  vellum::vl_describe(scene, id_prefix = paste0(prefix, suffix))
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
# scrubber (tools/js/srcts/features/anim.ts).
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
# bar plus its 4px top margin (tools/js/srcts/css.ts, `.vellumwidget-anim`).
.ANIM_BAR_PX <- 30

# Normalise a `tooltip_style` list (background/color/fontsize/max_width) into the
# JS `style` fields (tipBg/tipFg/tipFontSize/tipMaxWidth). R colours become hex;
# a CSS colour string R does not know passes through. Sizes become CSS lengths:
# a bare number is pixels, as a unitless length is invalid CSS and the browser
# would drop it. NULL -> no entries.
.tooltip_style <- function(ts) {
  if (is.null(ts)) {
    return(list())
  }
  # A hand-built options object skips tooltip_options(): check here too, so
  # nothing but a colour reaches the CSS custom property.
  colour <- function(v, nm) {
    if (is.null(v)) {
      return(NULL)
    }
    if (!.is_tooltip_colour(v)) {
      cli::cli_abort(
        "{.code tooltip$style${nm}} must be an R or CSS colour, not {.val {v}}.",
        call = quote(as_widget())
      )
    }
    tryCatch(.css_color(v), error = function(e) v)
  }
  drop_null(list(
    tipBg = colour(ts$background, "background"),
    tipFg = colour(ts$color, "color"),
    tipFontSize = .css_length(ts$fontsize),
    tipMaxWidth = .css_length(ts$max_width)
  ))
}

# A tooltip size as a CSS length: a number, or a string that is only a number,
# gets "px"; any other string is used as is.
.css_length <- function(v) {
  if (is.null(v)) {
    return(NULL)
  }
  v <- trimws(as.character(v))
  if (grepl("^[+]?([0-9]+[.]?[0-9]*|[.][0-9]+)([eE][-+]?[0-9]+)?$", v)) {
    v <- paste0(v, "px")
  }
  v
}

# Is `x` a colour the tooltip style takes: one R knows (col2rgb), or a CSS
# colour string the browser reads (hex, a colour function, a keyword, a
# custom property)? The value ends up in a CSS custom property that
# `background` reads, so anything that could load a resource or close the
# declaration (a url(), an image function, `;`, braces, quotes, escapes) is
# refused: a simple colour function takes no nested parentheses, and the
# nesting forms (color-mix(), light-dark(), var()) none of those tokens.
.is_tooltip_colour <- function(x) {
  if (!is.character(x)) {
    return(
      !inherits(try(grDevices::col2rgb(x), silent = TRUE), "try-error")
    )
  }
  x <- tolower(trimws(x))
  if (grepl("[;{}\\\"'<>]|url[(]|image|element[(]|cross-fade", x)) {
    return(FALSE)
  }
  if (!inherits(try(grDevices::col2rgb(x), silent = TRUE), "try-error")) {
    return(TRUE)
  }
  grepl("^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$", x) ||
    grepl(
      "^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)[(][^()]*[)]$",
      x
    ) ||
    grepl("^(color-mix|light-dark|var)[(].*[)]$", x) ||
    x %in% c("currentcolor", "transparent", "rebeccapurple", "inherit")
}

# Validate a `tooltip_style` list: `NULL`, or a named list whose names are among
# background/color/fontsize/max_width and whose entries are single values; the
# two colours must be ones R or CSS knows.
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
    if (
      !is.null(v) && nm %in% c("background", "color") && !.is_tooltip_colour(v)
    ) {
      cli::cli_abort(
        c(
          "{.code {arg}${nm}} must be an R or CSS colour, not {.val {v}}.",
          i = "Use an R colour name, a hex code, or a CSS colour such as {.val rgba(0, 0, 0, 0.5)}."
        ),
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
#   elemAt   id -> the 0-based position of the grob's first element in the
#            element table, ONLY for grobs whose elements map to rows of their
#            own and sit there in one run (`.element_provenance()`)
#   elemRows id -> the source rows of its elements in element order, ONLY
#            where they differ from `byId`; also for a one-element grob with
#            no place in the table (an unkeyed fitted smooth)
#   elemOff  id -> 0-based cuts of those rows per element, ONLY where an
#            element draws other than exactly one row
#   srcOnly  the element-table positions (0-based) of elements keyed for
#            click-to-source alone, as runs `start, length, start, length, ...`
#            (`.source_only_runs()`): grobs vellumplot flags `source_keys`
#            (`inspect_source()` on a plot, or a composition cell, declaring
#            nothing else interactive). The runtime keeps those elements out
#            of hover and selection; every other element is as before.
# An untagged element (older vellumplot, no `source`) is the plot data.
# `element_ids` is the grob id of each element of the widget's element table.
# `scene` is the scene the widget compiled `x` to.
.vellumwidget_provenance <- function(
  x,
  src,
  element_ids = NULL,
  scene = NULL
) {
  if (!requireNamespace("vellumplot", quietly = TRUE)) {
    return(NULL)
  }
  with_values <- isTRUE(src$values)
  # The widget has compiled the plot already: a vellumplot that takes the
  # scene builds the payload from it rather than compile the plot again.
  build <- function() {
    if (!is.null(scene) && .has_payload_from_scene()) {
      from_scene <- getExportedValue(
        "vellumplot",
        "provenance_payload_from_scene"
      )
      return(from_scene(x, scene, values = with_values))
    }
    provenance_payload <- getExportedValue("vellumplot", "provenance_payload")
    provenance_payload(x, values = with_values)
  }
  # Click-to-source is an inspection aid on top of the plot: when its payload
  # can't be built the plot still renders, without it, and says why.
  pl <- tryCatch(
    build(),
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
  out <- c(out, .element_provenance(pl$elements, element_ids, names(by_id)))
  src_only <- .source_only_runs(pl$elements, element_ids)
  if (length(src_only)) {
    out$srcOnly <- I(src_only)
  }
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

# Does the installed vellumplot export `provenance_payload_from_scene()`?
.has_payload_from_scene <- function() {
  "provenance_payload_from_scene" %in% getNamespaceExports("vellumplot")
}

# The grob id (`data-vellum-id`) of each element of the widget's element
# table: the keyed rows of the scene model, as `.vellumwidget_elements()`
# keeps them.
.keyed_element_ids <- function(model) {
  el <- model$elements
  if (is.null(el) || !nrow(el)) {
    return(character(0))
  }
  as.character(el$id[!is.na(el$key)])
}

# The per-element half of the click-to-source payload, so a click resolves to
# the clicked element's rows rather than its whole grob's (a colour-mapped
# scatter is one grob). For each grob whose provenance counts elements with
# rows of their own (`n_elements`, from vellumplot) and whose elements form
# one run of that length in the element table: where the run starts
# (`elemAt`), its element rows when vellumplot lists them apart from the
# grob's `byId` rows (`elemRows`), and the cuts when an element draws other
# than one row (`elemOff`). A 50k-point scatter needs only its start: its
# rows are `byId`, one per point. A grob left out falls back to its whole
# rows in the runtime. `ids` are the grobs `byId` carries.
.element_provenance <- function(elements, element_ids, ids) {
  if (!length(elements)) {
    return(list())
  }
  runs <- if (length(element_ids)) {
    split(seq_along(element_ids), element_ids)
  } else {
    list()
  }
  at <- list()
  rows <- list()
  off <- list()
  for (e in elements) {
    id <- e$id
    n <- e$n_elements
    if (is.null(n) || !n || !id %in% ids) {
      next
    }
    pos <- runs[[id]]
    lined_up <- length(pos) == n && !any(diff(pos) != 1L)
    # A grob of one element that is not in the table (an unkeyed fitted
    # smooth) is still clicked by its grob id, so its rows ship without a
    # place.
    if (!lined_up && !(n == 1L && !length(pos))) {
      next
    }
    if (lined_up) {
      at[[id]] <- pos[[1L]] - 1L
    }
    if (!is.null(e$element_rows)) {
      rows[[id]] <- I(as.integer(e$element_rows))
    }
    if (!is.null(e$element_offsets)) {
      off[[id]] <- I(as.integer(e$element_offsets))
    }
  }
  out <- list()
  if (length(at)) {
    out$elemAt <- at
  }
  if (length(rows)) {
    out$elemRows <- rows
  }
  if (length(off)) {
    out$elemOff <- off
  }
  out
}

# The element-table positions (0-based) of the elements of grobs whose keys
# exist only for click-to-source (`source_keys` from vellumplot), as runs
# `start, length, ...`: a 50k-point source-only scatter is one run.
.source_only_runs <- function(elements, element_ids) {
  ids <- unlist(lapply(elements, function(e) {
    if (isTRUE(e$source_keys)) e$id
  }))
  if (!length(ids) || !length(element_ids)) {
    return(integer(0))
  }
  pos <- which(element_ids %in% ids) - 1L
  if (!length(pos)) {
    return(integer(0))
  }
  brk <- c(TRUE, diff(pos) != 1L)
  starts <- pos[brk]
  lens <- diff(c(which(brk), length(pos) + 1L))
  as.integer(rbind(starts, lens))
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
