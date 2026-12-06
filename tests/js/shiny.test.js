// Shiny read-back: the input values a widget reports (srcts/shiny.ts).
"use strict";
const { ok, untype, window, document, HTMLWidgets, widgetDef, mount, fireOn, firePointer, svg2paths, finish } = require("./harness");

// ===================== Shiny read-back (input bindings) =====================
// The bundle reads HTMLWidgets.shinyMode + window.Shiny lazily at emit time, so
// we drive them from the harness. el.id stands in for the Shiny outputId.
const shinyElements = [
  { key: "x", tooltip: "X", x0: 1, y0: 1, x1: 10, y1: 10 },
  { key: "y", tooltip: "Y", x0: 40, y0: 1, x1: 49, y1: 10 }
];
function mountShiny(id, calls) {
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v, o: o }) };
  HTMLWidgets.shinyMode = true;
  const e = document.createElement("div");
  e.id = id;
  document.body.appendChild(e);
  const inst = widgetDef.factory(e, 100, 100);
  inst.renderValue({
    svg: svg2paths,
    elements: shinyElements,
    options: { tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true, nearest: true, selectMode: "multiple" }
  });
  return e;
}
{
  const calls = [];
  const e = mountShiny("myplot", calls);
  const svgE = e.querySelector("svg");
  const last = (name) => calls.filter((c) => c.id === "myplot_" + name).pop();

  ok(!!last("selected") && last("selected").v.length === 0, "shiny: initial render pushes an empty _selected");

  calls.length = 0;
  fireOn(svgE, "click", e.querySelector('[data-key="x"]'));
  ok(last("selected") && JSON.stringify(last("selected").v) === JSON.stringify(["x"]),
    "shiny: clicking a mark pushes _selected = [key]");
  ok(!(last("selected").o && last("selected").o.priority === "event"),
    "shiny: _selected is deduped state (no priority:event)");

  calls.length = 0;
  fireOn(svgE, "click", e.querySelector('[data-key="x"]')); // toggle off
  ok(last("selected") && last("selected").v.length === 0, "shiny: toggling a mark off pushes empty _selected");

  // _click: discrete event, carries the key + priority:"event"
  calls.length = 0;
  fireOn(svgE, "click", e.querySelector('[data-key="y"]'));
  ok(last("click") && last("click").v.key === "y" && last("click").o && last("click").o.priority === "event",
    "shiny: click pushes _click = {key} with priority:event");

  // _hover: deduped, carries the hovered key
  calls.length = 0;
  fireOn(svgE, "pointermove", e.querySelector('[data-key="x"]'));
  ok(last("hover") && last("hover").v === "x", "shiny: hover pushes _hover = key");
  ok(!(last("hover").o && last("hover").o.priority === "event"), "shiny: _hover is deduped (no priority:event)");

  // _brush: a completed brush drag emits {keys, rect} as an event
  calls.length = 0;
  firePointer(svgE, "pointerdown", 1, 5, 5);
  firePointer(svgE, "pointermove", 1, 55, 25, true);
  firePointer(svgE, "pointerup", 1, 55, 25, true);
  ok(last("brush") && Array.isArray(last("brush").v.keys) && typeof last("brush").v.x0 === "number" &&
    last("brush").o && last("brush").o.priority === "event",
    "shiny: brush pushes _brush = {keys, x0..x1} with priority:event");

  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}
// non-Shiny safety: shinyMode off -> zero Shiny calls even if window.Shiny exists
{
  const calls = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v, o: o }) };
  const e = mount({ svg: svg2paths, elements: shinyElements, options: { select: true } });
  fireOn(e.querySelector("svg"), "click", e.querySelector('[data-key="x"]'));
  ok(calls.length === 0, "shiny: no Shiny calls when shinyMode is off (static / knitr safe)");
  delete window.Shiny;
}

// ===================== _brush keys =====================
// A brush reports each mark's key as _click does (a line series as its first
// row), once, and never a legend swatch's key; before, a plot outside a
// composition reported raw series keys and swatch keys.
{
  const calls = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v, o: o }) };
  HTMLWidgets.shinyMode = true;
  const e = document.createElement("div");
  e.id = "brushkeys";
  document.body.appendChild(e);
  const inst = widgetDef.factory(e, 60, 30);
  inst.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
      '<path data-key="r1␟s1" d="M1 1h9v9z"/><path data-key="r4␟s1" d="M12 1h9v9z"/>' +
      '<path data-key="p1" d="M24 1h9v9z"/><path data-key="legend:color:a" d="M40 1h9v9z"/></svg>',
    elements: [
      { key: "r1␟s1", x0: 1, y0: 1, x1: 10, y1: 10 },
      { key: "r4␟s1", x0: 12, y0: 1, x1: 21, y1: 10 },
      { key: "p1", x0: 24, y0: 1, x1: 33, y1: 10 },
      { key: "legend:color:a", legend_for: "color:a", x0: 40, y0: 1, x1: 49, y1: 10 }
    ],
    options: { hover: true, select: true, brush: true, zoom: true, selectMode: "multiple" }
  });
  const svgB = e.querySelector("svg");
  svgB.getBoundingClientRect = () => ({ left: 0, top: 0, width: 60, height: 30, right: 60, bottom: 30 });
  calls.length = 0;
  firePointer(svgB, "pointerdown", 1, 0, 0);
  firePointer(svgB, "pointermove", 1, 59, 20, true);
  firePointer(svgB, "pointerup", 1, 59, 20, true);
  const br = calls.filter((c) => c.id === "brushkeys_brush").pop();
  ok(br && JSON.stringify(br.v.keys) === '["r1","r4","p1"]',
    "_brush keys are shown keys, without legend swatches (" + JSON.stringify(br && br.v.keys) + ")");
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

// ============ a lone plot hosting a mark-plot is not a composition ============
{
  const callsHost = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => callsHost.push({ id: iid, v: v }) };
  HTMLWidgets.shinyMode = true;
  const e = document.createElement("div");
  e.id = "lonehost";
  document.body.appendChild(e);
  const inst = widgetDef.factory(e, 100, 100);
  inst.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
      '<path data-key="p1" d="M1 1h5v5z"/><path data-key="mark-1:q1" d="M50 1h5v5z"/></svg>',
    elements: [
      { key: "p1", join: "p1", x0: 1, y0: 1, x1: 6, y1: 6 },
      { key: "mark-1:q1", join: "q1", x0: 50, y0: 1, x1: 55, y1: 6 }
    ],
    panels: [{ name: "panel-1-1", px0: 0, py0: 0, px1: 90, py1: 30 },
      { name: "mark-1-panel-1-1", cell: "mark-1", px0: 45, py0: 0, px1: 70, py1: 30 }],
    options: { hover: true, select: true, nearest: false, selectMode: "multiple" }
  });
  ok(inst._test && inst._test.ws ? inst._test.ws.composition === false : true, "a mark-<m> cell does not make a composition");
  fireOn(e.querySelector("svg"), "click", e.querySelector('[data-key="mark-1:q1"]'));
  const c = callsHost.filter((x) => x.id === "lonehost_click").pop();
  ok(c && JSON.stringify(c.v) === '{"key":"q1"}',
    "a lone host plot's _click is {key} with the data_id, no element (" + JSON.stringify(c && c.v) + ")");
  const s = callsHost.filter((x) => x.id === "lonehost_selected").pop();
  ok(s && JSON.stringify(s.v) === '["q1"]', "a lone host plot's _selected carries the data_id (" + JSON.stringify(s && s.v) + ")");
  fireOn(e.querySelector("svg"), "click", e.querySelector('[data-key="p1"]'));
  const c2 = callsHost.filter((x) => x.id === "lonehost_click").pop();
  ok(c2 && JSON.stringify(c2.v) === '{"key":"p1"}', "the host's own mark reports its key, no element");
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

finish();
