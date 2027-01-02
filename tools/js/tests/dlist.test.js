// The marks-only display list: decoding, key indexing and v2 paint
// (srcts/dlist.ts).
"use strict";
const { ok, window, document, widgetDef, T, mount, fireOn, b64, f32, u8, finish } = require("./harness");

// ============ the marks-only display list ============
{
  const col = (type, xs) => ({ type: type, n: xs.length, data: b64(type === "f32" ? Float32Array : type === "u8" ? Uint8Array : type === "u16" ? Uint16Array : Uint32Array, xs) });
  // 2 points (a circle, a square), 1 rect, 1 closed path (two rings), 1 flagged point.
  const DL = {
    format: "vellum-display-list", version: 1, width: 400, height: 100, n: 5,
    record: {
      kind: col("u8", [0, 0, 1, 2, 0]),
      paint: { type: "u8", n: 5, rle: { values: [0, 1], lengths: [2, 3] } },
      key: { type: "u8", n: 5, seq: [0, 1] },
      flags: col("u8", [0, 0, 0, 0, 1]),
      clip: { type: "u8", n: 5, const: 1 },
      panel: { type: "u8", n: 5, const: 1 }
    },
    point: { cx: col("f32", [100, 120, 300]), cy: col("f32", [50, 50, 50]), r: { type: "f32", n: 3, const: 4 }, shape: col("u8", [0, 1, 0]) },
    rect: { x: col("f32", [30]), y: col("f32", [20]), w: col("f32", [10]), h: col("f32", [-5]) },
    path: { xy: col("f32", [60, 60, 70, 60, 70, 70, 61, 61, 62, 61, 62, 62]), run_offset: col("u8", [0, 3, 6]), path_offset: col("u8", [0, 2]), closed: col("u8", [1]), evenodd: col("u8", [1]) },
    paints: { fill: ["#ff0000ff", "#0000ff80"], stroke: ["#ff0000ff", null], stroke_width: [1, 0], dash: [null, "2,1"], linecap: ["round", "butt"], linejoin: ["round", "miter"] },
    clips: { x0: 20, y0: 10, x1: 180, y1: 90 },
    keys: { type: "u16", n: 5, data: b64(Uint16Array, [7, 8, 9, 10, 11]) },
    panels: "panel-1-1"
  };
  const dl = T.decodeDisplayList(DL);
  ok(dl && dl.n === 5 && dl.keys.join(",") === "7,8,9,10,11", "dlist: decodes the record table and an integer key column");
  ok(dl.paint[1] === 0 && dl.paint[2] === 1 && dl.clip[3] === 1 && dl.key[4] === 4, "dlist: rle / const / seq columns decode");
  ok(dl.paints[1].fill === "#0000ff80" && dl.paints[1].stroke === null && dl.paints[1].dash.join() === "2,1" && !dl.paints[1].opaque && dl.paints[0].opaque,
    "dlist: paints (colour, none, dash, opacity)");
  ok(dl.row[0] === 0 && dl.row[1] === 1 && dl.row[2] === 0 && dl.row[3] === 0 && dl.row[4] === 2, "dlist: each record finds its row in its kind's table");
  ok(dl.bx0[0] === 96 && dl.bx1[0] === 104 && dl.by0[2] === 15 && dl.by1[2] === 20 && dl.bx1[3] === 70 && dl.by0[3] === 60,
    "dlist: bboxes from a point's radius, a (negative-height) rect and a path's vertices");
  ok(dl.exact === false && dl.panels[0] === "panel-1-1" && dl.clips[0].x1 === 180, "dlist: a flagged record makes the list inexact");
  ok(T.decodeDisplayList({ format: "x", version: 1 }) === null && T.decodeDisplayList({ format: "vellum-display-list", version: 3 }) === null,
    "dlist: an unknown format or version is ignored");
  // A paint or clip index past its table: the record is flagged (the painters
  // skip it) and the list is inexact, instead of decoding as exact.
  {
    const bad = {
      format: "vellum-display-list", version: 2, width: 100, height: 100, n: 3,
      record: { kind: col("u8", [0, 0, 0]), paint: col("u8", [0, 5, 0]), key: { type: "u8", n: 3, seq: [0, 1] }, flags: col("u8", [0, 0, 0]),
        clip: col("u8", [0, 0, 2]), panel: { type: "u8", n: 3, const: 0 } },
      point: { cx: col("f32", [10, 20, 30]), cy: col("f32", [10, 20, 30]), r: { type: "f32", n: 3, const: 3 }, shape: col("u8", [0, 0, 0]) },
      rect: { x: col("f32", []), y: col("f32", []), w: col("f32", []), h: col("f32", []) },
      path: { xy: col("f32", []), run_offset: col("u8", [0]), path_offset: col("u8", [0]), closed: col("u8", []), evenodd: col("u8", []) },
      paints: { fill: "#ff0000", stroke: null, stroke_width: 0, dash: null, linecap: "butt", linejoin: "miter" },
      clips: { x0: 0, y0: 0, x1: 50, y1: 50 },
      keys: ["a", "b", "c"], panels: null
    };
    const d = T.decodeDisplayList(bad);
    ok(d && !d.exact && d.flags[0] === 0 && (d.flags[1] & 1) && (d.flags[2] & 1),
      "dlist: a paint or clip index past its table flags the record and makes the list inexact");
    const m = mount({ svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"></svg>', elements: [], options: {} }, 100, 100);
    let threw = null;
    try { m.inst._test.glInstances(d, null); } catch (e) { threw = e; }
    ok(threw === null, "dlist: the GL instance builder skips a record whose paint is missing");
    m.el.remove();
  }
  // fillBboxes: an element with no bbox takes its records' union; one with a bbox keeps it.
  const els = [{ key: "7" }, { key: "9", x0: 1, y0: 1, x1: 2, y1: 2 }, { key: "zz" }];
  ok(T.fillBboxes(els, dl) === 1 && els[0].x0 === 96 && els[0].y1 === 54 && els[1].x0 === 1 && els[2].x0 === undefined,
    "dlist: bboxes are derived for the covered elements only");
  // tracing: record the path calls on a fake context.
  const calls = [];
  const rec = new Proxy({}, { get: (t, k) => function () { calls.push(k + "(" + [].slice.call(arguments).map((v) => Math.round(v * 100) / 100).join(",") + ")"); } });
  T.tracePoint(rec, 1, 10, 10, 2);
  ok(calls.join(" ") === "moveTo(8,8) lineTo(12,8) lineTo(12,12) lineTo(8,12) closePath()", "dlist: a square marker traces its ring");
  calls.length = 0; T.tracePoint(rec, 0, 10, 10, 2);
  ok(calls[0] === "moveTo(12,10)" && /^arc\(10,10,2,0,6.28\)$/.test(calls[1]), "dlist: a circle traces an arc");
  calls.length = 0; T.tracePoint(rec, 4, 10, 10, 2);
  ok(calls.join(" ") === "moveTo(10,8) lineTo(10,12) moveTo(8,10) lineTo(12,10)", "dlist: a plus marker traces two arms");
  calls.length = 0; T.traceShape(rec, dl, 3, { ax: 2, bx: 1, ay: 2, by: 0 });
  ok(calls.join(" ") === "moveTo(121,120) lineTo(141,120) lineTo(141,140) closePath() moveTo(123,122) lineTo(125,122) lineTo(125,124) closePath()",
    "dlist: a path traces each ring through the affine, closed");
  calls.length = 0; T.traceShape(rec, dl, 2, { ax: 1, bx: 0, ay: 1, by: 0 });
  ok(calls.join(" ") === "rect(30,20,10,-5)", "dlist: a rect traces as a rect");
  // keys: the delta form with sparse non-integer keys.
  ok(T.decodeKeys({ delta: [5, 2, -1], at: [1], v: ["legend:a"] }).join(",") === "5,legend:a,7,6" &&
     T.decodeKeys({ delta: [3, 1], at: [], v: [] }).join(",") === "3,4" && T.decodeKeys(["a", "b"]).join(",") === "a,b",
    "keys: the delta encoding decodes (with exceptions), plain keys pass through");
  // keys: prefixed integer keys (vellumplot's default keys) decode with
  // their run-length prefixes; a scalar (auto-unboxed) prefix level works too.
  ok(T.decodeKeys({ delta: [1, 1, -1, 1], at: [2], v: ["legend:a"],
                     pre: { levels: ["p1-1:l1:", "p1-1:l2:"], rv: [0, 1], rl: [2, 2] } }).join(",") ===
       "p1-1:l1:1,p1-1:l1:2,legend:a,p1-1:l2:1,p1-1:l2:2" &&
     T.decodeKeys({ delta: [3, 1], at: [], v: [], pre: { levels: "cell-1:p1-1:l1:", rv: 0, rl: 2 } }).join(",") ===
       "cell-1:p1-1:l1:3,cell-1:p1-1:l1:4",
    "keys: the prefixed delta encoding decodes");

  // renderValue: a raster payload whose covered marks ship no bbox gets them from the list.
  const inst = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100"><g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1"></g></g></svg>',
    elements: { key: { delta: [7, 1, 1, 1, 1], at: [], v: [] }, mark: { levels: ["point", "rect", "path"], rv: [0, 1, 2, 0], rl: [2, 1, 1, 1] } },
    marks: { href: "data:image/png;base64,", width: 400, height: 100, panels: "panel-1-1" },
    displayList: DL,
    options: { raster: true, hover: true, select: true }
  }, 400, 100).inst;
  ok(inst._test.displayListSize() === 5, "dlist: a raster render decodes the shipped list");
  ok(inst._test.bboxOf("7").join(",") === "96,46,104,54" && inst._test.bboxOf("9").join(",") === "30,15,40,20",
    "dlist: elements shipped without bboxes get them from the list");
  ok(inst._test.indexSize() === 5, "dlist: the derived bboxes feed the spatial index");
  ok(inst._test.nearestKeyAt(101, 50, 20) === "7", "dlist: hit-testing works on the derived geometry");

  // A geometry block flagged `dl: 1` leaves out the keys the list draws
  // exactly; their shapes come from the list's path records. Record 3 (key
  // "10") is a closed even-odd path: a triangle with a triangular hole.
  const mountG = (geometry, dlRaw) => mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100"><g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1"></g></g></svg>',
    elements: { key: { delta: [7, 1, 1, 1, 1], at: [], v: [] }, mark: { levels: ["point", "rect", "path"], rv: [0, 1, 2, 0], rl: [2, 1, 1, 1] } },
    marks: { href: "data:image/png;base64,", width: 400, height: 100, panels: "panel-1-1" },
    displayList: dlRaw || DL,
    geometry: geometry,
    options: { raster: true, hover: true, select: true }
  }, 400, 100).inst._test;
  const blk = { key: ["8"], kind: ["segment"], n: [2], x: [0, 10], y: [0, 10] };
  const gl = mountG(Object.assign({ dl: 1 }, blk));
  ok(gl.geomVertexCount() === 8, "the listed path's 6 vertices are appended to the block's 2");
  ok(gl.distToKey(68, 62, "10") === 0, "inside the listed path's outer ring is a hit");
  ok(gl.distToKey(61.7, 61.3, "10") > 0, "its hole (even-odd, from the list's runs) is not");
  ok(Math.abs(gl.distToKey(80, 65, "10") - 10) < 1e-6, "outside, the distance is to the path's edge");
  ok(gl.distToKey(5, 5, "8") === 0, "the block's own elements still parse");
  // every key listed: an empty block with `dl: 1` still yields the list's shapes
  ok(mountG({ key: [], kind: [], n: [], x: [], y: [], dl: 1 }).geomVertexCount() === 6,
    "an empty block flagged dl takes every listed shape");
  // without the flag the list is not read (an older payload): bbox picking
  const gn = mountG(blk);
  ok(gn.geomVertexCount() === 2 && gn.distToKey(61.7, 61.3, "10") === 0,
    "without `dl` the key falls back to its box");
  // a key with a flagged record is not drawn exactly: R keeps its vertices, the list is not read
  const DLf = Object.assign({}, DL, { record: Object.assign({}, DL.record, { flags: col("u8", [0, 0, 0, 1, 1]) }) });
  ok(mountG(Object.assign({ dl: 1 }, blk), DLf).geomVertexCount() === 2,
    "a flagged key takes no shape from the list");
}

// ============ display-list records index the element table's keys ============
{
  // The detail-tier scene, but the records index the element table (a legend key
  // first, so the indices are 1..5) and the list ships no keys of its own.
  const mkDl = (keysGiven, key, keys) => ({
    format: "vellum-display-list", version: 2, width: 200, height: 100, n: 5,
    record: { kind: u8([0, 0, 0, 0, 1]), paint: u8([0, 0, 1, 0, 0]), key: key,
      flags: { type: "u8", n: 5, const: 0 }, clip: { type: "u8", n: 5, const: 0 }, panel: { type: "u8", n: 5, const: 1 },
      group: { type: "u8", n: 5, const: 0 }, run: { type: "u8", n: 5, const: 0 } },
    runs: 0, run_blend: [],
    point: { cx: f32([60, 64, 62, 170]), cy: f32([50, 50, 54, 50]), r: { type: "f32", n: 4, const: 2 }, shape: u8([0, 1, 0, 0]) },
    rect: { x: f32([66]), y: f32([46]), w: f32([4]), h: f32([4]) },
    path: { xy: { type: "f32", n: 0, data: "" }, run_offset: { type: "u8", n: 1, const: 0 }, path_offset: { type: "u8", n: 1, const: 0 },
      closed: { type: "u8", n: 0, data: "" }, evenodd: { type: "u8", n: 0, data: "" } },
    paints: { fill: ["#ff0000ff", "#0000ff80"], stroke: ["#ff0000ff", null], stroke_width: [1, 0], dash: [null, null], linecap: ["round", "round"], linejoin: ["round", "round"], fill_gradient: [0, 0] },
    clips: null, gradients: null, clip_paths: null, groups: null,
    keys: keys, keys_given: keysGiven, panels: "panel-1-1"
  });
  const EK = ["legend:a", "p1", "p2", "p3", "p4", "r1"];
  // decode: the table is the element keys, then the keys they lack
  const d1 = T.decodeDisplayList(mkDl(6, u8([1, 2, 3, 4, 6]), ["x9"]), EK);
  ok(d1 && d1.keys.join(",") === EK.join(",") + ",x9" && d1.keys[d1.key[4]] === "x9" && d1.keys[d1.key[0]] === "p1",
    "records index the element keys, then the list's own extra keys");
  const d2 = T.decodeDisplayList(mkDl(6, { type: "u8", n: 5, seq: [1, 1] }, []), EK);
  ok(d2 && d2.keys.length === 6 && d2.keys !== EK && d2.keys[d2.key[3]] === "p4", "no extra keys: the element keys alone (copied)");
  ok(T.decodeDisplayList(mkDl(6, u8([1, 2, 3, 4, 5]), []), EK.slice(1)) === null && T.decodeDisplayList(mkDl(6, u8([1, 2, 3, 4, 5]), [])) === null,
    "a list indexing a different (or no) element table is not decoded");
  // without keys_given, the list's own key table, as before
  const d3 = T.decodeDisplayList(mkDl(null, { type: "u8", n: 5, seq: [0, 1] }, ["p1", "p2", "p3", "p4", "r1"]), EK);
  ok(d3 && d3.keys.join(",") === "p1,p2,p3,p4,r1", "a list with its own key table ignores the element keys");

  const panel = {
    name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
  };
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1"><g role="grid"><path d="M0 0 L0 80"/></g></g></g>' +
    '<g data-vellum-panel="legend"><rect data-key="legend:a" x="185" y="5" width="5" height="5"/></g></svg>';
  function mountKeyed(dl, keys, opts) {
    return mount({
      svg: svg,
      elements: {
        key: keys, mark: ["rect", "point", "point", "point", "point", "rect"],
        x0: [185, null, null, null, null, null], y0: [5, null, null, null, null, null],
        x1: [190, null, null, null, null, null], y1: [10, null, null, null, null, null],
        tooltip: ["a", "pt 1", "pt 2", "<b>pt</b> 3", "pt 4", "box"], legend_for: ["a", null, null, null, null, null],
        legend: [null, "a", "a", "a", "a", "a"]
      },
      panels: [panel],
      marks: { href: "data:image/png;base64,", width: 200, height: 100, panels: "panel-1-1" },
      displayList: dl,
      options: Object.assign({ raster: true, hover: true, select: true, zoom: true, selectMode: "multiple", a11y: true }, opts || {})
    }, 200, 100);
  }
  const t = mountKeyed(mkDl(6, { type: "u8", n: 5, seq: [1, 1] }, []), EK, { detailMarks: 4 });
  ok(t.inst._test.displayListSize() === 5 && t.inst._test.displayListKeys().join(",") === EK.join(","), "the widget decodes a list keyed by its element table");
  const b1 = t.inst._test.bboxOf("p1");
  ok(b1 && b1[0] === 58 && b1[2] === 62 && t.inst._test.bboxOf("r1")[0] === 66, "covered elements take their bboxes from the list");
  ok(t.inst._test.nearestKeyAt(60.5, 50, 10) === "p1" && t.inst._test.brushKeysIn({ x0: 55, y0: 45, x1: 65, y1: 51 }).sort().join(",") === "p1,p2",
    "nearest and brush hit-testing find the list's keys");
  // markState key ids are the element positions, for every key the list draws
  ok(t.inst._test.keyIds(["p1", "r1", "legend:a", "nope"]).join(",") === "1,5,0,-1", "per-key state is indexed by element position");
  // detail tier: nodes carry the element keys; clicking one selects it
  t.inst._test.setView({ x: 46, y: 40, w: 19, h: 20 });
  t.inst._test.evalTier();
  const det = Array.from(t.el.querySelectorAll(".vellumwidget-detail [data-key]")).map((n) => n.getAttribute("data-key")).sort();
  ok(t.inst._test.markTier() === "detail" && det.join(",") === "p1,p2,p3", "the detail tier's nodes carry the element keys");
  fireOn(t.el.querySelector("svg"), "click", t.el.querySelector('.vellumwidget-detail [data-key="p3"]'));
  ok(t.inst._test.selectedKeys().join(",") === "p3", "a detail node selects its element");
  // a repeated element key: the first position wins, as in vellum
  const EK2 = ["legend:a", "p1", "p2", "p3", "p4", "p1"];
  const t2 = mountKeyed(mkDl(6, u8([1, 2, 3, 4, 1]), []), EK2);
  ok(t2.inst._test.keyIds(["p1"]).join(",") === "1" && t2.inst._test.displayListSize() === 5, "a repeated element key maps to its first position");

  // ---- quantised coordinates (lo + u * step) ----
  // Quantise like vellum: within the column's range on 2^bits - 1 steps.
  const quant = (xs, bits) => {
    const lo = Math.min(...xs), hi = Math.max(...xs), top = 2 ** bits - 1, step = (hi - lo) / top;
    const w = bits / 8, bytes = Buffer.alloc(xs.length * w);
    xs.forEach((x, i) => { const u = Math.round((x - lo) / step); for (let b = 0; b < w; b++) bytes[i * w + b] = (u >> (8 * b)) & 255; });
    return { type: bits === 8 ? "u8" : bits === 16 ? "u16" : "u24", n: xs.length, lo: lo, step: step, data: bytes.toString("base64") };
  };
  const xsq = [60, 64.3, 62.123, 170.98765, 13.5];
  for (const bits of [8, 16, 24]) {
    const qc = quant(xsq, bits), got = T.dlColumn(qc);
    ok(got instanceof Float32Array && got.length === 5 && xsq.every((x, i) => Math.abs(got[i] - x) <= qc.step / 2 + 1e-4),
      "a " + qc.type + " quantised column decodes to floats within half a step");
  }
  ok(T.dlColumn({ type: "u16", n: 3, lo: 10, step: 0.5, data: b64(Uint16Array, [0, 1, 65535]) }).join() === "10,10.5,32777.5",
    "lo + u * step, the top of the u16 range included");
  ok(T.dlColumn({ type: "u24", n: 2, lo: -1, step: 1, data: Buffer.from([0, 0, 0, 255, 255, 255]).toString("base64") }).join() === "-1,16777214",
    "u24 reads three little-endian bytes per value");
  // A list with quantised point and rect columns decodes and hit-tests as the f32 one.
  const qDl = mkDl(6, { type: "u8", n: 5, seq: [1, 1] }, []);
  qDl.point.cx = quant([60, 64, 62, 170], 16); qDl.point.cy = quant([50, 50, 54, 50], 16);
  qDl.rect.x = { type: "f32", n: 1, const: 66 };
  const fq = T.decodeDisplayList(qDl, EK), ff = T.decodeDisplayList(mkDl(6, { type: "u8", n: 5, seq: [1, 1] }, []), EK);
  ok(fq && ff && Array.from(fq.cx).every((v, i) => Math.abs(v - ff.cx[i]) < 0.002) && Array.from(fq.by1).every((v, i) => Math.abs(v - ff.by1[i]) < 0.002),
    "a quantised list decodes to the f32 list's geometry and bboxes");
  const tq = mountKeyed(qDl, EK, { detailMarks: 4 });
  ok(tq.inst._test.displayListSize() === 5 && tq.inst._test.nearestKeyAt(60.5, 50, 10) === "p1" &&
     tq.inst._test.brushKeysIn({ x0: 55, y0: 45, x1: 65, y1: 51 }).sort().join(",") === "p1,p2",
    "the widget hit-tests a quantised list like the f32 one");
}

// ============ display list v2 -- gradients, clip paths, opacity groups ============
{
  // A recording context that also logs gradients, clips, transforms and layer composites.
  function recCtx() {
    const log = [];
    return {
      log: log, fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, lineWidth: 1, _stack: [], _m: [1, 0, 0, 1, 0, 0],
      save() { this._stack.push([this.fillStyle, this.globalAlpha, this._m.slice()]); },
      restore() { const v = this._stack.pop(); if (v) { this.fillStyle = v[0]; this.globalAlpha = v[1]; this._m = v[2]; } },
      setTransform(a, b, c, d, e, f) { this._m = [a, b, c, d, e, f]; },
      transform(a, b, c, d, e, f) { const m = this._m; this._m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; },
      clearRect() { log.length = 0; }, rect() {}, moveTo() {}, lineTo() {}, closePath() {}, setLineDash() {}, beginPath() {}, arc() {},
      clip(rule) { log.push({ op: "clip", rule: rule || "rect" }); },
      createLinearGradient(x1, y1, x2, y2) { const g = { kind: "linear", args: [x1, y1, x2, y2], stops: [], addColorStop(o, c) { this.stops.push(o + ":" + c); } }; log.push({ op: "grad", g: g }); return g; },
      createRadialGradient() { const g = { kind: "radial", args: [].slice.call(arguments), stops: [], addColorStop(o, c) { this.stops.push(o + ":" + c); } }; log.push({ op: "grad", g: g }); return g; },
      drawImage() { log.push({ op: "composite", alpha: this.globalAlpha }); },
      fill(rule) { log.push({ op: "fill", style: typeof this.fillStyle === "string" ? this.fillStyle : "gradient:" + this.fillStyle.kind, alpha: this.globalAlpha, m: this._m.slice() }); },
      stroke() { log.push({ op: "stroke" }); }
    };
  }
  // p1 solid; p2 gradient fill; p3 in a 0.5 opacity group; p4 clipped by a
  // triangle; p5 pick-only.
  function dlV2(o) {
    o = o || {};
    return {
      format: "vellum-display-list", version: o.version || 2, width: 200, height: 100, n: 5,
      record: { kind: { type: "u8", n: 5, const: 0 }, paint: u8([0, 1, 0, 0, 2]), key: { type: "u32", n: 5, seq: [0, 1] },
        flags: u8([0, 0, 0, 0, 16]), clip: u8([0, 0, 0, 1, 0]), panel: { type: "u8", n: 5, const: 1 },
        group: o.noGroups ? undefined : u8([0, 0, 1, 0, 0]) },
      point: { cx: f32([40, 70, 100, 130, 160]), cy: { type: "f32", n: 5, const: 50 }, r: { type: "f32", n: 5, const: 4 }, shape: { type: "u8", n: 5, const: 0 } },
      rect: { x: f32([]), y: f32([]), w: f32([]), h: f32([]) },
      path: { xy: { type: "f32", n: 0, data: "" }, run_offset: { type: "u8", n: 1, const: 0 }, path_offset: { type: "u8", n: 1, const: 0 },
        closed: { type: "u8", n: 0, data: "" }, evenodd: { type: "u8", n: 0, data: "" } },
      paints: { fill: ["#ff0000ff", null, null], stroke: [null, null, null], stroke_width: [0, 0, 0], dash: [null, null, null],
        linecap: ["round", "round", "round"], linejoin: ["round", "round", "round"], fill_gradient: o.badGrad ? [0, 5, 0] : [0, 1, 0] },
      clips: { x0: [120], y0: [40], x1: [140], y1: [60], path_start: [0], path_n: [1] },
      gradients: { type: "linear", x1: 0, y1: 0, x2: 10, y2: 0, r1: 0, r2: 0, a: 1, b: 0, c: 0, d: 1, e: 65, f: 0,
        stop_offset: [0, 2], stop_pos: [0, 1], stop_color: ["#ff0000ff", "#0000ff80"] },
      clip_paths: { xy: f32([120, 60, 140, 60, 130, 40]), run_offset: u8([0, 3]), path_offset: u8([0, 1]), evenodd: u8([0]) },
      groups: o.noGroups ? null : { alpha: [0.5], parent: [0] },
      keys: ["p1", "p2", "p3", "p4", "p5"], panels: "panel-1-1"
    };
  }
  const T = widgetDef._internals || null;
  const panel = {
    name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
  };
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1"></g></g></svg>';
  const proto = window.HTMLCanvasElement.prototype;
  function mountV2(o) {
    const ctx = recCtx(), layer = recCtx();
    const orig = proto.getContext;
    // the widget's canvas records into `ctx`, group layers into `layer`
    proto.getContext = function () { return this.classList && this.classList.contains("vellumwidget-canvas") ? ctx : layer; };
    const keys = ["p1", "p2", "p3", "p4", "p5"];
    const { el: e, inst } = mount({
      svg: svg,
      elements: { key: keys, mark: keys.map(() => "point"), cond: keys.map(() => ["pick:color"]) },
      panels: [panel],
      marks: { href: "data:image/png;base64,", width: 200, height: 100, panels: "panel-1-1" },
      displayList: dlV2(o),
      interactions: { selections: [{ name: "pick", kind: "point", on: "click", empty: true }],
        conditions: [{ selection: "pick", aes: "color", if_false: "#cccccc", empty: true }], filters: [] },
      options: Object.assign({ raster: true, hover: true, select: true, zoom: true, selectMode: "multiple", detailMarks: 10 }, (o && o.options) || {})
    }, 200, 100);
    return { el: e, inst: inst, ctx: ctx, layer: layer, restore: function () { proto.getContext = orig; } };
  }
  const m = mountV2();
  ok(m.inst._test.displayListSize() === 5, "dlv2: a version-2 list decodes");
  // mid tier (zoomed): the canvas draws every record exactly
  m.inst._test.setView({ x: 20, y: 10, w: 160, h: 80 });
  m.inst._test.setView({ x: 25, y: 12, w: 150, h: 75 });
  m.inst._test.evalTier();
  ok(m.inst._test.markTier() === "detail", "dlv2: a list with gradients, clip paths and groups is exact: the detail tier is reachable");
  const det = m.el.querySelector(".vellumwidget-detail [data-key=\"p2\"]");
  const gid = det && /^url\(#(.+)\)$/.exec(det.getAttribute("fill") || "");
  const gEl = gid && document.getElementById(gid[1]);
  ok(gEl && gEl.tagName === "linearGradient" && gEl.getAttribute("gradientUnits") === "userSpaceOnUse" &&
     gEl.getAttribute("gradientTransform") === "matrix(1 0 0 1 65 0)" && gEl.querySelectorAll("stop").length === 2 &&
     gEl.querySelectorAll("stop")[1].getAttribute("stop-opacity") === "0.502",
    "dlv2 detail: a gradient fill is a userSpaceOnUse <linearGradient> with its transform and stops");
  const p3 = m.el.querySelector(".vellumwidget-detail [data-key=\"p3\"]");
  ok(p3 && p3.parentNode.getAttribute("opacity") === "0.5" && !m.el.querySelector(".vellumwidget-detail [data-key=\"p1\"]").parentNode.hasAttribute("opacity"),
    "dlv2 detail: a record in an opacity group sits in a <g opacity>");
  const p4 = m.el.querySelector(".vellumwidget-detail [data-key=\"p4\"]");
  const cid = p4 && /^url\(#(.+)\)$/.exec(p4.getAttribute("clip-path") || "");
  const c0 = cid && document.getElementById(cid[1]);
  const c1 = c0 && document.getElementById((/^url\(#(.+)\)$/.exec(c0.getAttribute("clip-path") || "") || [])[1]);
  ok(c0 && c0.querySelector("path") && c1 && c1.querySelector("rect"), "dlv2 detail: a clip path chains the path and the clip rect (intersection)");
  ok(!m.el.querySelector(".vellumwidget-detail [data-key=\"p5\"]"), "dlv2 detail: a pick-only record draws no node");
  // a mark only partly in view (centre outside) is still built
  m.inst._test.setView({ x: 73, y: 30, w: 40, h: 40 }); m.inst._test.evalTier();
  ok(m.inst._test.markTier() === "detail" && m.el.querySelector(".vellumwidget-detail [data-key=\"p2\"]"),
    "dlv2 detail: a mark whose box overlaps the view is built even with its centre outside");
  // back out to mid: the canvas
  m.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 }); m.inst._test.evalTier();
  m.inst._call("select", ["p1", "p2", "p3", "p4"]); // a condition: the overview canvas draws
  const log = m.ctx.log;
  const grads = log.filter((r) => r.op === "grad");
  ok(grads.length === 1 && grads[0].g.kind === "linear" && grads[0].g.stops.join(",") === "0:#ff0000ff,1:#0000ff80",
    "dlv2 canvas: a gradient fill is built from its stops");
  const gfill = log.filter((r) => r.op === "fill" && r.style === "gradient:linear")[0];
  ok(gfill && gfill.m[4] === 65 && gfill.m[0] === 1, "dlv2 canvas: the gradient is placed through the record's affine times its own transform");
  const comp = log.filter((r) => r.op === "composite");
  ok(comp.length === 1 && comp[0].alpha === 0.5 && m.layer.log.filter((r) => r.op === "fill" && r.alpha === 1).length === 1,
    "dlv2 canvas: an opacity group draws into a layer (at full alpha) composited once at its alpha");
  ok(log.some((r) => r.op === "clip" && r.rule === "nonzero"), "dlv2 canvas: a clip path clips");
  // a condition colour replaces a gradient fill
  m.inst._call("select", ["p1"]);
  ok(m.ctx.log.some((r) => r.op === "fill" && r.style === "#cccccc") && !m.ctx.log.some((r) => r.style === "gradient:linear"),
    "dlv2 canvas: a condition colour replaces the gradient");
  m.restore();
  // An export draws its opacity-group layers on canvases of its own: the
  // screen's pooled layer keeps its size, and no export-sized layer is left
  // in the pool for the screen to hold.
  {
    const x = mountV2();
    const made = [];
    const origCreate = document.createElement;
    document.createElement = function (tag) { const el = origCreate.apply(this, arguments); if (String(tag).toLowerCase() === "canvas") made.push(el); return el; };
    x.inst._call("select", ["p1", "p2", "p3", "p4"]); // the overview canvas draws, p3 through a group layer
    const screenLayers = made.slice();
    const before = screenLayers.map((c) => c.width + "x" + c.height).join(",");
    made.length = 0;
    x.inst._test.exportMarksImage(2);
    const exportLayers = made.slice();
    x.inst._call("select", ["p1", "p2", "p3"]); // the screen draws its group again
    document.createElement = origCreate;
    const after = screenLayers.map((c) => c.width + "x" + c.height).join(",");
    ok(screenLayers.length > 0 && exportLayers.length >= 2 && before === after && exportLayers.every((c) => screenLayers.indexOf(c) < 0),
      "dlv2 export: group layers come from the export's own pool, not the screen's (" + before + " -> " + after + ", export " + exportLayers.map((c) => c.width).join(",") + ")");
    x.restore();
  }
  // a gradient ref past the table is not drawable: the record is flagged
  const bad = mountV2({ badGrad: true });
  bad.inst._test.setView({ x: 25, y: 12, w: 150, h: 75 }); bad.inst._test.evalTier();
  ok(bad.inst._test.markTier() === "mid", "dlv2: a gradient ref past the table flags its record (list inexact, no detail)");
  bad.restore();
  // version 1 with a pick-only record: exact (it paints nothing)
  const v1 = mountV2({ version: 1, noGroups: true });
  v1.inst._test.setView({ x: 25, y: 12, w: 150, h: 75 }); v1.inst._test.evalTier();
  ok(v1.inst._test.markTier() === "detail", "dlv2: pick-only records no longer keep a list from being exact");
  v1.restore();
}

finish();
