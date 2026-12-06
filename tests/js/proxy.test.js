// Server -> client calls through vellumwidget_proxy()
// (srcts/features/proxy.ts).
"use strict";
const { ok, window, document, HTMLWidgets, widgetDef, T, svg2paths, finish } = require("./harness");

// ===================== server -> client proxy (vellumwidget_proxy) =====================
// The instance exposes `_call(method, args)`, the seam vellumwidget_proxy() drives via
// the "vellumwidget-calls" custom message. Exercise each verb's DOM effect directly.
{
  const eP = document.createElement("div");
  document.body.appendChild(eP);
  const iP = widgetDef.factory(eP, 60, 30);
  iP.renderValue({
    svg: svg2paths, // keys x, y with a 0 0 60 30 viewBox
    elements: [
      { key: "x", x0: 1, y0: 1, x1: 10, y1: 10 },
      { key: "y", x0: 40, y0: 1, x1: 49, y1: 10 }
    ],
    options: { tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true, nearest: true, selectMode: "multiple" }
  });
  const svgP = eP.querySelector("svg");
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
  // a second widget rendering under Shiny does not register the handler again
  let registered = 0;
  window.Shiny.addCustomMessageHandler = () => { registered++; };
  const eH2 = document.createElement("div");
  document.body.appendChild(eH2);
  widgetDef.factory(eH2, 60, 30).renderValue({ svg: svg2paths, elements: [{ key: "x", x0: 1, y0: 1, x1: 10, y1: 10 }], options: {} });
  ok(registered === 0, "proxy: the 'vellumwidget-calls' handler is registered only once");
  delete HTMLWidgets.find;
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

finish();
