// Exact hit-testing from element_geometry() (srcts/features/picking.ts).
"use strict";
const { ok, T, mount, fireOn, finish } = require("./harness");

// ============ exact hit-testing from element_geometry() ===============
//
// A bbox is right for a brush and wrong for picking. Each case below is one a
// bbox cannot get right: a diagonal matched from the far corner of the box its
// endpoints span, a graph edge (which had to be excluded from the open-space
// snap entirely because of that), and a click in the middle of a filled polygon.

// --- the pure distance function ---
ok(T.distToSegment2(0, 0, 0, 0, 10, 0) === 0, "distToSegment2: on the endpoint");
ok(T.distToSegment2(5, 3, 0, 0, 10, 0) === 9, "distToSegment2: perpendicular from the middle");
ok(T.distToSegment2(-4, 0, 0, 0, 10, 0) === 16, "distToSegment2: beyond the end clamps to it");

{
  // A 100x100 box with a diagonal from its top-left to its bottom-right.
  const gx = Float64Array.from([0, 100]);
  const gy = Float64Array.from([0, 100]);
  const seg = { kind: "segment", at: 0, n: 2 };
  const box = { x0: 0, y0: 0, x1: 100, y1: 100 };
  ok(Math.abs(T.distToGeom(50, 50, seg, gx, gy, box)) < 1e-9, "distToGeom: on the diagonal is 0");
  // The far corner of the bbox: bbox distance 0, true distance 70.7.
  ok(T.distToBbox(100, 0, box) === 0, "…the bbox says 0 at the opposite corner");
  ok(
    Math.abs(T.distToGeom(100, 0, seg, gx, gy, box) - Math.sqrt(2) * 50) < 1e-6,
    "…the geometry says 70.7 there — the point of the whole feature"
  );

  // A filled triangle: zero anywhere inside, positive outside.
  const px = Float64Array.from([0, 100, 50]);
  const py = Float64Array.from([0, 0, 80]);
  const tri = { kind: "polygon", at: 0, n: 3 };
  const tbox = { x0: 0, y0: 0, x1: 100, y1: 80 };
  ok(T.distToGeom(50, 30, tri, px, py, tbox) === 0, "distToGeom: inside a filled polygon is 0");
  ok(T.distToGeom(5, 70, tri, px, py, tbox) > 0, "…and positive in the box but outside the shape");

  // A point mark's radius comes from its bbox, since the geometry is a centre.
  const c = Float64Array.from([50]);
  const dot = { kind: "point", at: 0, n: 1 };
  const dbox = { x0: 45, y0: 45, x1: 55, y1: 55 };
  ok(T.distToGeom(52, 50, dot, c, c, dbox) === 0, "distToGeom: inside the glyph is 0");
  ok(Math.abs(T.distToGeom(60, 50, dot, c, c, dbox) - 5) < 1e-9, "…measured from the disc, not the centre");
}

// --- end to end, through a mounted widget ---
{
  // Two nodes joined by a diagonal edge, plus a filled region. The edge's bbox is
  // the whole rectangle between the nodes.
  const gsvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200">' +
    '<path data-key="n1" d="M18 18h4v4h-4z"/>' +
    '<path data-key="n2" d="M198 158h4v4h-4z"/>' +
    '<path data-key="e1" d="M20 20L200 160"/>' +
    '<path data-key="rg" d="M220 20L290 20L255 90Z"/>' +
    "</svg>";
  const payload = {
    svg: gsvg,
    elements: [
      { key: "n1", x0: 14, y0: 14, x1: 26, y1: 26, tooltip: "node 1" },
      { key: "n2", x0: 194, y0: 154, x1: 206, y1: 166, tooltip: "node 2" },
      // the edge: bbox spans both endpoints, and it declares its endpoints, which
      // is what the old code keyed the open-space exclusion off
      { key: "e1", x0: 20, y0: 20, x1: 200, y1: 160, tooltip: "edge", source: "n1", target: "n2" },
      { key: "rg", x0: 220, y0: 20, x1: 290, y1: 90, tooltip: "region" }
    ],
    geometry: {
      key: ["n1", "n2", "e1", "rg"],
      kind: ["point", "point", "segment", "polygon"],
      n: [1, 1, 2, 3],
      x: [20, 200, 20, 200, 220, 290, 255],
      y: [20, 160, 20, 160, 20, 20, 90]
    },
    options: { tooltip: true, hover: true, select: true, nearest: true, selectMode: "multiple" }
  };
  const instG = mount(payload, 300, 200).inst;
  const tg = instG._test;

  ok(tg.haveGeometry(), "the geometry block is parsed off the payload");
  ok(tg.geomVertexCount() === 7, "every vertex is unpacked");

  // 1. a graph edge is hoverable, and no longer excluded from the open-space snap
  ok(tg.nearestKeyAt(110, 90, 8) === "e1", "a cursor on the edge picks the edge");
  ok(tg.distToKey(110, 90, "e1") < 1, "…at essentially zero distance");

  // 2. a diagonal is not matched from the far corner of its bbox
  ok(tg.distToBbox === undefined, "(the instance seam exposes distances, not the pure helper)");
  ok(tg.distToKey(200, 20, "e1") > 100, "the edge is far from the opposite corner of its bbox");
  ok(tg.nearestKeyAt(200, 20, 20) !== "e1", "…so the opposite corner does not pick the edge");
  ok(tg.nearestKeyAt(200, 20, 15) === null, "…and with nothing else in range, picks nothing at all");

  // 3. a click inside a filled region selects that region
  ok(tg.distToKey(255, 40, "rg") === 0, "a point inside the polygon is at distance 0");
  ok(tg.nearestKeyAt(255, 40, 8) === "rg", "…and picks the region, not its nearest border");

  // the nearest node still wins next to a node, with the edge available
  ok(tg.nearestKeyAt(22, 22, 10) === "n1", "next to a node, the node wins over the edge it touches");
}

// --- a turned box: its upright bbox has empty corners -----------------------
//
// A roundrect with `rot` (and a rotated label) ships its outline as a
// `polygon`. The bbox's corner is then not part of the box, its centre is.
{
  // A 100x20 box turned 45 degrees about (150, 100).
  const c = Math.SQRT1_2;
  const ring = [[-50, -10], [50, -10], [50, 10], [-50, 10]].map(([u, v]) =>
    [150 + c * (u - v), 100 + c * (u + v)]);
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const box = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  const payload = {
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200">' +
      '<path data-key="tb" d="M' + ring.map((p) => p.join(" ")).join(" L") + 'Z"/>' +
      "</svg>",
    elements: [Object.assign({ key: "tb", mark: "roundrect", tooltip: "turned" }, box)],
    geometry: { key: ["tb"], kind: ["polygon"], n: [4], x: xs, y: ys },
    options: { tooltip: true, hover: true, select: true, nearest: true, selectMode: "multiple" }
  };
  const tt = mount(payload, 300, 200).inst._test;
  ok(tt.distToKey(150, 100, "tb") === 0, "turned box: its centre is inside it");
  ok(tt.nearestKeyAt(150, 100, 4) === "tb", "…and hovering there picks it");
  ok(tt.distToKey(box.x0 + 2, box.y0 + 2, "tb") > 5, "…its bbox's corner is outside it");
  ok(tt.nearestKeyAt(box.x0 + 2, box.y0 + 2, 4) === null, "…so hovering the corner picks nothing");
}

// --- a multi-ring path: rings are measured separately ----------------------
//
// A `path` ships every ring's vertices concatenated. Read as ONE closed ring it
// invents a phantom edge from each ring's last vertex to the next ring's first,
// and closes the last ring back to the very first vertex -- so the boundary a
// client measures against is not the one the engine measured. `nr`/`rl` carry
// the ring lengths, so each ring is measured on its own.
//
// The fixture is a 200x200 square with a 40x40 square hole, as one keyed path.
// Containment follows the fill rule across all rings, as the engine's
// `pick_table` does: a point in the hole is not a hit, and its distance is to
// the hole's boundary.
{
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">' +
    '<g data-vellum-id="p1"><path data-key="holed" d="M40 40h200v200h-200z"/></g>' +
    "</svg>";
  // inner: the hole's vertices, in the same (cw) or the reverse (ccw) direction
  const SAME = { x: [120, 160, 160, 120], y: [120, 120, 160, 160] };
  const REV = { x: [120, 120, 160, 160], y: [120, 160, 160, 120] };
  const mk = (withRings, eo, inner) => {
    inner = inner || SAME;
    const payload = {
      svg: svg,
      elements: [{ key: "holed", x0: 40, y0: 40, x1: 240, y1: 240, tooltip: "holed" }],
      geometry: {
        key: ["holed"],
        kind: ["path"],
        n: [8],
        x: [40, 240, 240, 40].concat(inner.x),
        y: [40, 40, 240, 240].concat(inner.y)
      },
      options: { tooltip: true, hover: true, nearest: true }
    };
    if (withRings) {
      payload.geometry.nr = [2];
      payload.geometry.rl = [4, 4];
    }
    if (eo) payload.geometry.eo = [1];
    return mount(payload, 300, 300).inst._test;
  };
  const tr = mk(true, true);
  const tn = mk(false, true);

  ok(tr.geomVertexCount() === 8, "both rings' vertices are unpacked");

  // Even-odd: the hole is a hole -- 20px from its nearest edge.
  ok(Math.abs(tr.distToKey(140, 140, "holed") - 20) < 0.01,
     "even-odd: a point in the hole is not a hit, 20px from the hole's edge");
  // A point in the annulus is filled.
  ok(tr.distToKey(60, 140, "holed") === 0, "a point in the ring body is inside");
  // The phantom-edge reading gets this wrong: the spurious edges cut across the
  // shape, so the ring body lands outside its idea of the boundary.
  ok(tn.distToKey(60, 140, "holed") > 0, "…which the one-ring reading misses");

  // Nonzero winding (no `eo`, the engine's default): a same-direction inner
  // ring stays filled, a reversed one is a hole.
  ok(mk(true, false, SAME).distToKey(140, 140, "holed") === 0,
     "nonzero: a same-direction inner ring is filled");
  ok(Math.abs(mk(true, false, REV).distToKey(140, 140, "holed") - 20) < 0.01,
     "nonzero: a reversed inner ring is a hole");
  ok(mk(true, false, REV).distToKey(60, 140, "holed") === 0,
     "nonzero: the ring body is still inside");

  // Just outside the left edge: the true distance is to that edge, 20px away.
  // Without rings a phantom edge is nearer than the real boundary, so the
  // answer is not merely different, it is much larger.
  ok(Math.abs(tr.distToKey(20, 140, "holed") - 20) < 0.01, "outside, the distance is to the real edge (20px)");
  ok(tn.distToKey(20, 140, "holed") > 60, "…where the one-ring reading is out by more than 3x");

  // Well outside the whole shape both agree: no phantom edge is nearer there.
  ok(Math.abs(tr.distToKey(280, 280, "holed") - Math.hypot(40, 40)) < 0.01,
     "far outside, ring-awareness changes nothing");
}

// --- no geometry in the payload: the old bbox behaviour, unchanged ----------
{
  const payload = {
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200">' +
      '<path data-key="e1" d="M20 20L200 160"/></svg>',
    elements: [
      { key: "n1", x0: 14, y0: 14, x1: 26, y1: 26 },
      { key: "e1", x0: 20, y0: 20, x1: 200, y1: 160, source: "n1", target: "n2" }
    ],
    options: { tooltip: true, hover: true, nearest: true }
  };
  const instB = mount(payload, 300, 200).inst;
  const tb = instB._test;
  ok(!tb.haveGeometry(), "a payload without geometry reports none");
  // An edge with no vertices to measure to stays excluded from the open-space
  // snap -- the workaround is still there for exactly the case it was for.
  ok(tb.nearestKeyAt(110, 90, 8) === null, "…and an unmeasurable edge stays out of the snap");
}

// --- round marks are discs, reconstructed from the bbox ---------------------
// No geometry is shipped for a point (its centre and radius are the bbox's), so
// this is the path a 150k-point scatter takes: exact disc picking, zero payload.
{
  const payload = {
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">' +
      '<circle data-key="p" cx="100" cy="100" r="10"/></svg>',
    elements: [{ key: "p", mark: "point", x0: 90, y0: 90, x1: 110, y1: 110 }],
    options: { tooltip: true, hover: true, nearest: true }
  };
  const instR = mount(payload, 200, 200).inst;
  const tr = instR._test;
  ok(!tr.haveGeometry(), "no geometry is shipped for a round mark");
  ok(tr.distToKey(100, 100, "p") === 0, "the centre is at distance 0");
  ok(Math.abs(tr.distToKey(120, 100, "p") - 10) < 1e-9, "…measured to the disc, not the box");
  // The bbox corner is sqrt(2)*10 = 14.1 from the centre, so 4.1 outside the
  // disc -- where a box distance would say 0.
  ok(Math.abs(tr.distToKey(110, 110, "p") - (Math.SQRT2 * 10 - 10)) < 1e-9,
    "the bbox corner is outside the disc, where a box would say 0");
}

{
  // --- constant-size glyphs must not lose their placement -------------------
  // Under axis_zoom + zoom_marks = "fixed" the runtime counter-scales glyph marks
  // with an inline CSS transform. Inline style outranks the SVG `transform`
  // presentation attribute, so a mark POSITIONED by that attribute (a panel-offset
  // matrix) has to have its placement carried into the CSS as well -- otherwise it
  // renders at its untranslated geometry, offset from the scene by the panel origin
  // (and from the crosshair, which is drawn in scene space).
  const OFF_X = 65.03937, OFF_Y = 50.036743;
  const svgAZ =
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420" viewBox="0 0 600 420">' +
    '<g data-vellum-panel="axis-x-1"><text x="10" y="415">0</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="5" y="20">0</text></g>' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1">' +
    // positioned by a transform attribute, exactly as vellum emits panel marks
    '<path data-key="p" d="M96 96h8v8h-8z" ' +
    'transform="matrix(1 0 0 1 ' + OFF_X + ' ' + OFF_Y + ')"/>' +
    // a second glyph placed with translate() rather than a matrix
    '<path data-key="q" d="M196 96h8v8h-8z" transform="translate(10 20)"/>' +
    '</g></g>' +
    // a legend swatch OUTSIDE the pan group: must be left alone entirely
    '<g data-vellum-panel="legend"><path data-key="s" d="M0 0h6v6h-6z" ' +
    'transform="translate(560 40)"/></g>' +
    "</svg>";
  const elAZ = mount({
    svg: svgAZ,
    elements: [
      { key: "p", mark: "point", x0: 96 + OFF_X, y0: 96 + OFF_Y, x1: 104 + OFF_X, y1: 104 + OFF_Y },
      { key: "q", mark: "point", x0: 206, y0: 116, x1: 214, y1: 124 },
      { key: "s", mark: "point", x0: 560, y0: 40, x1: 566, y1: 46 }
    ],
    panels: {
      name: "panel-1-1", px0: 100, py0: 10, px1: 500, py1: 410,
      x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
      y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
    },
    options: { hover: true, zoom: true, axisZoom: true, zoomMarks: "fixed" }
  }, 600, 420).el;
  const tfP = elAZ.querySelector('[data-key="p"]').style.transform;
  const tfQ = elAZ.querySelector('[data-key="q"]').style.transform;
  const swatch = elAZ.querySelector('[data-key="s"]');
  ok(/scale\(var\(--vw-ix/.test(tfP), "glyph still gets the constant-size counter-scale");
  ok(/matrix\(1, ?0, ?0, ?1, ?65\.03937, ?50\.036743\)/.test(tfP),
    "…and the inline transform carries the placement matrix, so the mark stays put");
  ok(tfP.indexOf("matrix") < tfP.indexOf("scale"),
    "…placement first, counter-scale second (scale resolves about the glyph's centre)");
  ok(/translate\(10px, ?20px\)/.test(tfQ) && /scale\(var\(--vw-ix/.test(tfQ),
    "a translate() placement is carried too, in CSS px units");
  ok(swatch.style.transform === "" && swatch.getAttribute("transform") === "translate(560 40)",
    "a legend swatch outside the pan group is left untouched");
}

// --- the snap passes over inert marks ---
// The nearest search takes only marks the pointer can act on: a hidden,
// filtered or source-only mark nearer the cursor does not hide an interactive
// mark within the radius.
{
  // Two series, s and t; the legend hides t. The cursor at (18, 3) is 2 px
  // from t1 and 5 px from s2.
  const { el, inst } = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" viewBox="0 0 100 40">' +
      '<path data-key="s1" d="M1 1h5v5z"/><path data-key="s2" d="M8 1h5v5z"/>' +
      '<path data-key="t1" d="M20 1h5v5z"/><path data-key="t2" d="M27 1h5v5z"/>' +
      '<path data-key="legend:color:s" d="M80 1h5v5z"/><path data-key="legend:color:t" d="M80 12h5v5z"/></svg>',
    elements: [
      { key: "s1", legend: ["color:s"], tooltip: "s1", x0: 1, y0: 1, x1: 6, y1: 6 },
      { key: "s2", legend: ["color:s"], tooltip: "s2", x0: 8, y0: 1, x1: 13, y1: 6 },
      { key: "t1", legend: ["color:t"], tooltip: "t1", x0: 20, y0: 1, x1: 25, y1: 6 },
      { key: "t2", legend: ["color:t"], tooltip: "t2", x0: 27, y0: 1, x1: 32, y1: 6 },
      { key: "legend:color:s", legend_for: "color:s", tooltip: "s", x0: 80, y0: 1, x1: 85, y1: 6 },
      { key: "legend:color:t", legend_for: "color:t", tooltip: "t", x0: 80, y0: 12, x1: 85, y1: 17 }
    ],
    options: { tooltip: true, hover: true, select: true, nearest: true, selectMode: "multiple", legendClick: "hide", legendDblclickMs: 0 }
  }, 100, 40);
  const t = inst._test;
  ok(t.nearestKeyAt(18, 3, 8) === "t1", "before the legend hides t, the nearest mark is t1");
  fireOn(el.querySelector("svg"), "click", el.querySelector('[data-key="legend:color:t"]'));
  ok(t.nearestKeyAt(18, 3, 8) === "s2", "a hidden mark nearer the cursor leaves the snap to the visible one");
  ok(t.nearestKeyAt(23, 3, 4) === null, "with only hidden marks in range, the snap finds nothing");
  ok(t.nearestAxisKey("x", 19) === "s2", "the unified-hover seed passes over a hidden column too");
}

// A source-only cell beside an interactive one, in raster mode: hover and a
// click snap to the interactive mark even with the source-only mark nearer; a
// click near the source-only mark alone still reports its rows.
{
  let src = null;
  const { el, svg, inst } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="50" viewBox="0 0 400 50"><g data-vellum-panel="panel-1-1"></g></svg>',
    elements: {
      key: ["cell-1:a", "cell-1:c", "cell-2:b"],
      mark: ["point", "point", "point"],
      x0: [99, 299, 107], y0: [24, 24, 24], x1: [101, 301, 109], y1: [26, 26, 26]
    },
    marks: { href: "data:image/png;base64,", width: 400, height: 50 },
    provenance: { on: "click", srcOnly: [0, 2], byId: { "layer-1-point-g1": [10, 30] }, fields: ["v"], elemAt: { "layer-1-point-g1": 0 } },
    options: { raster: true, hover: true, select: true, nearest: true, selectMode: "multiple" }
  }, 400, 50, "wid_snap_srconly");
  ok(inst._test.rasterMode(), "the source-only fixture renders in raster mode");
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 50, right: 400, bottom: 50 });
  el.addEventListener("vellum:source", (e) => (src = e));
  ok(inst._test.nearestKeyAt(102, 25, 8) === "cell-2:b", "the snap passes over a nearer source-only mark");
  const click = (x) => {
    const ev = new window.MouseEvent("click", { bubbles: true, clientX: x, clientY: 25 });
    Object.defineProperty(ev, "target", { value: svg, enumerable: true });
    svg.dispatchEvent(ev);
  };
  click(102);
  ok(JSON.stringify(inst._test.selectedKeys()) === '["cell-2:b"]', "a raster click beside a source-only mark selects the interactive one");
  src = null;
  click(300);
  ok(src && src.detail.key === "cell-1:c" && JSON.stringify(src.detail.rows) === "[30]",
    "a raster click near a source-only mark alone still returns its rows");
  ok(JSON.stringify(inst._test.selectedKeys()) === "[]", "…and selects nothing");
}

finish();
