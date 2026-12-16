// Scale binds: bind_scale() overview + detail and select_interval(bind =
// "scales") (srcts/features/bindScales.ts, srcts/binds.ts).
"use strict";
const { ok, untype, window, document, T, mount, firePointer, finish } = require("./harness");

// ============ scale binds: bind_scale() overview + detail, bind = "scales" ============
{
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const lin = (hi) => ({ type: "continuous", transform: "identity", data_lo: 0, data_hi: hi, native_lo: 0, native_hi: hi, aes: "x" });
  const linY = { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50, aes: "y" };

  // pure: boundPan / channelToNative
  const P = { name: "p", px0: 220, py0: 10, px1: 380, py1: 90, x: lin(100), y: linY };
  const id = { sx: 1, sy: 1, tx: 0, ty: 0 };
  const full = T.boundPan(P, id, { h: [0, 100] });
  ok(near(full.sx, 1) && near(full.tx, 0), "boundPan: the full domain is the identity");
  const bp = T.boundPan(P, id, { h: [25, 50] });
  ok(near(bp.sx, 4) && near(bp.tx, -820) && bp.sy === 1 && bp.ty === 0,
    "boundPan: a bound x domain fills the panel; the unbound y keeps the shared transform");
  ok(near(bp.sx * (220 + 25 * 1.6) + bp.tx, 220) && near(bp.sx * (220 + 50 * 1.6) + bp.tx, 380),
    "boundPan: the bound range lands on the panel's edges");
  const bv = T.boundPan(P, id, { v: [10, 20] }); // y 10..20 of 0..50 across py 10..90
  ok(near(bv.sy * (10 + (50 - 20) * 1.6) + bv.ty, 10) && near(bv.sy * (10 + (50 - 10) * 1.6) + bv.ty, 90),
    "boundPan: a bound y domain maps hi to the top, lo to the bottom");
  const rev = Object.assign({}, P, { x: { type: "continuous", transform: "reverse", native_lo: 100, native_hi: 0 } });
  const br = T.boundPan(rev, id, { h: [25, 50] });
  ok(near(br.sx * (220 + (100 - 50) * 1.6) + br.tx, 220) && near(br.sx * (220 + (100 - 25) * 1.6) + br.tx, 380),
    "boundPan: a reversed axis stays reversed (50 on the left, 25 on the right)");
  const dSrc = { type: "date", transform: "identity", time_unit: "day" };
  const dDst = { type: "datetime", transform: "identity", time_unit: "second" };
  const cn = T.channelToNative({ lo: 1, hi: 2 }, dSrc, dDst);
  ok(cn && cn[0] === 86400 && cn[1] === 172800, "channelToNative: a Date brush drives a POSIXct axis in seconds");
  const lg = T.channelToNative({ lo: 10, hi: 1000 }, lin(1), { type: "log10", transform: "log10" });
  ok(lg && near(lg[0], 1) && near(lg[1], 3), "channelToNative: a log10 target maps through its transform");
  const dc = T.channelToNative({ lo: 1.5, hi: 3.5, levels: ["b", "c"] }, null, { type: "discrete", transform: "identity", levels: ["a", "b", "c"] });
  ok(dc && dc[0] === 1.5 && dc[1] === 3.5, "channelToNative: a discrete target spans the brushed levels' bands");
  ok(T.channelToNative({ lo: 1, hi: 1 }, lin(1), lin(1)) === null, "channelToNative: an empty range binds nothing");

  // integration: two composition cells side by side, overview (cell-1) + detail (cell-2)
  const svgOD =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100">' +
    '<g data-vellum-panel="cell-1-panel-1-1" clip-path="url(#c0)"><g data-vellum-pan="cell-1-panel-1-1">' +
    '<path data-key="o1" d="M59 49h2v2z"/><path data-key="o2" d="M139 49h2v2z"/></g></g>' +
    '<g data-vellum-panel="cell-2-panel-1-1" clip-path="url(#c1)"><g data-vellum-pan="cell-2-panel-1-1">' +
    '<path data-key="d1" d="M259 49h2v2z"/><path data-key="d2" d="M339 49h2v2z"/></g></g>' +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-x-5"><text x="20" y="4" transform="matrix(1 0 0 1 220 90)" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-y-2"><text x="-4" y="0" transform="matrix(1 0 0 1 220 90)" font-size="12">0</text></g></svg>';
  const elsOD = { key: ["o1", "o2", "d1", "d2"], mark: ["point", "point", "point", "point"],
    x0: [59, 139, 259, 339], y0: [49, 49, 49, 49], x1: [61, 141, 261, 341], y1: [51, 51, 51, 51], ix: [25, 75, 25, 75] };
  const captured = {};
  const savedShiny = window.Shiny, savedMode = window.HTMLWidgets.shinyMode;
  window.HTMLWidgets.shinyMode = true;
  window.Shiny = { setInputValue: function (nm, v) { captured[untype(nm)] = v; } };
  const mountOD = (id, interactions, detailX) => {
    const { el: e, inst } = mount({
      svg: svgOD,
      elements: elsOD,
      panels: [
        { name: "cell-1-panel-1-1", cell: "cell-1", px0: 20, py0: 10, px1: 180, py1: 90, x: lin(100), y: linY },
        { name: "cell-2-panel-1-1", cell: "cell-2", px0: 220, py0: 10, px1: 380, py1: 90, x: detailX || lin(100), y: linY }
      ],
      interactions: interactions,
      options: { axisZoom: true, hover: true, select: true, brush: true, zoom: true, selectMode: "multiple" }
    }, 400, 100, id);
    e.querySelector("svg").getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 100, right: 400, bottom: 100 });
    return inst;
  };
  const tOf = (inst, name) => inst._test.panTransforms().filter((p) => p.name === name)[0].transform;
  const iOD = mountOD("bindod", {
    selections: [{ name: "br", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x", cells: "cell-1" }],
    conditions: [], filters: [],
    binds: [{ selection: "br", aes: "x", cell: "cell-2" }]
  });
  ok(iOD._test.axisZoomActive() === true, "bind_scale: the two-cell fixture is axis-zoomable");
  iOD._test.brushInterval({ x0: 60, y0: 20, x1: 100, y1: 80 }); // overview data 25..50
  ok(tOf(iOD, "cell-2-panel-1-1") === "matrix(4 0 0 1 -820 0)",
    "bind_scale: brushing the overview zooms the detail to the brushed range");
  ok(tOf(iOD, "cell-1-panel-1-1") === "matrix(1 0 0 1 0 0)", "bind_scale: the overview itself does not zoom");
  const z1 = captured["bindod_zoom"];
  const dr = z1 && z1.panels && z1.panels["cell-2-panel-1-1"];
  ok(dr && near(dr.x[0], 25) && near(dr.x[1], 50), "bind_scale: input$<id>_zoom reports the detail's bound range");
  ok(z1 && z1.panels["cell-1-panel-1-1"] && near(z1.panels["cell-1-panel-1-1"].x[1], 100),
    "bind_scale: input$<id>_zoom reports the overview's full range");
  ok(z1 && z1.bound && z1.bound["cell-2-panel-1-1"] === "br" && !z1.bound["cell-1-panel-1-1"],
    "bind_scale: input$<id>_zoom names the bound panel and its selection");
  const labs = iOD._test.retickLabels().filter((l) => l.x >= 220 && l.y > 90).map((l) => l.text);
  ok(labs.length > 0 && labs.every((t) => +t >= 25 && +t <= 50),
    "bind_scale: the detail's x axis is re-ticked for the bound range (" + labs.join(",") + ")");
  // a brush in the detail cell leaves the overview's selection alone
  iOD._test.brushInterval({ x0: 300, y0: 20, x1: 340, y1: 80 });
  ok(tOf(iOD, "cell-2-panel-1-1") === "matrix(4 0 0 1 -820 0)" && iOD._test.intervals().br.range.panel === "cell-1-panel-1-1",
    "bind_scale: brushing the detail cell does not re-drive its own bind");
  // With binds each cell zooms on its own. A zoom in the overview (the
  // active cell) leaves the detail's unbound y alone ...
  iOD._test.setView({ x: 50, y: 25, w: 200, h: 50 });
  ok(tOf(iOD, "cell-2-panel-1-1") === "matrix(4 0 0 1 -820 0)",
    "zooming the overview cell leaves the bound detail's unbound axis alone (" + tOf(iOD, "cell-2-panel-1-1") + ")");
  ok(/^matrix\(2 0 0 2 /.test(tOf(iOD, "cell-1-panel-1-1")), "the overview cell zooms itself");
  // ... and a zoom in the detail moves only its unbound y (the bound x holds),
  // leaving the overview's zoom where it was.
  iOD._test.focusCell("cell-2");
  ok(iOD._test.activeCell() === "cell-2" && iOD._test.getView().w === 400,
    "focusing the detail cell hands it its own (full) view");
  iOD._test.setView({ x: 0, y: 25, w: 400, h: 50 });
  const tz = tOf(iOD, "cell-2-panel-1-1");
  ok(/^matrix\(4 0 0 2 -820 /.test(tz), "the bound x holds while y follows the detail cell's zoom (" + tz + ")");
  ok(/^matrix\(2 0 0 2 /.test(tOf(iOD, "cell-1-panel-1-1")), "the overview keeps its own zoom");
  iOD._test.focusCell("cell-1");
  ok(iOD._test.getView().w === 200, "re-focusing the overview restores its parked view");
  ok(/^matrix\(4 0 0 2 -820 /.test(tOf(iOD, "cell-2-panel-1-1")), "the detail keeps its parked view");
  iOD._test.resetZoom();
  ok(tOf(iOD, "cell-1-panel-1-1") === "matrix(1 0 0 1 0 0)" && tOf(iOD, "cell-2-panel-1-1") === "matrix(4 0 0 1 -820 0)",
    "reset returns every cell to its full view (the bound x stays bound)");
  iOD._test.clearSelection();
  ok(tOf(iOD, "cell-2-panel-1-1") === "matrix(1 0 0 1 0 0)", "bind_scale: clearing the brush resets the detail's zoom");
  const z2 = captured["bindod_zoom"];
  ok(z2 && !z2.bound && near(z2.panels["cell-2-panel-1-1"].x[1], 100), "bind_scale: the reset is reported, with no bound panel");

  // an older payload: a bind with no cell drives every panel but the brushed one
  const iOld = mountOD("bindold", {
    selections: [{ name: "br", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x" }],
    binds: [{ selection: "br", aes: "x" }]
  });
  iOld._test.brushInterval({ x0: 60, y0: 20, x1: 100, y1: 80 });
  ok(tOf(iOld, "cell-2-panel-1-1") === "matrix(4 0 0 1 -820 0)" && tOf(iOld, "cell-1-panel-1-1") === "matrix(1 0 0 1 0 0)",
    "bind_scale: a cell-less bind zooms the other panels, never the brushed one");

  // bind = "scales": zooming the overview writes the selection; the detail follows it
  const iSc = mountOD("bindsc", {
    selections: [{ name: "z", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x", bind: "scales", cells: ["cell-1"] }],
    conditions: [{ selection: "z", aes: "color", empty: true }],
    binds: [{ selection: "z", aes: "x", cell: "cell-2" }]
  }, lin(200));
  ok(iSc._test.mode() === "pan", "bind = scales: a scales-bound view drags to pan by default");
  ok(iSc._test.brushInterval({ x0: 60, y0: 20, x1: 100, y1: 80 }) === null,
    "bind = scales: a brush does not fill a scales-bound selection");
  iSc._test.setView({ x: 50, y: 0, w: 200, h: 100 }); // 2x in x about panel 1's centre -> 25..75
  const zr = iSc._test.intervals().z;
  ok(zr && zr.range && near(zr.range.x.lo, 25) && near(zr.range.x.hi, 75) && zr.range.panel === "cell-1-panel-1-1",
    "bind = scales: the overview's visible range is the selection");
  ok(tOf(iSc, "cell-2-panel-1-1") === "matrix(4 0 0 1 -740 0)",
    "bind = scales: the detail (its own 0..200 scale) zooms to 25..75 (" + tOf(iSc, "cell-2-panel-1-1") + ")");
  const zd = captured["bindsc_zoom"].panels["cell-2-panel-1-1"];
  ok(zd && near(zd.x[0], 25) && near(zd.x[1], 75), "bind = scales: the detail reports the linked range");
  // A y zoom on the source view does not reach the detail's unbound y.
  iSc._test.setView({ x: 50, y: 25, w: 200, h: 50 });
  ok(tOf(iSc, "cell-2-panel-1-1") === "matrix(4 0 0 1 -740 0)",
    "zooming the scales-bound source moves only the detail's bound axis (" + tOf(iSc, "cell-2-panel-1-1") + ")");
  iSc._test.setView({ x: 50, y: 0, w: 200, h: 100 });
  iSc._test.clearSelection(); // an empty-space click keeps the view-driven selection
  ok(iSc._test.intervals().z, "bind = scales: clearing the selection does not drop the view-driven interval");
  iSc._test.setView({ x: 0, y: 0, w: 400, h: 100 });
  ok(!iSc._test.intervals().z && tOf(iSc, "cell-2-panel-1-1") === "matrix(1 0 0 1 0 0)",
    "bind = scales: resetting the zoom empties the selection and unbinds the detail");
  // Under multi-panel axis zoom a band across both cells is drawn once
  // per panel (each through its own transform), and a band in one cell once.
  const iX = mountOD("facetzoom", {
    selections: [{ name: "br", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x" }],
    conditions: [], filters: []
  });
  const rX = iX._test.brushInterval({ x0: 100, y0: 20, x1: 300, y1: 80 });
  const bandsX = iX._test.intervalBands();
  ok(rX && rX.fields.intervals.length === 2 && JSON.stringify(rX.fields.intervals[0].x) === "[50,100]" &&
    JSON.stringify(rX.fields.intervals[1].x) === "[0,50]",
    "an axis-zoom brush across two cells takes each cell's own range");
  ok(bandsX.length === 2 && bandsX[0].x === 100 && bandsX[0].w === 80 && bandsX[1].x === 220 && bandsX[1].w === 80,
    "the band is drawn once per cell, clipped to it (" + JSON.stringify(bandsX) + ")");
  ok(JSON.stringify(rX.keys.slice().sort()) === '["d1","o2"]',
    "a shared brush picks each cell's own marks");
  iX._test.brushInterval({ x0: 60, y0: 20, x1: 100, y1: 80 });
  ok(iX._test.intervalBands().length === 1, "a brush in one cell draws one band");
  // Zoom cell 1 2x about its left edge (its x now shows 0..50), cell 2 stays.
  // A brush from base x 100 (cell 1, data 25) to 300 (cell 2, data 50): each
  // part goes through its own panel's transform.
  iX._test.setView({ x: 20, y: 0, w: 200, h: 100 });
  // Expected: base x -> scene through T_i^-1 -> data through the cell's scale.
  const mtx = (name) => tOf(iX, name).replace(/^matrix\(|\)$/g, "").split(" ").map(Number);
  const dataAt = (name, px0, bx) => { const m = mtx(name); return ((bx - m[4]) / m[0] - px0) / 160 * 100; };
  const e1 = [dataAt("cell-1-panel-1-1", 20, 100), dataAt("cell-1-panel-1-1", 20, 180)];
  const e2 = [dataAt("cell-2-panel-1-1", 220, 220), dataAt("cell-2-panel-1-1", 220, 300)];
  ok(mtx("cell-1-panel-1-1")[0] === 2, "the fixture is zoomed 2x in x (" + tOf(iX, "cell-1-panel-1-1") + ")");
  const sceneRect = { x0: 60, y0: 20, x1: 300, y1: 80 }; // corners mapped through different panels: meaningless across them
  const rZ = iX._test.brushInterval(sceneRect, { x0: 100, y0: 20, x1: 300, y1: 80 });
  ok(rZ && near(rZ.fields.intervals[0].x[0], e1[0]) && near(rZ.fields.intervals[0].x[1], e1[1]) &&
    near(rZ.fields.intervals[1].x[0], e2[0]) && near(rZ.fields.intervals[1].x[1], e2[1]),
    "zoomed, each cell's range goes through its own transform (" + JSON.stringify(rZ && rZ.fields.intervals) + " vs " + JSON.stringify([e1, e2]) + ")");
  const fZ = iX._test.brushDataFieldsBase(sceneRect, { x0: 100, y0: 20, x1: 300, y1: 80 });
  ok(fZ.panels.length === 2 && near(fZ.panels[0].x0d, e1[0]) && near(fZ.panels[1].x1d, e2[1]),
    "_brush panels follow the zoom too");
  // pan cell 1 (a pure translation) and check again
  iX._test.setView({ x: 60, y: 0, w: 200, h: 100 });
  const e1p = [dataAt("cell-1-panel-1-1", 20, 100), dataAt("cell-1-panel-1-1", 20, 180)];
  const rP = iX._test.brushInterval(sceneRect, { x0: 100, y0: 20, x1: 300, y1: 80 });
  ok(rP && near(rP.fields.intervals[0].x[0], e1p[0]) && near(rP.fields.intervals[0].x[1], e1p[1]) && !near(e1p[0], e1[0]),
    "after a pan the ranges follow the new transform");
  // A real lasso across both (zoomed) cells: its `panels` go through each
  // cell's own transform, from the lasso's bounds in the base frame.
  iX._test.setMode("lasso");
  const svgX = document.getElementById("facetzoom").querySelector("svg");
  delete captured["facetzoom_brush"];
  firePointer(svgX, "pointerdown", 1, 100, 20);
  firePointer(svgX, "pointermove", 1, 300, 20, true);
  firePointer(svgX, "pointermove", 1, 300, 80, true);
  firePointer(svgX, "pointermove", 1, 100, 80, true);
  firePointer(svgX, "pointerup", 1, 100, 80, true);
  const lz = captured["facetzoom_brush"];
  const e2p = [dataAt("cell-2-panel-1-1", 220, 220), dataAt("cell-2-panel-1-1", 220, 300)];
  ok(lz && lz.lasso === true && lz.panels && lz.panels.length === 2 &&
    near(lz.panels[0].x0d, e1p[0]) && near(lz.panels[0].x1d, e1p[1]) &&
    near(lz.panels[1].x0d, e2p[0]) && near(lz.panels[1].x1d, e2p[1]),
    "a lasso across zoomed cells reports each cell's range through its own transform (" + JSON.stringify(lz && lz.panels) + ")");
  iX._test.setMode("brush");
  iX._test.setView({ x: 0, y: 0, w: 400, h: 100 });
  iX._test.brushInterval({ x0: 100, y0: 20, x1: 300, y1: 80 });
  iX._test.clearSelection();
  ok(iX._test.intervalBands().length === 0, "clearing removes every band rect");

  // A re-render starts the binds over: the brush is gone, so the detail must
  // not stay zoomed to it, whether the new payload has no binds or the same.
  const odIx = () => ({
    selections: [{ name: "br", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x", cells: "cell-1" }],
    conditions: [], filters: [],
    binds: [{ selection: "br", aes: "x", cell: "cell-2" }]
  });
  const odPayload = (ix) => ({
    svg: svgOD, elements: elsOD,
    panels: [
      { name: "cell-1-panel-1-1", cell: "cell-1", px0: 20, py0: 10, px1: 180, py1: 90, x: lin(100), y: linY },
      { name: "cell-2-panel-1-1", cell: "cell-2", px0: 220, py0: 10, px1: 380, py1: 90, x: lin(100), y: linY }
    ],
    interactions: ix,
    options: { axisZoom: true, hover: true, select: true, brush: true, zoom: true, selectMode: "multiple" }
  });
  for (const [label, ix] of [["no interactions", null], ["the same binds", odIx()]]) {
    const iRe = mountOD("bindre" + (ix ? "same" : "none"), odIx());
    iRe._test.brushInterval({ x0: 60, y0: 20, x1: 100, y1: 80 });
    ok(tOf(iRe, "cell-2-panel-1-1") === "matrix(4 0 0 1 -820 0)", "re-render fixture: the brush zooms the detail");
    const brushId = (ix ? "bindresame" : "bindrenone") + "_brush";
    captured[brushId] = { keys: ["o1"] }; // the brush the server last heard
    iRe.renderValue(odPayload(ix));
    ok(brushId in captured && captured[brushId] === null,
      "a re-render with " + label + " resets input$<id>_brush to NULL");
    ok(tOf(iRe, "cell-2-panel-1-1") === "matrix(1 0 0 1 0 0)",
      "a re-render with " + label + " drops the bound zoom (" + tOf(iRe, "cell-2-panel-1-1") + ")");
    const zb = captured[(ix ? "bindresame" : "bindrenone") + "_zoom"];
    ok(!zb || !zb.bound, "a re-render with " + label + " reports no bound panel");
    iRe._test.brushInterval({ x0: 60, y0: 20, x1: 100, y1: 80 });
    ok(tOf(iRe, "cell-2-panel-1-1") === (ix ? "matrix(4 0 0 1 -820 0)" : "matrix(1 0 0 1 0 0)"),
      "after a re-render with " + label + " a brush " + (ix ? "binds again" : "binds nothing"));
  }
  window.Shiny = savedShiny; window.HTMLWidgets.shinyMode = savedMode;
}

finish();
