#' Drive an already-rendered widget from the Shiny server
#'
#' `vellumwidget_proxy()` is the server-to-client counterpart of the input
#' read-back documented in [vellumwidget-shiny]. It returns a lightweight handle to a
#' widget that is **already on the page**, so the server can change what the
#' widget shows --- set the selection, cross-filter it, zoom it --- **without
#' re-rendering** it (no `renderVellumwidget()` round-trip, no full redraw, no lost
#' pan/zoom). This mirrors `leaflet::leafletProxy()` / `DT::dataTableProxy()` /
#' `plotly::plotlyProxy()`.
#'
#' Call it inside an `observe()` / `observeEvent()` with the same `outputId` you
#' gave [vellumwidgetOutput()], then pipe the handle through one or more of the verbs
#' below. Each verb sends a single custom message to the browser and returns the
#' proxy invisibly, so calls chain with the pipe. A call that reaches the page
#' before the widget has rendered (an observer running in the same flush as
#' the output's first render) waits for that render and applies after it.
#'
#' \describe{
#'   \item{[vw_select()]}{Replace the widget's selection with `keys` (the
#'     element `data_id`s; a key of any row of a line series selects that
#'     series). Selecting projects across a mark's `hover_group` and
#'     propagates to any linked / crosstalk widgets, exactly as a user click
#'     would, and updates `input$<id>_selected`, which reports the same keys
#'     crosstalk gets: a selected line series as all its rows, never a legend
#'     swatch.}
#'   \item{[vw_clear_selection()]}{Clear the selection.}
#'   \item{[vw_filter()]}{Cross-filter: show only the elements whose key is in
#'     `keys` and dim/hide the rest (display tier --- the data is untouched).
#'     A line, path or polygon series stays while any of its rows is in
#'     `keys`. In raster mode without the display list (see
#'     [render_options()]) the filter changes nothing: the marks stay visible
#'     and pickable.}
#'   \item{[vw_clear_filter()]}{Remove the filter (show everything).}
#'   \item{[vw_zoom()]}{Zoom/pan the view to frame the elements in `keys`.}
#'   \item{[vw_zoom_range()]}{Zoom to a range in data units.}
#'   \item{[vw_reset_zoom()]}{Restore the original (full) view.}
#'   \item{[vw_brush()], [vw_clear_brush()]}{Brush a range in data units, as a
#'     drag would, or clear it.}
#'   \item{[vw_legend_hide()], [vw_legend_mute()], [vw_legend_show()]}{Hide,
#'     mute or show legend series; `input$<id>_legend` reports the result
#'     once the Shiny cycle that sent them ends.}
#'   \item{[vw_color_range()]}{Set the continuous colourbar filter's range.}
#'   \item{[vw_anim_play()], [vw_anim_pause()], [vw_anim_seek()]}{Drive an
#'     animated widget.}
#' }
#'
#' All keys are the element **data keys** --- the `data_id` a `vellumplot` mark
#' declares --- the same identifiers you receive back through `input$<id>_selected`
#' and friends.
#'
#' @param outputId The id of the [vellumwidgetOutput()] to control (the un-namespaced
#'   id, as passed to `vellumwidgetOutput()`; module namespacing is handled for you).
#' @param session The Shiny session; defaults to the current reactive domain, so
#'   you rarely pass it explicitly.
#' @return An object of class `"vellumwidget_proxy"` (invisibly from the verbs), to be
#'   piped into [vw_select()] and the other proxy verbs.
#' @seealso [vw_select()], [vw_filter()], [vw_zoom()]; [vellumwidgetOutput()] and
#'   [vellumwidget-shiny] for reading interactions back.
#' @examples
#' \dontrun{
#' library(shiny)
#' server <- function(input, output, session) {
#'   output$plot <- renderVellumwidget(my_widget)
#'   # A server-side control drives the plot without redrawing it:
#'   observeEvent(input$highlight, {
#'     vellumwidget_proxy("plot") |> vw_select(input$highlight)
#'   })
#'   observeEvent(input$reset, {
#'     vellumwidget_proxy("plot") |> vw_clear_selection() |> vw_reset_zoom()
#'   })
#' }
#' }
#' @export
vellumwidget_proxy <- function(outputId, session = NULL) {
  if (is.null(session)) {
    if (!requireNamespace("shiny", quietly = TRUE)) {
      stop(
        "`vellumwidget_proxy()` requires the 'shiny' package.",
        call. = FALSE
      )
    }
    session <- shiny::getDefaultReactiveDomain()
  }
  if (is.null(session)) {
    stop(
      "`vellumwidget_proxy()` must be called from within a Shiny session ",
      "(no reactive domain found).",
      call. = FALSE
    )
  }
  if (!is.character(outputId) || length(outputId) != 1L || is.na(outputId)) {
    stop("`outputId` must be a single output id string.", call. = FALSE)
  }
  structure(
    list(
      # The widget's DOM id: `session$ns()` prepends the module namespace when
      # called inside a Shiny module, and is the identity at the top level.
      id = session$ns(outputId),
      session = session
    ),
    class = "vellumwidget_proxy"
  )
}

# Send one proxy command to the browser. The JS runtime routes `method`/`args`
# to the matching client action (see registerProxyHandler() in
# tools/js/srcts/shiny.ts, the "vellumwidget-calls" handler).
.vw_proxy_call <- function(proxy, method, args = NULL) {
  if (!inherits(proxy, "vellumwidget_proxy")) {
    stop(
      "`proxy` must be a `vellumwidget_proxy` from `vellumwidget_proxy()`.",
      call. = FALSE
    )
  }
  msg <- list(id = proxy$id, method = method)
  if (!is.null(args)) {
    msg$args <- args
  }
  proxy$session$sendCustomMessage("vellumwidget-calls", msg)
  invisible(proxy)
}

# Normalise a keys argument to a plain character vector (never NULL): the
# selection/filter/zoom verbs all speak in element data keys.
.vw_keys <- function(keys, arg = "keys") {
  if (is.null(keys)) {
    return(character(0))
  }
  if (!is.atomic(keys)) {
    stop(
      sprintf("`%s` must be a character vector of element keys.", arg),
      call. = FALSE
    )
  }
  as.character(keys)
}

#' Proxy verbs: drive a rendered widget from the server
#'
#' Pipe a [vellumwidget_proxy()] handle through these to change what an
#' already-rendered widget shows, without re-rendering it. Each sends one message
#' to the browser and returns the proxy invisibly, so they chain.
#'
#' @param proxy A [vellumwidget_proxy()].
#' @param keys Character vector of element **data keys** (the `data_id`s a
#'   `vellumplot` mark declares). For [vw_select()]/[vw_filter()] an empty vector is
#'   meaningful (select nothing / hide everything); use [vw_clear_selection()] /
#'   [vw_clear_filter()] to *remove* a selection or filter. For [vw_zoom()] an empty
#'   vector resets to the full view. [vw_select()] and [vw_zoom()] read keys
#'   the same way: in a composition a `data_id` stands for its mark in every
#'   cell, and a row's key for the line, path or polygon that draws it.
#' @param x,y Ranges in data units on the plot's `x` and `y` aesthetics (an
#'   aesthetic left `NULL` spans the whole panel): a length-2 numeric, `Date`
#'   or `POSIXct` `c(lo, hi)` on a continuous, date or date-time axis, or the
#'   levels to cover (a character vector or factor, any length) on a discrete
#'   one. Discrete levels are matched as text: give them as character (a
#'   numeric vector is read as a continuous range, so `c(4, 6)` on a factor
#'   axis of `cyl` does nothing; use `c("4", "6")`). Under `coord_flip()` `x` is still the `x` aesthetic, drawn
#'   vertically. Give at least one.
#' @param panel The panel the ranges apply to, by its id as
#'   `input$<id>_zoom$panels` and `input$<id>_brush$panel` name it
#'   (`"panel-1-1"`, `"cell-2-panel-1-1"`, ...). `NULL` (default) takes the
#'   first panel the ranges map onto.
#' @param series Legend series: `"<aesthetic>:<value>"` (`"colour:4"` is
#'   written `"color:4"`), or a bare value, which stands for that value in
#'   every legend. For [vw_legend_show()] `NULL` (default) shows every series.
#' @param range A length-2 numeric `c(lo, hi)` in the colour scale's data
#'   units, clamped to the colourbar; `NULL` resets the filter to the whole
#'   bar.
#' @param frame The animation frame to show, counting from 1 (clamped to the
#'   frames there are). Seeking pauses playback.
#' @return The `proxy`, invisibly (for piping).
#' @details
#' [vw_brush()] brushes as a drag over that range would: when the plot
#' declares a `vellumplot::select_interval()` the selection takes the range by
#' data value (and drives its conditions, filters and binds); otherwise the
#' marks inside the range are selected. `input$<id>_selected` follows, but
#' `input$<id>_brush` reports only the user's own brushes, so an observer of
#' it can call [vw_brush()] without looping. [vw_clear_brush()] clears the
#' brush and the selection, as a click on empty space does.
#'
#' [vw_zoom_range()] shows exactly the given range (an aesthetic without one
#' keeps its full extent), within `render_options(max_zoom =)`.
#'
#' The legend verbs work under every `legend_click` policy of [as_widget()]:
#' a hidden series' marks are removed, a muted one's faded, and its swatch is
#' dimmed. A user's click on the swatch then toggles it under the widget's
#' policy. `input$<id>_legend` reports the state per legend (see
#' [vellumwidget-shiny]) once the observer's reactive cycle is done, so
#' legend verbs chained in one observer (`vw_legend_show() |>
#' vw_legend_hide("6")`) report the state the last of them leaves, once.
#' Should the page never hear that the cycle ended, the report goes out at
#' the start of the next cycle, or after 10 seconds at the latest.
#'
#' [vw_color_range()] needs the interactive colourbar of an SVG-mode widget
#' with a continuous colour legend; it updates `input$<id>_colorfilter`. The
#' animation verbs act on an animated widget (`vellumplot::animate()`) and do
#' nothing on any other.
#' @seealso [vellumwidget_proxy()]
#' @name vellumwidget-proxy-verbs
NULL

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_select <- function(proxy, keys) {
  .vw_proxy_call(proxy, "select", .vw_keys(keys))
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_clear_selection <- function(proxy) {
  .vw_proxy_call(proxy, "clearSelection")
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_filter <- function(proxy, keys) {
  .vw_proxy_call(proxy, "filter", .vw_keys(keys))
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_clear_filter <- function(proxy) {
  .vw_proxy_call(proxy, "clearFilter")
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_zoom <- function(proxy, keys) {
  .vw_proxy_call(proxy, "zoom", .vw_keys(keys))
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_reset_zoom <- function(proxy) {
  .vw_proxy_call(proxy, "resetZoom")
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_zoom_range <- function(proxy, x = NULL, y = NULL, panel = NULL) {
  .vw_proxy_call(proxy, "zoomRange", .vw_range_args(x, y, panel))
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_brush <- function(proxy, x = NULL, y = NULL, panel = NULL) {
  .vw_proxy_call(proxy, "brush", .vw_range_args(x, y, panel))
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_clear_brush <- function(proxy) {
  .vw_proxy_call(proxy, "clearBrush")
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_legend_hide <- function(proxy, series) {
  .vw_proxy_call(proxy, "legend", .vw_legend_args(series, "hidden"))
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_legend_mute <- function(proxy, series) {
  .vw_proxy_call(proxy, "legend", .vw_legend_args(series, "muted"))
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_legend_show <- function(proxy, series = NULL) {
  .vw_proxy_call(proxy, "legend", .vw_legend_args(series, "shown", TRUE))
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_color_range <- function(proxy, range) {
  if (!is.null(range)) {
    range <- sort(as.numeric(.check_lo_hi(range, "range")))
  }
  # NULL sends no `args`, which resets the range.
  .vw_proxy_call(proxy, "colorRange", range)
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_anim_play <- function(proxy) {
  .vw_proxy_call(proxy, "animPlay", TRUE)
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_anim_pause <- function(proxy) {
  .vw_proxy_call(proxy, "animPlay", FALSE)
}

#' @rdname vellumwidget-proxy-verbs
#' @export
vw_anim_seek <- function(proxy, frame) {
  frame <- .check_number(frame, "frame", min = 1)
  # The runtime counts frames from 0.
  .vw_proxy_call(proxy, "animSeek", as.numeric(round(frame)) - 1)
}

# One aesthetic's range as the runtime reads it: `list(lo, hi)` (with the
# epoch `unit` of a Date or POSIXct), or `list(levels)` for a discrete axis.
.vw_range <- function(r, arg, call = parent.frame()) {
  if (is.null(r)) {
    return(NULL)
  }
  if (is.factor(r) || is.character(r)) {
    # I(): a single level stays an array in the JSON.
    return(list(levels = I(.check_values(r, arg, call = call))))
  }
  r <- .check_lo_hi(r, arg, dates = TRUE, call = call)
  unit <- if (inherits(r, "Date")) {
    "day"
  } else if (inherits(r, "POSIXt")) {
    "second"
  }
  v <- sort(as.numeric(r))
  out <- list(lo = v[[1L]], hi = v[[2L]])
  if (!is.null(unit)) {
    out$unit <- unit
  }
  out
}

.vw_range_args <- function(x, y, panel, call = parent.frame()) {
  if (is.null(x) && is.null(y)) {
    cli::cli_abort("Give a range in {.arg x}, {.arg y} or both.", call = call)
  }
  out <- list(
    x = .vw_range(x, "x", call = call),
    y = .vw_range(y, "y", call = call)
  )
  if (!is.null(panel)) {
    out$panel <- .check_string(panel, "panel", allow_null = FALSE, call = call)
  }
  out[!vapply(out, is.null, logical(1))]
}

.vw_legend_args <- function(
  series,
  state,
  allow_null = FALSE,
  call = parent.frame()
) {
  if (is.null(series) && allow_null) {
    return(list(state = state))
  }
  series <- .check_values(series, "series", numeric = TRUE, call = call)
  list(series = I(series), state = state)
}
