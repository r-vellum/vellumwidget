// The widget's shared mutable state: one object, created per widget, that the
// feature modules take.

import type { BoundDomain } from "./binds";
import type { DisplayList } from "./dlist";
import type Flatbush from "flatbush";
import type { Geom, GeometryPayload } from "./geometry";
import type { CrosstalkHandle, ViewFraction } from "./linking";
import type { IntervalRange } from "./scales";
import type { Pt } from "./spatial";
import type { AzPanel, Bbox, ColorbarInfo, CondLook, ElemMeta, InteractionSpec, MarkColors, Options, PanelInfo, PanelRect, Payload, Provenance, ViewBox } from "./types";
import type { PanTransform } from "./viewbox";
import type { RunPatch, RunSplit } from "./features/runStyle";
import { DEFAULT_MAX_ZOOM } from "./features/constants";

// The widget's state is split by how long it lives. The shell lasts as long
// as the widget: the DOM scaffolding built by the first render and reused by
// every later one, the linking handles, the timers their features clear, and
// revision counters that caches compare against (they only ever grow, so a
// cache never mistakes a new render's state for an old one). Everything else
// describes one render and is rebuilt from createRenderState() by each
// renderValue(), so nothing a feature forgets to reset outlives its scene.
export interface WidgetShell {
  // The widget's root element (the htmlwidgets container).
  el: HTMLElement;
  // Cross-module function table: every feature function another module (or
  // the factory) calls, installed once per widget by the feature factories.
  fx: WidgetFns;
  tip: HTMLDivElement;
  brushBox: HTMLDivElement;
  holder: HTMLElement | null;
  stage: HTMLElement | null; // shrink-wraps the base svg; overlays fill it
  selRev: number; // bumped whenever the selection is re-applied (the raise order is cached by it)
  hoverRAF: number; // rAF handle throttling the nearest-mark scan
  dimLayer: SVGSVGElement | null; // overlay carrying the crisp hovered clones
  crosshairLayer: SVGSVGElement | null; // overlay carrying the guide rule(s)
  msRev: number; // bumped whenever the per-mark style state (msFlags ...) changes (the GL painter's colour cache)
  // Crisp-zoom canvas: when the view is zoomed in, the base image would
  // upscale and blur, so the points are redrawn crisp on this canvas from data
  // sampled off the base raster (centre + radius from the index bbox, colour from
  // the rendered pixel). Falls back to image-only when no 2D context is available.
  canvasEl: HTMLCanvasElement | null;
  ctx: CanvasRenderingContext2D | null;
  liveRegion: HTMLElement | null; // aria-live announcer
  // Linking state.
  selfToken: {}; // identity on the own bus
  joinedGroup: string | null; // the own-bus group currently joined (re-joined when a render changes it)
  ctGroup: string | null; // the crosstalk group the handles below belong to
  unwatchRemoval: (() => void) | null; // stops the page-removal watcher for el
  ctSel: CrosstalkHandle | null; // crosstalk selection handle
  ctFilt: CrosstalkHandle | null; // crosstalk filter handle
  // Tooltip timers; hideTip() clears both.
  tipShowTimer: number; // pending delayed reveal
  tipHideTimer: number; // pending sticky hide grace
  // The features' reset() and teardown() hooks, gathered by the factory.
  life: Lifecycle;
}

export interface RenderState {
  svgEl: SVGSVGElement | null;
  toolbarEl: HTMLElement | null;
  // Overview navigator (opt-in): a strip below the plot with a draggable window
  // marking the visible x-range. Built once per render when opts.navigator.
  navEl: HTMLElement | null;
  navUrl: string | null; // the mini-render's blob URL until its image loads
  navWindow: HTMLElement | null;
  // Continuous colorbar filter: the descriptor + its overlay layer, the current
  // selected value range (null = full), and the set of marks currently filtered
  // out (dimmed + inert), so hit-testing skips them like any other filter.
  colorbar: ColorbarInfo | null;
  colorbarLayer: SVGSVGElement | null;
  // Declarative interactivity (spec-driven): the interaction block + derived
  // indexes. `condTagElems` maps a condition tag ("<sel>:<aes>", or "<sel>:<aes>@<layer>") to the keys carrying it;
  // `lastHoverKeys` is the current hover set (a hover-triggered selection reads
  // it). Reset per render; empty when the plot declares no interaction.
  interactions: InteractionSpec | null;
  // Click-to-source (from inspect_source()): rows per grob id, read on click.
  provenance: Provenance | null;
  condTagElems: Record<string, string[]>;
  // Per tag, each tagged key's own `if_false` colour (aligned with
  // `condTagElems[tag]`, null where it has none), or null when no key has one.
  condTagVals: Record<string, (string | null)[] | null>;
  filtSelElems: Record<string, string[]>; // filter selection -> keys of its target view
  joinOf: Record<string, string>; // key -> cross-view join id (compositions)
  // A composition (its panels name their cell): only then do joins
  // speak for the marks to crosstalk, the bus, vw_select() and Shiny.
  composition: boolean;
  // A composition of cells ("cell-<k>"), not just a plot drawing
  // another plot as a mark ("mark-<m>"): only then do `_click` and `_brush`
  // carry the marks' own keys (`element`, `elements`) to tell cells apart.
  cellComposition: boolean;
  byJoin: Record<string, string[]>; // join id -> the element keys carrying it (compositions)
  // The data ids the widget draws (a mark's join, else its key; a
  // multi-row mark's row joins, else its row keys), legend swatches aside.
  dataIds: Record<string, boolean>;
  // The id of the last linked selection applied, so the same message
  // arriving over both the bus and crosstalk is applied once.
  linkedMsg: string | null;
  // Row key -> the keys of the multi-row marks (line, path, polygon
  // series) that draw that row, from their `row_keys`. Empty without any.
  rowOwners: Record<string, string[]>;
  // Key -> the row keys (and the rows' joins) of every element with
  // that key that ships them, unioned, so element order never matters.
  rowKeysOf: Record<string, string[]>;
  rowJoinsOf: Record<string, string[]>;
  lastHoverKeys: string[];
  // What the last full pointer-hover pass drew: the hover mode, the primary key
  // and the highlighted set, joined. A move that resolves to the same signature
  // only re-places the tooltip. Emptied whenever anything else could have
  // changed the drawn hover (a clear, a render, a view change, a keyboard hover).
  hoverSig: string;
  // True while any hover feedback may be on screen; clearHover is a no-op when
  // false, so moving through empty space doesn't re-clear an idle plot.
  hovering: boolean;
  // Hover calibration cache: one client->scene fit per data panel, in
  // svg-local px, valid for the svg box size it was measured at. Dropped on a
  // render, a view change, a resize, or a legend/filter change.
  calib: CalibCache | null;
  colorRange: { a: number; b: number } | null;
  colorHiddenSet: Record<string, boolean>;
  meta: Record<string, ElemMeta>;
  groups: Record<string, string[]>;
  // Graph adjacency, reconstructed once per render from edge source/target meta
  // (empty for a non-graph scene): node -> its incident edge keys, node -> its
  // neighbour node keys, edge -> its two endpoint node keys. Drives neighbour
  // highlighting (linkedKeys) without any per-node link list in the payload.
  incidentEdges: Record<string, string[]>;
  neighbourNodes: Record<string, string[]>;
  edgeEndpoints: Record<string, [string, string]>;
  // The select_neighbours() projection, if declared (else null): a node/edge
  // gesture expands to its graph neighbourhood.
  neighbourExpand: { degree: number; edges: boolean } | null;
  legendIndex: Record<string, string[]>; // series key -> member element keys
  legendSwatch: Record<string, string[]>; // series key -> its legend swatch element keys
  legendOff: Record<string, boolean>; // series toggled off via a legend-click (hide/mute)
  // How a series turned off by vw_legend_hide()/vw_legend_mute() shows,
  // overriding the widget's legend_click policy for that series.
  legendMode: Record<string, "hide" | "mute">;
  legendReported: string | null; // the last `_legend` value sent (JSON), to send only changes
  legendReportQueued: boolean; // a server-set state waits for the Shiny cycle to end before it is reported
  // A swatch's single click waits out the double-click window before
  // toggling, so a double-click isolates without first hiding the series.
  legendClickTimer: ReturnType<typeof setTimeout> | null; // the pending single-click toggle
  legendClickSeries: string | null; // the series that toggle is for
  legendBeforeClick: Record<string, boolean> | null; // legendOff as the double-click's first click found it
  hiddenKeySet: Record<string, boolean>; // member keys currently hidden (legendClick="hide")
  filteredKeySet: Record<string, boolean>; // keys hidden by a cross-filter (crosstalk / vw_filter)
  emptySwatchSet: Record<string, boolean>; // legend swatches whose whole series a cross-filter hides: dimmed and inert
  srcOnly: Record<string, boolean>; // keys of elements keyed for click-to-source alone (sourceOnlySet()): inert, but clickable for their rows
  elements: ElemMeta[];
  panels: PanelInfo[]; // cartesian data panels with scale descriptors (data-space mapping)
  panelRects: PanelRect[]; // every panel's device-px rect, described or not
  selected: Record<string, boolean>;
  nodesByKey: Record<string, Element[]>; // key -> SVG nodes (built once per render)
  // Spatial index over element bboxes (built once per render), so nearest-mark
  // hover and brush hit-testing are O(log n)/O(k) instead of O(n) linear scans —
  // the per-frame cost that made hover laggy on a large plot. Falls back to the
  // pure scans when absent (0 bboxed elements).
  spatialIndex: Flatbush | null;
  indexToElem: number[]; // flatbush item id -> index into `elements`
  // True geometry per key, when the payload carries it. The R-tree over
  // boxes still does the shortlisting -- a bbox distance is never greater than
  // the true distance, so nothing within range is missed -- and these rank the
  // shortlist exactly. Empty when the payload has no `geometry` block (an older
  // payload, or a scene above the vertex limit), in which case picking stays
  // bbox-only exactly as before.
  geomByKey: Record<string, Geom[]>;
  gx: Float64Array;
  gy: Float64Array;
  haveGeometry: boolean;
  largeDim: boolean; // this render uses the overlay dim path
  // Unified-hover axis index (built once per render): element centres sorted by
  // x and by y, so the shared readout can seed off the nearest position on one
  // axis, plus the per-axis column tolerance (see columnTolerance).
  sortedCx: number[];
  sortedCxKeys: string[];
  sortedCy: number[];
  sortedCyKeys: string[];
  tolX: number;
  tolY: number;
  // Raster mode: the marks are a single base <image>, so there are no per-element
  // DOM nodes. Hover/click/brush resolve against the spatial index and draw
  // feedback rings into two overlay groups instead of toggling classes on marks.
  rasterMode: boolean;
  // Split render: where the mark-layer image went -- "pans" (one <use>
  // per panel pan group, so axis zoom carries it), "root" (one image over the
  // whole scene), or null (no split: the base image carries marks and furniture).
  marksLayer: "pans" | "root" | null;
  // Paint-order split: the furniture vellum painted after the marks,
  // an overlay svg above the marks canvas (pointer-events: none). Its pan
  // groups mirror the base svg's transforms; null when nothing is above.
  aboveEl: SVGSVGElement | null;
  // The decoded marks-only display list, or null when none shipped.
  dl: DisplayList | null;
  // The raster mark tier: the mark PNG ("overview"), the exact canvas
  // ("mid") or real keyed SVG nodes for the visible marks ("detail").
  markTier: "overview" | "mid" | "detail";
  // Per-mark style state for the node-less raster tiers
  // (features/markState.ts), indexed by display-list key id.
  msFlags: Uint8Array | null;
  msColor: Uint32Array | null;
  msCond: Uint32Array | null;
  msPalette: string[];
  // Per key, 0 or 1 + an index into msAlphaPal: the opacity of a key
  // dimmed by an alpha condition's if_false (MS_DIM; 0 = the theme dim).
  msAlpha: Uint16Array | null;
  msAlphaPal: number[];
  msActive: boolean; // any mark dimmed, recoloured, muted or hidden
  msDimAlpha: number;
  // The flagged runs' SVGs (payload$flagged$svg), restyled into images
  // by features/runStyle.ts; null without them.
  runSvg: string[] | null;
  detailGroups: SVGGElement[]; // the detail tier's node groups (one per pan group)
  detailKeys: string[]; // the keys materialised in the detail tier
  selGroup: SVGGElement | null; // persistent selection rings
  hovGroup: SVGGElement | null; // transient hover ring(s)
  ptCx: Float64Array | null; // sampled point centres (viewBox space)
  ptCy: Float64Array | null;
  ptRad: Float64Array | null; // sampled point radii (viewBox units)
  ptRGB: Uint8Array | null; // packed [r,g,b,a, r,g,b,a, …] per sampled point
  ptShape: Uint8Array | null; // per sampled point its marker (vellum's shape code, 0 = circle), or null: all round
  ptHollow: Uint8Array | null; // per sampled point 1 when it is stroke-only (a transparent fill), or null: none
  ptN: number; // number of sampled (drawable) points
  ptAllRound: boolean; // every sampled point is a round mark (the canvas draws it exactly)
  opts: Options;
  // --- accessibility state ---
  tableEl: HTMLElement | null; // hidden data-table fallback
  focusables: { key: string; node: Element }[]; // roving-tabindex marks, in draw order
  focusIdx: number; // index into focusables of the currently-focused mark, or -1
  focusHold: boolean; // marks are being moved: their focus / blur handlers stand down
  vb0: ViewBox | null; // original viewBox (for reset)
  vb: ViewBox | null; // current viewBox
  // Axis-aware zoom (opt-in). When active, applyViewBox scales `panGroup` by T
  // instead of moving the base viewBox, and hit-testing routes through panToView.
  azPanels: AzPanel[]; // the zoomable panels (the first is the reference frame of `vb`)
  panGroup: SVGGElement | null; // the first panel's pannable group (transformed by T)
  axisZoomActive: boolean; // opt-in on + every cartesian panel pannable with re-tickable axes
  retickLayer: SVGSVGElement | null; // overlay carrying re-ticked axis labels (fixed at vb0)
  anchorPanel: AzPanel | null; // the panel a press started in (pins the gesture's frame)
  // Range-navigator x-only zoom: with the navigator on, zoom/pan is 1-D along x
  // (the selected x-range fills the width; the full y-range stays on screen), the
  // way a time-series range selector behaves. Implemented as a non-uniform
  // (`preserveAspectRatio="none"`) view with y pinned to the full extent.
  xZoom: boolean;
  axisStyle: { textFill: string; fontFamily: string; fontSize: number; gridStroke: string; gridWidth: number };
  mode: "brush" | "pan" | "lasso";
  lastBrush: Bbox | null; // last brushed region (user coords)
  // Active interval selections (select_interval()), by name: the member keys and
  // the brushed data range (null when it fell back to pixel hit-testing).
  intervals: Record<string, { keys: string[]; range: IntervalRange | null }>;
  // Scale binds (bind_scale()): each bound panel's visible native domain, keyed
  // by panel name, and the selection driving it. `bindGuard` blocks re-entry
  // while a bind redraws the view.
  scaleBinds: Record<string, BoundDomain>;
  scaleBoundBy: Record<string, string>;
  bindGuard: boolean;
  // Per-cell zoom: with binds in a composition each cell keeps its own
  // view. `vb` is the active cell's; the others park theirs here by cell id.
  cellViews: Record<string, ViewBox>;
  activeCell: string | null;
  intervalEl: SVGRectElement | null; // the persistent brush band (in crosshairLayer)
  intervalBand: Bbox | null; // that band in scene (device-px) coords
  // Further band rects when the band spans several axis-zoomed panels, one per
  // panel through its own transform; `intervalEl` is the first.
  intervalExtra: SVGRectElement[];
  // The band's per-panel parts (scene coords, each in its panel's frame) when
  // several panels share the brush; null when one owns it.
  intervalParts: { p: PanelInfo; rect: Bbox }[] | null;
  lassoPts: Pt[]; // in-progress lasso path (user/viewBox coords)
  lassoBase: Pt[]; // the same path in the fixed base frame (multi-panel axis zoom only)
  lassoEl: SVGPolygonElement | null; // the drawn lasso outline (in crosshairLayer)
  // Linking.
  group: string | null; // own-bus group
  receivingView: boolean; // applying a peer's linked view (suppresses re-broadcast)
  // --- pointer interaction (hover + drag: brush or pan; touch pinch-zoom) ---
  // Pointer events unify mouse, touch, and pen, so one code path drives desktop
  // and mobile. Active pointers are tracked so two down at once = pinch-zoom.
  down: { cx: number; cy: number; ux: number; uy: number } | null;
  dragging: "" | "brush" | "pan" | "lasso";
  movedDuringDrag: boolean;
  pointers: Map<number, { cx: number; cy: number }>;
  pinchDist: number; // > 0 while a two-pointer pinch is in progress
  sourcePopover: HTMLElement | null;
}

export type WidgetState = WidgetShell & RenderState;

// What a feature factory may give the factory besides its functions:
// reset() drops what the feature built for the current render (its DOM,
// pending timers, an unfinished gesture); renderValue() runs it before the
// render state is rebuilt. teardown() gives back what outlives the page
// when the widget's element leaves it.
export interface FeatureHooks {
  reset?: () => void;
  teardown?: () => void;
}

export interface Lifecycle {
  reset: () => void;
  teardown: () => void;
}

// A per-axis linear map from svg-local px to scene (device-px) coordinates.
export interface CalibFit { sx: number; ox: number; sy: number; oy: number }

// One calibration group: a data panel (or the whole scene when the payload has
// no panels) and its fit, null when its marks could not be measured.
export interface CalibGroup {
  panel: PanelInfo | null;
  az: AzPanel | null;
  fit: CalibFit | null;
}

export interface CalibCache { w: number; h: number; groups: CalibGroup[] }

export interface WidgetFns {
  a11yLabel: (k: string) => string;
  addClassForKeys: (keys: string[], cls: string) => void;
  announce: (msg: string) => void;
  applyAspect: () => void;
  applyFilter: (showKeys: string[] | null, byKey?: boolean) => void;
  applyIntervalBrush: (rect: Bbox, base?: Bbox | null) => { keys: string[]; band: Bbox; fields: Record<string, unknown>; cleared?: boolean } | null;
  applyLegend: (fromServer?: boolean) => void;
  applyScaleBinds: () => void;
  boundT: (a: AzPanel, t: PanTransform) => PanTransform;
  viewFor: (a: AzPanel) => ViewBox | null;
  focusCell: (cell: string | null | undefined) => void;
  focusCellAt: (clientX: number, clientY: number) => void;
  anyCellZoomed: () => boolean;
  syncScaleSelections: () => void;
  applyLinkedView: (v: ViewFraction) => void;
  applyPanTransforms: () => void;
  applyViewBox: () => void;
  availableModes: () => ("brush" | "lasso" | "pan")[];
  azMulti: () => boolean;
  azNearest: (x: number, y: number) => AzPanel | null;
  azT: (a: AzPanel) => PanTransform;
  brushDataFields: (bb: Bbox, base?: Bbox | null) => Record<string, unknown>;
  brushPanels: (bb: Bbox, base?: Bbox | null) => { hits: { p: PanelInfo; clip: Bbox }[]; primary: number };
  clientToBase: (clientX: number, clientY: number) => { x: number; y: number } | null;
  elemPanel: (e: ElemMeta) => string | null;
  elemPanelInfo: (e: ElemMeta) => PanelInfo | null;
  plainBrushKeys: (rect: Bbox, base: Bbox | null) => string[];
  brushKeysIn: (rect: Bbox) => string[];
  brushSelectable: (keys: string[], region: Bbox | Pt[]) => string[];
  buildColorbar: () => void;
  buildGeometry: (g: GeometryPayload | undefined) => void;
  buildHoverAxis: () => void;
  buildNavigator: () => void;
  buildSpatialIndex: () => void;
  buildToolbar: () => void;
  buildAnimControls: () => void;
  animState: () => { playing: boolean; frame: number; frames: number } | null;
  animPlay: (on: boolean) => void;
  animSeek: (k: number) => void;
  calibrateXform: (clientX: number, clientY: number) => CalibFit | null;
  sceneToClient: (x: number, y: number) => { x: number; y: number } | null;
  clearClass: (cls: string) => void;
  clearCrosshair: () => void;
  clearGroup: (g: SVGGElement | null) => void;
  clearHover: () => void;
  clearIntervals: () => boolean;
  clearLasso: () => void;
  clearPointData: () => void;
  clearSelection: () => void;
  clientToScene: (clientX: number, clientY: number) => { x: number; y: number };
  columnKeys: (primary: string, axis: "x" | "y") => string[];
  currentViewBox: () => ViewBox;
  dataRangeOf: (p: PanelInfo, dx0: number, dy0: number, dx1: number, dy1: number) => { x?: number[]; y?: number[]; panel: string } | null;
  distToElem: (x: number, y: number, e: ElemMeta) => number;
  drawCrosshair: (k: string, hm: "closest" | "x" | "y") => void;
  drawPoints: (stateOnly?: boolean) => void;
  condStatesBegin: () => boolean;
  condStateSet: (tag: string, tagged: string[], members: Record<string, boolean>, active: boolean, look: CondLook, own?: (string | null)[] | null, ownAlpha?: boolean) => void;
  updateMarkStates: () => void;
  keyIds: (keys: string[]) => Int32Array;
  restyleRuns: () => boolean;
  runPatch: (r: number) => RunPatch | null;
  runStyled: () => boolean[];
  runSplit: (r: number) => RunSplit | null;
  markSplitInDetail: (on: boolean) => void;
  constAnchor: (key: string) => { x: number; y: number } | null;
  constBox: (e: ElemMeta) => (Bbox & { sx: number; sy: number }) | null;
  drawSelFeedback: () => void;
  refreshSelected: () => void;
  showMarksLayer: (on: boolean) => void;
  hideCanvas: () => void;
  glState: () => { on: boolean; why: string | null };
  watchRemoval: () => void;
  exportMarksImage: (scale: number) => { href: string; x: number; y: number; w: number; h: number; layers?: { href: string; blend: string }[] } | null;
  scheduleTier: () => void;
  evalTier: () => void;
  ringMode: () => boolean;
  leaveDetail: () => void;
  azOverlayWrap: (node: Element, key: string) => Element;
  dropInert: (keys: string[]) => string[];
  elementsForKey: (k: string) => Element[];
  emitSource: (target: EventTarget | null, key?: string | null, at?: { x: number; y: number } | null) => void;
  ensureCanvas: () => void;
  fmtPan: (t: PanTransform) => string;
  focusRoving: (i: number) => void;
  hideHighlightOverlay: () => void;
  hideTip: () => void;
  moveTip: (clientX: number, clientY: number, anchorKey: string | null) => void;
  inert: (k: string, sourceOnly?: boolean) => boolean;
  lassoKeysIn: (poly: Pt[]) => string[];
  legendIsolate: (series: string) => void;
  legendPolicy: () => "select" | "hide" | "mute";
  legendToggle: (series: string) => void;
  legendOffMode: (series: string) => "hide" | "mute" | null;
  legendSet: (series: string[] | null, state: "hidden" | "muted" | "shown") => void;
  legendClick: (series: string) => void;
  legendDblClick: (series: string) => void;
  linkedKeys: (k: string) => string[];
  markKeys: (keys: string[]) => string[];
  markFocused: () => boolean;
  navToView: (xFrac: number, wFrac: number) => void;
  nearestAxisKey: (axis: "x" | "y", coord: number) => string | null;
  nearestKeyAt: (x: number, y: number, maxDist: number, accept?: (k: string) => boolean) => string | null;
  markUnder: (x: number, y: number, skip: (k: string) => boolean) => string | null;
  onClick: (ev: MouseEvent) => void;
  onDblClick: (ev: MouseEvent) => void;
  onDown: (ev: PointerEvent) => void;
  onHoverMove: (ev: MouseEvent) => void;
  onHoverLeave: () => void;
  onKey: (ev: KeyboardEvent) => void;
  onWheel: (ev: WheelEvent) => void;
  panelAt: (x: number, y: number) => PanelInfo | null;
  placeIntervalBand: () => void;
  proxyCall: (method: string, args: unknown) => void;
  reevaluateInteractions: () => void;
  hoverDriven: () => boolean;
  renderValue: (x: Payload) => void;
  panelClip: (name: string) => string | null;
  reportView: () => void;
  resetZoom: () => void;
  resize: () => void;
  retick: () => void;
  sampleBaseRaster: (colors?: MarkColors | null) => void;
  selectedKeys: () => string[];
  raiseSelected: () => void;
  raiseOrder: (dl: DisplayList) => Uint32Array | null;
  setColorRange: (a: number, b: number) => void;
  setHover: (k: string) => void;
  setHoverKeys: (keys: string[]) => void;
  setMode: (m: "brush" | "pan" | "lasso") => void;
  setSelection: (keys: string[]) => void;
  setupA11y: () => void;
  setupAxisZoom: () => void;
  setupInteractions: () => void;
  setupLinking: () => void;
  shinyInput: (event: string, value: unknown, opts?: { priority?: string }) => void;
  showHighlightOverlay: (keys: string[]) => void;
  refreshHighlightOverlay: () => void;
  showTip: (clientX: number, clientY: number, k: string) => void;
  showTipMulti: (clientX: number, clientY: number, keys: string[]) => void;
  swatchSeries: (k: string | null) => string | null;
  toAnchor: (clientX: number, clientY: number) => { x: number; y: number };
  toUser: (clientX: number, clientY: number) => { x: number; y: number };
  toView: (clientX: number, clientY: number) => { x: number; y: number };
  toggleSelect: (k: string) => void;
  updateNav: () => void;
  zoomTo: (rect: Bbox, pad?: number) => void;
}

// Every option's default, in one table: a payload's options are merged
// over it (optionsFrom()). as_widget() does not expose hover, select, brush,
// lasso, zoom or axis zoom as flags, so their defaults live here.
export const DEFAULT_OPTIONS: Readonly<Options> = {
  tooltip: true, hover: true, select: true, brush: true, lasso: true, zoom: true,
  toolbar: true, nearest: true, a11y: true, selectMode: "multiple",
  hoverMode: "closest", crosshair: false, navigator: false,
  axisZoom: true, zoomMarks: "fixed", maxZoom: DEFAULT_MAX_ZOOM
};

export function optionsFrom(given?: Partial<Options> | null): Options {
  return Object.assign({}, DEFAULT_OPTIONS, given || {});
}

// The state of one render, before the payload is read into it.
export function createRenderState(opts: Options): RenderState {
  return {
    svgEl: null,
    toolbarEl: null,
    navEl: null,
    navUrl: null,
    navWindow: null,
    colorbar: null,
    colorbarLayer: null,
    interactions: null,
    provenance: null,
    condTagElems: {},
    condTagVals: {},
    filtSelElems: {},
    joinOf: {},
    composition: false,
    cellComposition: false,
    byJoin: {},
    dataIds: {},
    linkedMsg: null,
    rowOwners: {},
    rowKeysOf: {},
    rowJoinsOf: {},
    lastHoverKeys: [],
    hoverSig: "",
    hovering: false,
    calib: null,
    colorRange: null,
    colorHiddenSet: {},
    meta: {},
    groups: {},
    incidentEdges: {},
    neighbourNodes: {},
    edgeEndpoints: {},
    neighbourExpand: null,
    legendIndex: {},
    legendSwatch: {},
    legendOff: {},
    legendMode: {},
    legendReported: null,
    legendReportQueued: false,
    legendClickTimer: null,
    legendClickSeries: null,
    legendBeforeClick: null,
    hiddenKeySet: {},
    filteredKeySet: {},
    emptySwatchSet: {},
    srcOnly: {},
    elements: [],
    panels: [],
    panelRects: [],
    selected: {},
    nodesByKey: {},
    spatialIndex: null,
    indexToElem: [],
    geomByKey: {},
    gx: new Float64Array(0),
    gy: new Float64Array(0),
    haveGeometry: false,
    largeDim: false,
    sortedCx: [],
    sortedCxKeys: [],
    sortedCy: [],
    sortedCyKeys: [],
    tolX: 1,
    tolY: 1,
    rasterMode: false,
    marksLayer: null,
    aboveEl: null,
    dl: null,
    markTier: "overview",
    msFlags: null,
    msColor: null,
    msCond: null,
    msPalette: [],
    msAlpha: null,
    msAlphaPal: [],
    msActive: false,
    msDimAlpha: 0.28,
    runSvg: null,
    detailGroups: [],
    detailKeys: [],
    selGroup: null,
    hovGroup: null,
    ptCx: null,
    ptCy: null,
    ptRad: null,
    ptRGB: null,
    ptShape: null,
    ptHollow: null,
    ptN: 0,
    ptAllRound: false,
    opts: opts,
    tableEl: null,
    focusables: [],
    focusIdx: -1,
    focusHold: false,
    vb0: null,
    vb: null,
    azPanels: [],
    panGroup: null,
    axisZoomActive: false,
    retickLayer: null,
    anchorPanel: null,
    xZoom: false,
    // Presentation scraped from vellum's own axis/grid nodes so the re-tick
    // matches the theme; these are the fallbacks.
    axisStyle: {
      textFill: "#333333", fontFamily: "sans-serif", fontSize: 12,
      gridStroke: "#ffffff", gridWidth: 1
    },
    mode: "brush",
    lastBrush: null,
    intervals: {},
    scaleBinds: {},
    scaleBoundBy: {},
    bindGuard: false,
    cellViews: {},
    activeCell: null,
    intervalEl: null,
    intervalBand: null,
    intervalExtra: [],
    intervalParts: null,
    lassoPts: [],
    lassoBase: [],
    lassoEl: null,
    group: opts.group || null,
    receivingView: false,
    down: null,
    dragging: "",
    movedDuringDrag: false,
    pointers: new Map<number, { cx: number; cy: number }>(),
    pinchDist: 0,
    sourcePopover: null,
  };
}

export function createState(el: HTMLElement): WidgetState {
  const shell: WidgetShell = {
    el: el,
    // Filled by the widget factory (index.ts), which checks it is complete.
    fx: {} as WidgetFns,
    // Likewise, with the features' hooks.
    life: { reset: function () {}, teardown: function () {} },
    tip: document.createElement("div"),
    brushBox: document.createElement("div"),
    holder: null,
    stage: null,
    selRev: 0,
    hoverRAF: 0,
    dimLayer: null,
    crosshairLayer: null,
    msRev: 0,
    canvasEl: null,
    ctx: null,
    liveRegion: null,
    selfToken: {},
    joinedGroup: null,
    ctGroup: null,
    unwatchRemoval: null,
    ctSel: null,
    ctFilt: null,
    tipShowTimer: 0,
    tipHideTimer: 0,
  };
  return Object.assign(shell, createRenderState(optionsFrom()));
}
