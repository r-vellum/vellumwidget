// Declarative interactivity: condition(), filter_by(), cross-view filters and
// select_neighbours() (srcts/features/declarative.ts).
"use strict";
const { ok, window, document, T, mount, fireOn, finish } = require("./harness");

// ===================== declarative interactivity: conditions =====================
// A hover-driven condition on `color` with an explicit if_false: hovering one
// element keeps it, and recolours every OTHER element carrying the same condition
// tag to the if_false colour. Hover off reverts. An empty selection (empty=true)
// leaves the whole plot untouched (spotlight semantics).
{
  const svgC =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50">' +
    '<g data-vellum-panel="panel-1-1">' +
    '<path data-key="p1" fill="#ff0000" d="M5 5h4v4h-4z"/>' +
    '<path data-key="p2" fill="#00ff00" d="M20 5h4v4h-4z"/>' +
    '<path data-key="p3" fill="#0000ff" d="M35 5h4v4h-4z"/>' +
    "</g></svg>";
  const elC = mount({
    svg: svgC,
    elements: [
      { key: "p1", cond: ["hi:color"] },
      { key: "p2", cond: ["hi:color"] },
      { key: "p3", cond: ["hi:color"] }
    ],
    interactions: {
      selections: [{ name: "hi", kind: "point", on: "hover", empty: true }],
      conditions: [{ selection: "hi", aes: "color", if_false: "#cccccc", empty: true }]
    },
    options: { hover: true, tooltip: true }
  }, 200, 100).el;
  const svgCE = elC.querySelector("svg");
  const p1 = elC.querySelector('[data-key="p1"]');
  const p2 = elC.querySelector('[data-key="p2"]');
  const p3 = elC.querySelector('[data-key="p3"]');
  // initial (empty selection, empty=true): nothing recoloured
  ok(!p1.style.fill && !p2.style.fill, "condition: empty selection leaves all elements at their true colour");
  function fireC(type, target) {
    const ev = new window.MouseEvent(type, { bubbles: true, clientX: 6, clientY: 6 });
    Object.defineProperty(ev, "target", { value: target, enumerable: true });
    svgCE.dispatchEvent(ev);
  }
  fireC("pointermove", p1);
  ok(!p1.style.fill, "condition: hovered (member) element keeps its true colour");
  ok(p2.style.fill === "rgb(204, 204, 204)" || p2.style.fill === "#cccccc",
    "condition: non-member recoloured to if_false on hover");
  ok(p3.style.fill === "rgb(204, 204, 204)" || p3.style.fill === "#cccccc",
    "condition: every non-member recoloured to if_false");
  fireC("pointerleave", svgCE);
  ok(!p2.style.fill && !p3.style.fill, "condition: hover off reverts non-members to their true colour");
}

// Two layers conditioning colour on one selection, each with its own
// if_false, carry their own tags ("hi:color@1", "hi:color@2"): a non-member
// takes its own layer's if_false, not the last condition's.
{
  const { el: e, inst: w } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
      '<path data-key="p1" fill="#ff0000" d="M5 5h4v4h-4z"/>' +
      '<path data-key="p2" fill="#00ff00" d="M20 5h4v4h-4z"/>' +
      '<text data-key="t1" x="5" y="30" fill="#ff0000">a</text>' +
      '<text data-key="t2" x="20" y="30" fill="#00ff00">b</text>' +
      "</g></svg>",
    elements: [
      { key: "p1", cond: ["hi:color@1"] }, { key: "p2", cond: ["hi:color@1"] },
      { key: "t1", cond: ["hi:color@2"] }, { key: "t2", cond: ["hi:color@2"] }
    ],
    interactions: {
      selections: [{ name: "hi", kind: "point", on: "click", empty: true }],
      conditions: [
        { selection: "hi", aes: "color", if_false: "#cccccc", empty: true, tag: "hi:color@1" },
        { selection: "hi", aes: "color", if_false: "#ff6347", empty: true, tag: "hi:color@2" }
      ]
    },
    options: { hover: true, select: true }
  }, 200, 100);
  w._call("select", ["p1", "t1"]);
  const fill = (k) => e.querySelector('[data-key="' + k + '"]').style.fill;
  const grey = (v) => v === "rgb(204, 204, 204)" || v === "#cccccc";
  const tomato = (v) => v === "rgb(255, 99, 71)" || v === "#ff6347";
  ok(!fill("p1") && !fill("t1"), "members keep their colour");
  ok(grey(fill("p2")), "a non-selected point takes its own layer's if_false [" + fill("p2") + "]");
  ok(tomato(fill("t2")), "a non-selected label takes the text layer's if_false [" + fill("t2") + "]");
}

// A per-row if_false (`cond_value`) recolours each non-member with its
// own colour in SVG mode; a key without one takes the constant if_false.
{
  const svgCV = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
    '<path data-key="p1" fill="#ff0000" d="M5 5h4v4h-4z"/>' +
    '<path data-key="p2" fill="#00ff00" d="M20 5h4v4h-4z"/>' +
    '<path data-key="p3" fill="#0000ff" d="M35 5h4v4h-4z"/>' +
    "</g></svg>";
  const { el: e, inst: w } = mount({
    svg: svgCV,
    elements: { key: ["p1", "p2", "p3"], cond: ["hi:color", "hi:color", "hi:color"],
      cond_value: { "hi:color": ["#111111", "#222222", null] } },
    interactions: {
      selections: [{ name: "hi", kind: "point", on: "click", empty: true }],
      conditions: [{ selection: "hi", aes: "color", if_false: "#cccccc", empty: true }]
    },
    options: { hover: true, select: true, selectMode: "multiple" }
  }, 200, 100);
  const fill = (k) => e.querySelector('[data-key="' + k + '"]').style.fill;
  w._call("select", ["p1"]);
  ok(!fill("p1"), "cond_value: a member keeps its own (if_true) colour");
  ok(/#222222|rgb\(34, 34, 34\)/.test(fill("p2")), "cond_value: a non-member takes its per-row if_false [" + fill("p2") + "]");
  ok(/#cccccc|rgb\(204, 204, 204\)/.test(fill("p3")), "cond_value: a key without one takes the constant if_false [" + fill("p3") + "]");
  w._call("select", ["p2"]);
  ok(/#111111|rgb\(17, 17, 17\)/.test(fill("p1")) && !fill("p2"), "cond_value: the colours follow the selection");
  w._call("clearSelection");
  ok(!fill("p1") && !fill("p2") && !fill("p3"), "cond_value: an empty selection restores every colour");
}

// A constant if_false is routed by the condition's aesthetic: alpha is
// the non-members' opacity (the dim class at that opacity), size and shape
// are not applied, and none of them is ever painted as a colour; a per-row
// colour is kept for colour aesthetics only.
{
  const svgCV = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
    '<path data-key="p1" fill="#ff0000" stroke="#000000" d="M5 5h4v4h-4z"/>' +
    '<path data-key="p2" fill="#00ff00" stroke="#000000" d="M20 5h4v4h-4z"/>' +
    "</g></svg>";
  function mountAes(aes, ifFalse) {
    const { el: e, inst: w } = mount({
      svg: svgCV,
      elements: { key: ["p1", "p2"], cond: ["hi:x", "hi:x"], cond_value: { "hi:x": ["#111111", "#222222"] } },
      interactions: {
        selections: [{ name: "hi", kind: "point", on: "click", empty: true }],
        conditions: [{ selection: "hi", aes: aes, if_false: ifFalse, empty: true, tag: "hi:x" }]
      },
      options: { hover: true, select: true, selectMode: "multiple" }
    }, 200, 100);
    w._call("select", ["p1"]);
    return { e: e, w: w, n: e.querySelector('[data-key="p2"]') };
  }
  const al = mountAes("alpha", 0.2);
  ok(al.n.classList.contains("vellumwidget-cond-dim") && al.n.style.getPropertyValue("--vellumwidget-dim-opacity") === "0.2",
    "svg: an alpha if_false dims the non-member to that opacity [" + al.n.getAttribute("style") + "]");
  ok(!al.n.style.fill && !al.n.style.stroke, "svg: an alpha if_false (and the column's per-row values) is not painted as a colour");
  al.w._call("clearSelection");
  ok(!al.n.classList.contains("vellumwidget-cond-dim") && !al.n.style.getPropertyValue("--vellumwidget-dim-opacity"),
    "svg: clearing the selection drops the opacity");
  [["size", 3], ["shape", "square"], ["linewidth", 0.5], ["alpha", 7]].forEach(function (c) {
    const m = mountAes(c[0], c[1]);
    ok(!m.n.style.fill && !m.n.style.stroke && !m.n.classList.contains("vellumwidget-cond-dim"),
      "svg: an if_false of " + JSON.stringify(c[1]) + " on " + c[0] + " is not applied [" + (m.n.getAttribute("style") || "") + "]");
  });
  const sz = mountAes("size", null);
  ok(sz.n.classList.contains("vellumwidget-cond-dim"), "svg: no if_false is still the theme dim, whatever the aesthetic");
  const col = mountAes("fill", "#cccccc");
  ok(/#222222|rgb\(34, 34, 34\)/.test(col.n.style.fill), "svg: a colour aesthetic keeps its per-row colour");

  // An alpha condition's per-row values are opacities, per node.
  function mountRowAlpha(ifFalse, vals) {
    const { el: e, inst: w } = mount({
      svg: svgCV,
      elements: { key: ["p1", "p2"], cond: ["hi:alpha", "hi:alpha"], cond_value: { "hi:alpha": vals } },
      interactions: {
        selections: [{ name: "hi", kind: "point", on: "click", empty: true }],
        conditions: [{ selection: "hi", aes: "alpha", if_false: ifFalse, empty: true, tag: "hi:alpha" }]
      },
      options: { hover: true, select: true, selectMode: "multiple" }
    }, 200, 100);
    return { e: e, w: w, n: (k) => e.querySelector('[data-key="' + k + '"]') };
  }
  const ra = mountRowAlpha(null, ["0.1", "0.6"]);
  ra.w._call("select", ["p1"]);
  ok(ra.n("p2").classList.contains("vellumwidget-cond-dim") && ra.n("p2").style.getPropertyValue("--vellumwidget-dim-opacity") === "0.6" &&
    !ra.n("p2").style.fill && !ra.n("p2").style.stroke,
    "svg: a non-member takes its own per-row opacity, not the theme dim [" + ra.n("p2").getAttribute("style") + "]");
  ok(!ra.n("p1").classList.contains("vellumwidget-cond-dim"), "svg: the member is left as drawn");
  ra.w._call("select", ["p2"]);
  ok(ra.n("p1").style.getPropertyValue("--vellumwidget-dim-opacity") === "0.1" && !ra.n("p2").classList.contains("vellumwidget-cond-dim"),
    "svg: the opacities follow the selection");
  const rb = mountRowAlpha(0.3, [null, "9"]);
  rb.w._call("select", ["p1"]);
  ok(rb.n("p2").style.getPropertyValue("--vellumwidget-dim-opacity") === "0.3",
    "svg: a value that is no opacity falls back to the constant if_false [" + rb.n("p2").getAttribute("style") + "]");
}

// ===================== one element per point, or a fill + stroke twin =====================
// vellum draws a keyed point with a solid fill and an undashed solid stroke as
// ONE element carrying both paints; a dashed stroke, a gradient or pattern
// fill or stroke, a stroke drawn as an outline, or a non-uniform scale keeps a
// fill element followed by a fill="none" stroke twin with the same data-key. The widget must behave
// the same on both: rings fully visible (paint-order: normal), every node of
// the key selected/hovered, and a condition recolouring only the paints a
// node actually uses.
{
  const css = document.getElementById("vellumwidget-style").textContent;
  ok(css.indexOf("paint-order: stroke fill") < 0,
    "no ring rule paints the stroke under the fill (a single element would hide half the ring)");
  ok((css.match(/paint-order: normal;/g) || []).length === 3,
    "hover, selection and focus rings all paint the stroke over the fill");

  const fixtures = {
    single:
      '<circle data-key="s1" cx="10" cy="10" r="3" fill="#ff0000" stroke="#000000" stroke-width="1"/>' +
      '<circle data-key="s2" cx="30" cy="10" r="3" fill="#00ff00" stroke="#000000" stroke-width="1"/>',
    twin:
      '<circle data-key="s1" cx="10" cy="10" r="3" fill="#ff0000"/>' +
      '<circle data-key="s1" cx="10" cy="10" r="3" fill="none" stroke="#000000" stroke-width="1"/>' +
      '<circle data-key="s2" cx="30" cy="10" r="3" fill="#00ff00"/>' +
      '<circle data-key="s2" cx="30" cy="10" r="3" fill="none" stroke="#000000" stroke-width="1"/>'
  };
  Object.keys(fixtures).forEach(function (kind) {
    const { el: e, svg: svgE } = mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
        fixtures[kind] + "</g></svg>",
      elements: [
        { key: "s1", tooltip: "one", cond: ["hi:color"] },
        { key: "s2", tooltip: "two", cond: ["hi:color"] }
      ],
      interactions: {
        selections: [{ name: "hi", kind: "point", on: "hover", empty: true }],
        conditions: [{ selection: "hi", aes: "color", if_false: "#cccccc", empty: true }]
      },
      options: { hover: true, tooltip: true, select: true, selectMode: "multiple" }
    }, 200, 100);
    const s1 = e.querySelectorAll('[data-key="s1"]');
    const s2 = e.querySelectorAll('[data-key="s2"]');
    ok(s1.length === (kind === "single" ? 1 : 2), kind + ": fixture has the expected nodes per key");
    function fireS(type, target) {
      const ev = new window.MouseEvent(type, { bubbles: true, clientX: 10, clientY: 10 });
      Object.defineProperty(ev, "target", { value: target, enumerable: true });
      svgE.dispatchEvent(ev);
    }
    // hover the stroke node (the last one): tooltip + whole-key highlight
    fireS("pointermove", s1[s1.length - 1]);
    ok(e.querySelector(".vellumwidget-tip").textContent === "one", kind + ": hover resolves the key from any of its nodes");
    const grey = function (v) { return v === "rgb(204, 204, 204)" || v === "#cccccc"; };
    if (kind === "single") {
      ok(grey(s2[0].style.fill) && grey(s2[0].style.stroke),
        "single: a condition recolours both the fill and the stroke of the one element");
    } else {
      ok(grey(s2[0].style.fill) && !s2[0].style.stroke,
        "twin: a condition recolours the fill element's fill only");
      ok(!s2[1].style.fill && grey(s2[1].style.stroke),
        "twin: a condition recolours the twin's stroke, never its fill:none");
    }
    ok(!s1[0].style.fill, kind + ": the hovered member keeps its colour");
    fireS("pointerleave", svgE);
    // click selects every node of the key
    fireS("click", s1[0]);
    ok(Array.prototype.every.call(s1, function (n) { return n.classList.contains("vellumwidget-selected"); }),
      kind + ": click selects every node of the key");
    ok(!s2[0].classList.contains("vellumwidget-selected"), kind + ": other keys stay unselected");
  });
}

// A condition with no if_false dims non-members via the theme-dim class (the
// default spotlight).
{
  const svgD =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
    '<path data-key="d1" fill="#f00" d="M5 5h4v4h-4z"/>' +
    '<path data-key="d2" fill="#0f0" d="M20 5h4v4h-4z"/>' +
    "</g></svg>";
  const elD = mount({
    svg: svgD,
    elements: [{ key: "d1", cond: ["hi:color"] }, { key: "d2", cond: ["hi:color"] }],
    interactions: {
      selections: [{ name: "hi", kind: "point", on: "hover", empty: true }],
      conditions: [{ selection: "hi", aes: "color", empty: true }]
    },
    options: { hover: true }
  }, 200, 100).el;
  const svgDE = elD.querySelector("svg");
  const d1 = elD.querySelector('[data-key="d1"]');
  const d2 = elD.querySelector('[data-key="d2"]');
  const evD = new window.MouseEvent("pointermove", { bubbles: true, clientX: 6, clientY: 6 });
  Object.defineProperty(evD, "target", { value: d1, enumerable: true });
  svgDE.dispatchEvent(evD);
  ok(!d1.classList.contains("vellumwidget-cond-dim"), "condition(no if_false): member is not dimmed");
  ok(d2.classList.contains("vellumwidget-cond-dim"), "condition(no if_false): non-member gets the theme-dim class");
}

// ===================== declarative interactivity: filter_by =====================
// A click-driven point selection with a filter_by: clicking an element hides
// every OTHER element (display:none via the cross-filter class); clicking again
// empties the selection and (empty=true) shows everything.
{
  const svgF =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
    '<path data-key="f1" d="M5 5h4v4h-4z"/>' +
    '<path data-key="f2" d="M20 5h4v4h-4z"/>' +
    '<path data-key="f3" d="M35 5h4v4h-4z"/>' +
    "</g></svg>";
  const elF = mount({
    svg: svgF,
    elements: [
      { key: "f1", filt: ["pick"] },
      { key: "f2", filt: ["pick"] },
      { key: "f3", filt: ["pick"] }
    ],
    interactions: {
      selections: [{ name: "pick", kind: "point", on: "click", empty: true }],
      filters: [{ selection: "pick" }]
    },
    options: { select: true, hover: true, selectMode: "multiple" }
  }, 200, 100).el;
  const svgFE = elF.querySelector("svg");
  const f1 = elF.querySelector('[data-key="f1"]');
  const f2 = elF.querySelector('[data-key="f2"]');
  const f3 = elF.querySelector('[data-key="f3"]');
  function clickF(target) {
    const ev = new window.MouseEvent("click", { bubbles: true, clientX: 6, clientY: 6 });
    Object.defineProperty(ev, "target", { value: target, enumerable: true });
    svgFE.dispatchEvent(ev);
  }
  ok(!f2.classList.contains("vellumwidget-filtered"), "filter_by: empty selection shows everything");
  clickF(f1);
  ok(!f1.classList.contains("vellumwidget-filtered"), "filter_by: the selected element stays shown");
  ok(
    f2.classList.contains("vellumwidget-filtered") && f3.classList.contains("vellumwidget-filtered"),
    "filter_by: non-members are hidden"
  );
  clickF(f1);
  ok(
    !f2.classList.contains("vellumwidget-filtered") && !f3.classList.contains("vellumwidget-filtered"),
    "filter_by: clearing the selection shows everything again"
  );
}

// ============ declarative interactivity: cross-view filter ============
// Two composition cells with per-cell-unique keys sharing a `join` id. A point
// selection in cell A, filter_by in cell B. Clicking a point in A hides only cell
// B's non-matching rows (matched by join) — cell A (the source) stays fully shown.
{
  const svgX =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<g data-vellum-panel="panel-a">' +
    '<path data-key="s1:1" d="M5 5h4v4h-4z"/>' +
    '<path data-key="s1:2" d="M20 5h4v4h-4z"/>' +
    '<path data-key="s1:3" d="M35 5h4v4h-4z"/></g>' +
    '<g data-vellum-panel="panel-b">' +
    '<path data-key="s2:1" d="M5 50h4v4h-4z"/>' +
    '<path data-key="s2:2" d="M20 50h4v4h-4z"/>' +
    '<path data-key="s2:3" d="M35 50h4v4h-4z"/></g></svg>';
  const elX = mount({
    svg: svgX,
    elements: [
      { key: "s1:1", join: "1" }, { key: "s1:2", join: "2" }, { key: "s1:3", join: "3" },
      { key: "s2:1", join: "1", filt: ["br"] },
      { key: "s2:2", join: "2", filt: ["br"] },
      { key: "s2:3", join: "3", filt: ["br"] }
    ],
    interactions: {
      selections: [{ name: "br", kind: "point", on: "click", empty: true }],
      filters: [{ selection: "br" }]
    },
    options: { select: true, hover: true, selectMode: "multiple" }
  }, 200, 200).el;
  const svgXE = elX.querySelector("svg");
  const q = (k) => elX.querySelector('[data-key="' + k + '"]');
  function clickX(k) {
    const ev = new window.MouseEvent("click", { bubbles: true, clientX: 6, clientY: 6 });
    Object.defineProperty(ev, "target", { value: q(k), enumerable: true });
    svgXE.dispatchEvent(ev);
  }
  clickX("s1:2"); // select join "2" in the source cell A
  ok(!q("s1:1").classList.contains("vellumwidget-filtered") &&
     !q("s1:3").classList.contains("vellumwidget-filtered"),
    "cross-view: the source cell stays fully shown");
  ok(q("s2:1").classList.contains("vellumwidget-filtered") &&
     q("s2:3").classList.contains("vellumwidget-filtered"),
    "cross-view: the filtered cell hides rows whose join is not selected");
  ok(!q("s2:2").classList.contains("vellumwidget-filtered"),
    "cross-view: the filtered cell keeps the row matching the selection's join");
  clickX("s1:2"); // clear
  ok(!q("s2:1").classList.contains("vellumwidget-filtered"),
    "cross-view: clearing the selection restores the filtered cell");
}

// --- graph neighbour highlighting (select_neighbours preset) ---------------
// Triangle a-b-c plus a pendant d off c. Edges carry source/target endpoint keys.
{
  const gsvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">' +
    '<g data-vellum-panel="panel-1-1">' +
    '<path data-key="e1" d="M0 0L10 10"/>' +
    '<path data-key="e2" d="M10 10L20 0"/>' +
    '<path data-key="e3" d="M20 0L0 0"/>' +
    '<path data-key="e4" d="M20 0L30 30"/>' +
    '<circle data-key="a" cx="0" cy="0" r="3"/>' +
    '<circle data-key="b" cx="10" cy="10" r="3"/>' +
    '<circle data-key="c" cx="20" cy="0" r="3"/>' +
    '<circle data-key="d" cx="30" cy="30" r="3"/>' +
    "</g></svg>";
  const edges = [
    { key: "e1", source: "a", target: "b" },
    { key: "e2", source: "b", target: "c" },
    { key: "e3", source: "c", target: "a" },
    { key: "e4", source: "c", target: "d" }
  ];
  const nodes = [{ key: "a" }, { key: "b" }, { key: "c" }, { key: "d" }];
  const nbrSel = { name: "nbr", kind: "point", on: "hover", expand: { mode: "neighbours", degree: 1, edges: true } };

  const sortJSON = (xs) => JSON.stringify(xs.slice().sort());

  // degree-1 preset
  const { el: elG, inst: instG } = mount({
    svg: gsvg,
    elements: nodes.concat(edges),
    interactions: { selections: [nbrSel] },
    options: { tooltip: true, hover: true, select: true }
  }, 300, 300);
  const T = instG._test;
  const adj = T.graphAdjacency();
  ok(adj.neighbourExpand && adj.neighbourExpand.degree === 1, "select_neighbours enables the neighbourhood projection");
  ok(adj.edgeEndpoints.e1 && adj.edgeEndpoints.e1[0] === "a" && adj.edgeEndpoints.e1[1] === "b", "edge endpoints reconstructed");
  ok(sortJSON(adj.incidentEdges.c) === sortJSON(["e2", "e3", "e4"]), "node c's incident edges reconstructed");
  ok(sortJSON(T.linkedKeys("c")) === sortJSON(["a", "b", "c", "d", "e2", "e3", "e4"]), "hover node -> node + incident edges + neighbour nodes");
  ok(sortJSON(T.linkedKeys("e1")) === sortJSON(["a", "b", "e1"]), "hover edge -> the edge + its two endpoints");
  // a hovered node dims the rest and highlights its neighbourhood in the DOM
  const evc = new window.MouseEvent("pointermove", { bubbles: true, clientX: 20, clientY: 20 });
  Object.defineProperty(evc, "target", { value: elG.querySelector('[data-key="c"]'), enumerable: true });
  elG.querySelector("svg").dispatchEvent(evc);
  const hl = Array.from(elG.querySelectorAll(".vellumwidget-hl")).map((n) => n.getAttribute("data-key")).sort();
  ok(sortJSON(hl) === sortJSON(["a", "b", "c", "d", "e2", "e3", "e4"]), "DOM highlights the whole neighbourhood on node hover");
  ok(elG.classList.contains("vellumwidget-hovering"), "root dims non-neighbourhood elements");

  // edges = FALSE excludes incident edges
  const instN = mount({
    svg: gsvg,
    elements: nodes.concat(edges),
    interactions: { selections: [{ name: "nbr", kind: "point", on: "hover", expand: { mode: "neighbours", degree: 1, edges: false } }] },
    options: { hover: true }
  }, 300, 300).inst;
  ok(sortJSON(instN._test.linkedKeys("c")) === sortJSON(["a", "b", "c", "d"]), "edges = FALSE highlights only nodes");

  // degree 2 from a reaches d (a-c-d)
  const instD = mount({
    svg: gsvg,
    elements: nodes.concat(edges),
    interactions: { selections: [{ name: "nbr", kind: "point", on: "hover", expand: { mode: "neighbours", degree: 2, edges: false } }] },
    options: { hover: true }
  }, 300, 300).inst;
  ok(instD._test.linkedKeys("a").indexOf("d") !== -1, "degree = 2 reaches neighbours-of-neighbours");

  // without the preset, a graph node hover stays single-element
  const instP = mount({ svg: gsvg, elements: nodes.concat(edges), options: { hover: true } }, 300, 300).inst;
  ok(sortJSON(instP._test.linkedKeys("c")) === sortJSON(["c"]), "no select_neighbours -> node hover highlights only itself");
  ok(instP._test.graphAdjacency().neighbourExpand === null, "no preset -> no neighbourhood projection");
}

// ============ condition() in another cell follows the brush by join ============
{
  const ax = (lo, hi) => ({ type: "continuous", transform: "identity", data_lo: lo, data_hi: hi, native_lo: lo, native_hi: hi });
  const { el: e, inst } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300">' +
      '<path data-key="cell-1:a" fill="#000" d="M30 100h4v4z"/><path data-key="cell-1:b" fill="#000" d="M250 100h4v4z"/>' +
      '<path data-key="cell-2:a" fill="#f00" d="M400 100h4v4z"/><path data-key="cell-2:b" fill="#f00" d="M500 100h4v4z"/></svg>',
    elements: [
      { key: "cell-1:a", join: "a", x0: 30, y0: 100, x1: 34, y1: 104, ix: 1 },
      { key: "cell-1:b", join: "b", x0: 250, y0: 100, x1: 254, y1: 104, ix: 9 },
      { key: "cell-2:a", join: "a", x0: 400, y0: 100, x1: 404, y1: 104, cond: ["br:color"] },
      { key: "cell-2:b", join: "b", x0: 500, y0: 100, x1: 504, y1: 104, cond: ["br:color"] }
    ],
    panels: [
      { name: "cell-1-panel-1-1", cell: "cell-1", px0: 20, py0: 10, px1: 280, py1: 290, x: ax(0, 10), y: ax(0, 10) },
      { name: "cell-2-panel-1-1", cell: "cell-2", px0: 320, py0: 10, px1: 580, py1: 290, x: ax(0, 10), y: ax(0, 10) }
    ],
    interactions: {
      selections: [{ name: "br", kind: "interval", on: "x", region: "rect", empty: true, encodings: "x", cells: ["cell-1"] }],
      conditions: [{ selection: "br", aes: "color", if_false: "#cccccc", empty: true }], filters: []
    },
    options: { hover: true, select: true, brush: true, selectMode: "multiple" }
  }, 600, 300);
  const q = (k) => e.querySelector('[data-key="' + k + '"]');
  const grey = (n) => n.style.fill === "rgb(204, 204, 204)" || n.style.fill === "#cccccc";
  const r = inst._test.brushInterval({ x0: 21, y0: 50, x1: 100, y1: 150 }); // cell 1, data 0..3
  ok(r && JSON.stringify(r.keys) === '["cell-1:a"]', "the brush's members are cell 1's (" + JSON.stringify(r && r.keys) + ")");
  ok(!grey(q("cell-2:a")) && grey(q("cell-2:b")),
    "condition() in cell 2 keeps the brushed rows' twin and dims the rest");
  inst._test.clearSelection();
  ok(!grey(q("cell-2:a")) && !grey(q("cell-2:b")), "clearing the brush restores cell 2");
}

// ============ a hover re-runs only hover-driven conditions, on the keys that flipped ============
{
  function mountC(on, n) {
    let svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g data-vellum-panel="panel-1-1">';
    const els = [];
    for (let i = 0; i < n; i++) { svg += '<path data-key="k' + i + '" fill="#f00" d="M' + i * 10 + ' 0h4v4h-4z"/>'; els.push({ key: "k" + i, cond: ["c:color"], x0: i * 10, y0: 0, x1: i * 10 + 4, y1: 4 }); }
    svg += "</g></svg>";
    const m = mount({ svg: svg, elements: els, options: { hover: true, select: true, selectMode: "multiple" },
      interactions: { selections: [{ name: "c", kind: "point", on: on, empty: true }], conditions: [{ selection: "c", aes: "color", if_false: "#cccccc", empty: true }] } }, 100, 100);
    return m;
  }
  const hoverOn = (m, k) => fireOn(m.el.querySelector("svg"), "pointermove", m.el.querySelector('[data-key="' + k + '"]'));
  const fills = (m) => Array.from(m.el.querySelectorAll("[data-key]")).map((n) => n.style.fill || "-").join(",");
  // which marks (k0, k1, ...; a selected one is raised in the DOM) carry the
  // condition colour: g (greyed) or - (as drawn)
  const greyed = (m) => Array.from(m.el.querySelectorAll("[data-key]")).map((_, i) => (m.el.querySelector('[data-key="k' + i + '"]').style.fill ? "g" : "-")).join("");
  const tl = window.DOMTokenList.prototype, origRemove = tl.remove;
  let clears = 0;
  tl.remove = function () { if (arguments[0] === "vellumwidget-cond-dim") clears++; return origRemove.apply(this, arguments); };
  try {
    // a click-driven condition: hovering never restyles
    const C = mountC("click", 6);
    C.inst._call("select", ["k1"]);
    const clickFills = fills(C);
    clears = 0;
    hoverOn(C, "k3"); hoverOn(C, "k4");
    ok(clears === 0 && fills(C) === clickFills, "hovering leaves a click-driven condition alone (" + clears + " node passes)");
    // a hover-driven condition: each move restyles only the keys whose membership flipped
    const H = mountC("hover", 6);
    hoverOn(H, "k2");
    ok(greyed(H) === "gg-ggg", "a hover condition greys every mark but the hovered one (" + greyed(H) + ")");
    clears = 0;
    hoverOn(H, "k4");
    ok(clears === 2, "moving the hover restyles the two marks that flipped (" + clears + ")");
    ok(greyed(H) === "gggg-g", "and the styling follows the hover (" + greyed(H) + ")");
    H.inst._call("select", ["k0"]);
    ok(greyed(H) === "gggg-g", "a click selection leaves the hover condition as it was (" + greyed(H) + ")");
  } finally {
    tl.remove = origRemove;
  }
}

finish();
