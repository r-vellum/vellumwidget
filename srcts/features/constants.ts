// Fixed tuning constants shared by the feature modules.

// Above this many elements, dim on hover via the holder's opacity + a clone
// overlay (O(hovered)) rather than the CSS rule that restyles every keyed node.
export const DIM_OVERLAY_MIN = 2000;
// Cap on how many selection rings to draw: a huge brush selects thousands of
// points, and drawing a ring per point would reintroduce the DOM blowup raster
// mode exists to avoid. The selection set itself is always fully tracked and
// reported; only the on-canvas rings are bounded.
export const OVERLAY_MARK_CAP = 2000;
// How many bbox-shortlisted candidates the exact pass ranks. A bbox distance
// never exceeds the true distance, so the shortlist cannot miss anything in
// range; the cap only bounds the work when many boxes are equally close (a
// pile of long lines whose boxes all contain the cursor). Well above the
// number of marks that overlap one cursor position in practice.
export const PICK_CANDIDATES = 256;
// Exact mid-zoom canvas (VW-15): above this many marks in view, redrawing
// them every wheel tick costs more than a frame (500k points: ~200 ms), so
// during a gesture the scaled mark image stands in and the exact redraw waits
// for the zoom to settle (SETTLE_MS without another view change).
export const LIVE_DRAW_MAX = 50000;
export const SETTLE_MS = 120;
// VW-89: a legend swatch's single click waits this long (ms) for a second
// click before it toggles the series, so a double-click isolates it without
// first hiding it (plotly defers its legend click the same way).
export const LEGEND_DBLCLICK_MS = 300;
// The default maximum zoom (VW-44, `render_options(max_zoom =)`): at 100x one
// step of vellum's 0.01 px SVG coordinate grid, and the display list's compact
// coordinates' 0.005 px error bound doubled, is one screen pixel, so a mark is
// still drawn within half a pixel of where it belongs. Past that, zooming only
// magnifies rounding.
export const DEFAULT_MAX_ZOOM = 100;
// --- raster-mode feedback (rings drawn on the overlay, index-driven) ---
export const SVGNS = "http://www.w3.org/2000/svg";
// Unified tooltip: one box listing every mark in the hovered column, one row
// per mark (its tooltip, or its key). Rows are capped so a dense column can't
// build a runaway box.
export const TIP_MULTI_CAP = 30;
// --- toolbar ---
// The drag modes enabled for this widget, in cycle order (selection tools
// adjacent, then pan). The toolbar's mode button cycles through this list.
export const MODE_ICON: Record<string, string> = { brush: "▭", lasso: "◌", pan: "✋" };
export const MODE_LABEL: Record<string, string> = { brush: "brush-select", lasso: "lasso-select", pan: "pan" };
// A flagged run's marks in a panel with no transform of its own are clipped
// to their record boxes, grown by this many scene px for antialiasing (VW-34).
export const RUN_BOX_PAD = 2;
// vellumplot's static axis groups: "axis-x-<col>" / "axis-y-<row>" (and the
// secondary "axis-x2-*" / "axis-y2-*"), scoped by composition cell or inset
// since VP-204 ("cell-2-axis-x-3", "cell-2-inset-1-axis-y-2"). Match both, so
// an older vellumplot's unscoped names still work.
export const AXIS_GROUPS =
  '[data-vellum-panel^="axis-x"], [data-vellum-panel^="axis-y"], ' +
  '[data-vellum-panel*="-axis-x"], [data-vellum-panel*="-axis-y"]';
export const AXIS_TEXT =
  '[data-vellum-panel^="axis-x"] text, [data-vellum-panel^="axis-y"] text, ' +
  '[data-vellum-panel*="-axis-x"] text, [data-vellum-panel*="-axis-y"] text';
// The y axis titles: "axis-title-y" / "axis-title-y2", scoped the same way.
export const AXIS_TITLE_Y =
  '[data-vellum-panel^="axis-title-y"], [data-vellum-panel*="-axis-title-y"]';
// An axis group's name, scoped or not: x vs y, and secondary.
export const AXIS_X_RE = /(^|-)axis-x/;
export const AXIS_SEC_RE = /(^|-)axis-[xy]2-/;
export const AXIS_TITLE_Y2_RE = /(^|-)axis-title-y2/;
