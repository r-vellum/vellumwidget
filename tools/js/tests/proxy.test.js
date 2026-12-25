// Server -> client calls through vellumwidget_proxy()
// (srcts/features/proxy.ts).
"use strict";
const { ok, untype, window, document, HTMLWidgets, widgetDef, T, mount, fireOn, svg2paths, slowChecks, finish } = require("./harness");

// ===================== server -> client proxy (vellumwidget_proxy) =====================
// The instance exposes `_call(method, args)`, the seam vellumwidget_proxy() drives via
// the "vellumwidget-calls" custom message. Exercise each verb's DOM effect directly.
{
  const { el: eP, inst: iP, svg: svgP } = mount({
    svg: svg2paths, // keys x, y with a 0 0 60 30 viewBox
    elements: [
      { key: "x", x0: 1, y0: 1, x1: 10, y1: 10 },
      { key: "y", x0: 40, y0: 1, x1: 49, y1: 10 }
    ],
    options: { tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true, nearest: true, selectMode: "multiple" }
  }, 60, 30);
  const px = eP.querySelector('[data-key="x"]');
  const py = eP.querySelector('[data-key="y"]');
  ok(typeof iP._call === "function", "proxy: instance exposes the _call seam");

  // select -> the given keys become selected (server-driven, no click)
  iP._call("select", ["x"]);
  ok(px.classList.contains("vellumwidget-selected"), "proxy: select() selects the given key");
  ok(!py.classList.contains("vellumwidget-selected"), "proxy: select() leaves other keys unselected");

  // select with a scalar arg (Shiny may auto-unbox a length-1 vector) still works
  iP._call("select", "y");
  ok(py.classList.contains("vellumwidget-selected") && !px.classList.contains("vellumwidget-selected"),
    "proxy: select() accepts a scalar (auto-unboxed) key and replaces the selection");

  // clearSelection -> nothing selected
  iP._call("clearSelection");
  ok(eP.querySelectorAll(".vellumwidget-selected").length === 0, "proxy: clearSelection() clears the selection");

  // filter -> keys not in the show set are marked filtered (display tier)
  iP._call("filter", ["x"]);
  ok(py.classList.contains("vellumwidget-filtered"), "proxy: filter() hides keys outside the show set");
  ok(!px.classList.contains("vellumwidget-filtered"), "proxy: filter() keeps keys in the show set");

  // clearFilter -> filter removed
  iP._call("clearFilter");
  ok(eP.querySelectorAll(".vellumwidget-filtered").length === 0, "proxy: clearFilter() removes the filter");

  // zoom -> the viewBox shrinks to frame the requested key
  const vbFull = svgP.getAttribute("viewBox");
  iP._call("zoom", ["x"]);
  const vbZoom = T.parseViewBox(svgP.getAttribute("viewBox"));
  ok(vbZoom && vbZoom.w < 60, "proxy: zoom() frames the key (viewBox shrinks)");

  // resetZoom -> back to the original view
  iP._call("resetZoom");
  ok(svgP.getAttribute("viewBox") === vbFull, "proxy: resetZoom() restores the original viewBox");

  // zoom with empty keys resets to the full view
  iP._call("zoom", ["x"]);
  iP._call("zoom", []);
  ok(svgP.getAttribute("viewBox") === vbFull, "proxy: zoom([]) resets to the full view");

  // unknown method is ignored (forward-compatible), no throw
  let threw = false;
  try { iP._call("no_such_method", ["x"]); } catch (e) { threw = true; }
  ok(!threw, "proxy: an unknown method is ignored without throwing");
}

// zoom() reads keys as select() does: a composition join id stands for each
// cell's mark, and a row key for the multi-row mark that draws it.
{
  const svgC =
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="cell-1-panel-1-1"><path data-key="cell-1:a" d="M10 10h5v5h-5z"/>' +
    '<path data-key="cell-1:ln" d="M20 60L60 80"/></g>' +
    '<g data-vellum-panel="cell-2-panel-1-1"><path data-key="cell-2:a" d="M150 10h5v5h-5z"/></g></svg>';
  const { inst: iC, svg: sC } = mount({
    svg: svgC,
    elements: {
      key: ["cell-1:a", "cell-1:ln", "cell-2:a"], join: ["a", null, "a"],
      row_keys: { at: 1, v: [["cell-1:r1", "cell-1:r2"]] }, row_joins: { at: 1, v: [["r1", "r2"]] },
      x0: [10, 20, 150], y0: [10, 60, 10], x1: [15, 60, 155], y1: [15, 80, 15]
    },
    panels: [
      { name: "cell-1-panel-1-1", cell: "cell-1", px0: 0, py0: 0, px1: 100, py1: 100 },
      { name: "cell-2-panel-1-1", cell: "cell-2", px0: 100, py0: 0, px1: 200, py1: 100 }
    ],
    options: { zoom: true, axisZoom: false, select: true, selectMode: "multiple" }
  }, 200, 100);
  const vb = () => T.parseViewBox(sC.getAttribute("viewBox"));
  iC._call("zoom", ["a"]);
  const vj = vb();
  ok(vj && vj.h < 100 && vj.x <= 10 && vj.x + vj.w >= 155,
    "proxy: zoom() on a join id frames every cell's mark (" + sC.getAttribute("viewBox") + ")");
  iC._call("resetZoom");
  iC._call("zoom", "r1");
  const vr = vb();
  ok(vr && vr.w < 200 && vr.x <= 20 && vr.x + vr.w >= 60 && vr.y + vr.h >= 80,
    "proxy: zoom() on a row key frames the mark that draws the row (" + sC.getAttribute("viewBox") + ")");
  iC._call("resetZoom");
  iC._call("zoom", ["cell-2:a"]);
  const ve = vb();
  ok(ve && ve.w < 200 && ve.x > 100, "proxy: zoom() still takes an element key (" + sC.getAttribute("viewBox") + ")");
}

// dispatchProxyCall routes a message to the instance resolved by id.
{
  const seen = [];
  const fakeInst = { _call: (m, a) => seen.push({ m: m, a: a }) };
  const find = (id) => (id === "#plot" ? fakeInst : null);
  T.dispatchProxyCall({ id: "plot", method: "select", args: ["a", "b"] }, (id) => find("#" + id));
  ok(seen.length === 1 && seen[0].m === "select" && JSON.stringify(seen[0].a) === '["a","b"]',
    "dispatchProxyCall: routes method+args to the matched instance's _call");
  // unknown id -> no-op (no instance found)
  T.dispatchProxyCall({ id: "missing", method: "select", args: [] }, (id) => find("#" + id));
  ok(seen.length === 1, "dispatchProxyCall: unknown id is a no-op");
  // malformed message -> no-op, no throw
  let dThrew = false;
  try { T.dispatchProxyCall(null, () => null); T.dispatchProxyCall({}, () => null); } catch (e) { dThrew = true; }
  ok(!dThrew, "dispatchProxyCall: a null / id-less message is a safe no-op");
}

// Under Shiny, htmlwidgets makes a widget's instance on its first render, and
// the server writes custom messages at once but output values at the end of
// its flush: a vw_select() from an observer in the first flush reaches the
// page before the widget exists. The calls wait for its first render.
{
  T.dispatchProxyCall({ id: "early", method: "select", args: ["x"] }, () => null);
  T.dispatchProxyCall({ id: "early", method: "filter", args: "x" }, () => null);
  T.dispatchProxyCall({ id: "other", method: "select", args: ["y"] }, () => null);
  const { el: eE, inst: iE } = mount({
    svg: svg2paths,
    elements: [{ key: "x", x0: 1, y0: 1, x1: 10, y1: 10 }, { key: "y", x0: 40, y0: 1, x1: 49, y1: 10 }],
    options: { select: true, selectMode: "multiple" }
  }, 60, 30, "early");
  ok(eE.querySelector('[data-key="x"]').classList.contains("vellumwidget-selected"),
    "proxy: a call sent before the widget's first render applies once it renders");
  ok(eE.querySelector('[data-key="y"]').classList.contains("vellumwidget-filtered"),
    "proxy: calls sent before the first render apply in the order sent");
  ok(!eE.querySelector('[data-key="y"]').classList.contains("vellumwidget-selected"),
    "proxy: a call for another output id waits for that widget");
  iE.renderValue({
    svg: svg2paths,
    elements: [{ key: "x", x0: 1, y0: 1, x1: 10, y1: 10 }, { key: "y", x0: 40, y0: 1, x1: 49, y1: 10 }],
    options: { select: true, selectMode: "multiple" }
  });
  ok(!eE.querySelector('[data-key="x"]').classList.contains("vellumwidget-selected"),
    "proxy: a queued call applies once, not again on the next render");
}

// The proxy finds its widget by an escaped id selector: Shiny module ids
// carry "." or ":"; a bare "#"+id selector would miss them (or throw).
{
  const P = T.cssEscapePolyfill;
  ok(P("plot") === "plot" && P("mod.plot") === "mod\\.plot" && P("a:b") === "a\\:b",
    "cssEscape fallback: escapes '.' and ':'");
  ok(P("1x") === "\\31 x" && P("-1") === "-\\31 " && P("-") === "\\-" && P("a b#c") === "a\\ b\\#c" && P("\u0000") === "�",
    "cssEscape fallback: leading digits, a lone hyphen, spaces and NUL follow the CSSOM algorithm");
  const hadCSS = window.CSS;
  window.CSS = undefined; // jsdom may or may not ship CSS.escape: exercise the fallback path
  ok(T.idSelector("mod-a.plot:1") === "#mod-a\\.plot\\:1", "idSelector: falls back when CSS.escape is unavailable");
  window.CSS = { escape: (v) => "ESC(" + v + ")" };
  ok(T.idSelector("x.y") === "#ESC(x.y)", "idSelector: uses CSS.escape when available");
  window.CSS = hadCSS;
  const host = document.createElement("div");
  host.id = "mod-a.plot:1";
  document.body.appendChild(host);
  const seenP = [];
  HTMLWidgets.find = (sel) => (document.querySelector(sel) === host ? { _call: (m, a) => seenP.push([m, a]) } : null);
  T.dispatchProxyCall({ id: "mod-a.plot:1", method: "select", args: ["k"] }, T.findWidgetById);
  ok(seenP.length === 1 && seenP[0][0] === "select", "proxy: a widget whose id has '.' and ':' is found and driven");
  delete HTMLWidgets.find;
  host.remove();
}

// The "vellumwidget-calls" handler is registered once when Shiny is present.
{
  const handlers = {};
  window.Shiny = {
    setInputValue: () => {},
    addCustomMessageHandler: (t, cb) => { handlers[t] = cb; }
  };
  // Shiny's jQuery, as far as the document's shiny:busy event
  const jqEvents = {};
  window.jQuery = (target) => ({ on: (ev, cb) => { if (target === document) jqEvents[ev] = cb; } });
  HTMLWidgets.shinyMode = true;
  // The bundle registers at load (before Shiny existed here) and again on render;
  // a render now, with Shiny present, wires the handler up.
  const eH = document.createElement("div");
  eH.id = "plotH";
  document.body.appendChild(eH);
  const iH = widgetDef.factory(eH, 60, 30);
  HTMLWidgets.find = (sel) => (sel === "#plotH" ? iH : null);
  iH.renderValue({
    svg: svg2paths,
    elements: [{ key: "x", x0: 1, y0: 1, x1: 10, y1: 10 }, { key: "y", x0: 40, y0: 1, x1: 49, y1: 10 }],
    options: { select: true, selectMode: "multiple" }
  });
  ok(typeof handlers["vellumwidget-calls"] === "function", "proxy: 'vellumwidget-calls' handler registered under Shiny");
  handlers["vellumwidget-calls"]({ id: "plotH", method: "select", args: ["y"] });
  ok(eH.querySelector('[data-key="y"]').classList.contains("vellumwidget-selected"),
    "proxy: a 'vellumwidget-calls' message drives the resolved widget");
  ok(typeof jqEvents["shiny:busy"] === "function", "proxy: the start of a Shiny cycle is watched");

  // One Shiny cycle as a real app sends it: busy, an observer's vw_select()
  // (a custom message, written at once), idle, then the output's new value
  // (written once the cycle is done).
  const payloadH = {
    svg: svg2paths,
    elements: [{ key: "x", x0: 1, y0: 1, x1: 10, y1: 10 }, { key: "y", x0: 40, y0: 1, x1: 49, y1: 10 }],
    options: { select: true, selectMode: "multiple" }
  };
  const selH = (k) => eH.querySelector('[data-key="' + k + '"]').classList.contains("vellumwidget-selected");
  const busy = () => { document.documentElement.classList.add("shiny-busy"); if (jqEvents["shiny:busy"]) jqEvents["shiny:busy"](); };
  const idle = () => { document.documentElement.classList.remove("shiny-busy"); if (jqEvents["shiny:idle"]) jqEvents["shiny:idle"](); };
  busy();
  handlers["vellumwidget-calls"]({ id: "plotH", method: "select", args: ["x"] });
  handlers["vellumwidget-calls"]({ id: "plotH", method: "filter", args: ["x"] });
  idle();
  iH.renderValue(payloadH);
  ok(selH("x") && !selH("y"), "proxy: a call in the same Shiny cycle as a re-render applies to the new render");
  ok(eH.querySelector('[data-key="y"]').classList.contains("vellumwidget-filtered"),
    "proxy: every call of that cycle applies to the new render, in the order sent");
  // the next cycle re-renders without a call: the old calls are not repeated
  busy();
  idle();
  iH.renderValue(payloadH);
  ok(!selH("x") && !eH.querySelector('[data-key="y"]').classList.contains("vellumwidget-filtered"),
    "proxy: a re-render in a later cycle does not repeat an earlier cycle's calls");
  // a cycle whose call re-renders nothing: the next cycle's re-render does not repeat it
  busy();
  handlers["vellumwidget-calls"]({ id: "plotH", method: "select", args: ["y"] });
  idle();
  ok(selH("y"), "proxy: a call with no re-render applies at once");
  busy();
  idle();
  iH.renderValue(payloadH);
  ok(!selH("y"), "proxy: a call is not applied again by a re-render in a later cycle");

  // Legend verbs chained in one observer report `_legend` once, at the end
  // of the cycle, with the state the last verb left.
  const legendSent = [];
  window.Shiny.setInputValue = (nm, v) => { if (untype(nm) === "plotL_legend") legendSent.push(JSON.stringify(v)); };
  const eL = document.createElement("div");
  eL.id = "plotL";
  document.body.appendChild(eL);
  const iL = widgetDef.factory(eL, 60, 30);
  HTMLWidgets.find = (sel) => (sel === "#plotH" ? iH : sel === "#plotL" ? iL : null);
  iL.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
      '<path data-key="p" d="M1 1h5v5z"/><path data-key="q" d="M20 1h5v5z"/>' +
      '<path data-key="legend:color:s" d="M40 1h5v5z"/><path data-key="legend:color:t" d="M40 12h5v5z"/></svg>',
    elements: [
      { key: "p", legend: ["color:s"], x0: 1, y0: 1, x1: 6, y1: 6 },
      { key: "q", legend: ["color:t"], x0: 20, y0: 1, x1: 25, y1: 6 },
      { key: "legend:color:s", legend_for: "color:s", x0: 40, y0: 1, x1: 45, y1: 6 },
      { key: "legend:color:t", legend_for: "color:t", x0: 40, y0: 12, x1: 45, y1: 17 }
    ],
    options: { select: true }
  });
  legendSent.length = 0;
  busy();
  handlers["vellumwidget-calls"]({ id: "plotL", method: "legend", args: { state: "shown" } });
  handlers["vellumwidget-calls"]({ id: "plotL", method: "legend", args: { series: ["s"], state: "hidden" } });
  ok(eL.querySelector('[data-key="p"]').classList.contains("vellumwidget-legend-hidden"),
    "proxy legend: a call inside a Shiny cycle applies at once");
  ok(legendSent.length === 0, "proxy legend: inside a Shiny cycle the legend state is not reported yet");
  idle();
  ok(legendSent.length === 1 && legendSent[0] === '{"color":{"hidden":["s"],"muted":[]}}',
    "proxy legend: chained legend calls report one legend state, the final one (" + legendSent.join(" | ") + ")");
  busy();
  handlers["vellumwidget-calls"]({ id: "plotL", method: "legend", args: { series: ["s"], state: "hidden" } });
  idle();
  ok(legendSent.length === 1, "proxy legend: a cycle that leaves the state unchanged reports nothing");
  handlers["vellumwidget-calls"]({ id: "plotL", method: "legend", args: { state: "shown" } });
  ok(legendSent.length === 2 && legendSent[1] === '{"color":{"hidden":[],"muted":[]}}',
    "proxy legend: a call outside a Shiny cycle reports at once");
  // a cycle whose "idle" never arrives: the next cycle's "busy" sends the
  // held report, and later server-set states still report
  busy();
  handlers["vellumwidget-calls"]({ id: "plotL", method: "legend", args: { series: ["t"], state: "hidden" } });
  ok(legendSent.length === 2, "proxy legend: a lost idle holds the report");
  busy();
  ok(legendSent.length === 3 && legendSent[2] === '{"color":{"hidden":["t"],"muted":[]}}',
    "proxy legend: the next Shiny cycle sends a report whose idle was lost");
  handlers["vellumwidget-calls"]({ id: "plotL", method: "legend", args: { state: "shown" } });
  idle();
  ok(legendSent.length === 4, "proxy legend: after a lost idle, later server-set states still report");
  // with neither idle nor busy arriving, the held report goes out after a timeout
  T.setIdleFallbackMs(50);
  busy();
  handlers["vellumwidget-calls"]({ id: "plotL", method: "legend", args: { series: ["s"], state: "muted" } });
  ok(legendSent.length === 4, "proxy legend: a report held for idle waits");
  // (this block tears its Shiny stand-in down before the timeout fires, so
  // the check puts one back first)
  const capture = window.Shiny.setInputValue;
  setTimeout(() => {
    window.Shiny = { setInputValue: capture };
    HTMLWidgets.shinyMode = true;
  }, 10);
  slowChecks.push(new Promise((resolve) => setTimeout(() => {
    ok(legendSent.length === 5 && legendSent[4] === '{"color":{"hidden":[],"muted":["s"]}}',
      "proxy legend: a report whose idle never comes goes out after the fallback timeout");
    document.documentElement.classList.remove("shiny-busy");
    T.setIdleFallbackMs(10000);
    delete window.Shiny;
    HTMLWidgets.shinyMode = false;
    eL.remove();
    resolve();
  }, 300)));

  // a second widget rendering under Shiny does not register the handler again
  let registered = 0;
  window.Shiny.addCustomMessageHandler = () => { registered++; };
  mount({ svg: svg2paths, elements: [{ key: "x", x0: 1, y0: 1, x1: 10, y1: 10 }], options: {} }, 60, 30);
  ok(registered === 0, "proxy: the 'vellumwidget-calls' handler is registered only once");
  delete HTMLWidgets.find;
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
  delete window.jQuery;
}

// ===================== data ranges -> panel px (vw_brush(), vw_zoom_range()) =====================
{
  // panel px 100..500 x 10..410; x data 0..100, y data 0..50 (y up)
  const panel = {
    name: "panel-1-1", px0: 100, py0: 10, px1: 500, py1: 410,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100, aes: "x" },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50, aes: "y" }
  };
  const r = T.dataRect(panel, { x: { lo: 25, hi: 50 } });
  ok(r && r.x0 === 200 && r.x1 === 300 && r.y0 === 10 && r.y1 === 410,
    "dataRect: an x range maps through the panel's scale and spans the full height");
  const ry = T.dataRect(panel, { y: { lo: 10, hi: 20 } });
  ok(ry && ry.y0 === 250 && ry.y1 === 330 && ry.x0 === 100 && ry.x1 === 500,
    "dataRect: a y range maps top-down (high data at the top)");
  ok(T.dataRect(panel, {}) === null, "dataRect: no range, no rect");
  const flipped = Object.assign({}, panel, { x: Object.assign({}, panel.y, { aes: "y" }), y: Object.assign({}, panel.x, { aes: "x" }) });
  const rf = T.dataRect(flipped, { x: { lo: 0, hi: 50 } });
  ok(rf && rf.y0 === 210 && rf.y1 === 410 && rf.x0 === 100, "dataRect: under coord_flip the x aesthetic maps to the vertical axis");
  const log = Object.assign({}, panel, { x: { type: "log10", transform: "log10", data_lo: 1, data_hi: 100, native_lo: 0, native_hi: 2, aes: "x" } });
  const rl = T.dataRect(log, { x: { lo: 1, hi: 10 } });
  ok(rl && rl.x0 === 100 && rl.x1 === 300, "dataRect: a log10 axis maps data through its transform");
  const cat = Object.assign({}, panel, { x: { type: "discrete", transform: "identity", data_lo: 1, data_hi: 4, native_lo: 0.5, native_hi: 4.5, aes: "x", levels: ["a", "b", "c", "d"] } });
  const rc = T.dataRect(cat, { x: { levels: ["b", "c"] } });
  ok(rc && rc.x0 === 200 && rc.x1 === 400, "dataRect: discrete levels cover their bands");
  ok(T.dataRect(cat, { x: { levels: "z" } }) === null, "dataRect: a level the axis lacks maps to nothing");
  ok(T.dataRect(cat, { x: { lo: 1, hi: 2 } }) === null, "dataRect: a numeric range does not place a discrete axis");
  const dt = Object.assign({}, panel, { x: { type: "datetime", transform: "identity", data_lo: 0, data_hi: 86400 * 4, native_lo: 0, native_hi: 86400 * 4, time_unit: "second", aes: "x" } });
  const rd = T.dataRect(dt, { x: { lo: 1, hi: 2, unit: "day" } });
  ok(rd && rd.x0 === 200 && rd.x1 === 300, "dataRect: a Date range is converted to a date-time axis's seconds");
}

// ===================== proxy brush, zoom to a range, colour range =====================
{
  const ax = { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100, aes: "x" };
  const ay = { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100, aes: "y" };
  const panels = [{ name: "panel-1-1", px0: 0, py0: 0, px1: 200, py1: 200, x: ax, y: ay }];
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><g data-vellum-panel="panel-1-1">' +
    '<path data-key="a" d="M18 178h4v4z"/><path data-key="b" d="M98 98h4v4z"/><path data-key="c" d="M178 18h4v4z"/></g></svg>';
  const elements = [
    { key: "a", x0: 18, y0: 178, x1: 22, y1: 182, ix: 10 },
    { key: "b", x0: 98, y0: 98, x1: 102, y1: 102, ix: 50 },
    { key: "c", x0: 178, y0: 18, x1: 182, y1: 22, ix: 90 }
  ];
  const opts = { hover: true, select: true, brush: true, zoom: true, selectMode: "multiple" };
  const calls = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v, o: o }) };
  HTMLWidgets.shinyMode = true;

  // no select_interval(): the marks in the range are selected
  const P = mount({ svg: svg, elements: elements, panels: panels, options: opts }, 200, 200, "pxplot");
  const sel = () => P.inst._test.selectedKeys().slice().sort().join();
  P.inst._call("brush", { x: { lo: 40, hi: 100 } });
  ok(sel() === "b,c", "proxy brush: selects the marks inside an x range (full height)");
  ok(!calls.some((c) => c.id === "pxplot_brush" && c.v != null), "proxy brush: input$<id>_brush reports only user brushes");
  ok(calls.filter((c) => c.id === "pxplot_selected").pop().v.join() === "b,c", "proxy brush: input$<id>_selected follows");
  P.inst._call("brush", { x: { lo: 0, hi: 60 }, y: { lo: 40, hi: 60 } });
  ok(sel() === "b", "proxy brush: an x and y range selects the marks inside both");
  P.inst._call("brush", { x: { lo: 0, hi: 100 }, panel: "panel-9-9" });
  ok(sel() === "b", "proxy brush: a panel the plot lacks changes nothing");
  P.inst._call("clearBrush");
  ok(sel() === "", "proxy clearBrush: clears the selection the brush made");

  // zoom to a data range: the view frames exactly that range
  P.inst._call("zoomRange", { x: { lo: 25, hi: 75 } });
  const vb = P.inst._test.getView();
  ok(vb && Math.abs(vb.x - 50) < 1e-6 && Math.abs(vb.w - 100) < 1e-6 && Math.abs(vb.h - 200) < 1e-6,
    "proxy zoomRange: frames x 25..75 (px 50..150) at the full height");
  P.inst._call("zoomRange", { x: { levels: ["q"] } });
  const vb2 = P.inst._test.getView();
  ok(vb2.x === vb.x && vb2.w === vb.w, "proxy zoomRange: a range that maps to nothing leaves the view alone");
  P.inst._call("resetZoom");

  // with a select_interval(): the range is taken by data value
  const I = mount({
    svg: svg, elements: elements, panels: panels, options: opts,
    interactions: { selections: [{ name: "br", type: "interval", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x" }] }
  }, 200, 200, "pxint");
  I.inst._call("brush", { x: { lo: 40, hi: 60 } });
  const iv = I.inst._test.intervals().br;
  ok(iv && JSON.stringify(iv.keys) === '["b"]' && iv.range.x.lo === 40 && iv.range.x.hi === 60,
    "proxy brush: fills a declared interval selection with the data range");
  ok(I.inst._test.intervalBand() !== null, "proxy brush: draws the interval band");
  I.inst._call("clearBrush");
  ok(Object.keys(I.inst._test.intervals()).length === 0, "proxy clearBrush: empties the interval selection");

  // colour range: the colourbar filter, reset by no args
  const C = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100" viewBox="0 0 120 100">' +
      '<path data-key="m1" d="M10 10h4v4z"/><path data-key="m2" d="M20 10h4v4z"/><path data-key="m3" d="M30 10h4v4z"/></svg>',
    elements: { key: ["m1", "m2", "m3"], x0: [10, 20, 30], y0: [10, 10, 10], x1: [14, 24, 34], y1: [14, 14, 14], filter_value: [10, 20, 30] },
    colorbar: { x0: 100, y0: 10, x1: 112, y1: 90, lo: 0, hi: 50, orientation: "v", reverse: false },
    options: { hover: true, select: true, selectMode: "multiple" }
  }, 120, 100, "pxcb");
  C.inst._call("colorRange", [15, 25]);
  ok(C.inst._test.colorHidden().sort().join() === "m1,m3", "proxy colorRange: filters the marks outside the range");
  ok(JSON.stringify(calls.filter((c) => c.id === "pxcb_colorfilter").pop().v) === "[15,25]",
    "proxy colorRange: input$<id>_colorfilter follows");
  C.inst._call("colorRange", ["a", 2]);
  ok(C.inst._test.colorHidden().length === 2, "proxy colorRange: a malformed range changes nothing");
  C.inst._call("colorRange");
  ok(C.inst._test.colorHidden().length === 0, "proxy colorRange: no range resets the filter");

  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

finish();
