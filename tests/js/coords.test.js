// Pixel <-> data mapping for brushes and the _zoom report
// (srcts/features/coords.ts, srcts/scales.ts).
"use strict";
const { ok, untype, window, document, widgetDef, T, finish } = require("./harness");

// ===================== data-space mapping (#5 brush, #4 zoom) =====================
// pure inverters
ok(T.nativeToData({ transform: "identity" }, 5) === 5, "nativeToData: identity");
ok(T.nativeToData({ transform: "log10" }, 2) === 100, "nativeToData: log10 -> 10^n");
ok(T.nativeToData({ transform: "sqrt" }, 3) === 9, "nativeToData: sqrt -> n^2");
{
  const p = {
    name: "panel-1-1", px0: 100, py0: 10, px1: 500, py1: 410,
    x: { transform: "identity", native_lo: 0, native_hi: 100 },
    y: { transform: "identity", native_lo: 0, native_hi: 50 }
  };
  ok(T.pxToDataX(p, 300) === 50, "pxToDataX: mid px -> mid data");
  ok(T.pxToDataX(p, 100) === 0 && T.pxToDataX(p, 500) === 100, "pxToDataX: endpoints map to the native domain");
  // device y is top-down: py0 (top) is the HIGH data value
  ok(T.pxToDataY(p, 10) === 50 && T.pxToDataY(p, 410) === 0, "pxToDataY: top px -> high data, bottom -> low");
  ok(T.pxToDataY(p, 210) === 25, "pxToDataY: mid px -> mid data");
  ok(T.normalizePanels(p).length === 1 && T.normalizePanels(null).length === 0, "normalizePanels: object -> [obj], null -> []");
}
{
  // instance seam: panelAt / dataRangeOf / brushDataFields over a real payload
  const elD = document.createElement("div");
  document.body.appendChild(elD);
  const iD = widgetDef.factory(elD);
  iD.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420" viewBox="0 0 600 420"><path data-key="a" d="M300 210h4v4z"/></svg>',
    elements: { key: ["a"], x0: [300], y0: [210], x1: [304], y1: [214] },
    panels: {
      name: "panel-1-1", px0: 100, py0: 10, px1: 500, py1: 410,
      x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
      y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
    },
    options: { hover: true, select: true, brush: true, zoom: true, selectMode: "multiple" }
  });
  ok(iD._test.panelAt(300, 210) !== null, "panelAt: a point inside the panel resolves");
  ok(iD._test.panelAt(50, 5) !== null, "panelAt: outside but sole panel -> that panel");
  const d = iD._test.dataRangeOf(iD._test.panelAt(300, 210), 100, 10, 300, 210);
  ok(JSON.stringify(d.x) === JSON.stringify([0, 50]), "dataRangeOf: x bounds mapped to data");
  ok(JSON.stringify(d.y) === JSON.stringify([25, 50]) && d.panel === "panel-1-1", "dataRangeOf: y bounds (top->high) + panel name");
  const bf = iD._test.brushDataFields({ x0: 100, y0: 10, x1: 300, y1: 210 });
  ok(bf.x0d === 0 && bf.x1d === 50 && bf.y0d === 25 && bf.y1d === 50 && bf.panel === "panel-1-1",
    "brushDataFields: data-space bounds for a brushed region");
  // no panels -> pixel-only (empty data fields)
  const elN = document.createElement("div");
  document.body.appendChild(elN);
  const iN = widgetDef.factory(elN);
  iN.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 30"><path data-key="a" d="M1 1h9v9z"/></svg>',
    elements: { key: ["a"], x0: [1], y0: [1], x1: [10], y1: [10] },
    options: { hover: true, select: true, brush: true, selectMode: "multiple" }
  });
  ok(Object.keys(iN._test.brushDataFields({ x0: 0, y0: 0, x1: 5, y1: 5 })).length === 0, "no panels: brushDataFields is empty (pixel-only)");
}
{
  // A brush over several panels (facets / composition cells) reports a
  // range per panel it covers, clipped to that panel; the top-level fields only
  // when the brush belongs to one panel.
  const ax = (lo, hi) => ({ type: "continuous", transform: "identity", data_lo: lo, data_hi: hi, native_lo: lo, native_hi: hi });
  const elM = document.createElement("div");
  document.body.appendChild(elM);
  const iM = widgetDef.factory(elM);
  iM.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 600 300"><path data-key="a" d="M100 100h4v4z"/><path data-key="b" d="M400 100h4v4z"/></svg>',
    elements: { key: ["a", "b"], x0: [100, 400], y0: [100, 100], x1: [104, 404], y1: [104, 104] },
    panels: [
      { name: "c1::panel-1-1", px0: 20, py0: 10, px1: 280, py1: 290, x: ax(0, 10), y: ax(0, 10) },
      { name: "c2::panel-1-1", px0: 320, py0: 10, px1: 580, py1: 290, x: ax(100, 200), y: ax(0, 1) },
      // an inset over cell 2's top-right corner, drawn last (topmost)
      { name: "inset", px0: 500, py0: 20, px1: 570, py1: 90, x: ax(0, 7), y: ax(0, 7) }
    ],
    options: { hover: true, select: true, brush: true, selectMode: "multiple" }
  });
  const B = (r) => iM._test.brushDataFields(r);
  const across = B({ x0: 20, y0: 150, x1: 450, y1: 290 }); // centre in cell 1, spills into cell 2
  ok(across.panel === undefined && across.x0d === undefined && across.panels.length === 2,
    "a brush across two panels has no top-level fields, one entry per panel");
  ok(across.panels[0].panel === "c1::panel-1-1" && across.panels[0].x0d === 0 && across.panels[0].x1d === 10,
    "cell 1's entry is clipped to its own axis (no extrapolation past 10)");
  ok(across.panels[1].panel === "c2::panel-1-1" && across.panels[1].x0d === 100 && across.panels[1].x1d === 150,
    "cell 2's entry is the part of the brush inside it, through its own scale");
  const gap = B({ x0: 250, y0: 150, x1: 350, y1: 290 }); // centre in the gap
  ok(gap.panels && gap.panels.length === 2 && gap.panel === undefined,
    "a brush centred in the gap still reports both panels it touches");
  ok(Object.keys(B({ x0: 285, y0: 50, x1: 315, y1: 60 })).length === 0,
    "a brush wholly in the gap carries no data fields");
  const one = B({ x0: 200, y0: 150, x1: 300, y1: 290 }); // cell 1 + gap only
  ok(one.panel === "c1::panel-1-1" && one.x1d === 10 && one.panels.length === 1,
    "a brush touching one panel keeps the top-level fields, clipped to it");
  const inside = B({ x0: 346, y0: 150, x1: 450, y1: 290 });
  ok(inside.panel === "c2::panel-1-1" && inside.x1d === 150 && inside.panels.length === 1,
    "a brush inside one panel reports it at the top level");
  const ins = B({ x0: 510, y0: 30, x1: 560, y1: 80 });
  ok(ins.panel === "inset" && ins.panels.length === 1 && ins.panels[0].panel === "inset",
    "a brush inside an inset belongs to the inset; the base hidden under it is not listed");
  // a zero-height drag across both cells still crosses them (closed overlap on y)
  const flat = B({ x0: 200, y0: 150, x1: 400, y1: 150 });
  ok(flat.panels && flat.panels.length === 2 && flat.panels[0].y0d === flat.panels[0].y1d,
    "a zero-height brush across two panels reports both");
}
{
  // _zoom carries the visible data range (deterministic via resetZoom)
  const captured = {};
  const savedShiny = window.Shiny, savedMode = window.HTMLWidgets.shinyMode;
  window.HTMLWidgets.shinyMode = true;
  window.Shiny = { setInputValue: function (nm, v) { captured[untype(nm)] = v; } };
  const elZ = document.createElement("div");
  elZ.id = "zd";
  document.body.appendChild(elZ);
  const iZ = widgetDef.factory(elZ);
  iZ.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420" viewBox="0 0 600 420"><path data-key="a" d="M300 210h4v4z"/></svg>',
    elements: { key: ["a"], x0: [300], y0: [210], x1: [304], y1: [214] },
    panels: {
      name: "panel-1-1", px0: 100, py0: 10, px1: 500, py1: 410,
      x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
      y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
    },
    options: { hover: true, select: true, zoom: true, selectMode: "multiple" }
  });
  iZ._call("resetZoom"); // full view 0..600 x 0..420 -> extrapolated data range
  const z = captured["zd_zoom"];
  ok(z && z.data && z.data.panel === "panel-1-1", "_zoom: carries data-space range + panel");
  ok(z.data.x[0] === -25 && z.data.x[1] === 125, "_zoom: visible x data range (extrapolated past the panel)");
  window.Shiny = savedShiny; window.HTMLWidgets.shinyMode = savedMode;
}

// _zoom reports every panel's visible data range, keyed by panel id.
{
  const captured = {};
  const savedShiny = window.Shiny, savedMode = window.HTMLWidgets.shinyMode;
  window.HTMLWidgets.shinyMode = true;
  window.Shiny = { setInputValue: function (nm, v) { captured[untype(nm)] = v; } };
  const lin = (hi) => ({ type: "continuous", transform: "identity", data_lo: 0, data_hi: hi, native_lo: 0, native_hi: hi });
  const facetSvgZ =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100">' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1"><path data-key="a" d="M99 49h2v2z"/></g></g>' +
    '<g data-vellum-panel="panel-1-2"><g data-vellum-pan="panel-1-2"><path data-key="b" d="M299 49h2v2z"/></g></g>' +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g></svg>';
  const panelsZ = [
    { name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90, x: lin(100), y: lin(50) },
    { name: "panel-1-2", px0: 220, py0: 10, px1: 380, py1: 90, x: lin(200), y: lin(50) } // free x scale
  ];
  const mk = (id, axisZoom) => {
    const e = document.createElement("div");
    e.id = id;
    document.body.appendChild(e);
    const i = widgetDef.factory(e, 400, 100);
    i.renderValue({
      svg: facetSvgZ,
      elements: { key: ["a", "b"], mark: ["point", "point"], x0: [99, 299], y0: [49, 49], x1: [101, 301], y1: [51, 51] },
      panels: panelsZ,
      options: { axisZoom: axisZoom, hover: true, zoom: true }
    });
    return i;
  };
  const near2 = (r, lo, hi) => r && Math.abs(r[0] - lo) < 1e-9 && Math.abs(r[1] - hi) < 1e-9;
  const iA = mk("zf", true);
  ok(iA._test.axisZoomActive() === true, "_zoom panels: the facet fixture is axis-zoomable");
  iA._test.setView({ x: 50, y: 25, w: 200, h: 50 }); // 2x about panel 1's centre
  const zA = captured["zf_zoom"];
  ok(zA && zA.panels && Object.keys(zA.panels).join() === "panel-1-1,panel-1-2", "_zoom panels: one entry per panel, keyed by panel id");
  ok(near2(zA.panels["panel-1-1"].x, 25, 75) && near2(zA.panels["panel-1-2"].x, 50, 150),
    "_zoom panels: each facet reports its own zoomed x range");
  ok(near2(zA.panels["panel-1-1"].y, 12.5, 37.5) && zA.panels["panel-1-2"].panel === "panel-1-2",
    "_zoom panels: y ranges and panel names per facet");
  ok(zA.data === undefined, "_zoom panels: no single `data` range for a faceted plot");
  // Plain viewBox zoom: each panel reports the part of it inside the view.
  const iB = mk("zg", false);
  iB._test.setView({ x: 0, y: 0, w: 200, h: 100 });
  const zB = captured["zg_zoom"];
  ok(zB && near2(zB.panels["panel-1-1"].x, 0, 100) && zB.panels["panel-1-2"] === null,
    "_zoom panels: viewBox zoom clips to each panel; a panel out of view reports NULL");
  window.Shiny = savedShiny; window.HTMLWidgets.shinyMode = savedMode;
}
{
  // Single panel: `data` keeps its shape and `panels` carries the same range.
  const captured = {};
  const savedShiny = window.Shiny, savedMode = window.HTMLWidgets.shinyMode;
  window.HTMLWidgets.shinyMode = true;
  window.Shiny = { setInputValue: function (nm, v) { captured[untype(nm)] = v; } };
  const e = document.createElement("div");
  e.id = "zs";
  document.body.appendChild(e);
  const i = widgetDef.factory(e);
  i.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420" viewBox="0 0 600 420"><path data-key="a" d="M300 210h4v4z"/></svg>',
    elements: { key: ["a"], x0: [300], y0: [210], x1: [304], y1: [214] },
    panels: {
      name: "panel-1-1", px0: 100, py0: 10, px1: 500, py1: 410,
      x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
      y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
    },
    options: { hover: true, zoom: true }
  });
  i._call("resetZoom");
  const z = captured["zs_zoom"];
  ok(z && z.data && z.data.x[0] === -25 && z.panels && JSON.stringify(z.panels["panel-1-1"]) === JSON.stringify(z.data),
    "_zoom panels: a single-panel plot keeps `data` and mirrors it in `panels`");
  window.Shiny = savedShiny; window.HTMLWidgets.shinyMode = savedMode;
}

// ===================== non-identity mappings, and declining an unmappable view =====================
{
  // A log10 x-axis with 5% expansion + a real (non-identity) y range, exercising
  // the composed path the earlier identity-only tests missed. Panel px [100,10,500,410].
  // x: native = log10(data), domain log10([1,1000]) expanded 5% -> [-0.15, 3.15].
  // y: data [0,50], native == data (identity), expanded to [-2.5, 52.5].
  const p = {
    name: "p", px0: 100, py0: 10, px1: 500, py1: 410,
    x: { type: "continuous", transform: "log10", native_lo: -0.15, native_hi: 3.15 },
    y: { type: "continuous", transform: "identity", native_lo: -2.5, native_hi: 52.5 }
  };
  // px at native 0 (data 1) = 100 + (0 - -0.15)/(3.15 - -0.15)*400
  const pxAt1 = 100 + (0 - -0.15) / (3.15 - -0.15) * 400;
  ok(Math.abs(T.pxToDataX(p, pxAt1) - 1) < 1e-9, "pxToDataX(log10): recovers data=1 through log inverse + expansion");
  const pxAt1000 = 100 + (3 - -0.15) / (3.15 - -0.15) * 400;
  ok(Math.abs(T.pxToDataX(p, pxAt1000) - 1000) < 1e-6, "pxToDataX(log10): recovers data=1000");
  // y flip + expansion: native 25 (data 25) sits where?  py where frac gives native 25
  // frac = (native_hi - 25)/(native_hi - native_lo) = (52.5-25)/55 ; py = py0 + frac*(py1-py0)
  const fracY = (52.5 - 25) / (52.5 - -2.5);
  const pyAt25 = 10 + fracY * (410 - 10);
  ok(Math.abs(T.pxToDataY(p, pyAt25) - 25) < 1e-9, "pxToDataY(identity+expansion): recovers data=25 with the y-flip");

  // reverse axis: decreasing native domain, identity map
  const pr = { name: "r", px0: 0, py0: 0, px1: 100, py1: 100,
    x: { transform: "reverse", native_lo: 4.15, native_hi: 0.85 }, y: { transform: "identity", native_lo: 0, native_hi: 10 } };
  // px 0 -> native_lo 4.15 (the high data end, since reversed); px100 -> 0.85
  ok(Math.abs(T.pxToDataX(pr, 0) - 4.15) < 1e-9 && Math.abs(T.pxToDataX(pr, 100) - 0.85) < 1e-9,
    "pxToDataX(reverse): decreasing native domain inverts correctly");

  // A non-invertible custom transform is declined (pxToData -> null)
  const pbad = { name: "b", px0: 0, py0: 0, px1: 100, py1: 100,
    x: { type: "continuous", transform: "log-2", native_lo: 0, native_hi: 4 }, y: { transform: "identity", native_lo: 0, native_hi: 1 } };
  ok(T.pxToDataX(pbad, 50) === null, "an un-invertible transform (log-2) declines x mapping (null, not a wrong value)");
  ok(T.pxToDataY(pbad, 50) !== null, "the invertible y axis still maps");
}
{
  // instance: brushDataFields omits the declined axis, keeps the invertible one
  const elB = document.createElement("div");
  document.body.appendChild(elB);
  const iB = widgetDef.factory(elB);
  iB.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><path data-key="a" d="M50 50h4v4z"/></svg>',
    elements: { key: ["a"], x0: [50], y0: [50], x1: [54], y1: [54] },
    panels: {
      name: "p", px0: 0, py0: 0, px1: 200, py1: 200,
      x: { type: "continuous", transform: "log-2", native_lo: 0, native_hi: 8 },
      y: { type: "continuous", transform: "identity", native_lo: 0, native_hi: 100 }
    },
    options: { hover: true, select: true, brush: true, selectMode: "multiple" }
  });
  const bf = iB._test.brushDataFields({ x0: 0, y0: 0, x1: 100, y1: 100 });
  ok(bf.x0d === undefined && bf.x1d === undefined, "brushDataFields omits the un-invertible x axis");
  ok(typeof bf.y0d === "number" && bf.panel === "p", "brushDataFields keeps the invertible y axis + panel");
}

finish();
