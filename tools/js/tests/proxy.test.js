// Server -> client calls through vellumwidget_proxy()
// (srcts/features/proxy.ts).
"use strict";
const { ok, window, document, HTMLWidgets, widgetDef, T, mount, svg2paths, finish } = require("./harness");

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
  const idle = () => document.documentElement.classList.remove("shiny-busy");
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

finish();
