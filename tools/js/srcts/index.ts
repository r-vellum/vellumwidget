// vellumwidget — client-side interactivity runtime for vellum SVG scenes.
//
// A vellum scene renders to SVG where each interactive element carries a
// `data-key` (its datum's identity); the R side ships a `scene_model()` element
// table (key -> tooltip / hover-group / device-px bbox). This runtime wires the
// interactions onto that, entirely in the browser (no Shiny, no round-trip):
//   hover -> tooltip, hover -> highlight, click -> select; nearest-mark hover
//   snap, rectangular brush -> select, pan/zoom via the SVG viewBox, and an
//   on-hover toolbar (reset, zoom-to-selection, save SVG/PNG, fullscreen).
// Element bboxes live in the SVG's viewBox coordinate space (device px), so the
// same coordinates drive rendering, brushing, and nearest-mark queries.

import { ensureStyle } from "./css";
import { isAutoKey, sourceTable } from "./dom";
import { decodeBbox, decodeKeys, decodeRowKeys, dlColumn, normalizeElements, normalizePanels } from "./elements";
import { decodeDisplayList, fillBboxes, tracePoint, traceShape } from "./dlist";
import { a11yFeature } from "./features/a11y";
import { animFeature, frameAt, timeOfFrame } from "./features/anim";
import { axisZoomFeature } from "./features/axisZoom";
import { AXIS_GROUPS } from "./features/constants";
import { markStateFeature } from "./features/markState";
import { raiseFeature } from "./features/raise";
import { runStyleFeature } from "./features/runStyle";
import { detailFeature } from "./features/detail";
import { bindScalesFeature } from "./features/bindScales";
import { colorbarFeature } from "./features/colorbar";
import { coordsFeature } from "./features/coords";
import { declarativeFeature } from "./features/declarative";
import { highlightFeature } from "./features/highlight";
import { hoverFeature } from "./features/hover";
import { intervalFeature } from "./features/interval";
import { legendFeature } from "./features/legend";
import { navigatorFeature } from "./features/navigator";
import { pickingFeature } from "./features/picking";
import { pointerFeature } from "./features/pointer";
import { proxyFeature } from "./features/proxy";
import { rasterFeature } from "./features/raster";
import { renderFeature } from "./features/render";
import { selectionFeature } from "./features/selection";
import { elementSourceRows, sourceFeature } from "./features/source";
import { toolbarFeature } from "./features/toolbar";
import { viewportFeature } from "./features/viewport";
import { distToBbox, distToGeom, distToSegment2, rectsIntersect, unionBbox } from "./geometry";
import { boundPan, channelToNative, dataRect } from "./binds";
import { axisForEncoding, inInterval, intervalKeys, intervalRangeOf, nativeToData, pxToDataX, pxToDataY, selEncodings } from "./scales";
import { cssEscape, cssEscapePolyfill, dispatchProxyCall, findWidgetById, idSelector, registerProxyHandler, setIdleFallbackMs } from "./shiny";
import { isDarkBg, luminance, parseColor, sceneBackgrounds } from "./ink";
import { boxClosure, brushKeys, columnTolerance, dropPartialSeries, isSeriesElem, lassoKeys, nearestKey, nearestSortedIdx, pointInPolygon, polyBounds } from "./spatial";
import { vellumwidgetBus } from "./linking";
import { createState } from "./state";
import type { FeatureHooks, WidgetFns } from "./state";
import { axisRetickable, axisTicks, dataToNative, labelFormat, detectTimeFormat, fmtRNum, fmtSci, fmtTick, logTicks, minorTimeBreaks, niceTicks, parseInterval, parseSecLabels, secAxisMap, secTicks, strftimeUTC, timeTicks } from "./ticks";
import { safeUrl, sanitizeTip } from "./tooltip";
import { createGLPainter, glBatches, glColors, glInstances, glMeshColors, glRecordColors, glStyleReadable, glUnsupported, zOf } from "./features/webgl";
import { fillTriangles, glMesh, glMeshOrder, meshVerts, ringNesting } from "./features/glmesh";
import type { Bbox, ViewBox, WidgetInstance } from "./types";
import { atMaxZoom, clampViewBox, clampZoomFactor, conjugatePan, fmtViewBox, isZoomedIn, panToView, parseViewBox, userToCanvas, viewToPan, zoomViewBox, zoomViewBoxCapped } from "./viewbox";

// The intersection of the feature factories' return types.
type Intersect<U> = (U extends unknown ? (k: U) => void : never) extends (k: infer I) => void ? I : never;
type Merged<T extends readonly unknown[]> = Intersect<T[number]>;

HTMLWidgets.widget({
  name: "vellumwidget",
  type: "output",

  factory: function (el: HTMLElement) {
    const ws = createState(el);
    const parts = [
      coordsFeature(ws),
      highlightFeature(ws),
      legendFeature(ws),
      pickingFeature(ws),
      hoverFeature(ws),
      rasterFeature(ws),
      selectionFeature(ws),
      declarativeFeature(ws),
      intervalFeature(ws),
      bindScalesFeature(ws),
      proxyFeature(ws),
      viewportFeature(ws),
      axisZoomFeature(ws),
      navigatorFeature(ws),
      colorbarFeature(ws),
      pointerFeature(ws),
      sourceFeature(ws),
      toolbarFeature(ws),
      animFeature(ws),
      renderFeature(ws),
      a11yFeature(ws),
      detailFeature(ws),
      markStateFeature(ws),
      runStyleFeature(ws),
      raiseFeature(ws),
    ] as const;
    // Every feature's functions in one object, checked against WidgetFns at
    // compile time, so a feature that stops providing a function another
    // module calls through ws.fx fails the build rather than at runtime, and
    // one that provides a function WidgetFns does not list fails it too.
    const fx = {} as Omit<Merged<typeof parts>, keyof FeatureHooks>;
    const resets: (() => void)[] = [];
    const teardowns: (() => void)[] = [];
    for (let i = 0; i < parts.length; i++) {
      const { reset, teardown, ...fns } = parts[i] as FeatureHooks & Record<string, unknown>;
      Object.assign(fx, fns);
      if (reset) resets.push(reset);
      if (teardown) teardowns.push(teardown);
    }
    const complete: WidgetFns = fx;
    const noExtra: Exclude<keyof typeof fx, keyof WidgetFns> extends never ? true : never = true;
    Object.assign(ws.fx, complete);
    // The hooks run in feature order.
    ws.life = {
      reset: function () { for (let i = 0; i < resets.length; i++) resets[i](); },
      teardown: function () { for (let i = 0; i < teardowns.length; i++) teardowns[i](); }
    };
    void noExtra;

    ensureStyle();
    el.classList.add("vellumwidget-root");
    ws.tip.className = "vellumwidget-tip";
    ws.brushBox.className = "vellumwidget-brush";

    const inst: WidgetInstance = {
      renderValue: ws.fx.renderValue,
      resize: ws.fx.resize,

      // Server->client proxy seam: vellumwidget_proxy() reaches this instance via
      // HTMLWidgets.find() and calls `_call` (see the "vellumwidget-calls" handler).
      _call: ws.fx.proxyCall
    };

    // Test seam: the index-backed query functions + hover-mode flags, so the
    // headless suite can verify the spatial index with explicit coordinates
    // (jsdom has no layout, so client->user coordinate mapping is degenerate).
    // Only the test bundle has it: __VW_TEST__ is false in the shipped one,
    // whose minifier then drops the seam.
    if (__VW_TEST__) {
      inst._test = {
        nearestKeyAt: ws.fx.nearestKeyAt,
        markUnder: ws.fx.markUnder,
        meta: function (k: string) { return ws.meta[k] || null; },
        hovering: function () { return ws.hovering; },
        brushKeysIn: ws.fx.brushKeysIn,
        indexSize: function () { return ws.spatialIndex ? ws.spatialIndex.numItems : 0; },
        // True-geometry picking: whether the payload carried geometry, and
        // the exact distance to one key, so the suite can assert the ranking that
        // the bbox distance would get wrong.
        haveGeometry: function () { return ws.haveGeometry; },
        geomVertexCount: function () { return ws.gx.length; },
        distToKey: function (x: number, y: number, key: string) {
          for (let i = 0; i < ws.elements.length; i++) {
            if (ws.elements[i].key === key) return ws.fx.distToElem(x, y, ws.elements[i]);
          }
          return Infinity;
        },
        largeDim: function () { return ws.largeDim; },
        rasterMode: function () { return ws.rasterMode; },
        // Animation playback: state, play/pause, seek to a frame.
        animState: ws.fx.animState,
        animPlay: ws.fx.animPlay,
        animSeek: ws.fx.animSeek,
        hasCanvas: function () { return !!ws.canvasEl; },
        displayListSize: function () { return ws.dl ? ws.dl.n : 0; },
        displayListKeys: function () { return ws.dl ? ws.dl.keys.slice() : null; },
        keyIds: function (keys: string[]) { return Array.from(ws.fx.keyIds(keys)); },
        markTier: function () { return ws.markTier; },
        glState: ws.fx.glState,
        // The GL painter's pure parts: eligibility, instances, colours.
        glUnsupported: glUnsupported,
        createGLPainter: createGLPainter,
        glInstances: glInstances,
        glColors: glColors,
        glRecordColors: glRecordColors,
        glStyleReadable: glStyleReadable,
        glMesh: glMesh,
        glMeshColors: glMeshColors,
        glBatches: glBatches,
        fillTriangles: fillTriangles,
        glMeshOrder: glMeshOrder,
        meshVerts: meshVerts,
        ringNesting: ringNesting,
        zOf: zOf,
        listExact: function () { return ws.dl ? ws.dl.exact : null; },
        runsAttached: function () { return !!(ws.dl && ws.dl.runImgs); },
        runStyled: ws.fx.runStyled,
        exportMarksImage: ws.fx.exportMarksImage,
        raiseOrder: function () { const o = ws.dl ? ws.fx.raiseOrder(ws.dl) : null; return o ? Array.from(o) : null; },
        condTags: function () { return Object.keys(ws.condTagElems).map(function (k) { return k + "=" + ws.condTagElems[k].length; }).join(","); },
        selectedKeys: ws.fx.selectedKeys,
        evalTier: ws.fx.evalTier,
        bboxOf: function (k: string) { const m = ws.meta[k]; return m ? [m.x0, m.y0, m.x1, m.y1] : null; },
        pointCount: function () { return ws.ptN; },
        hoverMode: function () { return ws.opts.hoverMode || "closest"; },
        columnKeys: ws.fx.columnKeys,
        nearestAxisKey: ws.fx.nearestAxisKey,
        legendOff: function () { return Object.keys(ws.legendOff).filter((s) => ws.legendOff[s]); },
        lassoKeysIn: ws.fx.lassoKeysIn,
        availableModes: ws.fx.availableModes,
        mode: function () { return ws.mode; },
        setMode: ws.fx.setMode,
        inert: ws.fx.inert,
        dropInert: ws.fx.dropInert,
        panelAt: ws.fx.panelAt,
        // the axis-zoom panel at a point (its name), topmost where they overlap
        azNearest: function (x: number, y: number) {
          const a = ws.fx.azNearest(x, y);
          return a ? a.p.name : null;
        },
        dataRangeOf: ws.fx.dataRangeOf,
        // Interval selections: the active ranges/members, and a completed brush
        // driven directly (device-px scene rect), bypassing pointer calibration.
        intervals: function () { return ws.intervals; },
        // Scale binds (bind_scale()): each bound panel's native domain + its driver.
        scaleBinds: function () { return { domains: ws.scaleBinds, by: ws.scaleBoundBy }; },
        brushInterval: function (rect: Bbox, base?: Bbox) {
          const iv = ws.fx.applyIntervalBrush(rect, base);
          if (!iv) return null;
          if (iv.cleared) { ws.fx.clearSelection(); ws.lastBrush = null; return iv; }
          ws.lastBrush = iv.band;
          if (ws.opts.select) ws.fx.setSelection(ws.fx.brushSelectable(iv.keys, iv.band));
          else ws.fx.reevaluateInteractions();
          return iv;
        },
        intervalBand: function () {
          if (!ws.intervalEl || !ws.intervalEl.parentNode) return null;
          return {
            x: parseFloat(ws.intervalEl.getAttribute("x") || "NaN"), y: parseFloat(ws.intervalEl.getAttribute("y") || "NaN"),
            w: parseFloat(ws.intervalEl.getAttribute("width") || "NaN"), h: parseFloat(ws.intervalEl.getAttribute("height") || "NaN")
          };
        },
        // every band rect (several when a band spans axis-zoomed panels)
        intervalBands: function () {
          const els = (ws.intervalEl ? [ws.intervalEl] : []).concat(ws.intervalExtra);
          return els.filter((e) => !!e.parentNode).map((e) => ({
            x: parseFloat(e.getAttribute("x") || "NaN"), y: parseFloat(e.getAttribute("y") || "NaN"),
            w: parseFloat(e.getAttribute("width") || "NaN"), h: parseFloat(e.getAttribute("height") || "NaN")
          }));
        },
        clearSelection: ws.fx.clearSelection,
        brushDataFields: function (bb: Bbox) { return ws.fx.brushDataFields(bb); },
        brushDataFieldsBase: ws.fx.brushDataFields,
        plainBrushKeys: function (rect: Bbox, base?: Bbox) { return ws.fx.plainBrushKeys(rect, base || null); },
        hasNavigator: function () { return !!ws.navEl; },
        navToView: ws.fx.navToView,
        hasColorbar: function () { return !!ws.colorbarLayer; },
        setColorRange: ws.fx.setColorRange,
        colorHidden: function () { return Object.keys(ws.colorHiddenSet); },
        cbHandleCount: function () { return ws.colorbarLayer ? ws.colorbarLayer.querySelectorAll(".vellumwidget-cb-handle").length : 0; },
        navWindowFrac: function () {
          if (!ws.navWindow) return null;
          return { left: parseFloat(ws.navWindow.style.left) || 0, width: parseFloat(ws.navWindow.style.width) || 0 };
        },
        axisZoomActive: function () { return ws.axisZoomActive; },
        panTransform: function () { return ws.panGroup ? ws.panGroup.getAttribute("transform") : null; },
        panScaleVars: function () {
          if (!ws.panGroup) return null;
          return { ix: ws.panGroup.style.getPropertyValue("--vw-ix"), iy: ws.panGroup.style.getPropertyValue("--vw-iy") };
        },
        // Re-ticked axis labels (their text + device-px position), for asserting the
        // re-tick output without a real layout engine.
        retickLabels: function () {
          if (!ws.retickLayer) return [];
          return Array.prototype.map.call(ws.retickLayer.querySelectorAll("text"), function (t: Element) {
            return { text: t.textContent, x: parseFloat(t.getAttribute("x") || "NaN"), y: parseFloat(t.getAttribute("y") || "NaN") };
          });
        },
        retickGridCount: function () {
          let n = 0;
          for (let i = 0; i < ws.azPanels.length; i++) { const g = ws.azPanels[i].grid; if (g) n += g.querySelectorAll("line:not(.vellumwidget-retick-tick)").length; }
          return n;
        },
        // Every zoomable panel's name + current pan transform (multi-panel axis zoom).
        panTransforms: function () {
          return ws.azPanels.map(function (a) { return { name: a.p.name, transform: a.pan.getAttribute("transform") }; });
        },
        // Per panel: which axes got a label anchor (outer facets) — interior ones none.
        axisAnchors: function () {
          return ws.azPanels.map(function (a) { return { name: a.p.name, x: a.xLab, y: a.yLab }; });
        },
        toAnchor: ws.fx.toAnchor,
        clientToScene: ws.fx.clientToScene,
        zoomTo: ws.fx.zoomTo,
        getView: function () { return ws.vb ? { x: ws.vb.x, y: ws.vb.y, w: ws.vb.w, h: ws.vb.h } : null; },
        staticAxesHidden: function () {
          if (!ws.svgEl) return null;
          // Gridlines and axis label groups hidden; an axis group may stay shown
          // for its axis line, with everything else in it hidden.
          const nodes = ws.svgEl.querySelectorAll('[role="grid"], ' + AXIS_GROUPS);
          if (!nodes.length) return null;
          return Array.prototype.every.call(nodes, function (n: Element) {
            if ((n as SVGElement).style.display === "none") return true;
            if (n.getAttribute("role") === "grid") return false;
            return Array.prototype.every.call(n.children, function (c: Element) {
              return (c as SVGElement).style.display === "none" || c.tagName.toLowerCase() === "path";
            });
          });
        },
        focusCell: ws.fx.focusCell,
        resetZoom: ws.fx.resetZoom,
        activeCell: function () { return ws.activeCell; },
        setView: function (nvb: ViewBox) { ws.vb = { x: nvb.x, y: nvb.y, w: nvb.w, h: nvb.h }; ws.fx.applyViewBox(); },
        toView: ws.fx.toView,
        // Graph neighbour highlighting: the projection a hover/click acts on, and
        // the reconstructed adjacency + the select_neighbours() config.
        linkedKeys: ws.fx.linkedKeys,
        graphAdjacency: function () {
          return {
            incidentEdges: ws.incidentEdges,
            neighbourNodes: ws.neighbourNodes,
            edgeEndpoints: ws.edgeEndpoints,
            neighbourExpand: ws.neighbourExpand
          };
        }
      };
    }
    return inst;
  }
});

registerProxyHandler();

// Test seam: expose the pure helpers for the headless behaviour suite (the
// test bundle only).
if (__VW_TEST__) (window as unknown as { __vellumwidgetTest?: unknown }).__vellumwidgetTest = {
  setIdleFallbackMs,
  isAutoKey,
  rectsIntersect,
  distToBbox,
  distToSegment2,
  distToGeom,
  brushKeys,
  boxClosure,
  parseColor,
  luminance,
  isDarkBg,
  sceneBackgrounds,
  dropPartialSeries,
  isSeriesElem,
  nearestKey,
  zoomViewBox,
  zoomViewBoxCapped,
  clampZoomFactor,
  clampViewBox,
  atMaxZoom,
  parseViewBox,
  fmtViewBox,
  unionBbox,
  sanitizeTip,
  safeUrl,
  dispatchProxyCall,
  dataRect,
  cssEscape,
  cssEscapePolyfill,
  idSelector,
  findWidgetById,
  normalizeElements,
  decodeRowKeys,
  decodeBbox,
  isZoomedIn,
  userToCanvas,
  nearestSortedIdx,
  columnTolerance,
  pointInPolygon,
  lassoKeys,
  polyBounds,
  nativeToData,
  pxToDataX,
  selEncodings,
  axisForEncoding,
  intervalRangeOf,
  inInterval,
  intervalKeys,
  pxToDataY,
  normalizePanels,
  viewToPan,
  panToView,
  conjugatePan,
  boundPan,
  channelToNative,
  niceTicks,
  minorTimeBreaks,
  parseInterval,
  fmtTick,
  dataToNative,
  logTicks,
  fmtRNum,
  fmtSci,
  strftimeUTC,
  timeTicks,
  detectTimeFormat,
  axisTicks,
  axisRetickable,
  labelFormat,
  parseSecLabels,
  secAxisMap,
  secTicks,
  sourceTable,
  elementSourceRows,
  decodeDisplayList,
  fillBboxes,
  tracePoint,
  traceShape,
  decodeKeys,
  dlColumn,
  animFrameAt: frameAt,
  animTimeOfFrame: timeOfFrame,
  bus: vellumwidgetBus
};
