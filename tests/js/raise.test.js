"use strict";
const { ok, window, document, widgetDef, finish } = require("./harness");

// VW-57: raising the selection (VW-53) moves nodes in the DOM, which takes
// keyboard focus off a moved node. Selecting the focused mark with Enter must
// keep focus (and the roving cursor and its announcement) on it, and the
// keyboard order must stay the data order whatever the DOM order: arrows walk
// the marks as before, and only the roving mark is tabbable.
{
  const svgK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
    '<g data-vellum-id="layer-1-point-g1"><circle data-key="a" cx="10" cy="10" r="5"/><circle data-key="b" cx="20" cy="10" r="5"/>' +
    '<circle data-key="c" cx="30" cy="10" r="5"/></g></g></svg>';
  const e = document.createElement("div");
  document.body.appendChild(e);
  const w = widgetDef.factory(e, 200, 100);
  w.renderValue({
    svg: svgK,
    elements: [
      { key: "a", tooltip: "A", x0: 5, y0: 5, x1: 15, y1: 15 },
      { key: "b", tooltip: "B", x0: 15, y0: 5, x1: 25, y1: 15 },
      { key: "c", tooltip: "C", x0: 25, y0: 5, x1: 35, y1: 15 }
    ],
    options: { tooltip: true, hover: true, select: true, a11y: true, selectMode: "multiple" }
  });
  const svgEl = e.querySelector("svg");
  const node = (k) => e.querySelector('[data-key="' + k + '"]');
  const domOrder = () => Array.from(e.querySelectorAll("[data-key]")).map((n) => n.getAttribute("data-key")).join(",");
  const live = e.querySelector('[aria-live="polite"]');
  const press = (k) => svgEl.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true }));
  node("a").focus();
  ok(document.activeElement === node("a"), "VW-57: a mark takes keyboard focus");
  press("Enter");
  ok(domOrder() === "b,c,a", "VW-57: selecting raises the mark in the DOM (" + domOrder() + ")");
  ok(document.activeElement === node("a"), "VW-57: the raised mark keeps keyboard focus [" + (document.activeElement && document.activeElement.getAttribute("data-key")) + "]");
  ok(node("a").classList.contains("vellumwidget-focus") && node("a").getAttribute("tabindex") === "0",
    "VW-57: the focus ring and the roving tabindex stay on it");
  ok(live.textContent === "A, selected", "VW-57: the selection announcement is not replaced (" + live.textContent + ")");
  const tabbable = () => Array.from(e.querySelectorAll('[data-key][tabindex="0"]')).map((n) => n.getAttribute("data-key")).join(",");
  ok(tabbable() === "a", "VW-57: only the roving mark is tabbable, wherever it sits in the DOM");
  press("ArrowRight");
  ok(document.activeElement === node("b"), "VW-57: ArrowRight from the raised mark goes to the next mark in data order, not DOM order");
  press("ArrowLeft");
  ok(document.activeElement === node("a"), "VW-57: ArrowLeft comes back to it");
  press("Enter");
  ok(domOrder() === "a,b,c" && document.activeElement === node("a") && live.textContent === "A, not selected",
    "VW-57: deselecting puts the node back and keeps focus [" + domOrder() + " | " + live.textContent + "]");
  press("ArrowRight"); press("Enter");
  ok(domOrder() === "a,c,b" && document.activeElement === node("b"), "VW-57: selecting the middle mark keeps its focus too");
  press("ArrowRight");
  ok(document.activeElement === node("c") && tabbable() === "c", "VW-57: arrows still walk the data order (b -> c) after the raise");
}

// VW-53: while a selection is active its nodes are drawn above the
// non-members of their own layer (the end of their run of keyed siblings),
// never above a later layer; clearing it restores the paint order exactly.
{
  const svgR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
    '<g data-vellum-id="layer-1-point-g1">' +
    '<circle data-key="a" cx="10" cy="10" r="5"/>\n  <circle data-key="b" cx="13" cy="10" r="5"/>' +
    '<circle data-key="b" cx="13" cy="10" r="5" fill="none" stroke="#000"/>' +
    '<circle data-key="c" cx="16" cy="10" r="5"/></g>' +
    // a second series of layer 1 (vellum draws one group per series)
    '<g data-vellum-id="layer-1-point-g2" role="presentation"><circle data-key="d" cx="11" cy="10" r="5"/></g>\n' +
    '<g data-vellum-id="layer-2-text-g2"><text data-key="t">lab</text></g>' +
    // a raw scene's keyed siblings: a tag change ends a run
    '<g id="raw"><circle data-key="r1" cx="50" cy="10" r="5"/><circle data-key="r2" cx="53" cy="10" r="5"/><rect data-key="r3" x="50" y="5" width="9" height="9"/></g>' +
    "</g></svg>";
  const e = document.createElement("div");
  document.body.appendChild(e);
  const w = widgetDef.factory(e, 200, 100);
  w.renderValue({ svg: svgR, elements: { key: ["a", "b", "c", "d", "t", "r1", "r2", "r3"] }, options: { hover: true, select: true, selectMode: "multiple" } });
  const order = (sel) => Array.from(e.querySelectorAll(sel + " > [data-key]")).map((n) => n.getAttribute("data-key") + (n.getAttribute("fill") === "none" ? "~" : "")).join(",");
  const L1 = '[data-vellum-id="layer-1-point-g1"]';
  ok(order(L1) === "a,b,b~,c", "VW-53 svg: the paint order as drawn");
  w._call("select", ["a"]);
  const L2 = '[data-vellum-id="layer-1-point-g2"]';
  ok(order(L1) === "b,b~,c" && order(L2) === "d,a" && order('[data-vellum-id="layer-2-text-g2"]') === "t",
    "VW-53 svg: a selected node is drawn last in its layer (its last series group), not above the later text layer [" + order(L1) + " | " + order(L2) + "]");
  w._call("select", ["b", "a"]);
  ok(order(L1) === "c" && order(L2) === "d,a,b,b~", "VW-53 svg: several members keep their own paint order (and a fill+stroke twin stays together) [" + order(L1) + " | " + order(L2) + "]");
  w._call("select", ["d"]);
  ok(order(L1) === "a,b,b~,c" && order(L2) === "d", "VW-53 svg: a member already last in its layer stays put");
  w._call("select", ["r1"]);
  ok(order("#raw") === "r2,r1,r3" && order(L1) === "a,b,b~,c" && order(L2) === "d",
    "VW-53 svg: in a run of keyed siblings a member rises to the run's end, before a different mark; the old members go back [" + order("#raw") + "]");
  w._call("clearSelection");
  ok(order(L1) === "a,b,b~,c" && order(L2) === "d" && order("#raw") === "r1,r2,r3" && !e.querySelector(L1).innerHTML.includes("vw-home"),
    "VW-53 svg: clearing the selection restores the original paint order");
  ok(e.querySelector('[data-key="a"]').classList.contains("vellumwidget-selected") === false, "VW-53 svg: (and the selection classes)");
}

finish();
