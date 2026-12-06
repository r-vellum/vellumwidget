"use strict";
const { ok, untype, window, document, HTMLWidgets, widgetDef, T, firePointer, svg2paths, finish } = require("./harness");

// ============ declarative interactivity: interval selections (select_interval) ============
// A brush fills a named interval selection whose membership is by DATA VALUE: the
// brushed device-px range is inverted through the panel's scale and each element's
// own data values (`ix`/`iy`, `ixd`/`iyd`) are tested. condition()/filter_by()
// react exactly as for a point selection; clearing the brush empties it.
{
  const TI = window.__vellumwidgetTest;
  // Panel: device px 100..500 (x) maps data 0..100; py 10..410 maps data 50..0.
  const panelI = {
    name: "panel-1-1", px0: 100, py0: 10, px1: 500, py1: 410,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100, aes: "x" },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50, aes: "y" }
  };
  // --- pure helpers ---
  ok(JSON.stringify(TI.selEncodings({ name: "b", kind: "interval", on: "x", encodings: "y" })) === '["y"]',
    "interval: selEncodings reads an auto-unboxed scalar `encodings`");
  ok(JSON.stringify(TI.selEncodings({ name: "b", kind: "interval", on: "xy" })) === '["x","y"]',
    "interval: selEncodings falls back to a legacy `on`");
  const rX = TI.intervalRangeOf(panelI, { x0: 140, y0: 200, x1: 300, y1: 220 }, ["x"]);
  ok(rX && Math.abs(rX.x.lo - 10) < 1e-9 && Math.abs(rX.x.hi - 50) < 1e-9 && !rX.y,
    "interval: an x brush resolves to the data range [10, 50] through the scale");
  const rY = TI.intervalRangeOf(panelI, { x0: 0, y0: 10, x1: 1, y1: 210 }, ["y"]);
  ok(rY && Math.abs(rY.y.lo - 25) < 1e-9 && Math.abs(rY.y.hi - 50) < 1e-9,
    "interval: a y brush inverts the top-down device axis (py 10..210 -> data 25..50)");
  ok(TI.inInterval({ key: "a", ix: 20 }, rX) && !TI.inInterval({ key: "b", ix: 60 }, rX),
    "interval: membership tests the element's data value");
  ok(!TI.inInterval({ key: "c" }, rX), "interval: an element with no data value is not a member");
  ok(TI.inInterval({ key: "s", ix: 0, ixh: 12 }, rX) && !TI.inInterval({ key: "t", ix: 60, ixh: 90 }, rX),
    "interval: a series spanning [ix, ixh] is a member when its span overlaps the range");
  // log10 axis: native 0..2 is data 1..100; px 300 (native 1) -> data 10.
  const panelLog = Object.assign({}, panelI, {
    x: { type: "continuous", transform: "log10", data_lo: 1, data_hi: 100, native_lo: 0, native_hi: 2, aes: "x" }
  });
  const rL = TI.intervalRangeOf(panelLog, { x0: 100, y0: 0, x1: 300, y1: 1 }, ["x"]);
  ok(rL && Math.abs(rL.x.lo - 1) < 1e-9 && Math.abs(rL.x.hi - 10) < 1e-9,
    "interval: a log10 axis is inverted to data units (1..10)");
  ok(TI.inInterval({ key: "a", ix: 5 }, rL) && !TI.inInterval({ key: "b", ix: 50 }, rL),
    "interval: log10 membership compares data values");
  // date axis: native/data are day numbers.
  const panelDate = Object.assign({}, panelI, {
    x: { type: "date", transform: "identity", data_lo: 18262, data_hi: 18362, native_lo: 18262, native_hi: 18362, time_unit: "day", aes: "x" }
  });
  const rD = TI.intervalRangeOf(panelDate, { x0: 100, y0: 0, x1: 140, y1: 1 }, ["x"]);
  ok(rD && Math.abs(rD.x.lo - 18262) < 1e-9 && Math.abs(rD.x.hi - 18272) < 1e-9,
    "interval: a date axis resolves to day numbers");
  ok(TI.inInterval({ key: "a", ix: 18265 }, rD) && !TI.inInterval({ key: "b", ix: 18300 }, rD),
    "interval: date membership compares the epoch value");
  // discrete axis: 4 levels at native 1..4 over domain 0.5..4.5 (100 px per band).
  const panelCat = Object.assign({}, panelI, {
    x: { type: "discrete", transform: "identity", data_lo: 1, data_hi: 4, native_lo: 0.5, native_hi: 4.5, aes: "x", levels: ["a", "b", "c", "d"] }
  });
  // px 180..360 -> native 1.3..3.1: covers the centres of b (2) and c (3) only.
  const rC = TI.intervalRangeOf(panelCat, { x0: 180, y0: 0, x1: 360, y1: 1 }, ["x"]);
  ok(rC && JSON.stringify(rC.x.levels) === '["b","c"]',
    "interval: a discrete brush selects the levels whose band centre it covers");
  ok(TI.inInterval({ key: "b", ixd: "b" }, rC) && !TI.inInterval({ key: "a", ixd: "a" }, rC),
    "interval: discrete membership matches the category label");
  ok(TI.intervalRangeOf(Object.assign({}, panelCat, { x: Object.assign({}, panelCat.x, { levels: undefined }) }),
    { x0: 180, y0: 0, x1: 360, y1: 1 }, ["x"]) === null,
    "interval: a discrete axis without levels declines (caller falls back to pixels)");
  // coord_flip: the vertical axis shows aesthetic x.
  const panelFlip = Object.assign({}, panelI, {
    x: Object.assign({}, panelI.y, { aes: "y" }), y: Object.assign({}, panelI.x, { aes: "x" })
  });
  const hitF = TI.axisForEncoding(panelFlip, "x");
  ok(hitF && hitF.horizontal === false, "interval: under coord_flip encoding x maps to the vertical axis");
  const rxy = TI.intervalRangeOf(panelI, { x0: 140, y0: 210, x1: 300, y1: 410 }, ["x", "y"]);
  ok(TI.intervalKeys([{ key: "in", ix: 20, iy: 10 }, { key: "outy", ix: 20, iy: 40 }, { key: "outx", ix: 80, iy: 10 }], rxy).join() === "in",
    "interval: an xy brush requires both channels inside");

  // --- runtime: condition + filter react; clearing empties ---
  const elI = document.createElement("div");
  document.body.appendChild(elI);
  const svgI =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 420"><g data-vellum-panel="panel-1-1">' +
    '<path data-key="1" fill="#ff0000" d="M118 300h4v4h-4z"/>' +
    '<path data-key="2" fill="#ff0000" d="M218 200h4v4h-4z"/>' +
    '<path data-key="3" fill="#ff0000" d="M418 100h4v4h-4z"/>' +
    "</g></svg>";
  const iI = widgetDef.factory(elI, 600, 420);
  iI.renderValue({
    svg: svgI,
    // Data values deliberately disagree with pixel positions for key 3: it is drawn
    // at x=420 px (data 80) but its data value is 30, so only data-value membership
    // selects it.
    elements: [
      { key: "1", x0: 118, y0: 300, x1: 122, y1: 304, ix: 5, cond: ["br:color"] },
      { key: "2", x0: 218, y0: 200, x1: 222, y1: 204, ix: 30, cond: ["br:color"] },
      { key: "3", x0: 418, y0: 100, x1: 422, y1: 104, ix: 30, cond: ["br:color"] }
    ],
    panels: panelI,
    interactions: {
      selections: [{ name: "br", type: "interval", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x" }],
      conditions: [{ selection: "br", aes: "color", if_false: "#cccccc", empty: true }]
    },
    options: { hover: true, select: true, brush: true, selectMode: "multiple" }
  });
  const q = (k) => elI.querySelector('[data-key="' + k + '"]');
  const grey = (n) => n.style.fill === "rgb(204, 204, 204)" || n.style.fill === "#cccccc";
  ok(!q("1").style.fill && !q("2").style.fill, "interval: an empty selection leaves every element at its true colour");
  // brush px 180..260 (data 20..40), only a thin y strip: an x-only brush ignores y.
  const res = iI._test.brushInterval({ x0: 180, y0: 395, x1: 260, y1: 400 });
  ok(res && JSON.stringify(res.keys.slice().sort()) === '["2","3"]',
    "interval: members are the elements whose x data value is in [20, 40] (by value, not pixel)");
  ok(grey(q("1")) && !q("2").style.fill && !q("3").style.fill,
    "interval: condition() dims the non-member and keeps members");
  const band = iI._test.intervalBand();
  ok(band && band.x === 180 && band.w === 80 && band.y === 10 && band.h === 400,
    "interval: an x-only brush draws a persistent band spanning the panel height");
  ok(res.fields.selection === "br" && JSON.stringify(res.fields.interval.x) === "[20,40]",
    "interval: the brush reports the selection name and its data range");
  iI._test.clearSelection();
  ok(!q("1").style.fill && iI._test.intervalBand() === null && Object.keys(iI._test.intervals()).length === 0,
    "interval: clearing the brush empties the selection, restores colours, removes the band");
}
// VW-83: an interval brush over two facets resolves each panel's part through
// that panel's own scale; one inside a single panel keeps the top-level range.
{
  const ax = (lo, hi) => ({ type: "continuous", transform: "identity", data_lo: lo, data_hi: hi, native_lo: lo, native_hi: hi });
  const elF = document.createElement("div");
  document.body.appendChild(elF);
  const iF = widgetDef.factory(elF, 600, 300);
  iF.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300">' +
      '<path data-key="l1" d="M50 100h4v4z"/><path data-key="l9" d="M250 100h4v4z"/>' +
      '<path data-key="r120" d="M370 100h4v4z"/><path data-key="r190" d="M550 100h4v4z"/></svg>',
    // facet 1 shows x 0..10, facet 2 x 100..200 (free scales)
    elements: [
      { key: "l1", x0: 50, y0: 100, x1: 54, y1: 104, ix: 1 },
      { key: "l9", x0: 250, y0: 100, x1: 254, y1: 104, ix: 9 },
      { key: "r120", x0: 370, y0: 100, x1: 374, y1: 104, ix: 120 },
      { key: "r190", x0: 550, y0: 100, x1: 554, y1: 104, ix: 190 }
    ],
    panels: [
      { name: "panel-1-1", px0: 20, py0: 10, px1: 280, py1: 290, x: ax(0, 10), y: ax(0, 10) },
      { name: "panel-1-2", px0: 320, py0: 10, px1: 580, py1: 290, x: ax(100, 200), y: ax(0, 10) }
    ],
    interactions: {
      selections: [{ name: "br", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x" }],
      conditions: [], filters: []
    },
    options: { hover: true, select: true, brush: true, selectMode: "multiple" }
  });
  // px 150..450: facet 1 data 5..10, facet 2 data 100..150
  const r2 = iF._test.brushInterval({ x0: 150, y0: 50, x1: 450, y1: 150 });
  ok(r2 && JSON.stringify(r2.keys.slice().sort()) === '["l9","r120"]',
    "VW-83 interval: members come from each facet's own range (not facet 1's scale stretched to 450 px)");
  ok(r2.fields.interval === undefined && r2.fields.intervals.length === 2 &&
    r2.fields.intervals[0].panel === "panel-1-1" && JSON.stringify(r2.fields.intervals[0].x) === "[5,10]" &&
    r2.fields.intervals[1].panel === "panel-1-2" && JSON.stringify(r2.fields.intervals[1].x) === "[100,150]",
    "VW-83 interval: a brush across facets reports one range per panel and no top-level interval");
  const bandF = iF._test.intervalBands();
  ok(bandF.length === 2 && bandF[0].x === 150 && bandF[0].w === 130 && bandF[0].h === 280 &&
    bandF[1].x === 320 && bandF[1].w === 130 && bandF[1].h === 280,
    "VW-83 interval: the band is drawn in each facet, locked to it (" + JSON.stringify(bandF) + ")");
  const r1 = iF._test.brushInterval({ x0: 450, y0: 50, x1: 600, y1: 150 }); // facet 2 + margin
  ok(r1 && JSON.stringify(r1.keys) === '["r190"]' && JSON.stringify(r1.fields.interval.x) === "[150,200]" &&
    r1.fields.intervals.length === 1 && iF._test.intervals().br.range.panel === "panel-1-2",
    "VW-83 interval: a brush touching one facet keeps the top-level range, clipped to it");
  const r0 = iF._test.brushInterval({ x0: 285, y0: 50, x1: 315, y1: 150 }); // the gap
  ok(r0 && r0.keys.length === 0 && r0.fields.interval === undefined && r0.fields.intervals === undefined,
    "VW-83 interval: a brush in the gap selects nothing and carries no range");
  // VW-86: a brush wholly in the gap clears: no active (empty) selection, no
  // band, and `_brush` turns NULL
  const calls86 = [];
  elF.id = "vw86";
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls86.push({ id: iid, v: v }) };
  HTMLWidgets.shinyMode = true;
  iF._test.brushInterval({ x0: 50, y0: 50, x1: 100, y1: 150 });
  calls86.length = 0;
  const r0b = iF._test.brushInterval({ x0: 285, y0: 50, x1: 315, y1: 150 });
  ok(r0b && r0b.cleared === true && Object.keys(iF._test.intervals()).length === 0 &&
    iF._test.intervalBands().length === 0 && iF._test.selectedKeys().length === 0,
    "VW-86: a brush in the gap clears the selection and draws no band (" + JSON.stringify(iF._test.intervals()) + ")");
  const nb = calls86.filter((c) => c.id === "vw86_brush");
  ok(nb.length === 1 && nb[0].v === null, "VW-86: a gap brush sets _brush to NULL (" + JSON.stringify(nb) + ")");
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}
// VW-86: a mark drawn outside every panel (a polar cell beside cartesian ones)
// is still brushed by pixels in the space between the panels.
{
  const ax = (lo, hi) => ({ type: "continuous", transform: "identity", data_lo: lo, data_hi: hi, native_lo: lo, native_hi: hi });
  const elG = document.createElement("div");
  document.body.appendChild(elG);
  const iG = widgetDef.factory(elG, 600, 300);
  iG.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300">' +
      '<path data-key="a" d="M50 100h4v4z"/><path data-key="free" d="M298 100h4v4z"/></svg>',
    elements: [
      { key: "a", x0: 50, y0: 100, x1: 54, y1: 104, ix: 1 },
      { key: "free", x0: 298, y0: 100, x1: 302, y1: 104 }
    ],
    panels: [
      { name: "panel-1-1", px0: 20, py0: 10, px1: 280, py1: 290, x: ax(0, 10), y: ax(0, 10) },
      { name: "panel-1-2", px0: 320, py0: 10, px1: 580, py1: 290, x: ax(0, 10), y: ax(0, 10) }
    ],
    interactions: {
      selections: [{ name: "br", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x" }],
      conditions: [], filters: []
    },
    options: { hover: true, select: true, brush: true, selectMode: "multiple" }
  });
  const rg = iG._test.brushInterval({ x0: 285, y0: 50, x1: 315, y1: 150 });
  ok(rg && !rg.cleared && JSON.stringify(rg.keys) === '["free"]',
    "VW-86: a mark outside every panel is still brushed in the gap (" + JSON.stringify(rg && rg.keys) + ")");
}
// VW-83 / VW-82: a brush owned by an inset never reaches the base hidden under
// it; a selection the inset doesn't register is left alone.
{
  const ax = (lo, hi) => ({ type: "continuous", transform: "identity", data_lo: lo, data_hi: hi, native_lo: lo, native_hi: hi });
  const mountInset = (cells) => {
    const e = document.createElement("div");
    document.body.appendChild(e);
    const inst = widgetDef.factory(e, 600, 300);
    inst.renderValue({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300">' +
        '<path data-key="cell-1:b1" d="M50 250h4v4z"/><path data-key="cell-1:bhid" d="M420 100h4v4z"/>' +
        '<path data-key="cell-1:inset-1:i1" d="M440 80h4v4z"/></svg>',
      elements: [
        { key: "cell-1:b1", x0: 50, y0: 250, x1: 54, y1: 254, ix: 1, iy: 1 },
        // a base mark drawn under the inset box (base data ~16, 7)
        { key: "cell-1:bhid", x0: 420, y0: 100, x1: 424, y1: 104, ix: 16, iy: 7 },
        { key: "cell-1:inset-1:i1", x0: 440, y0: 80, x1: 444, y1: 84, ix: 600, iy: 600 }
      ],
      panels: [
        { name: "cell-1-panel-1-1", cell: "cell-1", px0: 0, py0: 0, px1: 600, py1: 300, x: ax(0, 20), y: ax(0, 10) },
        { name: "cell-1-inset-1-panel-1-1", cell: "cell-1:inset-1", px0: 400, py0: 20, px1: 560, py1: 140, x: ax(500, 700), y: ax(500, 700) }
      ],
      interactions: {
        selections: [{ name: "s", kind: "interval", on: "xy", region: "rect", empty: true, encodings: ["x", "y"], cells: cells }],
        conditions: [], filters: []
      },
      options: { hover: true, select: true, brush: true, selectMode: "multiple" }
    });
    return inst;
  };
  const inBox = { x0: 405, y0: 25, x1: 555, y1: 135 };
  const iA = mountInset(["cell-1"]); // (a) the selection lives on the base only
  ok(iA._test.brushInterval(inBox) === null && !iA._test.intervals().s,
    "VW-83/VW-82: a brush inside the inset leaves a base-only selection alone");
  const fA = iA._test.brushDataFields(inBox);
  ok(fA.panel === "cell-1-inset-1-panel-1-1" && fA.panels.length === 1,
    "VW-83/VW-82: the inset owns the brush; the occluded base is not listed");
  ok(JSON.stringify(iA._test.plainBrushKeys(inBox)) === '["cell-1:inset-1:i1"]',
    "VW-83/VW-82: a plain brush inside the inset skips the base mark hidden under it");
  const iB = mountInset(["cell-1", "cell-1:inset-1"]); // (b) shared by base and inset
  const rB = iB._test.brushInterval(inBox);
  ok(rB && JSON.stringify(rB.keys) === '["cell-1:inset-1:i1"]' && rB.fields.interval && rB.fields.intervals.length === 1 &&
    rB.fields.intervals[0].panel === "cell-1-inset-1-panel-1-1",
    "VW-83/VW-82: a shared selection takes the inset's range only; the base mark under the inset is not a member");
}
// VW-83: shared brush -> each panel's range picks only its own marks; owned
// brush -> by value across panels. `interval` follows the top-level `panel`.
// bind_scale's source is the largest part, the first drawn on a tie.
{
  const ax = (lo, hi) => ({ type: "continuous", transform: "identity", data_lo: lo, data_hi: hi, native_lo: lo, native_hi: hi });
  const elS = document.createElement("div");
  document.body.appendChild(elS);
  const iS = widgetDef.factory(elS, 600, 300);
  // shared scales 0..10 in both facets
  iS.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300">' +
      '<path data-key="a2" d="M70 100h4v4z"/><path data-key="a8" d="M226 100h4v4z"/>' +
      '<path data-key="b2" d="M370 100h4v4z"/><path data-key="b8" d="M526 100h4v4z"/></svg>',
    elements: [
      { key: "a2", x0: 70, y0: 100, x1: 74, y1: 104, ix: 2 },
      { key: "a8", x0: 226, y0: 100, x1: 230, y1: 104, ix: 8 },
      { key: "b2", x0: 370, y0: 100, x1: 374, y1: 104, ix: 2 },
      { key: "b8", x0: 526, y0: 100, x1: 530, y1: 104, ix: 8 }
    ],
    panels: [
      { name: "panel-1-1", px0: 20, py0: 10, px1: 280, py1: 290, x: ax(0, 10), y: ax(0, 10) },
      { name: "panel-1-2", px0: 320, py0: 10, px1: 580, py1: 290, x: ax(0, 10), y: ax(0, 10) }
    ],
    interactions: {
      selections: [{ name: "br", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x" }],
      conditions: [], filters: []
    },
    options: { hover: true, select: true, brush: true, selectMode: "multiple" }
  });
  // facet 1 px 202..280 -> 7..10; facet 2 px 320..398 -> 0..3: equal parts
  const rS = iS._test.brushInterval({ x0: 202, y0: 50, x1: 398, y1: 150 });
  ok(rS && JSON.stringify(rS.keys.slice().sort()) === '["a8","b2"]',
    "VW-83: a shared brush applies each facet's range to that facet's marks only (not a2 / b8 by value)");
  ok(rS.fields.interval === undefined && iS._test.brushDataFields({ x0: 202, y0: 50, x1: 398, y1: 150 }).panel === undefined,
    "VW-83: with no owner neither `interval` nor `panel` is given");
  ok(iS._test.intervals().br.range.panel === "panel-1-1",
    "VW-83: bind source on a tie is the first drawn panel");
  iS._test.brushInterval({ x0: 250, y0: 50, x1: 450, y1: 150 }); // 30 px in facet 1, 130 in facet 2
  ok(iS._test.intervals().br.range.panel === "panel-1-2",
    "VW-83: bind source is the panel holding most of the brush");
  // owned brush: facet 2 px 320..398 -> 0..3, by value across both facets
  const rO = iS._test.brushInterval({ x0: 320, y0: 50, x1: 398, y1: 150 });
  ok(rO && JSON.stringify(rO.keys.slice().sort()) === '["a2","b2"]' && JSON.stringify(rO.fields.interval.x) === "[0,3]",
    "VW-83: an owned brush selects by value across facets, and `interval` is the owner's range");
  ok(iS._test.brushDataFields({ x0: 320, y0: 50, x1: 398, y1: 150 }).panel === "panel-1-2",
    "VW-83: `panel` names the same owner as `interval`");
}
// filter_by + a discrete axis + Shiny read-back through real pointer events.
{
  const calls = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v, o: o }) };
  HTMLWidgets.shinyMode = true;
  const elJ = document.createElement("div");
  elJ.id = "ivplot";
  document.body.appendChild(elJ);
  const svgJ =
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420" viewBox="0 0 600 420"><g data-vellum-panel="panel-1-1">' +
    '<path data-key="a" d="M140 300h20v100h-20z"/>' +
    '<path data-key="b" d="M240 200h20v200h-20z"/>' +
    '<path data-key="c" d="M340 100h20v300h-20z"/>' +
    '<path data-key="d" d="M440 250h20v150h-20z"/>' +
    "</g></svg>";
  const iJ = widgetDef.factory(elJ, 600, 420);
  iJ.renderValue({
    svg: svgJ,
    elements: [
      { key: "a", x0: 140, y0: 300, x1: 160, y1: 400, ixd: "a", filt: ["cat"] },
      { key: "b", x0: 240, y0: 200, x1: 260, y1: 400, ixd: "b", filt: ["cat"] },
      { key: "c", x0: 340, y0: 100, x1: 360, y1: 400, ixd: "c", filt: ["cat"] },
      { key: "d", x0: 440, y0: 250, x1: 460, y1: 400, ixd: "d", filt: ["cat"] }
    ],
    panels: {
      name: "panel-1-1", px0: 100, py0: 10, px1: 500, py1: 410,
      x: { type: "discrete", transform: "identity", data_lo: 1, data_hi: 4, native_lo: 0.5, native_hi: 4.5, aes: "x", levels: ["a", "b", "c", "d"] },
      y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50, aes: "y" }
    },
    interactions: {
      selections: [{ name: "cat", kind: "interval", on: "x", region: "rect", empty: true, encodings: ["x"] }],
      filters: [{ selection: "cat" }]
    },
    options: { hover: true, select: true, brush: true, selectMode: "multiple" }
  });
  const q = (k) => elJ.querySelector('[data-key="' + k + '"]');
  const last = (name) => calls.filter((c) => c.id === "ivplot_" + name).pop();
  const res = iJ._test.brushInterval({ x0: 180, y0: 50, x1: 360, y1: 60 });
  ok(JSON.stringify(res.keys.slice().sort()) === '["b","c"]',
    "interval (discrete): the brush selects the categories whose centre it covers");
  ok(q("a").classList.contains("vellumwidget-filtered") && q("d").classList.contains("vellumwidget-filtered") &&
     !q("b").classList.contains("vellumwidget-filtered") && !q("c").classList.contains("vellumwidget-filtered"),
    "interval: filter_by() hides the elements outside the brushed categories");
  ok(last("selected") && JSON.stringify(last("selected").v.slice().sort()) === '["b","c"]',
    "interval: members are reported through _selected, like a point selection");
  // Widening the brush brings filtered-out members back (they stay eligible).
  const res2 = iJ._test.brushInterval({ x0: 100, y0: 50, x1: 500, y1: 60 });
  ok(res2.keys.length === 4 && !q("a").classList.contains("vellumwidget-filtered"),
    "interval: a wider brush re-includes elements its own filter had hidden");
  ok(JSON.stringify(res2.fields.interval.x) === '["a","b","c","d"]',
    "interval: a discrete brush reports the covered levels");
  // Escape clears: filter lifted, `_brush` reset to NULL.
  calls.length = 0;
  elJ.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  ok(!q("a").classList.contains("vellumwidget-filtered") && !q("d").classList.contains("vellumwidget-filtered"),
    "interval: Escape clears the selection and lifts the filter");
  ok(last("brush") && last("brush").v === null, "interval: clearing pushes _brush = NULL to Shiny");
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}
// A real pointer brush (drag) feeds the interval selection end to end.
{
  const calls = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v, o: o }) };
  HTMLWidgets.shinyMode = true;
  const elK = document.createElement("div");
  elK.id = "ivdrag";
  document.body.appendChild(elK);
  const iK = widgetDef.factory(elK, 100, 100);
  iK.renderValue({
    svg: svg2paths,
    elements: [{ key: "x", x0: 1, y0: 1, x1: 10, y1: 10, ix: 1 }, { key: "y", x0: 40, y0: 1, x1: 49, y1: 10, ix: 9 }],
    panels: {
      name: "panel-1-1", px0: 0, py0: 0, px1: 60, py1: 30,
      x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 12, native_lo: 0, native_hi: 12, aes: "x" }
    },
    interactions: { selections: [{ name: "br", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x" }] },
    options: { tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true, nearest: true, selectMode: "multiple" }
  });
  const svgK = elK.querySelector("svg");
  const last = (name) => calls.filter((c) => c.id === "ivdrag_" + name).pop();
  firePointer(svgK, "pointerdown", 1, 5, 5);
  firePointer(svgK, "pointermove", 1, 55, 25, true);
  firePointer(svgK, "pointerup", 1, 55, 25, true);
  const b = last("brush");
  ok(b && b.v && b.v.selection === "br" && b.v.interval && Array.isArray(b.v.interval.x),
    "interval: a pointer brush reports {selection, interval} in _brush");
  ok(Object.keys(iK._test.intervals()).length === 1, "interval: a pointer brush fills the named selection");
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

// Interval selection under multi-panel axis zoom (facets): a brush in panel 2 is
// resolved through panel 2's scale, selects by value in every facet, and its band
// follows panel 2's own zoom transform.
{
  const lin = { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100, aes: "x" };
  const linY = { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100, aes: "y" };
  const svgF =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100">' +
    '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)"><g data-vellum-pan="panel-1-1">' +
    '<g role="grid"><path d="M0 0 L0 80" stroke="#ffffff" stroke-width="1"/></g>' +
    '<path data-key="a" d="M99 49h2v2z"/><path data-key="c" d="M30 49h2v2z"/></g></g>' +
    '<g data-vellum-panel="panel-1-2" clip-path="url(#c1)"><g data-vellum-pan="panel-1-2">' +
    '<path data-key="b" d="M299 49h2v2z"/></g></g>' +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-x-5"><text x="20" y="4" transform="matrix(1 0 0 1 220 90)" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g></svg>';
  const e = document.createElement("div");
  document.body.appendChild(e);
  const inst = widgetDef.factory(e, 400, 100);
  inst.renderValue({
    svg: svgF,
    elements: { key: ["a", "c", "b"], mark: ["point", "point", "point"], x0: [99, 30, 299], y0: [49, 49, 49],
      x1: [101, 32, 301], y1: [51, 51, 51], ix: [60, 5, 60], cond: ["br:color", "br:color", "br:color"] },
    panels: [
      { name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90, x: lin, y: linY },
      { name: "panel-1-2", px0: 220, py0: 10, px1: 380, py1: 90, x: lin, y: linY }
    ],
    interactions: {
      selections: [{ name: "br", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x" }],
      conditions: [{ selection: "br", aes: "color", empty: true }]
    },
    options: { axisZoom: true, hover: true, select: true, brush: true, zoom: true, selectMode: "multiple" }
  });
  e.querySelector("svg").getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 100, right: 400, bottom: 100 });
  ok(inst._test.axisZoomActive() === true, "interval+axis_zoom facets: fixture is axis-zoomable");
  // panel 2 px 300..340 -> data 50..75
  const res = inst._test.brushInterval({ x0: 300, y0: 40, x1: 340, y1: 60 });
  ok(res && res.fields.interval.x[0] === 50 && res.fields.interval.x[1] === 75,
    "interval+axis_zoom facets: the brush resolves through the brushed panel's scale");
  ok(JSON.stringify(res.keys.slice().sort()) === '["a","b"]',
    "interval+axis_zoom facets: members by value in every facet (a in panel 1, b in panel 2)");
  ok(e.querySelector('[data-key="c"]').classList.contains("vellumwidget-cond-dim"),
    "interval+axis_zoom facets: the non-member is dimmed");
  inst._test.setView({ x: 50, y: 25, w: 200, h: 50 }); // panel 2's T = matrix(2 0 0 2 -300 -50)
  const band = inst._test.intervalBand();
  ok(band && band.x === 300 && band.w === 80 && band.y === 10 && band.h === 80,
    "interval+axis_zoom facets: the band follows panel 2's zoom and is clipped to its frame");
}

finish();
