// The raster detail and mixed tiers: glyph sizes, flagged runs and their
// fallbacks (srcts/features/detail.ts).
"use strict";
const { ok, window, document, T, mount, fireOn, f32, u8, finish } = require("./harness");

// ============ the raster detail tier ============
{
  // 4 points in panel-1-1 (20..180 x 10..90): a red circle, a square, a
  // translucent blue circle, and one far right; plus a rect.
  const DL = {
    format: "vellum-display-list", version: 1, width: 200, height: 100, n: 5,
    record: { kind: u8([0, 0, 0, 0, 1]), paint: u8([0, 0, 1, 0, 0]), key: { type: "u8", n: 5, seq: [0, 1] },
      flags: { type: "u8", n: 5, const: 0 }, clip: { type: "u8", n: 5, const: 0 }, panel: { type: "u8", n: 5, const: 1 } },
    point: { cx: f32([60, 64, 62, 170]), cy: f32([50, 50, 54, 50]), r: { type: "f32", n: 4, const: 2 }, shape: u8([0, 1, 0, 0]) },
    rect: { x: f32([66]), y: f32([46]), w: f32([4]), h: f32([4]) },
    path: { xy: { type: "f32", n: 0, data: "" }, run_offset: { type: "u8", n: 1, const: 0 }, path_offset: { type: "u8", n: 1, const: 0 },
      closed: { type: "u8", n: 0, data: "" }, evenodd: { type: "u8", n: 0, data: "" } },
    paints: { fill: ["#ff0000ff", "#0000ff80"], stroke: ["#ff0000ff", null], stroke_width: [1, 0], dash: [null, null], linecap: ["round", "round"], linejoin: ["round", "round"] },
    clips: null, keys: ["p1", "p2", "p3", "p4", "r1"], panels: "panel-1-1"
  };
  const panel = {
    name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
  };
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1"><g role="grid"><path d="M0 0 L0 80"/></g></g></g>' +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">50</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">25</text></g></svg>';
  function mountTier(opts) {
    return mount({
      svg: svg,
      elements: { key: ["p1", "p2", "p3", "p4", "r1"], mark: ["point", "point", "point", "point", "rect"] },
      panels: [panel],
      marks: { href: "data:image/png;base64,", width: 200, height: 100, panels: "panel-1-1" },
      displayList: DL,
      options: Object.assign({ raster: true, hover: true, select: true, zoom: true, selectMode: "multiple", a11y: true }, opts || {})
    }, 200, 100);
  }
  const t = mountTier({ detailMarks: 4 });
  ok(t.inst._test.markTier() === "overview" && t.inst._test.axisZoomActive(), "tier: a raster render starts in the overview tier");
  // zoom to a 40x20 window around the cluster: 4 records visible (not < 4): mid
  t.inst._test.setView({ x: 45, y: 40, w: 40, h: 20 });
  t.inst._test.evalTier();
  ok(t.inst._test.markTier() === "mid" && !t.el.querySelector(".vellumwidget-detail"), "tier: more visible marks than detailMarks stays on the canvas (mid)");
  // tighter: 3 visible (p1, p2, p3; the rect at x 66..70 is out) -> detail
  t.inst._test.setView({ x: 46, y: 40, w: 19, h: 20 });
  t.inst._test.evalTier();
  const det = t.el.querySelectorAll('[data-vellum-pan="panel-1-1"] > g.vellumwidget-detail [data-key]');
  ok(t.inst._test.markTier() === "detail" && det.length === 3, "tier: few enough visible marks become SVG nodes in the pan group");
  const c1 = t.el.querySelector('.vellumwidget-detail [data-key="p1"]');
  const sq = t.el.querySelector('.vellumwidget-detail [data-key="p2"]');
  const c3 = t.el.querySelector('.vellumwidget-detail [data-key="p3"]');
  ok(c1.tagName === "circle" && c1.getAttribute("cx") === "60" && c1.getAttribute("r") === "2" && c1.getAttribute("fill") === "#ff0000" && c1.getAttribute("stroke-width") === "1",
    "tier: a circle record becomes a <circle> with its own paint");
  ok(sq.tagName === "path" && /^M62 48L66 48L66 52L62 52Z$/.test(sq.getAttribute("d")), "tier: a square marker becomes its exact ring");
  ok(c3.getAttribute("fill") === "#0000ff" && c3.getAttribute("fill-opacity") === "0.502" && !c3.hasAttribute("stroke"),
    "tier: alpha becomes fill-opacity, a missing stroke stays off");
  ok(/scale\(var\(--vw-ix/.test(c1.style.transform), "tier: glyph nodes keep a constant size under axis zoom");
  ok(c1.getAttribute("role") === "graphics-symbol" && c1.hasAttribute("tabindex"), "tier: detail nodes are keyboard-focusable marks");
  ok(t.el.querySelector("svg").getAttribute("role") === "graphics-document" && !t.el.querySelector(".vellumwidget-data-table"),
    "tier: the chart is interactive in detail, with no data table of the whole set");
  ok(t.el.querySelector("use.vellumwidget-marks").style.visibility === "hidden", "tier: the mark image is hidden under the nodes");
  // selection is class-based on the nodes (no rings) and survives the tier swap
  fireOn(t.el.querySelector("svg"), "click", c1);
  ok(c1.classList.contains("vellumwidget-selected") && t.el.querySelectorAll(".vellumwidget-fb-sel").length === 0,
    "tier: clicking a detail node selects it by class, not by ring");
  // panning within detail rebuilds for the new view, keeping the selection
  t.inst._test.setView({ x: 47, y: 40, w: 20, h: 20 });
  t.inst._test.evalTier();
  const c1b = t.el.querySelector('.vellumwidget-detail [data-key="p1"]');
  ok(c1b && c1b !== c1 && c1b.classList.contains("vellumwidget-selected") && t.el.querySelectorAll(".vellumwidget-detail").length === 1,
    "tier: a settle within detail rebuilds the nodes and re-applies the selection");
  // zooming back out: nodes go, rings come back, focusables are dropped
  t.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 });
  t.inst._test.evalTier();
  ok(t.inst._test.markTier() === "overview" && !t.el.querySelector(".vellumwidget-detail") && t.el.querySelectorAll(".vellumwidget-fb-sel").length === 1,
    "tier: zooming out leaves detail; the selection is drawn as a ring again");
  ok(t.el.querySelector("svg").getAttribute("role") === "img" && t.el.querySelector("use.vellumwidget-marks").style.visibility === "",
    "tier: out of detail the chart is an image again and the mark image shows");
  // A re-render that lands outside the detail tier does not keep the focused
  // mark's key for later: entering detail afterwards moves no focus, neither
  // from another input nor from the page.
  {
    const payload = {
      svg: svg,
      elements: { key: ["p1", "p2", "p3", "p4", "r1"], mark: ["point", "point", "point", "point", "rect"] },
      panels: [panel],
      marks: { href: "data:image/png;base64,", width: 200, height: 100, panels: "panel-1-1" },
      displayList: DL,
      options: { raster: true, hover: true, select: true, zoom: true, selectMode: "multiple", a11y: true, detailMarks: 4 }
    };
    const f = mountTier({ detailMarks: 4 });
    f.inst._test.setView({ x: 46, y: 40, w: 19, h: 20 }); f.inst._test.evalTier();
    f.el.querySelector('.vellumwidget-detail [data-key="p1"]').focus();
    f.inst.renderValue(payload);
    const inp = document.createElement("input");
    document.body.appendChild(inp);
    inp.focus();
    f.inst._test.setView({ x: 46, y: 40, w: 19, h: 20 }); f.inst._test.evalTier();
    ok(f.inst._test.markTier() === "detail" && document.activeElement === inp,
      "a11y: entering detail after a re-render does not take focus from another input");
    inp.blur(); inp.remove();
    f.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 }); f.inst._test.evalTier();
    f.inst._test.setView({ x: 46, y: 40, w: 19, h: 20 }); f.inst._test.evalTier();
    ok(!f.el.contains(document.activeElement), "a11y: nor does it focus the old mark later");
    f.el.remove();
  }
  // hysteresis: in detail, 4 visible (<= 1.5 x 4 = 6) stays detail
  t.inst._test.setView({ x: 46, y: 40, w: 19, h: 20 }); t.inst._test.evalTier();
  t.inst._test.setView({ x: 45, y: 40, w: 40, h: 20 }); t.inst._test.evalTier();
  ok(t.inst._test.markTier() === "detail" && t.el.querySelectorAll(".vellumwidget-detail [data-key]").length === 4,
    "tier: hysteresis keeps detail up to 1.5x the threshold");
  // detailMarks = 0 turns the tier off
  const off = mountTier({ detailMarks: 0 });
  off.inst._test.setView({ x: 48, y: 40, w: 20, h: 20 }); off.inst._test.evalTier();
  ok(off.inst._test.markTier() === "mid" && !off.el.querySelector(".vellumwidget-detail"), "tier: detailMarks = 0 never materialises nodes");
}

// ============ one glyph-size rule for the mid and detail tiers ============
{
  function recCtx() {
    const log = [];
    let arcs = [];
    return {
      log: log, fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, lineWidth: 1, _stack: [],
      save() {}, restore() {}, setTransform() {}, clearRect() { log.length = 0; }, rect() {}, clip() {},
      moveTo() {}, lineTo() {}, closePath() {}, setLineDash() {},
      beginPath() { arcs = []; }, arc(x, y, r) { arcs.push(r); },
      fill() { log.push({ op: "fill", rs: arcs.slice() }); },
      stroke() { log.push({ op: "stroke", rs: arcs.slice(), lw: this.lineWidth }); }
    };
  }
  // A raw scene: no panels (so no axis zoom), two stroked discs of radius 3.
  const dl = {
    format: "vellum-display-list", version: 1, width: 200, height: 100, n: 2,
    record: { kind: { type: "u8", n: 2, const: 0 }, paint: { type: "u8", n: 2, const: 0 }, key: { type: "u32", n: 2, seq: [0, 1] },
      flags: { type: "u8", n: 2, const: 0 }, clip: { type: "u8", n: 2, const: 0 }, panel: { type: "u8", n: 2, const: 0 } },
    point: { cx: f32([60, 140]), cy: { type: "f32", n: 2, const: 50 }, r: { type: "f32", n: 2, const: 3 }, shape: { type: "u8", n: 2, const: 0 } },
    rect: { x: f32([]), y: f32([]), w: f32([]), h: f32([]) },
    path: { xy: { type: "f32", n: 0, data: "" }, run_offset: { type: "u8", n: 1, const: 0 }, path_offset: { type: "u8", n: 1, const: 0 },
      closed: { type: "u8", n: 0, data: "" }, evenodd: { type: "u8", n: 0, data: "" } },
    paints: { fill: ["#ff0000ff"], stroke: ["#000000ff"], stroke_width: [1], dash: [null], linecap: ["round"], linejoin: ["round"] },
    clips: null, keys: ["p1", "p2"], panels: ""
  };
  const proto = window.HTMLCanvasElement.prototype;
  const ctx = recCtx();
  const orig = proto.getContext;
  proto.getContext = function () { return ctx; };
  const { el: e, inst } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100" fill="#fff"/></svg>',
    elements: { key: ["p1", "p2"], mark: ["point", "point"], x0: [57, 137], y0: [47, 47], x1: [63, 143], y1: [53, 53] },
    marks: { href: "data:image/png;base64,ORIGINAL", width: 400, height: 200 },
    displayList: dl,
    options: { raster: true, hover: true, select: true, zoom: true, selectMode: "multiple", detailMarks: 1 }
  }, 200, 100);
  const radii = () => ctx.log.filter((r) => r.op === "fill").flatMap((r) => r.rs);
  const widths = () => ctx.log.filter((r) => r.op === "stroke").map((r) => r.lw);
  inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); inst._test.evalTier();
  ok(inst._test.markTier() === "mid", "setup: a 2x viewBox zoom with two marks in view is the mid tier");
  ok(radii().length === 2 && radii().every((r) => Math.abs(r - 6) < 1e-6),
    "under viewBox zoom the canvas draws a disc at 2x its radius, as the zoomed SVG node is");
  ok(widths().length > 0 && widths().every((w) => Math.abs(w - 2) < 1e-6),
    "under viewBox zoom the canvas stroke scales with the view too");
  inst._test.setView({ x: 0, y: 0, w: 200, h: 100 }); inst._test.evalTier();
  inst._test.setView({ x: 25, y: 37.5, w: 150, h: 25 }); inst._test.evalTier();
  ok(radii().length === 2 && radii().every((r) => Math.abs(r - 3 * 200 / 150) < 1e-6),
    "a disc follows the viewBox's fit scale (min of the two axes, as SVG's meet does)");
  // the detail tier's node for the same record: an unscaled circle in the zoomed viewBox
  const d = mountDetailNoPanel();
  function mountDetailNoPanel() {
    proto.getContext = function () { return recCtx(); };
    return mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100" fill="#fff"/></svg>',
      elements: { key: ["p1", "p2"], mark: ["point", "point"], x0: [57, 137], y0: [47, 47], x1: [63, 143], y1: [53, 53] },
      marks: { href: "data:image/png;base64,ORIGINAL", width: 400, height: 200 },
      displayList: dl,
      options: { raster: true, hover: true, select: true, zoom: true, selectMode: "multiple", detailMarks: 100 }
    }, 200, 100);
  }
  d.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); d.inst._test.evalTier();
  const node = d.el.querySelector('.vellumwidget-detail [data-key="p1"]');
  ok(d.inst._test.markTier() === "detail" && node && !/scale\(var/.test(node.style.transform || "") && !node.hasAttribute("vector-effect"),
    "the detail node is not counter-scaled under viewBox zoom (it grows with the view, as the canvas now does)");
  proto.getContext = orig;
}

// ============ the mixed tier (flagged runs as rasters) ============
{
  function recCtx() {
    const log = [];
    let arcs = [];
    return {
      log: log, fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, lineWidth: 1, _stack: [], _clips: 0, _rects: [], _clip: [],
      save() { this._stack.push([this._clips, this._clip]); },
      restore() { const s = this._stack.pop() || [0, []]; this._clips = s[0]; this._clip = s[1]; },
      setTransform(a, b, c, d, e, f) { this._t = [a, d, e, f]; }, clearRect() { log.length = 0; },
      rect(x, y, w, h) { this._rects.push([x, y, w, h].map(Math.round)); },
      clip() { this._clips++; this._clip = this._rects.slice(); }, moveTo() {}, lineTo() {}, closePath() {}, setLineDash() {},
      beginPath() { arcs = []; this._rects = []; }, arc(x) { arcs.push(Math.round(x)); },
      fill() { log.push({ op: "fill", xs: arcs.slice() }); },
      stroke() {},
      drawImage(img, x, y, w, h) { log.push({ op: "img", src: img && img.src, w: w, h: h, t: this._t.slice(), clipped: this._clips > 0, clip: this._clip, a: Array.prototype.slice.call(arguments, 1) }); }
    };
  }
  // p1 exact, p2 flagged (run 1, under a mask), p3 exact, p4 flagged (run 2, text)
  function dlRuns(o) {
    o = o || {};
    const flags = o.flags || [0, 4, 0, 8];
    const rec = { kind: { type: "u8", n: 4, const: 0 }, paint: { type: "u8", n: 4, const: 0 }, key: { type: "u32", n: 4, seq: [0, 1] },
      flags: u8(flags), clip: { type: "u8", n: 4, const: 0 }, panel: o.recPanels ? u8(o.recPanels) : { type: "u8", n: 4, const: o.panels ? 1 : 0 },
      group: { type: "u8", n: 4, const: 0 } };
    if (!o.noRuns) rec.run = u8(o.runs || [0, 1, 0, 2]);
    const dl = {
      format: "vellum-display-list", version: 2, width: 200, height: 100, n: 4, record: rec,
      point: { cx: f32(o.cx || [40, 80, 120, 160]), cy: { type: "f32", n: 4, const: 50 }, r: { type: "f32", n: 4, const: 3 }, shape: { type: "u8", n: 4, const: 0 } },
      rect: { x: f32([]), y: f32([]), w: f32([]), h: f32([]) },
      path: { xy: { type: "f32", n: 0, data: "" }, run_offset: { type: "u8", n: 1, const: 0 }, path_offset: { type: "u8", n: 1, const: 0 },
        closed: { type: "u8", n: 0, data: "" }, evenodd: { type: "u8", n: 0, data: "" } },
      paints: { fill: ["#ff0000ff"], stroke: [null], stroke_width: [0], dash: [null], linecap: ["round"], linejoin: ["round"], fill_gradient: [0] },
      clips: null, keys: ["p1", "p2", "p3", "p4"], panels: o.dlPanels || (o.panels ? "panel-1-1" : null),
      gradients: null, clip_paths: null, groups: null
    };
    if (!o.noRuns) dl.runs = o.nRuns || 2;
    if (o.runBlend) dl.run_blend = o.runBlend;
    return dl;
  }
  const panel = {
    name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
  };
  const below = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1"><g role="grid"><path d="M20 50 L180 50" stroke="#fff"/></g></g></g>' +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">50</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">25</text></g></svg>';
  const raw = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100" fill="#fff"/></svg>';
  const proto = window.HTMLCanvasElement.prototype;
  const imgProto = window.HTMLImageElement.prototype;
  const srcDesc = Object.getOwnPropertyDescriptor(imgProto, "src");
  let autoLoad = true;
  const pending = [];
  Object.defineProperty(imgProto, "src", {
    configurable: true,
    get() { return this._vwSrc || ""; },
    set(v) { this._vwSrc = v; if (autoLoad) { if (this.onload) this.onload(); } else pending.push(this); }
  });
  function mountRuns(o) {
    o = o || {};
    const ctx = recCtx();
    const orig = proto.getContext;
    // perCanvas: every canvas but the first gets a recorder of its own (the
    // stacked blend layers)
    let first = true;
    proto.getContext = o.perCanvas
      ? function () { if (!this._rc) { this._rc = first ? ctx : recCtx(); first = false; } return this._rc; }
      : function () { return ctx; };
    const flagged = o.noFlagged ? null : { runs: o.runHrefs || ["data:image/png;base64,RUN1", "data:image/png;base64,RUN2"], svg: o.runSvg, width: 200, height: 100 };
    const { el: e, inst } = mount({
      svg: o.svg || (o.panels ? below : raw),
      // (the flagged p2 and p4 are shapes that scale with the zoom unless a
      // test makes them text or glyphs)
      elements: { key: ["p1", "p2", "p3", "p4"], mark: o.marks || ["point", "polygon", "point", "path"], cond: [["pick:color"], ["pick:color"], ["pick:color"], ["pick:color"]],
        x0: [null, 77, null, 150], y0: [null, 47, null, 45], x1: [null, 83, null, 170], y1: [null, 53, null, 55] },
      panels: o.panels ? [panel] : undefined,
      marks: { href: "data:image/png;base64,ORIGINAL", width: 200, height: 100, panels: o.panels ? "panel-1-1" : null },
      displayList: dlRuns(o),
      flagged: flagged,
      interactions: { selections: [{ name: "pick", kind: "point", on: "click", empty: true }],
        conditions: [o.cond || { selection: "pick", aes: "color", if_false: null, empty: true }], filters: [] },
      options: Object.assign({ raster: true, hover: true, select: true, zoom: true, selectMode: "multiple", detailMarks: o.detailMarks || 1 }, o.options || {})
    }, 200, 100);
    return { el: e, inst: inst, ctx: ctx, restore: function () { proto.getContext = orig; } };
  }
  const seq = (ctx) => ctx.log.map((r) => r.op === "img" ? "img:" + r.src.slice(-4) : "fill:" + r.xs.join("/")).join(",");
  const marksShown = (t) => { const u = t.el.querySelector("svg use.vellumwidget-marks, svg > image.vellumwidget-marks"); return !!u && u.style.visibility !== "hidden"; };

  // raw scene (viewBox zoom): the runs are drawn in paint order between the exact marks
  const a = mountRuns({});
  ok(a.inst._test.runsAttached() && a.inst._test.listExact() === true, "with the run rasters loaded the list counts as exact");
  a.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); a.inst._test.evalTier();
  ok(a.inst._test.markTier() === "mid", "setup: mid tier");
  // (view x 20..180 at 1.25 canvas px per scene px: p1 at 25, p3 at 125)
  ok(seq(a.ctx) === "fill:25,img:RUN1,fill:125,img:RUN2",
    "the canvas draws p1, run 1, p3, run 2 -- the flagged marks keep their paint order");
  const im = a.ctx.log.filter((r) => r.op === "img")[0];
  ok(im && im.w === 200 && im.h === 100 && Math.abs(im.t[0] - 1.25) < 1e-6 && Math.abs(im.t[2] + 25) < 1e-6 && !im.clipped,
    "under viewBox zoom a run raster goes through the view's transform, unclipped");
  ok(!marksShown(a), "the mark PNG is hidden: every mark is on the canvas");
  // A flagged run (text, masks) ends a segment: p1 is not raised over it
  a.inst._call("select", ["p1"]);
  ok(a.inst._test.raiseOrder() === null && seq(a.ctx) === "fill:25,img:RUN1,fill:125,img:RUN2",
    "a member is not raised past a flagged run (a later layer's text or masked marks)");
  a.inst._call("clearSelection");
  // styling: the exact marks take a condition, the run raster is drawn as is
  a.inst._call("select", ["p1"]);
  ok(/img:RUN1/.test(seq(a.ctx)), "a condition keeps the runs on the canvas (their own styling is baked in)");
  a.restore();

  // detail: the runs are <use>s of one image each, in paint order, and the flagged marks get stand-ins
  const d = mountRuns({ detailMarks: 100 });
  d.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); d.inst._test.evalTier();
  ok(d.inst._test.markTier() === "detail", "a list with covered flagged runs reaches the detail tier");
  const kids = Array.from(d.el.querySelectorAll("g.vellumwidget-detail > *")).map((n) =>
    n.classList.contains("vellumwidget-detail-run") ? "run:" + n.getAttribute("href").slice(-1) : n.getAttribute("data-key"));
  ok(kids.join(",") === "p1,run:1,p2,p3,run:2,p4", "detail nodes and run images interleave in paint order");
  const prox = d.el.querySelector('.vellumwidget-detail-proxy[data-key="p2"]');
  ok(prox && prox.getAttribute("fill-opacity") === "0" && !prox.hasAttribute("stroke"),
    "a flagged mark's stand-in node is transparent (the run image paints it)");
  const defImg = d.el.querySelector("defs.vellumwidget-detail image");
  ok(defImg && /RUN1$/.test(defImg.getAttribute("href")) && defImg.getAttribute("width") === "200", "the run raster is defined once, in the scene frame");
  d.inst._call("select", ["p2"]);
  ok(prox.classList.contains("vellumwidget-selected"), "selecting a flagged mark outlines its stand-in");
  d.restore();

  // axis zoom: each run is drawn through the panel's transform, clipped to it
  const z = mountRuns({ panels: true, options: { axisZoom: true } });
  z.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); z.inst._test.evalTier();
  const zi = z.ctx.log.filter((r) => r.op === "img");
  ok(zi.length === 2 && zi.every((r) => r.clipped) && Math.abs(zi[0].t[0] - 2) < 1e-6,
    "under axis zoom a run raster goes through the panel's T and is clipped to the panel");
  z.restore();

  // Under axis zoom a run's marks in a display-list panel with no
  // axis-zoom entry (here p2, run 1, in "panel-x") are drawn untransformed,
  // clipped to their record boxes; the rest of the image does not show there.
  const zx = mountRuns({ panels: true, options: { axisZoom: true }, dlPanels: ["panel-1-1", "panel-x"], recPanels: [1, 2, 1, 1] });
  ok(zx.inst._test.axisZoomActive() && zx.inst._test.runsAttached(), "setup: axis zoom, runs attached");
  zx.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); zx.inst._test.evalTier();
  const zxi = zx.ctx.log.filter((r) => r.op === "img");
  ok(zxi.length === 2 && /RUN1$/.test(zxi[0].src) && Math.abs(zxi[0].t[0] - 1) < 1e-6 && Math.abs(zxi[0].t[2]) < 1e-6,
    "a run in a panel missing from the axis-zoom table is still drawn, untransformed");
  ok(zxi.length === 2 && zxi[0].clip.length === 1 && zxi[0].clip[0].join(",") === "75,45,10,10",
    "... clipped to its marks' boxes (p2: 77..83 x 47..53, padded)");
  ok(zxi.length === 2 && /RUN2$/.test(zxi[1].src) && Math.abs(zxi[1].t[0] - 2) < 1e-6 && zxi[1].clip.length === 1 && zxi[1].clip[0].join(",") === "20,10,160,80",
    "a run in an axis-zoom panel still goes through the panel's T, clipped to the panel");
  zx.restore();
  // a run with marks in both kinds of panel: drawn once through T (clipped to
  // the panel) and once untransformed (clipped to the loose marks)
  const zb = mountRuns({ panels: true, options: { axisZoom: true }, dlPanels: ["panel-1-1", "panel-x"], recPanels: [1, 2, 1, 1], marks: ["point", "polygon", "polygon", "path"], flags: [0, 4, 4, 8], runs: [0, 1, 1, 2] });
  zb.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); zb.inst._test.evalTier();
  const zbi = zb.ctx.log.filter((r) => r.op === "img");
  ok(zbi.length === 3 && Math.abs(zbi[0].t[0] - 2) < 1e-6 && zbi[0].clip[0].join(",") === "20,10,160,80" &&
    Math.abs(zbi[1].t[0] - 1) < 1e-6 && zbi[1].clip.length === 1 && /RUN2$/.test(zbi[2].src),
    "a run spanning both kinds of panel is drawn per panel and once for its loose marks");
  zb.restore();

  // Detail tier: a run whose marks sit in a panel with a pan group and
  // in one without gets one <use> in the pan group and one in the root,
  // clipped to the root panels' marks, so nothing is drawn twice
  const twoPan = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1"></g></g><g data-vellum-panel="panel-x"></g></svg>';
  const dd = mountRuns({ detailMarks: 100, svg: twoPan, dlPanels: ["panel-1-1", "panel-x", "panel-y"], recPanels: [1, 1, 2, 3], flags: [0, 4, 4, 4], runs: [0, 1, 1, 1], nRuns: 1, runHrefs: ["data:image/png;base64,RUN1"], options: { axisZoom: false } });
  dd.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); dd.inst._test.evalTier();
  ok(dd.inst._test.markTier() === "detail", "setup: detail tier");
  const uses = Array.from(dd.el.querySelectorAll("use.vellumwidget-detail-run"));
  const inPan = uses.filter((u) => u.closest("[data-vellum-pan]"));
  const atRoot = uses.filter((u) => !u.closest("[data-vellum-pan]"));
  ok(uses.length === 2 && inPan.length === 1 && !inPan[0].hasAttribute("clip-path") && atRoot.length === 1,
    "one run <use> in the pan group, one at the root for both root-drawn panels");
  const cpId = atRoot.length ? (atRoot[0].getAttribute("clip-path") || "").replace(/^url\(#|\)$/g, "") : "";
  const cp = cpId ? dd.el.querySelector("clipPath#" + cpId) : null;
  ok(cp && cp.querySelectorAll("rect").length === 2 && cp.querySelector("rect").getAttribute("x") === "115",
    "the root <use> is clipped to the boxes of the root panels' marks");
  dd.restore();
  // a raw scene (no pan groups at all) keeps one unclipped root <use> per run
  const dr = mountRuns({ detailMarks: 100 });
  dr.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); dr.inst._test.evalTier();
  ok(Array.from(dr.el.querySelectorAll("use.vellumwidget-detail-run")).every((u) => !u.hasAttribute("clip-path")),
    "without pan groups the run <use>s stay unclipped");
  dr.restore();

  // Panning is not clamped, so a panel can be panned past its own
  // data. Each copy of a whole-scene image in a panel (the mark PNG's <use>,
  // a run on the canvas or in the detail tier) is confined to that panel's
  // own area wherever its T takes it, or a neighbour's part would show.
  {
    // canvas: panned right at 2x (T: x' = 2x - 300), the panel's own area
    // maps to -260..60, so the runs are clipped to 20..60 of its 20..180 rect
    const zp = mountRuns({ panels: true, options: { axisZoom: true } });
    zp.inst._test.setView({ x: 150, y: 25, w: 100, h: 50 }); zp.inst._test.evalTier();
    ok(zp.inst._test.markTier() === "mid", "setup: mid tier, panned past the panel's right edge");
    const zpi = zp.ctx.log.filter((r) => r.op === "img");
    ok(zpi.length === 2 && zpi.every((r) => r.clip.length === 1 && r.clip[0].join(",") === "20,10,40,80"),
      "a run is clipped to the panel's own area under its T, not only to the fixed panel rect");
    // panned wholly past it: the runs are not drawn there at all
    zp.inst._test.setView({ x: 200, y: 25, w: 100, h: 50 }); zp.inst._test.evalTier();
    ok(zp.ctx.log.filter((r) => r.op === "img").length === 0, "a panel panned wholly past its own area draws no run");
    // the mark PNG's <use>: a panel without a clip of its own gets its described rect
    const mu = zp.el.querySelector("[data-vellum-pan] use.vellumwidget-marks");
    const mid = mu ? (mu.getAttribute("clip-path") || "").replace(/^url\(#|\)$/g, "") : "";
    const mr = mid ? zp.el.querySelector("clipPath#" + mid + " rect") : null;
    ok(mr && mr.getAttribute("x") === "20" && mr.getAttribute("y") === "10" && mr.getAttribute("width") === "160" && mr.getAttribute("height") === "80",
      "the mark image's <use> is clipped to the panel's own rect (in the pan group's scene space)");
    zp.restore();
    // detail tier: the run <use> in the pan group gets the same clip, and one
    // clipPath per panel serves every rebuild
    const zd = mountRuns({ panels: true, detailMarks: 100, options: { axisZoom: true } });
    zd.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); zd.inst._test.evalTier();
    ok(zd.inst._test.markTier() === "detail", "setup: detail tier");
    const du = Array.from(zd.el.querySelectorAll("[data-vellum-pan] use.vellumwidget-detail-run"));
    const mu2 = zd.el.querySelector("[data-vellum-pan] use.vellumwidget-marks");
    ok(du.length === 2 && !!mu2.getAttribute("clip-path") && du.every((u) => u.getAttribute("clip-path") === mu2.getAttribute("clip-path")),
      "the detail tier's run <use>s are clipped to the panel's own area too");
    zd.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 }); zd.inst._test.evalTier();
    zd.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); zd.inst._test.evalTier();
    ok(zd.el.querySelectorAll("defs.vellumwidget-clip-defs clipPath").length === 1, "the panel's clip is made once per render");
    zd.restore();
  }

  // State on a flagged mark re-renders its run from the run's SVG
  const RUN_SVG = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><circle data-key="p2" cx="80" cy="50" r="3" fill="#ff0000"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><g><text data-key="p4" x="160" y="50" fill="#000000">lab</text></g></svg>'
  ];
  const svgOf = (src) => /^data:image\/svg\+xml/.test(src || "") ? decodeURIComponent(src.slice(src.indexOf(",") + 1)) : null;
  const runImgs = (ctx) => ctx.log.filter((r) => r.op === "img");
  // Only the touched marks' boxes are re-rendered: the run's PNG is
  // drawn (from a scratch layer) with those boxes cleared, and the restyled
  // run inside them. (perCanvas: the scratch layer records on its own.)
  const st = mountRuns({ runSvg: RUN_SVG, perCanvas: true });
  st.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); st.inst._test.evalTier();
  ok(st.inst._test.runStyled().join(",") === "false,false" && seq(st.ctx) === "fill:25,img:RUN1,fill:125,img:RUN2",
    "no active state -> the runs draw their PNGs");
  st.inst._call("select", ["p1"]); // the condition dims every non-member: p2 (run 1) and p4 (run 2) too
  {
    const ims = runImgs(st.ctx);
    const fills = ims.filter((i) => svgOf(i.src));
    ok(st.inst._test.runStyled().join(",") === "true,true" && fills.length === 2,
      "a condition touching the flagged marks re-renders them from the runs' SVGs");
    ok(fills.length === 2 && /data-key="p2"[^>]*style="opacity:0.28"/.test(svgOf(fills[0].src)) && /data-key="p4"[^>]*style="opacity:0.28"/.test(svgOf(fills[1].src)),
      "... with the dimmed marks at the dim opacity, as SVG mode's class would");
    ok(fills.length === 2 && /width="400" height="200" viewBox="0 0 200 100"/.test(svgOf(fills[0].src)) && fills[0].w === 200,
      "... rasterised at the PNG's resolution, drawn in the scene frame");
    // p2's box 77..83 x 47..53, padded by 2, through the view (x' = 1.25 (x - 20), y' = 1.25 y)
    ok(fills.length === 2 && fills[0].clip.length === 1 && fills[0].clip[0].join(",") === "69,56,13,13",
      "the re-rendered run is drawn only inside the touched mark's box");
    ok(ims.length === 4 && !ims[0].src && !ims[2].src,
      "each run's PNG is drawn first, from a layer");
  }
  st.inst._call("clearSelection", []);
  ok(st.inst._test.runStyled().join(",") === "false,false" && seq(st.ctx) === "fill:25,img:RUN1,fill:125,img:RUN2",
    "clearing the state puts the PNGs back");
  st.inst._call("filter", ["p1", "p3", "p4"]); // a cross-filter hides p2 only
  {
    const ims = runImgs(st.ctx);
    ok(st.inst._test.runStyled().join(",") === "true,false" && ims.length === 2 && !ims[0].src && /RUN2$/.test(ims[1].src),
      "a filter hiding a lone flagged mark only clears its box (nothing to re-render); the untouched run keeps its PNG");
  }
  st.inst._call("clearFilter", []);
  // an export redraws with the patched runs
  st.inst._call("select", ["p1"]);
  {
    const exp = recCtx();
    const saved = { gc: proto.getContext, tdu: proto.toDataURL };
    // the export's canvas records into `exp`; its scratch layers each into their own
    let expMade = 0;
    proto.getContext = function () { return this._rc || (this._rc = expMade++ ? recCtx() : exp); };
    proto.toDataURL = function () { return "data:image/png;base64,REDRAWN"; };
    const r = st.inst._test.exportMarksImage ? st.inst._test.exportMarksImage(2) : null;
    proto.getContext = saved.gc; proto.toDataURL = saved.tdu;
    const ims = runImgs(exp).filter((i) => svgOf(i.src));
    ok(r && ims.length === 2 && ims.every((i) => /opacity:0.28/.test(svgOf(i.src) || "")),
      "the export redraw draws the patched runs");
  }
  st.restore();
  // An alpha if_false restyles a run's marks at that opacity, on the
  // canvas and in the export; a size one leaves the runs as drawn
  {
    const ra = mountRuns({ runSvg: RUN_SVG, perCanvas: true, cond: { selection: "pick", aes: "alpha", tag: "pick:color", if_false: 0.4, empty: true } });
    ra.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); ra.inst._test.evalTier();
    ra.inst._call("select", ["p1"]);
    const fs = runImgs(ra.ctx).filter((i) => svgOf(i.src));
    ok(fs.length === 2 && fs.every((i) => /style="opacity:0.4"/.test(svgOf(i.src)) && !/fill:/.test(svgOf(i.src))),
      "a run's marks restyle at the alpha if_false, not as a colour [" + fs.map((i) => (svgOf(i.src) || "").match(/style="[^"]*"/)).join(" | ") + "]");
    const exp = recCtx();
    const saved = { gc: proto.getContext, tdu: proto.toDataURL };
    // the export's canvas records into `exp`; its scratch layers each into their own
    let expMade = 0;
    proto.getContext = function () { return this._rc || (this._rc = expMade++ ? recCtx() : exp); };
    proto.toDataURL = function () { return "data:image/png;base64,REDRAWN"; };
    const r = ra.inst._test.exportMarksImage ? ra.inst._test.exportMarksImage(2) : null;
    proto.getContext = saved.gc; proto.toDataURL = saved.tdu;
    const eims = runImgs(exp).filter((i) => svgOf(i.src));
    ok(r && eims.length === 2 && eims.every((i) => /opacity:0.4/.test(svgOf(i.src) || "")), "the export redraw keeps the alpha");
    ra.restore();
    const rs = mountRuns({ runSvg: RUN_SVG, perCanvas: true, cond: { selection: "pick", aes: "size", tag: "pick:color", if_false: 2, empty: true } });
    rs.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); rs.inst._test.evalTier();
    rs.inst._call("select", ["p1"]);
    ok(rs.inst._test.runStyled().join(",") === "false,false" && seq(rs.ctx) === "fill:25,img:RUN1,fill:125,img:RUN2",
      "a size if_false leaves the runs (and the exact marks) as drawn");
    rs.restore();
  }
  // An untouched mark whose box meets a touched one's is re-rendered
  // with it (so no mark is half PNG, half browser); one apart keeps the PNG
  {
    const two = ['<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><circle data-key="p2" cx="80" cy="50" r="3"/><circle data-key="p3" cx="84" cy="50" r="3"/></svg>', RUN_SVG[1]];
    const ov = mountRuns({ runSvg: two, perCanvas: true, cx: [40, 80, 84, 160], flags: [0, 4, 4, 8], runs: [0, 1, 1, 2] });
    ov.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); ov.inst._test.evalTier();
    ov.inst._call("select", ["p1", "p3"]); // dims p2 (and p4), not p3
    const fills = runImgs(ov.ctx).filter((i) => svgOf(i.src));
    ok(fills.length === 2 && fills[0].clip.length === 2, "the overlapping untouched mark's box joins the re-rendered region");
    ov.restore();
    const ap = mountRuns({ runSvg: two, perCanvas: true, cx: [40, 80, 120, 160], flags: [0, 4, 4, 8], runs: [0, 1, 1, 2] });
    ap.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); ap.inst._test.evalTier();
    ap.inst._call("select", ["p1", "p3"]);
    const f2 = runImgs(ap.ctx).filter((i) => svgOf(i.src));
    ok(f2.length === 2 && f2[0].clip.length === 1, "a mark apart from the touched ones keeps its PNG pixels");
    ap.restore();
  }
  // the detail tier's runs follow the state
  const sd = mountRuns({ runSvg: RUN_SVG, detailMarks: 100 });
  sd.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); sd.inst._test.evalTier();
  ok(sd.inst._test.markTier() === "detail", "setup: detail tier");
  const runImgEl = (r) => sd.el.querySelector('defs.vellumwidget-detail image[data-run="' + r + '"]');
  ok(/RUN1$/.test(runImgEl(1).getAttribute("href")), "detail: no state -> the run image is the PNG");
  sd.inst._call("select", ["p1"]);
  {
    const pg = Array.from(sd.el.querySelectorAll("g.vellumwidget-detail-patch"));
    const fillOf = (g) => { const u = g.querySelector("use[clip-path]"); const id = u ? u.getAttribute("href").slice(1) : ""; const im = id ? sd.el.querySelector("image#" + id) : null; return im ? svgOf(im.getAttribute("href")) : null; };
    ok(pg.length === 2 && pg.every((g) => /opacity:0.28/.test(fillOf(g) || "")),
      "detail: a condition patches both runs with their restyled marks");
    const png = pg.length ? pg[0].querySelector("use[mask]") : null;
    const mk = png ? sd.el.querySelector("mask#" + png.getAttribute("mask").replace(/^url\(#|\)$/g, "")) : null;
    ok(png && /RUN1$/.test(sd.el.querySelector("image#" + png.getAttribute("href").slice(1)).getAttribute("href")) && mk && mk.querySelectorAll("rect").length === 2 && mk.querySelectorAll("rect")[1].getAttribute("x") === "75",
      "detail: the PNG shows with the touched box masked out");
  }
  sd.inst._call("clearSelection", []);
  ok(!sd.el.querySelector("g.vellumwidget-detail-patch") && /RUN1$/.test(runImgEl(1).getAttribute("href")), "detail: clearing it puts the PNGs back");
  sd.restore();
  // a payload without the SVGs (an older vellumwidget R side): the PNGs stay
  const ns = mountRuns({});
  ns.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); ns.inst._test.evalTier();
  ns.inst._call("select", ["p1"]);
  ok(ns.inst._test.runStyled().join(",") === "false,false" && /RUN1$/.test(runImgs(ns.ctx)[0].src),
    "without run SVGs the runs keep their PNGs");
  ns.restore();

  // Under axis zoom a run's text and point glyphs keep their pixel
  // size, as SVG mode's do: each is drawn at its anchor (mapped through T)
  // with its offsets unscaled, from its slice of the run's PNG, or from an
  // atlas rasterised from the run's SVG when a state restyles it
  {
    const GL = ["point", "point", "point", "text"];
    // 2x about (100, 50): T maps x -> 2(x - 50), y -> 2(y - 25); p2's box
    // (77..83 x 47..53, padded by 2) keeps its 10 x 10 size at its centre
    // (80, 50) -> (60, 50): drawn at 55..65 x 45..55 from the PNG at 2 px
    // per scene px (75..85 -> 150..170); p4 maps to x = 220, out of view
    const c1 = mountRuns({ panels: true, marks: GL, options: { axisZoom: true } });
    c1.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); c1.inst._test.evalTier();
    ok(c1.inst._test.markTier() === "mid", "setup: mid tier at 2x");
    const ci = c1.ctx.log.filter((r) => r.op === "img");
    ok(ci.length === 1 && /RUN1$/.test(ci[0].src) && ci[0].a.join(",") === "150,90,20,20,55,45,10,10",
      "a flagged glyph is its slice of the run PNG, at its centre under T and at constant size");
    ok(ci.length === 1 && ci[0].clip && ci[0].clip.length === 1 && ci[0].clip[0].join(",") === "20,10,160,80",
      "... clipped to the panel");
    // The glyph is hit where it is drawn: its 6 px disc about (80, 50)
    // stays 6 screen px, so 3 scene px at 2x (a 1.5 radius in the frame the
    // pointer is mapped into), not the record box
    ok(Math.abs(c1.inst._test.distToKey(82.5, 50, "p2") - 1) < 1e-9,
      "a constant glyph's hit distance is to its constant-size disc [" + c1.inst._test.distToKey(82.5, 50, "p2") + "]");
    ok(c1.inst._test.nearestKeyAt(82.5, 50, 0.5) === null && c1.inst._test.nearestKeyAt(81, 50, 0.5) === "p2",
      "... so a pointer just outside it no longer picks it");
    // ... and ringed there, at its 1x size: radius (6 / 2 + 2) screen px = 2.5 scene px
    c1.inst._call("select", ["p2"]);
    const ring = c1.el.querySelector(".vellumwidget-fb-sel");
    ok(ring && ring.tagName.toLowerCase() === "ellipse" && ring.getAttribute("cx") === "80" && ring.getAttribute("cy") === "50" &&
       ring.getAttribute("rx") === "2.5" && ring.getAttribute("ry") === "2.5",
      "the selection ring of a constant glyph keeps its 1x size under axis zoom");
    // A brush tests the drawn (constant-size) box, 78.5..81.5, not the
    // T-scaled record box: a brush over 82..90 grazes only the record box
    ok(c1.inst._test.brushKeysIn({ x0: 82, y0: 40, x1: 90, y1: 60 }).indexOf("p2") < 0,
      "a brush over the record box but off the drawn glyph misses it");
    ok(c1.inst._test.brushKeysIn({ x0: 81, y0: 40, x1: 90, y1: 60 }).indexOf("p2") >= 0,
      "... and one over the drawn glyph takes it");
    c1.restore();
    // a start-anchored label (anchor 150, 50 from the run's SVG) keeps its
    // size about the anchor: at 2x its box 150..170 x 45..55 is 150..160 x 47.5..52.5
    {
      const lab = [RUN_SVG[0], '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><text data-key="p4" x="150" y="50">lab</text></svg>'];
      const c9 = mountRuns({ panels: true, marks: GL, runSvg: lab, options: { axisZoom: true } });
      c9.inst._test.setView({ x: 100, y: 25, w: 100, h: 50 }); c9.inst._test.evalTier();
      const d1 = c9.inst._test.distToKey(158, 50, "p4"), d2 = c9.inst._test.distToKey(165, 50, "p4");
      ok(d1 === 0 && Math.abs(d2 - 5) < 1e-9, "a constant label's hit box shrinks about its anchor [" + d1 + "," + d2 + "]");
      c9.inst._call("select", ["p4"]);
      const r9 = c9.el.querySelector(".vellumwidget-fb-sel");
      ok(r9 && r9.getAttribute("cx") === "155" && r9.getAttribute("rx") === "6", "... and its ring sits on the drawn label");
      // A lasso takes the label by its drawn box's centre (155, 50),
      // not its record box's (160, 50)
      const sq = (x0, x1) => [{ x: x0, y: 40 }, { x: x1, y: 40 }, { x: x1, y: 60 }, { x: x0, y: 60 }];
      ok(c9.inst._test.lassoKeysIn(sq(157, 165)).indexOf("p4") < 0 && c9.inst._test.lassoKeysIn(sq(152, 158)).indexOf("p4") >= 0,
        "a lasso tests a constant label at its drawn centre");
      c9.restore();
    }
    // at 1x nothing changes: the record box, a circle ring
    {
      const c0 = mountRuns({ panels: true, marks: GL, options: { axisZoom: true } });
      c0.inst._call("select", ["p2"]);
      const r0 = c0.el.querySelector(".vellumwidget-fb-sel");
      ok(c0.inst._test.distToKey(82.5, 50, "p2") === 0 && (!r0 || (r0.tagName.toLowerCase() === "circle" && r0.getAttribute("r") === "5")),
        "at 1x the record box and ring are used as before");
      // A ring drawn at 1x is redrawn when the view zooms by axis:
      // at its constant-size mark's 1x size (an ellipse of 2.5 scene px at
      // 2x), clipped to its panel at the new T (20..180 x 10..90 -> 60..140 x 30..70)
      c0.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 });
      const r1 = c0.el.querySelector(".vellumwidget-fb-sel");
      ok(r1 && r1.tagName.toLowerCase() === "ellipse" && r1.getAttribute("rx") === "2.5",
        "a selection ring follows an axis zoom to its constant-size mark [" + (r1 && r1.outerHTML) + "]");
      const cid = r1 ? (r1.getAttribute("clip-path") || "").replace(/^url\(#|\)$/g, "") : "";
      const crc = cid ? c0.el.querySelector("clipPath#" + cid + " rect") : null;
      ok(crc && [crc.getAttribute("x"), crc.getAttribute("y"), crc.getAttribute("width"), crc.getAttribute("height")].join(",") === "60,30,80,40",
        "... clipped to its panel's rect at the current T [" + (crc && crc.outerHTML) + "]");
      c0.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 });
      const r2 = c0.el.querySelector(".vellumwidget-fb-sel");
      ok(r2 && r2.tagName.toLowerCase() === "circle" && r2.getAttribute("r") === "5",
        "back at 1x the ring is the record's circle again");
      c0.restore();
    }
    // zoom_marks = "scale" keeps the run scaling with the zoom
    const c2 = mountRuns({ panels: true, marks: GL, options: { axisZoom: true, zoomMarks: "scale" } });
    c2.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); c2.inst._test.evalTier();
    const c2i = c2.ctx.log.filter((r) => r.op === "img");
    ok(c2i.length === 2 && c2i.every((r) => r.a.length === 4 && Math.abs(r.t[0] - 2) < 1e-6),
      "zoom_marks = 'scale' draws the runs scaled by T, as before");
    c2.restore();
    // a restyled glyph comes from the atlas: alone in its cell, at the dim opacity
    const c3 = mountRuns({ panels: true, marks: GL, runSvg: RUN_SVG, options: { axisZoom: true } });
    c3.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); c3.inst._test.evalTier();
    c3.inst._call("select", ["p1"]); // dims p2 and p4
    const c3i = c3.ctx.log.filter((r) => r.op === "img");
    const at = c3i.length ? svgOf(c3i[0].src) : null;
    ok(c3i.length === 1 && at && /translate\(-71 -41\)/.test(at) && /data-key="p2"[^>]*style="opacity:0.28"/.test(at) && !/data-key="p4"/.test(at),
      "a restyled glyph is drawn from the atlas: its node alone in a cell, styled");
    ok(c3i.length === 1 && c3i[0].a.join(",") === "8,8,20,20,55,45,10,10",
      "... from its cell (at the atlas gap), at the same constant-size spot");
    c3.inst._call("clearSelection", []);
    const c3j = c3.ctx.log.filter((r) => r.op === "img");
    ok(c3j.length === 1 && /RUN1$/.test(c3j[0].src), "clearing the state goes back to the PNG slice");
    c3.restore();
    // overlapping marks of a run come from the atlas even without state, so
    // no slice carries a neighbour's ink
    const ov = ['<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><g mask="url(#m)"><circle data-key="p2" cx="80" cy="50" r="3"/><circle data-key="p3" cx="82" cy="50" r="3"/></g><defs><mask id="m"/></defs></svg>',
      RUN_SVG[1]];
    const c4 = mountRuns({ panels: true, marks: GL, runSvg: ov, cx: [40, 80, 84, 160], flags: [0, 4, 4, 8], runs: [0, 1, 1, 2], options: { axisZoom: true } });
    c4.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); c4.inst._test.evalTier();
    c4.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); // (the mock loads images at once, mid-paint: redraw)
    const c4i = c4.ctx.log.filter((r) => r.op === "img");
    const a4 = c4i.length ? svgOf(c4i[0].src) : null;
    ok(c4i.length === 2 && a4 && c4i.every((r) => r.src === c4i[0].src) && /<defs><mask id="m"/.test(a4) && (a4.match(/<g mask="url\(#m\)">/g) || []).length === 2,
      "overlapping marks are drawn from atlas cells, each with its ancestors' groups (the mask) and the defs");
    c4.restore();
    // a run with a mark that scales (a polygon): the PNG with the constant
    // marks' boxes cleared, then the constant marks
    const c5 = mountRuns({ panels: true, marks: ["point", "point", "polygon", "path"], flags: [0, 4, 4, 8], runs: [0, 1, 1, 2], options: { axisZoom: true } });
    c5.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); c5.inst._test.evalTier();
    const c5i = c5.ctx.log.filter((r) => r.op === "img");
    ok(c5i.length === 3 && !c5i[0].src && c5i[1].a.length === 8 && /RUN1$/.test(c5i[1].src),
      "a mixed run draws its scaled rest (the PNG minus the constant boxes, via a layer) then its constant marks");
    c5.restore();
    // detail tier: the constant mark is a cell in a nested viewport,
    // counter-scaled about its anchor from the pan group's vars; its
    // stand-in follows it
    const c6 = mountRuns({ panels: true, marks: GL, detailMarks: 100, options: { axisZoom: true } });
    c6.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 }); c6.inst._test.evalTier();
    ok(c6.inst._test.markTier() === "detail", "setup: detail tier");
    const sp = c6.el.querySelector("g.vellumwidget-detail-split");
    const cg = sp ? sp.querySelector("g.vellumwidget-detail-const") : null;
    const vp = cg ? cg.querySelector("svg") : null;
    ok(cg && /translate\(80px, ?50px\) scale\(var\(--vw-ix, ?1\), ?var\(--vw-iy, ?1\)\) translate\(-80px, ?-50px\)/.test(cg.style.transform),
      "detail: the constant mark is counter-scaled about its anchor");
    ok(vp && vp.getAttribute("viewBox") === "75 45 10 10" && vp.getAttribute("x") === "75" && /runpng1$/.test(vp.querySelector("use").getAttribute("href")),
      "detail: ... showing its slice of the run PNG in a nested viewport");
    const px = c6.el.querySelector('.vellumwidget-detail-proxy[data-key="p2"]');
    ok(px && /scale\(var\(--vw-ix/.test(px.style.transform), "detail: the stand-in is counter-scaled with it");
    ok(!c6.el.querySelector("use.vellumwidget-detail-run"), "detail: no scaled run image for a run of constant marks only");
    c6.restore();
  }

  // A run under a blend mode is drawn on a canvas of its own, stacked
  // over the marks before it with the run's mix-blend-mode; the marks after it
  // go on the next canvas up, composited normally
  const bl = mountRuns({ perCanvas: true, flags: [0, 36, 0, 8], runBlend: ["multiply", "normal"] });
  const layersOf = (t) => Array.from(t.el.querySelectorAll("canvas.vellumwidget-canvas-layer"));
  const shownLayers = (t) => layersOf(t).filter((c) => c.style.display === "block");
  ok(bl.inst._test.runsAttached() && bl.inst._test.listExact() === true, "a blend-mode run with its mode attaches: the list is exact");
  {
    const L = shownLayers(bl);
    ok(bl.el.querySelector("canvas.vellumwidget-canvas").style.display === "block" && L.length === 2,
      "at the overview zoom the canvas and two stacked layers stand in for the mark PNG (it can't show the blend)");
    ok(L.length === 2 && L[0].style.mixBlendMode === "multiply" && L[1].style.mixBlendMode === "",
      "the first layer blends (multiply), the next composites normally");
    ok(L.length === 2 && seq(bl.ctx) === "fill:40" && seq(L[0]._rc) === "img:RUN1" && seq(L[1]._rc) === "fill:120,img:RUN2",
      "p1 on the marks canvas, run 1 alone on the blend layer, then p3 and run 2 above it");
    ok(bl.el.querySelector(".vellumwidget-stage").classList.contains("vellumwidget-blend-iso"), "the stage isolates the blending");
    ok(!marksShown(bl), "the mark PNG is hidden");
  }
  bl.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); bl.inst._test.evalTier();
  {
    const L = shownLayers(bl);
    ok(bl.inst._test.markTier() === "mid" && L.length === 2 && seq(bl.ctx) === "fill:25" && seq(L[0]._rc) === "img:RUN1" && seq(L[1]._rc) === "fill:125,img:RUN2",
      "the mid tier stacks the same way");
  }
  {
    const exp = recCtx();
    const saved = { gc: proto.getContext, tdu: proto.toDataURL };
    const made = [];
    proto.getContext = function () { if (!this._rc) { this._rc = made.length ? recCtx() : exp; made.push(this); } return this._rc; };
    proto.toDataURL = function () { return "data:image/png;base64,L" + made.indexOf(this); };
    const r = bl.inst._test.exportMarksImage(2);
    proto.getContext = saved.gc; proto.toDataURL = saved.tdu;
    ok(r && r.href === "data:image/png;base64,L0" && r.layers && r.layers.length === 2 &&
      r.layers[0].blend === "multiply" && r.layers[1].blend === "normal" && seq(made[1]._rc) === "img:RUN1",
      "the export redraw is split the same way: the marks, then each layer with its blend mode");
  }
  bl.restore();
  const bd = mountRuns({ perCanvas: true, flags: [0, 36, 0, 8], runBlend: ["multiply", "normal"], detailMarks: 100 });
  bd.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); bd.inst._test.evalTier();
  {
    const uses = Array.from(bd.el.querySelectorAll("use.vellumwidget-detail-run"));
    ok(bd.inst._test.markTier() === "detail" && uses.length === 2 &&
      uses[0].style.getPropertyValue("mix-blend-mode") === "multiply" && !uses[1].style.getPropertyValue("mix-blend-mode"),
      "detail: the blend run's <use> carries its mix-blend-mode, the other none");
    ok(shownLayers(bd).length === 0 && !bd.el.querySelector(".vellumwidget-stage").classList.contains("vellumwidget-blend-iso"),
      "detail: the stacked canvases are hidden with the marks canvas");
  }
  bd.restore();
  // fallbacks: a run that can't be composited, or an unknown mode
  const be = mountRuns({ flags: [0, 36, 0, 8], runBlend: ["", "normal"] });
  ok(!be.inst._test.runsAttached() && be.inst._test.listExact() === false, "fallback: a run vellum can't composite (\"\") keeps the PNG path");
  be.restore();
  const bu = mountRuns({ flags: [0, 36, 0, 8], runBlend: ["plus-lighter", "normal"] });
  ok(!bu.inst._test.runsAttached(), "fallback: an unknown blend mode keeps the PNG path");
  bu.restore();
  const bs = mountRuns({ flags: [0, 36, 0, 8], runBlend: ["multiply"] });
  ok(!bs.inst._test.runsAttached(), "fallback: a run_blend that doesn't match the runs is ignored (flag 32 -> PNG path)");
  bs.restore();
  // no blend run: one canvas, no layers, and the overview keeps the mark PNG
  const bn = mountRuns({ perCanvas: true, runBlend: ["normal", "normal"] });
  ok(bn.inst._test.listExact() === true && layersOf(bn).length === 0 && marksShown(bn),
    "runs without a blend mode: no stacked layers, the overview keeps the mark PNG");
  bn.restore();

  // the raster export's redraw includes the runs
  const x = mountRuns({});
  {
    const exp = recCtx();
    let captured = null;
    const saved = { gc: proto.getContext, tdu: proto.toDataURL, Blob: global.Blob, XS: global.XMLSerializer, cou: URL.createObjectURL, rou: URL.revokeObjectURL };
    proto.getContext = function () { return exp; };
    proto.toDataURL = function () { return "data:image/png;base64,REDRAWN"; };
    global.Blob = function (parts) { captured = parts.join(""); };
    global.XMLSerializer = window.XMLSerializer;
    URL.createObjectURL = function () { return "blob:x"; };
    URL.revokeObjectURL = function () {};
    const aClick = window.HTMLAnchorElement.prototype.click;
    window.HTMLAnchorElement.prototype.click = function () {};
    x.el.querySelector('[data-act="svg"]').click();
    window.HTMLAnchorElement.prototype.click = aClick;
    proto.getContext = saved.gc; proto.toDataURL = saved.tdu;
    global.Blob = saved.Blob; global.XMLSerializer = saved.XS;
    URL.createObjectURL = saved.cou; URL.revokeObjectURL = saved.rou;
    ok(/vellumwidget-marks-export/.test(captured || "") && !/ORIGINAL/.test(captured || "") && seq(exp) === "fill:80,img:RUN1,fill:240,img:RUN2",
      "the export redraws the exact marks and the runs in paint order");
  }
  x.restore();

  // fallbacks: exactly the old behaviour
  const none = mountRuns({ noFlagged: true });
  none.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); none.inst._test.evalTier();
  ok(!none.inst._test.runsAttached() && none.inst._test.listExact() === false && none.inst._test.markTier() === "mid" &&
    marksShown(none) && seq(none.ctx) === "" && none.el.querySelector("canvas.vellumwidget-canvas").style.display !== "block",
    "fallback: no run rasters (too many runs) -> inexact list, mark PNG kept, no detail");
  none.restore();
  // The zoomed canvas over the kept PNG redraws only the records
  // painted after every flagged one; p1 and p3 sit under the flagged p4 (a
  // label on a point, say), so above it was the PNG alone. With the flagged
  // record first (p2 only), p3 and p4 are above it and still redrawn.
  const under = mountRuns({ noFlagged: true, flags: [0, 4, 0, 0] });
  under.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); under.inst._test.evalTier();
  ok(under.inst._test.listExact() === false && marksShown(under) && seq(under.ctx) === "fill:125/175",
    "an inexact list redraws only the records above its last flagged one (p3, p4; not p1)");
  under.restore();
  const old = mountRuns({ noRuns: true });
  ok(!old.inst._test.runsAttached() && old.inst._test.listExact() === false, "fallback: a list without runs ignores the rasters");
  old.restore();
  const short = mountRuns({ runHrefs: ["data:image/png;base64,RUN1"] });
  ok(!short.inst._test.runsAttached() && short.inst._test.listExact() === false, "fallback: one raster short of the runs -> unchanged");
  short.restore();
  // Without the run rasters (more than .MAX_FLAGGED_RUNS runs, or a blend
  // mode the browser can't composite) a zoom with every mark in view under detail_marks never
  // builds the detail tier, whose loop skips flagged records: the list is
  // inexact, so the tier stays mid and the mark PNG (which draws the flagged
  // marks) stays shown.
  for (const o of [{ noFlagged: true }, { noRuns: true }]) {
    const t = mountRuns(Object.assign({ detailMarks: 100 }, o));
    t.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); t.inst._test.evalTier();
    ok(t.inst._test.markTier() === "mid" && marksShown(t) && !t.el.querySelector(".vellumwidget-detail"),
      "" + Object.keys(o)[0] + ": flagged marks without run rasters keep the PNG; no detail tier drops them");
    t.restore();
  }
  const blend = mountRuns({ flags: [0, 36, 0, 8] });
  ok(!blend.inst._test.runsAttached() && blend.inst._test.listExact() === false, "fallback: a blend-mode mark (flag 32) keeps the PNG path");
  blend.restore();
  const uncovered = mountRuns({ flags: [0, 4, 8, 8] });
  ok(!uncovered.inst._test.runsAttached(), "fallback: a flagged record outside every run -> unchanged");
  uncovered.restore();
  autoLoad = false;
  const lazy = mountRuns({});
  lazy.inst._test.setView({ x: 20, y: 0, w: 160, h: 80 }); lazy.inst._test.evalTier();
  ok(!lazy.inst._test.runsAttached() && lazy.inst._test.markTier() === "mid" && marksShown(lazy),
    "until the rasters load, the old behaviour holds");
  pending.splice(0).forEach((img) => img.onload && img.onload());
  ok(lazy.inst._test.runsAttached() && lazy.inst._test.listExact() === true && /img:RUN2/.test(seq(lazy.ctx)) && !marksShown(lazy),
    "once they load the canvas redraws with the runs");
  lazy.restore();
  autoLoad = true;
  if (srcDesc) Object.defineProperty(imgProto, "src", srcDesc); else delete imgProto.src;
}

finish();
