// Raster mode: the mark image, split render, crisp-zoom canvas, export and
// fallback dots (srcts/features/raster.ts).
"use strict";
const { ok, window, document, T, installCrosstalk, miniSvg, mount, fireOn, f32, u8, slowChecks, finish } = require("./harness");

installCrosstalk();

// ===================== raster mode without a display list ignores a cross-filter =====================
{
  const { el: e, inst } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="20" viewBox="0 0 120 20"></svg>',
    marks: { href: "data:,", width: 120, height: 20 },
    elements: { key: ["k0", "k1", "k2"], x0: [0, 10, 20], y0: [0, 0, 0], x1: [4, 14, 24], y1: [4, 4, 4] },
    options: { hover: true, select: true, nearest: true, raster: true, selectMode: "multiple", crosstalk: "rasterNoList" }
  }, 120, 20);
  new window.crosstalk.FilterHandle("rasterNoList").set(["k0"]);
  ok(inst._test.rasterMode() && inst._test.displayListSize() === 0, "setup: raster mode, no display list");
  ok(!inst._test.inert("k1") && !inst._test.inert("k2"),
    "a crosstalk filter leaves the (still drawn) marks pickable, as filter_by() does");
  inst._call("filter", ["k0"]);
  ok(!inst._test.inert("k1"), "vw_filter() likewise");
  inst._call("select", ["k1"]);
  ok(e.querySelector(".vellumwidget-dim-layer").querySelectorAll("circle").length === 1, "a filtered-out mark can still be selected");
}

// ============ raster mode (base image + index-driven interaction) ============
// A very large scene ships as one base <image> with NO per-element DOM nodes; all
// interaction resolves against the spatial index and draws feedback rings on the
// overlay. Here we drive selection via the proxy (coordinate-free) and hover via a
// synthetic event with rAF made synchronous.
{
  const N = 12;
  const key = [], x0 = [], y0 = [], x1 = [], y1 = [], tt = [];
  for (let i = 0; i < N; i++) { key.push("k" + i); const gx = i * 10; x0.push(gx); y0.push(0); x1.push(gx + 4); y1.push(4); tt.push("pt " + i); }
  const { el: eR, inst: iR } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="20" viewBox="0 0 120 20" role="img" aria-labelledby="vw-t">' +
      '<title id="vw-t">My cloud</title></svg>',
    marks: { href: "data:,", width: 120, height: 20 },
    elements: { key: key, x0: x0, y0: y0, x1: x1, y1: y1, tooltip: tt },
    options: { tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true, nearest: true, a11y: true, raster: true, selectMode: "multiple" }
  }, 120, 20);

  ok(iR._test.rasterMode() === true, "raster: rasterMode flag on");
  ok(iR._test.largeDim() === false, "raster: large-dim path off in raster mode");
  ok(iR._test.indexSize() === N, "raster: spatial index built from the element table");
  ok(eR.querySelectorAll("[data-key]").length === 0, "raster: no per-element DOM nodes");
  ok(!!eR.querySelector("image"), "raster: base image present");
  const dim = eR.querySelector(".vellumwidget-dim-layer");
  ok(!!dim, "raster: overlay layer present");

  // a11y: labelled image, not graphics-document; no per-element data table blowup
  const svgR = eR.querySelector("svg");
  ok(svgR.getAttribute("role") === "img", "raster a11y: chart is a labelled image (role=img)");
  ok(!eR.querySelector("table.vellumwidget-data-table"), "raster a11y: no per-element data table built");

  // selection (via proxy — no coordinates) draws one ring per key on the overlay
  iR._call("select", ["k3", "k7"]);
  ok(dim.querySelectorAll("circle").length === 2, "raster: selection draws one ring per selected key");
  iR._call("clearSelection");
  ok(dim.querySelectorAll("circle").length === 0, "raster: clearing selection removes the rings");

  // hover snaps to the nearest mark via the index and draws a hover ring. jsdom has
  // no getScreenCTM and zero-size rects, so toUser falls back to (0,0); k0's bbox is
  // at the origin, so the nearest scan resolves to it.
  fireOn(eR.querySelector("svg"), "pointermove", eR.querySelector("image"));
  ok(dim.querySelectorAll("circle").length >= 1, "raster: hover snaps to nearest mark and draws a hover ring");
  ok(eR.querySelector(".vellumwidget-tip").classList.contains("vellumwidget-show"), "raster: hover shows the tooltip");
  fireOn(eR.querySelector("svg"), "pointerleave", eR.querySelector("svg"));
  ok(dim.querySelectorAll("circle").length === 0, "raster: leaving clears the hover ring");

  // selection above the ring cap draws no rings (the selection is still tracked)
  const BIG = 2100, bk = [], bx0 = [], by0 = [], bx1 = [], by1 = [];
  for (let i = 0; i < BIG; i++) { bk.push("b" + i); bx0.push(i); by0.push(0); bx1.push(i + 1); by1.push(1); }
  const { el: eB, inst: iB } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2100 20"></svg>',
    marks: { href: "data:,", width: 2100, height: 20 },
    elements: { key: bk, x0: bx0, y0: by0, x1: bx1, y1: by1 },
    options: { select: true, raster: true, selectMode: "multiple" }
  }, 100, 20);
  iB._call("select", bk); // 2100 > cap 2000
  ok(eB.querySelector(".vellumwidget-dim-layer").querySelectorAll("circle").length === 0,
    "raster: selection above the ring cap draws no rings (still tracked/reported)");
}

// ============ crisp-zoom canvas layer (raster mode) ============
{
  // pure helpers
  ok(T.isZoomedIn({ x: 0, y: 0, w: 50, h: 50 }, { x: 0, y: 0, w: 100, h: 100 }) === true,
    "canvas: isZoomedIn true when the view is narrower than the original");
  ok(T.isZoomedIn({ x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 100, h: 100 }) === false,
    "canvas: isZoomedIn false at the original extent");
  ok(T.isZoomedIn({ x: 0, y: 0, w: 200, h: 200 }, { x: 0, y: 0, w: 100, h: 100 }) === false,
    "canvas: isZoomedIn false when zoomed out");
  const p = T.userToCanvas({ x: 10, y: 10, w: 20, h: 20 }, 100, 100, 20, 20);
  ok(Math.abs(p.px - 50) < 1e-9 && Math.abs(p.py - 50) < 1e-9,
    "canvas: userToCanvas maps a viewBox point into canvas pixels");

  // A raster widget creates a canvas layer; jsdom has no 2D context, so the layer
  // gracefully stays empty and inert (sampling no-ops), and zooming never throws.
  const { el: eC, inst: iC } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="20" viewBox="0 0 120 20">' +
      '</svg>',
    marks: { href: "data:,", width: 120, height: 20 },
    elements: { key: ["k0", "k1"], x0: [0, 10], y0: [0, 0], x1: [4, 14], y1: [4, 4] },
    options: { hover: true, select: true, zoom: true, brush: true, toolbar: true, nearest: true, raster: true, selectMode: "multiple" }
  }, 120, 20);
  ok(iC._test.hasCanvas() === true, "canvas: raster mode creates the crisp-zoom canvas layer");
  ok(!!eC.querySelector("canvas.vellumwidget-canvas"), "canvas: the canvas element is in the DOM");
  ok(iC._test.pointCount() === 0, "canvas: no 2D context (jsdom) -> sampling no-ops, image-only fallback");
  let threw = false;
  try { iC._call("zoom", ["k1"]); iC._call("resetZoom"); } catch (e) { threw = true; }
  ok(!threw, "canvas: zooming a raster widget without a 2D context does not throw");

  // SVG mode never creates a canvas.
  const iS = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 30"><path data-key="a" d="M1 1h9v9z"/></svg>',
    elements: { key: ["a"], x0: [1], y0: [1], x1: [10], y1: [10] },
    options: { hover: true, select: true, selectMode: "multiple" }
  }, 60, 30).inst;
  ok(iS._test.hasCanvas() === false, "canvas: SVG mode does not create a canvas layer");
}

// ============ split render in raster mode ============
// Raster mode with vellum's split render ships SVG furniture plus a PNG of the
// keyed marks (`marks`), which the runtime places in each panel's pan group so
// axis zoom (and the navigator, and binds) work as in SVG mode.
{
  const PNG1 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
  const panel = (name, px0, px1) => ({
    name: name, px0: px0, py0: 10, px1: px1, py1: 90,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
  });
  // Furniture only (layer = "unkeyed"): the pan groups hold no keyed marks.
  const furn = (names) =>
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100">' +
    '<defs><clipPath id="c0"><rect x="0" y="0" width="400" height="100"/></clipPath></defs>' +
    names.map((n) => '<g data-vellum-panel="' + n + '" clip-path="url(#c0)"><g data-vellum-pan="' + n + '">' +
      '<g role="grid"><path d="M0 0 L0 80" stroke="#ffffff"/></g></g></g>').join("") +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">50</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">25</text></g></svg>';
  function mountSplit(names, panels, marksPanels, opts) {
    return mount({
      svg: furn(names),
      elements: { key: ["a", "b"], mark: { levels: "point", codes: [0, 0] },
        x0: [100, 300], y0: [50, 50], x1: [102, 302], y1: [52, 52] },
      panels: panels,
      marks: { href: PNG1, width: 400, height: 100, panels: marksPanels },
      options: Object.assign({ raster: true, hover: true, select: true, zoom: true, selectMode: "multiple" }, opts || {})
    }, 400, 100);
  }

  // one panel: a <use> in the pan group, the image defined once, axis zoom on.
  const one = mountSplit(["panel-1-1"], [panel("panel-1-1", 20, 180)], "panel-1-1");
  const pan1 = one.el.querySelector('[data-vellum-pan="panel-1-1"]');
  const use1 = pan1.querySelector("use.vellumwidget-marks");
  const def1 = one.el.querySelector("defs.vellumwidget-marks-defs image.vellumwidget-marks");
  ok(!!use1 && !!def1, "split: the mark image is defined once and drawn by a <use> in the pan group");
  ok(use1.getAttribute("href") === "#" + def1.getAttribute("id"), "split: the <use> references the image definition");
  ok(pan1.lastChild === use1, "split: the marks sit above the panel's unkeyed content");
  ok(one.inst._test.rasterMode() === true && one.inst._test.axisZoomActive() === true,
    "split: raster mode with the mark layer in the pan groups zooms by axis");
  const lab0 = one.inst._test.retickLabels().map((l) => l.text).join(",");
  one.inst._test.setView({ x: 50, y: 25, w: 200, h: 50 });
  const tm = /matrix\(([-\d.eE]+)/.exec(one.inst._test.panTransform());
  ok(tm && Math.abs(parseFloat(tm[1]) - 2) < 1e-6, "split: zooming scales the pan group (and the marks in it) 2x");
  ok(one.el.querySelector("svg").getAttribute("viewBox") === "0 0 400 100", "split: the frame stays at vb0 under axis zoom");
  const lab1 = one.inst._test.retickLabels().map((l) => l.text).join(",");
  ok(lab0.length > 0 && lab1.length > 0 && lab0 !== lab1, "split: the real axes re-tick in raster mode");

  // export: one SVG document with the mark layer and the re-ticked labels folded in.
  {
    let captured = null;
    const saved = { Blob: global.Blob, XS: global.XMLSerializer, cou: URL.createObjectURL, rou: URL.revokeObjectURL };
    global.Blob = function (parts) { captured = parts.join(""); };
    global.XMLSerializer = window.XMLSerializer;
    URL.createObjectURL = function () { return "blob:x"; };
    URL.revokeObjectURL = function () {};
    const aClick = window.HTMLAnchorElement.prototype.click;
    window.HTMLAnchorElement.prototype.click = function () {}; // no jsdom navigation
    one.el.querySelector('[data-act="svg"]').click();
    window.HTMLAnchorElement.prototype.click = aClick;
    global.Blob = saved.Blob; global.XMLSerializer = saved.XS;
    URL.createObjectURL = saved.cou; URL.revokeObjectURL = saved.rou;
    ok(captured && /<use[^>]*class="vellumwidget-marks"/.test(captured) && /<image[^>]*class="vellumwidget-marks"/.test(captured),
      "split export: the SVG carries the mark layer (furniture + marks in one image)");
    ok(captured && captured.indexOf("vellumwidget-retick-export") >= 0 && captured.indexOf(">" + one.inst._test.retickLabels()[0].text + "<") >= 0,
      "split export: the re-ticked axis labels are folded into the exported SVG");
  }

  // facets: one <use> per panel, one definition; ids are page-unique.
  const two = mountSplit(["panel-1-1", "panel-1-2"], [panel("panel-1-1", 20, 180), panel("panel-1-2", 220, 380)],
    ["panel-1-1", "panel-1-2"]);
  ok(two.el.querySelectorAll("use.vellumwidget-marks").length === 2 &&
     two.el.querySelectorAll("image.vellumwidget-marks").length === 1, "split: facets get a <use> each of one image");
  ok(two.el.querySelector("image.vellumwidget-marks").getAttribute("id") !== def1.getAttribute("id"),
    "split: the image id is unique per widget");
  ok(two.inst._test.axisZoomActive() === true, "split: facets zoom by axis in raster mode");
  // Each panel's <use> is clipped by the panel's own clip (read in the
  // pan group's scene space), so a pan never shows a neighbour's marks there
  ok(Array.from(two.el.querySelectorAll("use.vellumwidget-marks")).every((u) => u.getAttribute("clip-path") === "url(#c0)"),
    "split: each panel's mark <use> carries the panel's own clip");

  // a listed panel without a pan group: one image over the whole scene, viewBox zoom.
  const root = mountSplit(["panel-1-1"], [panel("panel-1-1", 20, 180)], ["panel-1-1", "panel-9"]);
  const rootImg = root.el.querySelector("svg > image.vellumwidget-marks");
  ok(!!rootImg && !root.el.querySelector("use.vellumwidget-marks"), "split: a missing pan group falls back to one root image");
  ok(root.inst._test.axisZoomActive() === false, "split: the root fallback keeps viewBox zoom");

  // navigator: available in split raster mode; its clone keeps one <use>, no defs.
  const nav = mountSplit(["panel-1-1", "panel-1-2"], [panel("panel-1-1", 20, 180), panel("panel-1-2", 220, 380)],
    ["panel-1-1", "panel-1-2"], { navigator: true });
  const mini = miniSvg(nav.el);
  ok(!!mini, "split: the navigator is built in raster mode");
  const miniUse = mini && mini.querySelectorAll("use.vellumwidget-marks");
  const miniDefs = mini && mini.querySelectorAll("defs");
  ok(miniUse && miniUse.length === 1 && miniDefs.length === 1 && miniDefs[0].classList.contains("vellumwidget-marks-defs"),
    "split: the navigator clone keeps one mark <use> and only the mark image's defs");
  ok(miniUse && miniUse.length && !!mini.querySelector(miniUse[0].getAttribute("href")),
    "split: the navigator's mark <use> resolves inside its own image");
  ok(nav.inst._test.axisZoomActive() === true, "split: navigator + axis zoom in raster mode");
}

// ============ conditions / filters in the node-less raster tiers ============
{
  // A recording 2D context: each fill/stroke with its style, alpha and the
  // circle centres traced since the last beginPath.
  function recCtx() {
    const log = [];
    let arcs = [];
    const c = {
      log: log, fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, lineWidth: 1, lineCap: "butt", lineJoin: "miter",
      _stack: [],
      save() { this._stack.push([this.fillStyle, this.strokeStyle, this.globalAlpha]); },
      restore() { const v = this._stack.pop(); if (v) { this.fillStyle = v[0]; this.strokeStyle = v[1]; this.globalAlpha = v[2]; } },
      setTransform() {}, clearRect() { log.length = 0; }, rect() {}, clip() {}, moveTo() {}, lineTo() {}, closePath() {}, setLineDash() {},
      beginPath() { arcs = []; },
      arc(x) { arcs.push(Math.round(x)); },
      fill() { log.push({ op: "fill", style: this.fillStyle, alpha: this.globalAlpha, xs: arcs.slice() }); },
      stroke() { log.push({ op: "stroke", style: this.strokeStyle, alpha: this.globalAlpha, xs: arcs.slice() }); }
    };
    return c;
  }
  // Which circle centres were filled, and how: "x:style@alpha".
  const fills = (ctx) => ctx.log.filter((r) => r.op === "fill").flatMap((r) => r.xs.map((x) => x + ":" + r.style + "@" + r.alpha)).sort();
  // 4 opaque red circles at x = 40, 80, 120, 160 in panel-1-1.
  function dlOf(n, flagged) {
    const xs = [40, 80, 120, 160];
    return {
      format: "vellum-display-list", version: 1, width: 200, height: 100, n: n,
      record: { kind: { type: "u8", n: n, const: 0 }, paint: { type: "u8", n: n, const: 0 }, key: { type: "u32", n: n, seq: [0, 1] },
        flags: flagged ? u8([0, 0, 0, 1]) : { type: "u8", n: n, const: 0 }, clip: { type: "u8", n: n, const: 0 }, panel: { type: "u8", n: n, const: 1 } },
      point: { cx: n === 4 ? f32(xs) : { type: "f32", n: n, const: 100 }, cy: { type: "f32", n: n, const: 50 }, r: { type: "f32", n: n, const: 3 }, shape: { type: "u8", n: n, const: 0 } },
      rect: { x: f32([]), y: f32([]), w: f32([]), h: f32([]) },
      path: { xy: { type: "f32", n: 0, data: "" }, run_offset: { type: "u8", n: 1, const: 0 }, path_offset: { type: "u8", n: 1, const: 0 },
        closed: { type: "u8", n: 0, data: "" }, evenodd: { type: "u8", n: 0, data: "" } },
      paints: { fill: ["#ff0000ff"], stroke: [null], stroke_width: [0], dash: [null], linecap: ["round"], linejoin: ["round"] },
      clips: null, keys: Array.from({ length: n }, (_, i) => "p" + (i + 1)), panels: "panel-1-1"
    };
  }
  const panel = {
    name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
  };
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1"></g></g></svg>';
  function mountMS(opts) {
    const o = Object.assign({ n: 4 }, opts);
    const ctx = recCtx();
    const proto = window.HTMLCanvasElement.prototype, orig = proto.getContext;
    proto.getContext = function () { return ctx; };
    const keys = Array.from({ length: o.n }, (_, i) => "p" + (i + 1));
    const { el: e, inst } = mount({
      svg: svg,
      elements: { key: keys, mark: keys.map(() => "point"),
        cond: o.cond ? keys.map(() => ["pick:color"]) : undefined, filt: o.filt ? keys.map(() => ["pick"]) : undefined,
        cond_value: o.condValue ? { "pick:color": o.condValue } : undefined },
      panels: [panel],
      marks: { href: "data:image/png;base64,", width: 200, height: 100, panels: "panel-1-1" },
      displayList: dlOf(o.n, o.flagged),
      interactions: {
        selections: [{ name: "pick", kind: "point", on: "click", empty: true }],
        conditions: o.cond ? [{ selection: "pick", aes: o.aes || "color", tag: "pick:color", if_false: o.cond === "dim" ? null : o.cond, empty: true }] : [],
        filters: o.filt ? [{ selection: "pick" }] : []
      },
      options: Object.assign({ raster: true, hover: true, select: true, zoom: true, selectMode: "multiple" }, o.options || {})
    }, 200, 100);
    proto.getContext = orig;
    const canvas = e.querySelector("canvas.vellumwidget-canvas");
    const img = () => e.querySelector("use.vellumwidget-marks").style.visibility;
    return { el: e, inst: inst, ctx: ctx, canvas: canvas, img: img };
  }

  // At a fractional device-pixel ratio the canvas keeps whole backing-store
  // pixels, sized once: later draws at the same size do not reallocate it.
  {
    const savedDpr = window.devicePixelRatio;
    window.devicePixelRatio = 1.5;
    try {
      const f = mountMS({ cond: "dim", options: { detailMarks: 1 } });
      f.el.querySelector("svg").getBoundingClientRect = function () { return { left: 0, top: 0, width: 101, height: 67, right: 101, bottom: 67 }; };
      const wDesc = Object.getOwnPropertyDescriptor(window.HTMLCanvasElement.prototype, "width");
      let sets = 0;
      Object.defineProperty(f.canvas, "width", {
        configurable: true,
        get() { return wDesc.get.call(this); },
        set(v) { sets++; wDesc.set.call(this, v); }
      });
      f.inst._test.setView({ x: 30, y: 25, w: 100, h: 50 }); f.inst._test.evalTier();
      ok(f.canvas.width === 151 && f.canvas.height === 100,
        "dpr 1.5: the backing store is the whole-pixel size (" + f.canvas.width + "x" + f.canvas.height + ")");
      sets = 0;
      let clears = 0;
      const clr = f.ctx.clearRect;
      f.ctx.clearRect = function () { clears++; return clr.apply(this, arguments); };
      f.inst._test.setView({ x: 32, y: 25, w: 100, h: 50 }); f.inst._test.evalTier();
      f.inst._test.setView({ x: 34, y: 25, w: 100, h: 50 }); f.inst._test.evalTier();
      f.ctx.clearRect = clr;
      ok(clears >= 2, "dpr 1.5: each pan step redraws the canvas (" + clears + ")");
      ok(sets === 0 && f.canvas.width === 151, "dpr 1.5: panning redraws without resizing the canvas (" + sets + " resizes)");
      delete f.canvas.width;
    } finally {
      window.devicePixelRatio = savedDpr;
    }
  }

  // A dim condition, overview -> mid -> detail -> overview.
  const d = mountMS({ cond: "dim", options: { detailMarks: 2 } });
  ok(d.canvas.style.display !== "block" && d.img() === "", "markstate: no state -> the overview is the mark image");
  d.inst._call("select", ["p1"]);
  ok(d.canvas.style.display === "block" && d.img() === "hidden",
    "markstate: an active condition at the overview draws the marks on the canvas instead of the image");
  ok(fills(d.ctx).join(",") === "120:#ff0000ff@0.28,160:#ff0000ff@0.28,40:#ff0000ff@1,80:#ff0000ff@0.28",
    "markstate: the member keeps its paint, non-members draw at the dim opacity");
  ok(d.ctx.log.filter((r) => r.op === "fill" && r.alpha < 1).every((r) => r.xs.length === 1),
    "markstate: dimmed marks are drawn one by one (overlaps compound like SVG nodes)");
  d.inst._test.setView({ x: 30, y: 25, w: 100, h: 50 }); d.inst._test.evalTier();
  ok(d.inst._test.markTier() === "mid" && d.canvas.style.display === "block" && fills(d.ctx).some((f) => /@0.28$/.test(f)) && fills(d.ctx).some((f) => /@1$/.test(f)),
    "markstate: the mid canvas keeps the condition");
  d.inst._test.setView({ x: 30, y: 40, w: 20, h: 20 }); d.inst._test.evalTier();
  ok(d.inst._test.markTier() === "detail" && !d.el.querySelector('.vellumwidget-detail [data-key="p1"]').classList.contains("vellumwidget-cond-dim"),
    "markstate: detail nodes take the condition by class (member)");
  d.inst._test.setView({ x: 70, y: 40, w: 20, h: 20 }); d.inst._test.evalTier();
  ok(d.el.querySelector('.vellumwidget-detail [data-key="p2"]').classList.contains("vellumwidget-cond-dim"),
    "markstate: detail nodes take the condition by class (non-member)");
  d.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 }); d.inst._test.evalTier();
  ok(d.inst._test.markTier() === "overview" && d.canvas.style.display === "block" && d.img() === "hidden" && fills(d.ctx).length === 4,
    "markstate: back at the overview the canvas still carries the condition");
  d.inst._call("clearSelection");
  ok(d.canvas.style.display !== "block" && d.img() === "", "markstate: an empty selection (spotlight) returns to the image");

  // An explicit if_false colour: non-members batched in that colour.
  const c = mountMS({ cond: "#cccccc" });
  c.inst._call("select", ["p1"]);
  ok(fills(c.ctx).join(",") === "120:#cccccc@1,160:#cccccc@1,40:#ff0000ff@1,80:#cccccc@1",
    "markstate: non-members draw in the condition's if_false colour");
  ok(c.ctx.log.filter((r) => r.op === "fill" && r.style === "#cccccc").length === 1, "markstate: same-colour opaque marks are batched");

  // A per-row if_false (a colour column per tag, here run-encoded)
  // paints each non-member its own colour; a key without one falls back to
  // the constant (the dim), and members keep their paint -- in every tier.
  const pr = mountMS({ cond: "dim", options: { detailMarks: 2 },
    condValue: { levels: ["#00ff00", "#0000ff"], rv: [0, -1, 1, 0], rl: [1, 1, 1, 1] } });
  pr.inst._call("select", ["p1"]);
  ok(fills(pr.ctx).join(",") === "120:#0000ff@1,160:#00ff00@1,40:#ff0000ff@1,80:#ff0000ff@0.28",
    "non-members draw in their own per-row if_false, the rest dim [" + fills(pr.ctx).join(",") + "]");
  pr.inst._call("select", ["p1", "p3"]);
  ok(fills(pr.ctx).join(",") === "120:#ff0000ff@1,160:#00ff00@1,40:#ff0000ff@1,80:#ff0000ff@0.28",
    "a key that joins the selection keeps its own (if_true) paint");
  pr.inst._call("select", ["p1"]);
  pr.inst._test.setView({ x: 30, y: 25, w: 100, h: 50 }); pr.inst._test.evalTier();
  ok(pr.inst._test.markTier() === "mid" && fills(pr.ctx).some((f) => /:#0000ff@1$/.test(f)),
    "the mid canvas keeps the per-row colours");
  pr.inst._test.setView({ x: 150, y: 40, w: 20, h: 20 }); pr.inst._test.evalTier();
  const n4 = pr.el.querySelector('.vellumwidget-detail [data-key="p4"]');
  ok(pr.inst._test.markTier() === "detail" && n4 && /(#00ff00|rgb\(0, 255, 0\))/.test(n4.style.fill),
    "a detail node takes its per-row if_false [" + (n4 && n4.style.fill) + "]");
  pr.inst._call("clearSelection");
  ok(pr.inst._test.markTier() !== "detail" || !n4.style.fill, "clearing the selection reverts the per-row colour");

  // A per-row alpha if_false (an opacity column) draws each non-member
  // at its own opacity, never as a colour; a key without one (or with a value
  // that is no opacity) takes the constant look -- in every tier.
  const pa = mountMS({ cond: "dim", aes: "alpha", options: { detailMarks: 2 },
    condValue: { levels: ["0.1", "0.5", "7"], rv: [0, 1, -1, 2], rl: [1, 1, 1, 1] } });
  pa.inst._call("select", ["p1"]);
  ok(fills(pa.ctx).join(",") === "120:#ff0000ff@0.28,160:#ff0000ff@0.28,40:#ff0000ff@1,80:#ff0000ff@0.5",
    "non-members draw at their own per-row opacity, the rest dim [" + fills(pa.ctx).join(",") + "]");
  pa.inst._call("select", ["p2"]);
  ok(fills(pa.ctx).join(",") === "120:#ff0000ff@0.28,160:#ff0000ff@0.28,40:#ff0000ff@0.1,80:#ff0000ff@1",
    "the opacities follow the selection [" + fills(pa.ctx).join(",") + "]");
  pa.inst._test.setView({ x: 30, y: 25, w: 100, h: 50 }); pa.inst._test.evalTier();
  ok(pa.inst._test.markTier() === "mid" && fills(pa.ctx).some((f) => /^20:#ff0000ff@0.1$/.test(f)),
    "the mid canvas keeps the per-row opacity [" + fills(pa.ctx).join(",") + "]");
  pa.inst._test.setView({ x: 30, y: 40, w: 20, h: 20 }); pa.inst._test.evalTier();
  const a1 = pa.el.querySelector('.vellumwidget-detail [data-key="p1"]');
  ok(pa.inst._test.markTier() === "detail" && a1 && a1.classList.contains("vellumwidget-cond-dim") &&
    a1.style.getPropertyValue("--vellumwidget-dim-opacity") === "0.1" && !a1.style.fill,
    "a detail node takes its per-row opacity [" + (a1 && a1.getAttribute("style")) + "]");

  // A selection is drawn above the non-members of its segment: the
  // canvas stands in for the image at the overview and draws the members
  // last, in the mid tier and the export too; the detail tier's nodes move.
  const xsOrder = (ctx) => ctx.log.filter((r) => r.op === "fill").flatMap((r) => r.xs).join(",");
  const rs = mountMS({ options: { detailMarks: 3 } });
  ok(rs.inst._test.raiseOrder() === null && rs.canvas.style.display !== "block", "no selection -> the list's order, the image");
  rs.inst._call("select", ["p2"]);
  ok(rs.inst._test.raiseOrder().join(",") === "0,2,3,1" && rs.canvas.style.display === "block" && rs.img() === "hidden",
    "overview: the canvas stands in for the image and draws the member last");
  ok(xsOrder(rs.ctx) === "40,120,160,80", "overview: p2 is painted after p3 and p4 [" + xsOrder(rs.ctx) + "]");
  rs.inst._call("select", ["p4"]);
  ok(rs.inst._test.raiseOrder() === null && rs.canvas.style.display !== "block" && rs.img() === "",
    "a member already last needs no reorder: the image stays");
  rs.inst._call("select", ["p3", "p1"]);
  ok(rs.inst._test.raiseOrder().join(",") === "1,3,0,2", "members keep their own paint order");
  rs.inst._test.setView({ x: 30, y: 25, w: 100, h: 50 }); rs.inst._test.evalTier();
  ok(rs.inst._test.markTier() === "mid" && xsOrder(rs.ctx) === "100,20,180",
    "mid: the canvas draws the members last [" + xsOrder(rs.ctx) + "]");
  {
    const exp = recCtx();
    const cp = window.HTMLCanvasElement.prototype;
    const saved = { gc: cp.getContext, tdu: cp.toDataURL };
    cp.getContext = function () { return exp; };
    cp.toDataURL = function () { return "data:image/png;base64,X"; };
    rs.inst._test.exportMarksImage(1);
    cp.getContext = saved.gc; cp.toDataURL = saved.tdu;
    const ex = xsOrder(exp).split(",").map(Number), sorted = ex.slice().sort((u, v) => u - v);
    ok(ex.length === 3 && ex[0] === sorted[1], "export: the redraw paints the members last [" + xsOrder(exp) + "]");
  }
  rs.inst._call("select", ["p1"]);
  rs.inst._test.setView({ x: 30, y: 40, w: 60, h: 20 }); rs.inst._test.evalTier();
  const dorder = () => Array.from(rs.el.querySelectorAll(".vellumwidget-detail [data-key]")).map((n) => n.getAttribute("data-key")).join(",");
  ok(rs.inst._test.markTier() === "detail" && dorder() === "p2,p1", "detail: the member's node is drawn after its neighbour [" + rs.inst._test.markTier() + ":" + dorder() + "]");
  rs.inst._call("clearSelection");
  ok(dorder() === "p1,p2", "detail: clearing the selection restores the order");
  rs.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 }); rs.inst._test.evalTier();
  ok(rs.inst._test.markTier() === "overview" && rs.canvas.style.display !== "block" && rs.img() === "", "back to the image once nothing is raised");

  // An alpha if_false draws non-members at that opacity in every
  // tier; a size or shape one is not applied (never drawn as a colour).
  const al = mountMS({ cond: 0.2, aes: "alpha", options: { detailMarks: 2 } });
  al.inst._call("select", ["p1"]);
  ok(fills(al.ctx).join(",") === "120:#ff0000ff@0.2,160:#ff0000ff@0.2,40:#ff0000ff@1,80:#ff0000ff@0.2",
    "overview: non-members draw at the alpha if_false, in their own paint [" + fills(al.ctx).join(",") + "]");
  al.inst._test.setView({ x: 30, y: 25, w: 100, h: 50 }); al.inst._test.evalTier();
  ok(al.inst._test.markTier() === "mid" && fills(al.ctx).some((f) => /:#ff0000ff@0.2$/.test(f)) && !fills(al.ctx).some((f) => /@0.28$/.test(f)),
    "the mid canvas keeps the alpha");
  al.inst._test.setView({ x: 70, y: 40, w: 20, h: 20 }); al.inst._test.evalTier();
  const an = al.el.querySelector('.vellumwidget-detail [data-key="p2"]');
  ok(al.inst._test.markTier() === "detail" && an && an.classList.contains("vellumwidget-cond-dim") && an.style.getPropertyValue("--vellumwidget-dim-opacity") === "0.2" && !an.style.fill,
    "a detail node takes the alpha as its dim opacity, not a fill");
  al.inst._call("clearSelection");
  const al2 = mountMS({ cond: 0.5, aes: "alpha" });
  al2.inst._call("select", ["p1"]);
  ok(fills(al2.ctx).filter((f) => /@0.5$/.test(f)).length === 3, "two alpha values keep their own opacity per widget");
  ["size", "shape"].forEach(function (a) {
    const z = mountMS({ cond: a === "size" ? 3 : "square", aes: a });
    z.inst._call("select", ["p1"]);
    // (the canvas may stand in to raise the selection, every mark in its own paint)
    ok(!fills(z.ctx).some((f) => !/:#ff0000ff@1$/.test(f)),
      "a " + a + " if_false is not applied on the canvas (no colour, no dim) [" + fills(z.ctx).join(",") + "]");
  });

  // filter_by(): non-members of the filtered view are not drawn and not pickable.
  const f = mountMS({ filt: true });
  f.inst._call("select", ["p3"]);
  ok(fills(f.ctx).join(",") === "120:#ff0000ff@1" && f.img() === "hidden", "markstate: filter_by() hides non-members on the overview canvas");
  ok(f.inst._test.inert("p1") && !f.inst._test.inert("p3"), "markstate: filtered-out marks are inert");
  f.inst._call("clearSelection");
  ok(f.canvas.style.display !== "block", "markstate: clearing the filter returns to the image");

  // A cross-filter (proxy / crosstalk) hides too.
  const x = mountMS({});
  x.inst._call("filter", ["p1", "p2"]);
  ok(fills(x.ctx).join(",") === "40:#ff0000ff@1,80:#ff0000ff@1", "markstate: a cross-filter hides the other marks on the canvas");
  x.inst._call("clearFilter");
  ok(x.canvas.style.display !== "block", "markstate: clearing the cross-filter returns to the image");

  // A flagged record lives only in the image: the overview stays the image.
  const g = mountMS({ cond: "dim", flagged: true });
  g.inst._call("select", ["p1"]);
  ok(g.canvas.style.display !== "block" && g.img() === "", "markstate: an inexact list keeps the overview image (documented limit)");

  // Over LIVE_DRAW_MAX marks a state change redraws once settled, and keeps a
  // drawn canvas up meanwhile.
  const big = mountMS({ n: 50001, cond: "dim" });
  big.inst._call("select", ["p1"]);
  ok(big.canvas.style.display !== "block", "markstate: >50k marks: the first state draw waits for the settle");
  slowChecks.push(new Promise(function (resolve) {
    setTimeout(function () {
      ok(big.canvas.style.display === "block" && big.ctx.log.filter((r) => r.op === "fill").length === 50001,
        "markstate: >50k marks: the settled redraw draws every mark");
      big.inst._call("select", ["p2"]);
      ok(big.canvas.style.display === "block" && big.ctx.log.length > 0 && big.img() === "hidden", "markstate: >50k marks: a later state change keeps the drawn canvas until it redraws");
      resolve();
    }, 200);
  }));

  // A state redraw deferred past LIVE_DRAW_MAX that comes due after the view
  // settled into the detail tier leaves the canvas hidden: the detail nodes
  // stand in for it.
  const bd = mountMS({ n: 50001, cond: "dim", options: { detailMarks: 60000 } });
  bd.inst._test.setView({ x: 30, y: 25, w: 100, h: 50 });
  bd.inst._call("select", ["p1"]);
  slowChecks.push(new Promise(function (resolve) {
    setTimeout(function () {
      ok(bd.inst._test.markTier() === "detail" && bd.canvas.style.display !== "block",
        "markstate: a deferred redraw due after entering the detail tier does not show the canvas (tier " + bd.inst._test.markTier() + ")");
      resolve();
    }, 400);
  }));
}

// ============ raster export draws the marks as currently drawn ============
{
  function recCtx() {
    const log = [];
    let arcs = [];
    return {
      log: log, fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, lineWidth: 1, _stack: [],
      save() { this._stack.push([this.fillStyle, this.strokeStyle, this.globalAlpha]); },
      restore() { const v = this._stack.pop(); if (v) { this.fillStyle = v[0]; this.strokeStyle = v[1]; this.globalAlpha = v[2]; } },
      setTransform() {}, clearRect() { log.length = 0; }, rect() {}, clip() {}, moveTo() {}, lineTo() {}, closePath() {}, setLineDash() {},
      beginPath() { arcs = []; }, arc(x) { arcs.push(Math.round(x)); },
      fill() { log.push({ op: "fill", style: this.fillStyle, alpha: this.globalAlpha, xs: arcs.slice() }); },
      stroke() { log.push({ op: "stroke", style: this.strokeStyle, alpha: this.globalAlpha, xs: arcs.slice() }); }
    };
  }
  const fills = (ctx) => ctx.log.filter((r) => r.op === "fill").flatMap((r) => r.xs.map((x) => x + ":" + r.style + "@" + r.alpha)).sort();
  function dl4(flagged) {
    return {
      format: "vellum-display-list", version: 1, width: 200, height: 100, n: 4,
      record: { kind: { type: "u8", n: 4, const: 0 }, paint: { type: "u8", n: 4, const: 0 }, key: { type: "u32", n: 4, seq: [0, 1] },
        flags: flagged ? u8([0, 0, 0, 1]) : { type: "u8", n: 4, const: 0 }, clip: { type: "u8", n: 4, const: 0 }, panel: { type: "u8", n: 4, const: 1 } },
      point: { cx: f32([40, 80, 120, 160]), cy: { type: "f32", n: 4, const: 50 }, r: { type: "f32", n: 4, const: 3 }, shape: { type: "u8", n: 4, const: 0 } },
      rect: { x: f32([]), y: f32([]), w: f32([]), h: f32([]) },
      path: { xy: { type: "f32", n: 0, data: "" }, run_offset: { type: "u8", n: 1, const: 0 }, path_offset: { type: "u8", n: 1, const: 0 },
        closed: { type: "u8", n: 0, data: "" }, evenodd: { type: "u8", n: 0, data: "" } },
      paints: { fill: ["#ff0000ff"], stroke: [null], stroke_width: [0], dash: [null], linecap: ["round"], linejoin: ["round"] },
      clips: null, keys: ["p1", "p2", "p3", "p4"], panels: "panel-1-1"
    };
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
  const above = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1"><g data-vellum-id="layer-2-rule-g2"><path class="ref" d="M20 30 L180 30" stroke="#ff0000"/></g></g></g></svg>';
  const proto = window.HTMLCanvasElement.prototype;
  function mountEx(o) {
    const screen = recCtx();
    const orig = proto.getContext;
    // (no list: the old pixel-sampling path would need an Image, so no context)
    proto.getContext = function () { return o.nolist ? null : screen; };
    const { el: e, inst } = mount({
      svg: below,
      elements: { key: ["p1", "p2", "p3", "p4"], mark: ["point", "point", "point", "point"], cond: [["pick:color"], ["pick:color"], ["pick:color"], ["pick:color"]] },
      panels: [panel],
      marks: { href: "data:image/png;base64,ORIGINAL", width: 400, height: 200, panels: "panel-1-1" },
      above: above,
      displayList: o.nolist ? null : dl4(o.flagged),
      interactions: { selections: [{ name: "pick", kind: "point", on: "click", empty: true }],
        conditions: [{ selection: "pick", aes: "color", if_false: null, empty: true }], filters: [] },
      options: Object.assign({ raster: true, hover: true, select: true, zoom: true, selectMode: "multiple" }, o.options || {})
    }, 200, 100);
    proto.getContext = orig;
    return { el: e, inst: inst, screen: screen };
  }
  // Export through the toolbar's SVG button; the export canvas gets its own
  // recording context, its size and a stub data URI.
  function exportSvg(t) {
    const exp = recCtx();
    let size = null, captured = null;
    const saved = { gc: proto.getContext, tdu: proto.toDataURL, Blob: global.Blob, XS: global.XMLSerializer, cou: URL.createObjectURL, rou: URL.revokeObjectURL };
    proto.getContext = function () { return exp; };
    proto.toDataURL = function () { size = [this.width, this.height]; return "data:image/png;base64,REDRAWN"; };
    global.Blob = function (parts) { captured = parts.join(""); };
    global.XMLSerializer = window.XMLSerializer;
    URL.createObjectURL = function () { return "blob:x"; };
    URL.revokeObjectURL = function () {};
    const aClick = window.HTMLAnchorElement.prototype.click;
    window.HTMLAnchorElement.prototype.click = function () {};
    t.el.querySelector('[data-act="svg"]').click();
    window.HTMLAnchorElement.prototype.click = aClick;
    proto.getContext = saved.gc; proto.toDataURL = saved.tdu;
    global.Blob = saved.Blob; global.XMLSerializer = saved.XS;
    URL.createObjectURL = saved.cou; URL.revokeObjectURL = saved.rou;
    return { svg: captured || "", ctx: exp, size: size };
  }
  // A dim condition at the overview: the export carries it.
  const a = mountEx({});
  a.inst._call("select", ["p1"]);
  const ea = exportSvg(a);
  ok(/class="vellumwidget-marks-export"[^>]*href="data:image\/png;base64,REDRAWN"/.test(ea.svg) && !/ORIGINAL/.test(ea.svg) && !/<use[^>]*vellumwidget-marks/.test(ea.svg),
    "export: with an exact list the marks are a redrawn image, not the mark PNG");
  // (canvas px at 2x: the marks at x = 40, 80, 120, 160 land at 80 ... 320)
  ok(fills(ea.ctx).join(",") === "160:#ff0000ff@0.28,240:#ff0000ff@0.28,320:#ff0000ff@0.28,80:#ff0000ff@1",
    "export: the redraw carries the condition (member opaque, the rest dimmed)");
  ok(ea.size && ea.size[0] === 400 && ea.size[1] === 200, "export: drawn at export resolution (at least 2x the frame)");
  // order: furniture, redrawn marks, the above layer, the re-ticked labels
  a.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 });
  const ez = exportSvg(a);
  const iImg = ez.svg.indexOf("vellumwidget-marks-export"), iAb = ez.svg.indexOf("vellumwidget-above-export"),
    iRef = ez.svg.indexOf('class="ref"'), iRt = ez.svg.indexOf("vellumwidget-retick-export"), iGrid = ez.svg.indexOf('role="grid"');
  ok(iGrid >= 0 && iImg > iGrid && iAb > iImg && iRef > iAb && iRt > iRef, "export: furniture, then the redrawn marks, then the above layer, then the re-ticked labels");
  ok(/vellumwidget-marks-export"[^>]*x="0" y="0" width="200" height="100"/.test(ez.svg), "export: under axis zoom the image covers the fixed frame");
  ok(fills(ez.ctx).join(",") === "120:#ff0000ff@0.28,280:#ff0000ff@0.28", "export: a zoomed export redraws the marks in view through the panel transform, at full size");
  // export_options(scale) raises the resolution
  const k = mountEx({ options: { export: { scale: 3 } } });
  ok(exportSvg(k).size[0] === 600, "export: export_options(scale) above 2 sets the resolution");
  // the detail tier's nodes are replaced by the redraw
  const d = mountEx({ options: { detailMarks: 2 } });
  d.inst._test.setView({ x: 30, y: 40, w: 20, h: 20 }); d.inst._test.evalTier();
  const ed = exportSvg(d);
  ok(d.inst._test.markTier() === "detail" && !/vellumwidget-detail/.test(ed.svg) && /vellumwidget-marks-export/.test(ed.svg),
    "export: in the detail tier the nodes give way to the redrawn image");
  // filter_by / cross-filter: hidden marks are left out
  const x = mountEx({});
  x.inst._call("filter", ["p2"]);
  ok(fills(exportSvg(x).ctx).join(",") === "160:#ff0000ff@1", "export: a cross-filter leaves the hidden marks out");
  // fall back to the PNG: an inexact list, or no list
  const g = mountEx({ flagged: true });
  const eg = exportSvg(g);
  ok(/ORIGINAL/.test(eg.svg) && /<use[^>]*vellumwidget-marks/.test(eg.svg) && !/vellumwidget-marks-export/.test(eg.svg),
    "export: a list with flagged records keeps the mark PNG");
  const n = mountEx({ nolist: true });
  ok(/ORIGINAL/.test(exportSvg(n).svg), "export: no display list (above max_marks) keeps the mark PNG");
}

// ============ furniture painted after the marks stays above them ============
{
  const PNG1 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
  const panel = {
    name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
  };
  // Both layers come from one scene, so they share vellum's id prefix ("vl1-").
  const below = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100" role="img" aria-labelledby="vl1-t"><title id="vl1-t">T</title>' +
    '<defs><clipPath id="vl1-c0"><rect x="20" y="10" width="160" height="80"/></clipPath></defs>' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1" clip-path="url(#vl1-c0)"><g role="grid"><path d="M20 50 L180 50" stroke="#fff"/></g></g></g>' +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">50</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">25</text></g></svg>';
  const above = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100" role="img" aria-labelledby="vl1-t vl1-d"><title id="vl1-t">T</title><desc id="vl1-d">D</desc>' +
    '<defs><clipPath id="vl1-c0"><rect x="20" y="10" width="160" height="80"/></clipPath></defs>' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1" clip-path="url(#vl1-c0)">' +
    '<g data-vellum-id="layer-2-rule" role="presentation"><path class="ref" d="M20 30 L180 30" stroke="#ff0000" stroke-width="2"/></g></g></g>' +
    '<g data-vellum-panel="axis-x-3"></g><text class="title" x="5" y="5">T</text></svg>';
  function mountAbove(withAbove, extra) {
    const payload = (ab) => ({
      svg: below,
      elements: { key: ["a", "b"], mark: { levels: "point", codes: [0, 0] }, x0: [60, 120], y0: [50, 50], x1: [62, 122], y1: [52, 52] },
      panels: [panel],
      marks: { href: PNG1, width: 200, height: 100, panels: "panel-1-1" },
      above: ab ? above : null,
      options: Object.assign({ raster: true, hover: true, select: true, zoom: true, selectMode: "multiple" }, extra || {})
    });
    const { el: e, inst } = mount(payload(withAbove), 200, 100);
    return { el: e, inst: inst, payload: payload };
  }
  const t = mountAbove(true);
  const lay = t.el.querySelector("svg.vellumwidget-above-layer");
  ok(!!lay && lay.querySelector("path.ref") && lay.getAttribute("aria-hidden") === "true" && !lay.querySelector("title, desc") && !lay.hasAttribute("role"),
    "above: the furniture painted after the marks is an aria-hidden overlay");
  const kids = Array.prototype.slice.call(t.el.querySelector(".vellumwidget-stage").children);
  const canvas = t.el.querySelector("canvas.vellumwidget-canvas");
  ok(!canvas || kids.indexOf(lay) > kids.indexOf(canvas), "above: the overlay stacks after (over) the marks canvas");
  const css = Array.prototype.map.call(document.querySelectorAll("style"), (n) => n.textContent).join("\n");
  ok(/\.vellumwidget-above-layer \{[^}]*pointer-events: none/.test(css), "above: the overlay is never a pointer target (picking reaches the marks)");
  const clip = lay.querySelector("clipPath");
  const mPan = lay.querySelector('[data-vellum-pan="panel-1-1"]');
  ok(clip.id !== "vl1-c0" && mPan.parentNode.getAttribute("clip-path") === "url(#" + clip.id + ")" && document.querySelectorAll("#" + clip.id).length === 1,
    "above: its ids are page-unique and its references follow");
  ok(!mPan.hasAttribute("clip-path"), "above: the panel clip moves off the zoomed pan group onto the panel group");
  ok(t.inst._test.axisZoomActive(), "above: axis zoom stays on with the overlay");
  t.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 });
  const basePan = t.el.querySelector('.vellumwidget-svg-holder [data-vellum-pan="panel-1-1"]');
  ok(/matrix\(2 /.test(mPan.getAttribute("transform") || "") && mPan.getAttribute("transform") === basePan.getAttribute("transform") &&
     mPan.style.getPropertyValue("--vw-ix") === "0.5",
    "above: the overlay's pan group zooms with the panel's");
  ok(lay.getAttribute("viewBox") === t.el.querySelector(".vellumwidget-svg-holder svg").getAttribute("viewBox"), "above: the overlay shares the base frame");
  ok(lay.querySelector("path.ref").getAttribute("vector-effect") === "non-scaling-stroke", "above: the overlay's rule keeps its stroke width under zoom");
  // export: furniture, marks, then the above layer (with its zoomed pan group)
  {
    let captured = null;
    const saved = { Blob: global.Blob, XS: global.XMLSerializer, cou: URL.createObjectURL, rou: URL.revokeObjectURL };
    global.Blob = function (parts) { captured = parts.join(""); };
    global.XMLSerializer = window.XMLSerializer;
    URL.createObjectURL = function () { return "blob:x"; };
    URL.revokeObjectURL = function () {};
    const aClick = window.HTMLAnchorElement.prototype.click;
    window.HTMLAnchorElement.prototype.click = function () {};
    t.el.querySelector('[data-act="svg"]').click();
    window.HTMLAnchorElement.prototype.click = aClick;
    global.Blob = saved.Blob; global.XMLSerializer = saved.XS;
    URL.createObjectURL = saved.cou; URL.revokeObjectURL = saved.rou;
    const iUse = captured ? captured.search(/<use[^>]*vellumwidget-marks/) : -1;
    const iAbove = captured ? captured.indexOf("vellumwidget-above-export") : -1;
    const iRef = captured ? captured.indexOf('class="ref"') : -1;
    ok(iUse >= 0 && iAbove > iUse && iRef > iAbove, "above export: the above layer is folded in after the marks");
    ok(captured && /vellumwidget-above-export[\s\S]*data-vellum-pan="panel-1-1"[^>]*transform="matrix\(2 /.test(captured),
      "above export: it carries the zoomed pan transform");
  }
  // a re-render without the layer drops the overlay
  t.inst.renderValue(t.payload(false));
  ok(!t.el.querySelector(".vellumwidget-above-layer"), "above: a render without the layer leaves no overlay");
  const none = mountAbove(false);
  ok(!none.el.querySelector(".vellumwidget-above-layer"), "above: no layer shipped (nothing drawn after the marks) -> no overlay");
  // The navigator's mini-map folds the above layer in, over the marks
  const nav = mountAbove(true, { navigator: true });
  const mini = miniSvg(nav.el);
  const miniHtml = mini ? mini.outerHTML : "";
  const iMiniUse = miniHtml.search(/<use[^>]*vellumwidget-marks/), iMiniRef = miniHtml.indexOf('class="ref"');
  ok(mini && mini.querySelector(".vellumwidget-nav-above path.ref") && iMiniUse >= 0 && iMiniRef > iMiniUse,
    "navigator: the mini-map carries the above layer, after the mark image");
  ok(mini && !mini.querySelector(".vellumwidget-nav-above [id], .vellumwidget-nav-above [clip-path], .vellumwidget-nav-above defs"),
    "navigator: the folded-in overlay keeps no ids, clips or defs (no clash with the live overlay)");
  ok(nav.el.querySelectorAll(".vellumwidget-above-layer path.ref").length === 1 && mini.querySelectorAll("path.ref").length === 1,
    "navigator: the live overlay keeps its own line");
  const navNone = mountAbove(false, { navigator: true });
  ok(!navNone.el.querySelector(".vellumwidget-nav-above"), "navigator: no above layer -> nothing folded in");
}

// Above max_marks the zoomed-in fallback dots take each mark's colour
// from `markColors`, not the mark image's pixel under its centre (which, in a
// dense scatter, is whichever group was painted last). An element with index 0
// (no colour known) still takes the sampled pixel.
{
  const proto = window.HTMLCanvasElement.prototype;
  const origGC = proto.getContext, origImage = global.Image;
  const log = [];
  let arcs = [];
  const ctx = {
    fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1,
    save() {}, restore() {}, setTransform() {}, clearRect() { log.length = 0; }, rect() {}, clip() {},
    beginPath() { arcs = []; }, arc(x) { arcs.push(Math.round(x)); },
    fill() { log.push({ style: this.fillStyle, xs: arcs.slice() }); },
    drawImage() {},
    // every pixel of the mark image: opaque green (the last group painted)
    getImageData(x, y, w, h) {
      const d = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < d.length; i += 4) { d[i + 1] = 158; d[i + 2] = 115; d[i + 3] = 255; }
      return { data: d };
    }
  };
  proto.getContext = function () { return ctx; };
  // An Image that "decodes" as soon as its src is set.
  global.Image = function () {
    const im = {};
    Object.defineProperty(im, "src", { set(v) { this._src = v; if (this.onload) this.onload(); }, get() { return this._src; } });
    return im;
  };
  function mountFB(markColors) {
    const { el: e, inst } = mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
        '</svg>',
      marks: { href: "data:image/png;base64,AAAA", width: 200, height: 100 },
      elements: { key: ["p1", "p2", "p3"], mark: ["point", "point", "point"],
        x0: [38, 78, 118], y0: [48, 48, 48], x1: [42, 82, 122], y1: [52, 52, 52] },
      markColors: markColors,
      options: { raster: true, hover: true, select: true, zoom: true, selectMode: "multiple" }
    }, 200, 100);
    inst._test.setView({ x: 0, y: 0, w: 180, h: 90 });
    return { el: e, inst: inst };
  }
  const fills = () => log.flatMap((r) => r.xs.map(() => r.style));
  try {
    mountFB(null);
    const plain = fills();
    ok(plain.length === 3 && plain.every((s) => s === "rgb(0,158,115)"),
      "without markColors the dots take the sampled pixel (" + plain.join(" ") + ")");
    // p1 blue, p2 dark (half alpha), p3 unknown -> sampled pixel; packed as u8 [1, 2, 0]
    mountFB({ pal: ["#0072b2ff", "#2f485880"], idx: { type: "u8", n: 3, data: Buffer.from([1, 2, 0]).toString("base64") } });
    const own = fills();
    ok(own.length === 3, "markColors: all three dots drawn when zoomed in");
    ok(own[0] === "rgb(0,114,178)", "a dot takes its own palette colour (" + own[0] + ")");
    ok(/^rgba\(47,72,88,0\.50/.test(own[1]), "a palette alpha is kept (" + own[1] + ")");
    ok(own[2] === "rgb(0,158,115)", "an element with no known colour falls back to the pixel (" + own[2] + ")");
    // an rle column, and one that doesn't fit the element count, is ignored
    mountFB({ pal: "#d55e00ff", idx: { type: "u8", n: 3, rle: { values: [1], lengths: [3] } } });
    ok(fills().every((s) => s === "rgb(213,94,0)"), "an rle-coded index with a one-colour palette");
    mountFB({ pal: ["#d55e00ff"], idx: { type: "u8", n: 2, rle: { values: [1], lengths: [2] } } });
    ok(fills().every((s) => s === "rgb(0,158,115)"), "a colour index of the wrong length is ignored");
  } finally {
    proto.getContext = origGC;
    global.Image = origImage;
  }
}

// Above max_marks the fallback dots take each mark's own marker from
// `markColors.shape` (1 + vellum's shape code, 0 = no point: a round dot), at
// the same radius; without it every dot is round, as before.
{
  const proto = window.HTMLCanvasElement.prototype;
  const origGC = proto.getContext, origImage = global.Image;
  let ops = [], cur = null;
  const ctx = {
    fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, lineWidth: 1,
    save() {}, restore() {}, setTransform() {}, clearRect() { ops = []; }, rect() {}, clip() {},
    beginPath() { cur = { arcs: 0, pts: [], closed: false }; },
    arc(x, y, r) { cur.arcs++; cur.r = r; cur.x = x; },
    moveTo(x, y) { cur.pts.push([x, y]); }, lineTo(x, y) { cur.pts.push([x, y]); }, closePath() { cur.closed = true; },
    fill() { ops.push(Object.assign({ op: "fill", style: this.fillStyle }, cur)); },
    stroke() { ops.push(Object.assign({ op: "stroke", style: this.strokeStyle, lw: this.lineWidth }, cur)); },
    drawImage() {},
    getImageData(x, y, w, h) {
      const d = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < d.length; i += 4) { d[i + 1] = 158; d[i + 2] = 115; d[i + 3] = 255; }
      return { data: d };
    }
  };
  proto.getContext = function () { return ctx; };
  global.Image = function () {
    const im = {};
    Object.defineProperty(im, "src", { set(v) { this._src = v; if (this.onload) this.onload(); }, get() { return this._src; } });
    return im;
  };
  function mountSh(markColors) {
    const inst = mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
        '</svg>',
      marks: { href: "data:image/png;base64,AAAA", width: 200, height: 100 },
      elements: { key: ["p1", "p2", "p3", "p4"], mark: ["point", "point", "point", "point"],
        x0: [36, 76, 116, 156], y0: [46, 46, 46, 46], x1: [44, 84, 124, 164], y1: [54, 54, 54, 54] },
      markColors: markColors,
      options: { raster: true, hover: true, select: true, zoom: true, selectMode: "multiple" }
    }, 200, 100).inst;
    inst._test.setView({ x: 0, y: 0, w: 180, h: 90 });
    return inst;
  }
  const pal = ["#0072b2ff", "#d55e00ff"];
  const idx = { type: "u8", n: 4, data: Buffer.from([1, 2, 1, 2]).toString("base64") };
  try {
    mountSh({ pal: pal, idx: idx });
    ok(ops.length === 4 && ops.every((o) => o.op === "fill" && o.arcs === 1 && o.pts.length === 0),
      "without shapes every fallback dot is a round dot (as before)");
    const rRound = ops[0].r;
    // p1 square (1 + 1), p2 triangle (1 + 2), p3 plus (1 + 4), p4 no point (0)
    mountSh({ pal: pal, idx: idx, shape: { type: "u8", n: 4, data: Buffer.from([2, 3, 5, 0]).toString("base64") } });
    const [sq, tri, plus, dot] = ops;
    ok(ops.length === 4, "all four dots drawn (" + ops.length + ")");
    ok(sq.op === "fill" && sq.arcs === 0 && sq.pts.length === 4 && sq.closed && sq.style === "rgb(0,114,178)",
      "a square mark is a filled square in its own colour");
    const half = (o) => (Math.max(...o.pts.map((p) => p[0])) - Math.min(...o.pts.map((p) => p[0]))) / 2;
    ok(Math.abs(half(sq) - rRound) < 1e-6, "the square has the round dot's radius (" + half(sq) + " vs " + rRound + ")");
    ok(tri.op === "fill" && tri.pts.length === 3 && tri.closed && tri.style === "rgb(213,94,0)", "a triangle mark is a filled triangle");
    ok(plus.op === "stroke" && plus.pts.length === 4 && plus.style === "rgb(0,114,178)" && plus.lw >= 1,
      "a plus is stroked, not filled (" + plus.op + ")");
    ok(dot.op === "fill" && dot.arcs === 1, "a row with no point keeps the round dot");
    // a shape column of the wrong length is ignored
    mountSh({ pal: pal, idx: idx, shape: { type: "u8", n: 3, data: Buffer.from([2, 2, 2]).toString("base64") } });
    ok(ops.every((o) => o.arcs === 1), "a shape column of the wrong length is ignored");
  } finally {
    proto.getContext = origGC;
    global.Image = origImage;
  }
}

// A hollow mark (transparent fill) is a stroked dot in the fallback
// dots, drawn even where its centre pixel is transparent; filled marks stay
// filled.
{
  const proto = window.HTMLCanvasElement.prototype;
  const origGC = proto.getContext, origImage = global.Image;
  let ops = [], cur = null, alpha = 255;
  const ctx = {
    fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, lineWidth: 1,
    save() {}, restore() {}, setTransform() {}, clearRect() { ops = []; }, rect() {}, clip() {},
    beginPath() { cur = { arcs: 0, pts: [] }; },
    arc(x, y, r) { cur.arcs++; cur.r = r; }, moveTo(x, y) { cur.pts.push([x, y]); }, lineTo(x, y) { cur.pts.push([x, y]); }, closePath() {},
    fill() { ops.push(Object.assign({ op: "fill", style: this.fillStyle }, cur)); },
    stroke() { ops.push(Object.assign({ op: "stroke", style: this.strokeStyle, lw: this.lineWidth }, cur)); },
    drawImage() {},
    getImageData(x, y, w, h) {
      const d = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < d.length; i += 4) { d[i + 1] = 158; d[i + 2] = 115; d[i + 3] = alpha; }
      return { data: d };
    }
  };
  proto.getContext = function () { return ctx; };
  global.Image = function () {
    const im = {};
    Object.defineProperty(im, "src", { set(v) { this._src = v; if (this.onload) this.onload(); }, get() { return this._src; } });
    return im;
  };
  function mountH(markColors) {
    const inst = mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
        '</svg>',
      marks: { href: "data:image/png;base64,AAAA", width: 200, height: 100 },
      elements: { key: ["p1", "p2", "p3"], mark: ["point", "point", "point"],
        x0: [36, 76, 116], y0: [46, 46, 46], x1: [44, 84, 124], y1: [54, 54, 54] },
      markColors: markColors,
      options: { raster: true, hover: true, select: true, zoom: true, selectMode: "multiple" }
    }, 200, 100).inst;
    inst._test.setView({ x: 0, y: 0, w: 180, h: 90 });
    return inst;
  }
  const pal = ["#0072b2ff", "#d55e00ff"];
  const idx = { type: "u8", n: 3, data: Buffer.from([1, 2, 1]).toString("base64") };
  const hollow = { type: "u8", n: 3, data: Buffer.from([1, 0, 1]).toString("base64") };
  try {
    mountH({ pal: pal, idx: idx });
    ok(ops.length === 3 && ops.every((o) => o.op === "fill"), "without hollow flags every dot is filled (as before)");
    // p1 an open circle, p2 filled, p3 an open square (1 + 1)
    mountH({ pal: pal, idx: idx, hollow: hollow, shape: { type: "u8", n: 3, data: Buffer.from([0, 0, 2]).toString("base64") } });
    ok(ops.length === 3, "all three dots drawn (" + ops.length + ")");
    ok(ops[0].op === "stroke" && ops[0].arcs === 1 && ops[0].style === "rgb(0,114,178)" && ops[0].lw >= 1,
      "a hollow circle is stroked in its colour, not filled (" + ops[0].op + ")");
    ok(ops[1].op === "fill" && ops[1].style === "rgb(213,94,0)", "a filled mark stays filled");
    ok(ops[2].op === "stroke" && ops[2].pts.length === 4, "a hollow square is a stroked square");
    // a transparent centre pixel: the hollow marks still draw, the filled one does not
    alpha = 0;
    mountH({ pal: pal, idx: idx, hollow: hollow });
    ok(ops.length === 2 && ops.every((o) => o.op === "stroke"),
      "hollow marks draw over a transparent centre pixel; a filled one there is background (" + ops.length + ")");
    alpha = 255;
    // a hollow column of the wrong length is ignored
    mountH({ pal: pal, idx: idx, hollow: { type: "u8", n: 2, data: Buffer.from([1, 1]).toString("base64") } });
    ok(ops.every((o) => o.op === "fill"), "a hollow column of the wrong length is ignored");
  } finally {
    proto.getContext = origGC;
    global.Image = origImage;
  }
}

finish();
