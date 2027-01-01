// Click, brush and lasso selection, and marks a filter or legend has hidden
// (srcts/features/selection.ts).
"use strict";
const { ok, T, installCrosstalk, mount, fireOn, finish } = require("./harness");

installCrosstalk();

// ===================== lasso select (#8) =====================
// pure geometry
{
  const sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  ok(T.pointInPolygon(5, 5, sq) === true, "pointInPolygon: interior point is inside");
  ok(T.pointInPolygon(15, 5, sq) === false, "pointInPolygon: exterior point is outside");
  const b = T.polyBounds([{ x: 2, y: 3 }, { x: 8, y: 1 }, { x: 5, y: 9 }]);
  ok(b.x0 === 2 && b.y0 === 1 && b.x1 === 8 && b.y1 === 9, "polyBounds: spans the polygon vertices");
  const lassoElems = [
    { key: "a", x0: 4, y0: 4, x1: 6, y1: 6 },   // centre (5,5) inside sq
    { key: "b", x0: 20, y0: 20, x1: 22, y1: 22 } // centre outside
  ];
  ok(
    JSON.stringify(T.lassoKeys(lassoElems, sq)) === JSON.stringify(["a"]),
    "lassoKeys: selects only marks whose centre is inside the polygon"
  );
  ok(T.lassoKeys(lassoElems, [{ x: 0, y: 0 }, { x: 1, y: 1 }]).length === 0, "lassoKeys: a degenerate (<3 pt) polygon selects nothing");
}
// index-backed lassoKeysIn via the instance seam (deterministic user coords)
{
  const iL = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60">' +
      '<path data-key="a" d="M4 4h2v2z"/><path data-key="b" d="M40 40h2v2z"/></svg>',
    elements: { key: ["a", "b"], x0: [4, 40], y0: [4, 40], x1: [6, 42], y1: [6, 42] },
    options: { hover: true, select: true, selectMode: "multiple", lasso: true }
  }).inst;
  const poly = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  ok(JSON.stringify(iL._test.lassoKeysIn(poly)) === JSON.stringify(["a"]), "lassoKeysIn (index-backed): centre-in-polygon picks 'a', excludes 'b'");
  ok(JSON.stringify(iL._test.availableModes()) === JSON.stringify(["brush", "lasso", "pan"]), "availableModes: brush + lasso + pan by default");
}
// lasso disabled -> not in the mode cycle
{
  const iNL = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><path data-key="a" d="M4 4h2v2z"/></svg>',
    elements: { key: ["a"], x0: [4], y0: [4], x1: [6], y1: [6] },
    options: { hover: true, select: true, brush: true, zoom: true, toolbar: true, selectMode: "multiple", lasso: false }
  }).inst;
  ok(iNL._test.availableModes().indexOf("lasso") === -1, "lasso=false: lasso is excluded from the mode cycle");
}

// ===================== cross-filtered / legend-hidden marks are inert =====================
// A display-tier filter (crosstalk / vw_filter) or a legend-"hide" toggle sets
// display:none, but the marks stay in the spatial index. They must be skipped
// by nearest-hover, brush, lasso and click-snap — not just visually hidden: a
// brush must not re-select filtered-out points, nor a nearest-hover tooltip a
// hidden one.
{
  const svgF =
    '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
    '<path data-key="a" d="M1 1h5v5z"/><path data-key="b" d="M20 1h5v5z"/><path data-key="c" d="M40 1h5v5z"/></svg>';
  const elemsF = [
    { key: "a", tooltip: "A", x0: 1, y0: 1, x1: 6, y1: 6 },
    { key: "b", tooltip: "B", x0: 20, y0: 1, x1: 25, y1: 6 },
    { key: "c", tooltip: "C", x0: 40, y0: 1, x1: 45, y1: 6 }
  ];
  const { el: elF, inst: iF, svg: svgFEl } = mount({
    svg: svgF, elements: elemsF,
    options: { tooltip: true, hover: true, select: true, brush: true, nearest: true, selectMode: "multiple" }
  });
  const whole = { x0: 0, y0: 0, x1: 90, y1: 30 };

  // Before filtering, a brush over the whole region hits all three.
  ok(
    JSON.stringify(iF._test.dropInert(iF._test.brushKeysIn(whole)).sort()) === JSON.stringify(["a", "b", "c"]),
    "inert: with no filter, all marks are brushable"
  );

  // Cross-filter to show only "a" (as vw_filter / crosstalk would).
  iF._call("filter", ["a"]);
  ok(iF._test.inert("b") && iF._test.inert("c") && !iF._test.inert("a"), "inert: filtered-out marks are inert, shown mark is not");
  ok(
    JSON.stringify(iF._test.dropInert(iF._test.brushKeysIn(whole))) === JSON.stringify(["a"]),
    "inert: brush over everything selects only the un-filtered mark (not the hidden ones)"
  );
  ok(
    JSON.stringify(iF._test.dropInert(iF._test.lassoKeysIn([{ x: 0, y: 0 }, { x: 90, y: 0 }, { x: 90, y: 30 }, { x: 0, y: 30 }]))) === JSON.stringify(["a"]),
    "inert: lasso over everything selects only the un-filtered mark"
  );
  // A nearest-hover that resolves to a filtered mark shows nothing. Fire directly
  // on b's node (a real pointer can't hit a display:none node, but this exercises
  // the hoverAt inert guard deterministically without layout).
  fireOn(svgFEl, "pointermove", elF.querySelector('[data-key="b"]'));
  ok(!elF.querySelector(".vellumwidget-tip").classList.contains("vellumwidget-show"), "inert: hovering a filtered mark shows no tooltip");
  // The visible mark still hovers.
  fireOn(svgFEl, "pointermove", elF.querySelector('[data-key="a"]'));
  ok(elF.querySelector(".vellumwidget-tip").textContent === "A", "inert: the un-filtered mark still hovers normally");

  // Clearing the filter restores brushability.
  iF._call("clearFilter");
  ok(!iF._test.inert("b"), "inert: clearing the filter makes marks interactive again");
  ok(
    JSON.stringify(iF._test.dropInert(iF._test.brushKeysIn(whole)).sort()) === JSON.stringify(["a", "b", "c"]),
    "inert: after clearing the filter, all marks are brushable again"
  );
}
{
  // Legend "hide" is inert for brush/select too (not just hover).
  const { el: elLH, inst: iLH } = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
      '<path data-key="p1" d="M1 1h5v5z"/><path data-key="q1" d="M20 1h5v5z"/>' +
      '<path data-key="legend:color:s" d="M70 1h5v5z"/></svg>',
    elements: [
      { key: "p1", legend: ["color:s"], x0: 1, y0: 1, x1: 6, y1: 6 },
      { key: "q1", legend: ["color:t"], x0: 20, y0: 1, x1: 25, y1: 6 },
      { key: "legend:color:s", legend_for: "color:s", tooltip: "s", x0: 70, y0: 1, x1: 75, y1: 6 }
    ],
    options: { tooltip: true, hover: true, select: true, brush: true, nearest: false, selectMode: "multiple", legendClick: "hide", legendDblclickMs: 0 }
  });
  fireOn(elLH.querySelector("svg"), "click", elLH.querySelector('[data-key="legend:color:s"]')); // hide series s
  ok(iLH._test.inert("p1") && !iLH._test.inert("q1"), "inert: a legend-hidden series' marks are inert; other series is not");
  ok(
    JSON.stringify(iLH._test.dropInert(iLH._test.brushKeysIn({ x0: 0, y0: 0, x1: 30, y1: 30 }))) === JSON.stringify(["q1"]),
    "inert: brushing over a legend-hidden series does not select it"
  );
}

// ============ a brush does not select a partly covered line ============
// The overview of an overview + detail is one keyed line spanning the whole x
// range. A partial brush must not select it (the selected style would restroke
// the line in the selection colour, near-white in a dark scheme). It stays a
// member of the interval (conditions, filters, `_brush`) but is not selected;
// points are selected as usual.
{
  const L = { key: "L", mark: "line", x0: 20, y0: 20, x1: 380, y1: 80, ix: 0, ixh: 100, iy: 5, iyh: 45 };
  const P1 = { key: "p1", mark: "point", x0: 109, y0: 49, x1: 111, y1: 51, ix: 25, iy: 25 };
  ok(T.isSeriesElem(L) && !T.isSeriesElem(P1) && !T.isSeriesElem({ key: "s", mark: "segment", ix: 0, ixh: 9 }),
    "isSeriesElem: a spanning line is a series; points and segments are not");
  ok(!T.isSeriesElem({ key: "z", mark: "line", ix: 3, ixh: 3 }), "isSeriesElem: a zero-span line is not a series");
  const inside = (e) => e.x0 >= 0 && e.x1 <= 200;
  ok(JSON.stringify(T.dropPartialSeries([L, P1], ["L", "p1"], inside)) === '["p1"]',
    "dropPartialSeries drops a partly covered line, keeps the point");
  ok(JSON.stringify(T.dropPartialSeries([L, P1], ["L", "p1"], () => true)) === '["L","p1"]',
    "dropPartialSeries keeps a line the region covers in full");
  const area = Object.assign({}, L, { key: "A", mark: "polygon" });
  ok(JSON.stringify(T.dropPartialSeries([area], ["A"], inside)) === "[]", "an area (polygon series) is dropped too");

  const svgLine =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100">' +
    '<g data-vellum-panel="panel-1-1"><path data-key="L" d="M20 80 L380 20" stroke="#000" fill="none"/>' +
    '<path data-key="p1" d="M109 49h2v2z"/><path data-key="p2" d="M289 49h2v2z"/></g></svg>';
  const { el: elLine, inst: iLine } = mount({
    svg: svgLine,
    elements: [L, P1, { key: "p2", mark: "point", x0: 289, y0: 49, x1: 291, y1: 51, ix: 75, iy: 25 }],
    panels: {
      name: "panel-1-1", px0: 20, py0: 10, px1: 380, py1: 90,
      x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100, aes: "x" },
      y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50, aes: "y" }
    },
    interactions: { selections: [{ name: "br", kind: "interval", on: "x", region: "rect", empty: true, encodings: ["x"] }] },
    options: { hover: true, select: true, brush: true, selectMode: "multiple", axisZoom: false }
  }, 400, 100);
  const q = (k) => elLine.querySelector('[data-key="' + k + '"]');
  const res = iLine._test.brushInterval({ x0: 92, y0: 20, x1: 200, y1: 80 }); // data 20..50
  ok(res && res.keys.indexOf("L") >= 0 && res.keys.indexOf("p1") >= 0,
    "the partly brushed line is still a member of the interval");
  ok(!q("L").classList.contains("vellumwidget-selected"), "the partly brushed line is not restyled as selected");
  ok(q("p1").classList.contains("vellumwidget-selected") && !q("p2").classList.contains("vellumwidget-selected"),
    "points keep today's selection under the brush");
  iLine._test.brushInterval({ x0: 15, y0: 20, x1: 385, y1: 80 }); // the whole range
  ok(q("L").classList.contains("vellumwidget-selected"), "a brush covering the whole line still selects it");
}

// ============ keys this widget does not draw cost no DOM lookup ============
{
  let svgF = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">';
  const keysF = [];
  for (let i = 0; i < 50; i++) { svgF += '<path data-key="k' + i + '" d="M' + (i % 10) * 10 + " " + Math.floor(i / 10) * 10 + 'h5v5z"/>'; keysF.push("k" + i); }
  svgF += "</svg>";
  const F = mount({ svg: svgF, elements: { key: keysF }, options: { hover: true, select: true, selectMode: "multiple" } }, 100, 100);
  const proto = window.Element.prototype, origQSA = proto.querySelectorAll;
  let scans = 0;
  proto.querySelectorAll = function (sel) { if (/data-key=/.test(sel)) scans++; return origQSA.call(this, sel); };
  try {
    F.inst._call("select", ["k3", "zz1", "zz2", "zz3"]);
  } finally { proto.querySelectorAll = origQSA; }
  ok(scans === 0, "selecting keys the widget does not draw scans no DOM (" + scans + " scans)");
  ok(F.el.querySelector('[data-key="k3"]').classList.contains("vellumwidget-selected") &&
    F.el.querySelectorAll(".vellumwidget-selected").length === 1, "its own key among them is selected as before");
}

finish();
