// Raising selected marks in paint order, and keyboard focus across the move
// (srcts/features/raise.ts).
"use strict";
const { ok, window, document, mount, finish } = require("./harness");

// Raising the selection moves nodes in the DOM, which takes
// keyboard focus off a moved node. Selecting the focused mark with Enter must
// keep focus (and the roving cursor and its announcement) on it, and the
// keyboard order must stay the data order whatever the DOM order: arrows walk
// the marks as before, and only the roving mark is tabbable.
{
  const svgK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
    '<g data-vellum-id="layer-1-point-g1"><circle data-key="a" cx="10" cy="10" r="5"/><circle data-key="b" cx="20" cy="10" r="5"/>' +
    '<circle data-key="c" cx="30" cy="10" r="5"/></g></g></svg>';
  const { el: e, svg: svgEl } = mount({
    svg: svgK,
    elements: [
      { key: "a", tooltip: "A", x0: 5, y0: 5, x1: 15, y1: 15 },
      { key: "b", tooltip: "B", x0: 15, y0: 5, x1: 25, y1: 15 },
      { key: "c", tooltip: "C", x0: 25, y0: 5, x1: 35, y1: 15 }
    ],
    options: { tooltip: true, hover: true, select: true, a11y: true, selectMode: "multiple" }
  }, 200, 100);
  const node = (k) => e.querySelector('[data-key="' + k + '"]');
  const domOrder = () => Array.from(e.querySelectorAll("[data-key]")).map((n) => n.getAttribute("data-key")).join(",");
  const live = e.querySelector('[aria-live="polite"]');
  const press = (k) => svgEl.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true }));
  node("a").focus();
  ok(document.activeElement === node("a"), "a mark takes keyboard focus");
  press("Enter");
  ok(domOrder() === "b,c,a", "selecting raises the mark in the DOM (" + domOrder() + ")");
  ok(document.activeElement === node("a"), "the raised mark keeps keyboard focus [" + (document.activeElement && document.activeElement.getAttribute("data-key")) + "]");
  ok(node("a").classList.contains("vellumwidget-focus") && node("a").getAttribute("tabindex") === "0",
    "the focus ring and the roving tabindex stay on it");
  ok(live.textContent === "A, selected", "the selection announcement is not replaced (" + live.textContent + ")");
  const tabbable = () => Array.from(e.querySelectorAll('[data-key][tabindex="0"]')).map((n) => n.getAttribute("data-key")).join(",");
  ok(tabbable() === "a", "only the roving mark is tabbable, wherever it sits in the DOM");
  press("ArrowRight");
  ok(document.activeElement === node("b"), "ArrowRight from the raised mark goes to the next mark in data order, not DOM order");
  press("ArrowLeft");
  ok(document.activeElement === node("a"), "ArrowLeft comes back to it");
  press("Enter");
  ok(domOrder() === "a,b,c" && document.activeElement === node("a") && live.textContent === "A, not selected",
    "deselecting puts the node back and keeps focus [" + domOrder() + " | " + live.textContent + "]");
  press("ArrowRight"); press("Enter");
  ok(domOrder() === "a,c,b" && document.activeElement === node("b"), "selecting the middle mark keeps its focus too");
  press("ArrowRight");
  ok(document.activeElement === node("c") && tabbable() === "c", "arrows still walk the data order (b -> c) after the raise");
}

// While a selection is active its nodes are drawn above the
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
  const { el: e, inst: w } = mount({ svg: svgR, elements: { key: ["a", "b", "c", "d", "t", "r1", "r2", "r3"] }, options: { hover: true, select: true, selectMode: "multiple" } }, 200, 100);
  const order = (sel) => Array.from(e.querySelectorAll(sel + " > [data-key]")).map((n) => n.getAttribute("data-key") + (n.getAttribute("fill") === "none" ? "~" : "")).join(",");
  const L1 = '[data-vellum-id="layer-1-point-g1"]';
  ok(order(L1) === "a,b,b~,c", "svg: the paint order as drawn");
  w._call("select", ["a"]);
  const L2 = '[data-vellum-id="layer-1-point-g2"]';
  ok(order(L1) === "b,b~,c" && order(L2) === "d,a" && order('[data-vellum-id="layer-2-text-g2"]') === "t",
    "svg: a selected node is drawn last in its layer (its last series group), not above the later text layer [" + order(L1) + " | " + order(L2) + "]");
  w._call("select", ["b", "a"]);
  ok(order(L1) === "c" && order(L2) === "d,a,b,b~", "svg: several members keep their own paint order (and a fill+stroke twin stays together) [" + order(L1) + " | " + order(L2) + "]");
  w._call("select", ["d"]);
  ok(order(L1) === "a,b,b~,c" && order(L2) === "d", "svg: a member already last in its layer stays put");
  w._call("select", ["r1"]);
  ok(order("#raw") === "r2,r1,r3" && order(L1) === "a,b,b~,c" && order(L2) === "d",
    "svg: in a run of keyed siblings a member rises to the run's end, before a different mark; the old members go back [" + order("#raw") + "]");
  w._call("clearSelection");
  ok(order(L1) === "a,b,b~,c" && order(L2) === "d" && order("#raw") === "r1,r2,r3" && !e.querySelector(L1).innerHTML.includes("vw-home"),
    "svg: clearing the selection restores the original paint order");
  ok(e.querySelector('[data-key="a"]').classList.contains("vellumwidget-selected") === false, "svg: (and the selection classes)");
}

// A selection change moves only the nodes that joined or left it, and the
// paint order it leaves is the one a fresh raise of the same selection gives.
{
  const svgP = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
    '<g data-vellum-id="layer-1-point-g1"><circle data-key="a"/><circle data-key="b"/><circle data-key="b" fill="none"/><circle data-key="c"/></g>' +
    '<g data-vellum-id="layer-1-point-g2"><circle data-key="d"/><circle data-key="e"/></g>' +
    '<g data-vellum-id="layer-2-text-g1"><text data-key="t1">1</text><text data-key="t2">2</text></g>' +
    '<g id="raw"><circle data-key="r1"/><circle data-key="r2"/><rect data-key="r3"/><rect data-key="r4"/><circle data-key="r5"/></g>' +
    "</g></svg>";
  const keys = ["a", "b", "c", "d", "e", "t1", "t2", "r1", "r2", "r3", "r4", "r5"];
  const opts = { hover: true, select: true, selectMode: "multiple" };
  const inc = mount({ svg: svgP, elements: { key: keys }, options: opts }, 200, 100);
  const ref = mount({ svg: svgP, elements: { key: keys }, options: opts }, 200, 100);
  const paint = (el) => Array.from(el.querySelectorAll("[data-key]")).map((n) => n.parentNode.getAttribute("data-vellum-id") + ":" + n.getAttribute("data-key") + (n.getAttribute("fill") === "none" ? "~" : "")).join(",");
  const original = paint(inc.el);
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let sel = [], same = true, firstBad = "";
  for (let step = 0; step < 300 && same; step++) {
    // add or drop a key or two, now and then replace the whole selection
    const r = rnd();
    if (r < 0.1) sel = keys.filter(() => rnd() < 0.4);
    else {
      const k = keys[Math.floor(rnd() * keys.length)];
      sel = sel.indexOf(k) >= 0 ? sel.filter((x) => x !== k) : sel.concat([k]);
    }
    inc.inst._call("select", sel.slice());
    ref.inst._call("clearSelection");
    ref.inst._call("select", sel.slice());
    if (paint(inc.el) !== paint(ref.el)) { same = false; firstBad = "[" + sel.join(",") + "] " + paint(inc.el) + " vs " + paint(ref.el); }
  }
  ok(same, "on this fixture, 300 selection changes leave the paint order a fresh raise gives " + firstBad);
  inc.inst._call("clearSelection");
  ok(paint(inc.el) === original && !inc.el.querySelector("svg").innerHTML.includes("vw-home"), "clearing after the changes restores the paint order exactly");
  // one more key moves one node, not the selection
  inc.inst._call("select", ["a", "c", "d", "r1", "r4"]);
  const proto = window.Node.prototype, origIns = proto.insertBefore;
  let moves = 0;
  proto.insertBefore = function (n, b) { if (n.nodeType === 1) moves++; return origIns.call(this, n, b); };
  try { inc.inst._call("select", ["a", "c", "d", "r1", "r4", "t1"]); } finally { proto.insertBefore = origIns; }
  ok(moves === 1, "adding one key to a selection moves one node (" + moves + ")");
}

// A layer of several series groups that mix mark types: raising a node into
// the layer's last group must not change how that group's own runs are split
// later, so any selection history leaves the paint order a raise on a fresh
// widget gives.
{
  const svgM = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
    '<g data-vellum-id="layer-1-point-g1"><circle data-key="a"/><path data-key="b"/><circle data-key="c"/><path data-key="d"/></g>' +
    '<g data-vellum-id="layer-1-point-g2"><path data-key="e"/><circle data-key="f"/><path data-key="g"/></g>' +
    '<g data-vellum-id="layer-1-point-g3"><circle data-key="h"/><path data-key="i"/><circle data-key="j"/><path data-key="l"/><circle data-key="k"/></g>' +
    '<g data-vellum-id="layer-2-text-g1"><text data-key="t1">1</text><text data-key="t2">2</text></g>' +
    "</g></svg>";
  const keys = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "t1", "t2"];
  const opts = { hover: true, select: true, selectMode: "multiple" };
  const inc = mount({ svg: svgM, elements: { key: keys }, options: opts }, 200, 100);
  const paint = (el) => Array.from(el.querySelectorAll("[data-key]")).map((n) => n.parentNode.getAttribute("data-vellum-id") + ":" + n.getAttribute("data-key")).join(",");
  const original = paint(inc.el);
  const fresh = (sel) => {
    const ref = mount({ svg: svgM, elements: { key: keys }, options: opts }, 200, 100);
    ref.inst._call("select", sel.slice());
    const out = paint(ref.el);
    ref.el.remove();
    return out;
  };
  let seed = 29;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let sel = [], bad = 0, firstBad = "";
  const steps = 300;
  for (let step = 0; step < steps; step++) {
    const r = rnd();
    if (r < 0.1) sel = keys.filter(() => rnd() < 0.4);
    else {
      const k = keys[Math.floor(rnd() * keys.length)];
      sel = sel.indexOf(k) >= 0 ? sel.filter((x) => x !== k) : sel.concat([k]);
    }
    inc.inst._call("select", sel.slice());
    const want = fresh(sel);
    if (paint(inc.el) !== want) { bad++; if (!firstBad) firstBad = "[" + sel.join(",") + "] " + paint(inc.el) + " vs " + want; }
  }
  ok(bad === 0, "mixed series groups: " + steps + " selection changes match a fresh raise (" + bad + " differ) " + firstBad);
  inc.inst._call("clearSelection");
  ok(paint(inc.el) === original, "mixed series groups: clearing restores the paint order");

  // The same claim with a paint order written out by hand, so it does not
  // rest on a fresh raise being right. Selecting d first moves it from the end
  // of g1 to the end of the layer's last group, after k. Adding k must not let
  // d join k's run: k's own run still reaches g3's end, so k joins the layer's
  // raised zone, where the two members keep document order (d before k).
  const two = mount({ svg: svgM, elements: { key: keys }, options: opts }, 200, 100);
  two.inst._call("select", ["d"]);
  two.inst._call("select", ["d", "k"]);
  const g3 = Array.from(two.el.querySelectorAll('[data-vellum-id="layer-1-point-g3"] > [data-key]')).map((n) => n.getAttribute("data-key")).join(",");
  ok(g3 === "h,i,j,l,d,k", "mixed series groups: selecting d then k paints the last group h,i,j,l,d,k (" + g3 + ")");
}

finish();
