// Hover: tooltips, highlight, unified hover, the overlay for large scenes and
// pointer calibration (srcts/features/hover.ts).
"use strict";
const { ok, window, document, widgetDef, T, mount, fireOn, svg2paths, finish } = require("./harness");

ok(widgetDef && widgetDef.name === "vellumwidget", "bundle registers the vellumwidget widget");
ok(typeof widgetDef.factory === "function", "widget exposes a factory");

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
  '<g data-vellum-panel="panel-1-1">' +
  '<path data-key="a" d="M10 10h5v5h-5z"/>' +
  '<path data-key="b" d="M40 10h5v5h-5z"/>' +
  '<path data-key="b" d="M40 10h5v5h-5z"/>' + // same datum drawn twice (fill+stroke)
  '<rect x="0" y="0" width="200" height="100" fill="none"/>' + // un-keyed decoration
  "</g></svg>";

const { el, inst } = mount({
  svg: svg,
  elements: [
    { key: "a", tooltip: "Alpha", hover_group: "g1" },
    { key: "b", tooltip: "Beta", hover_group: "g1" }
  ],
  options: { tooltip: true, hover: true, select: true, selectMode: "multiple" }
}, 400, 300);

const root = el;
const svgEl = el.querySelector("svg");
const aPaths = el.querySelectorAll('[data-key="a"]');
const bPaths = el.querySelectorAll('[data-key="b"]');
const tip = el.querySelector(".vellumwidget-tip");

ok(!!svgEl, "svg mounted into the widget");
ok(document.getElementById("vellumwidget-style") !== null, "namespaced <style> injected once");

function fire(type, target) {
  const ev = new window.MouseEvent(type, { bubbles: true, clientX: 20, clientY: 20 });
  Object.defineProperty(ev, "target", { value: target, enumerable: true });
  svgEl.dispatchEvent(ev);
}

// --- hover -> tooltip + highlight (hover_group links a and b) ---
fire("pointermove", aPaths[0]);
ok(tip.textContent === "Alpha", "hover shows the element's tooltip text");
ok(tip.classList.contains("vellumwidget-show"), "tooltip becomes visible on hover");
ok(root.classList.contains("vellumwidget-hovering"), "root enters hovering mode (dims others)");
ok(aPaths[0].classList.contains("vellumwidget-hl"), "hovered element is highlighted");
ok(
  bPaths[0].classList.contains("vellumwidget-hl") && bPaths[1].classList.contains("vellumwidget-hl"),
  "all elements sharing the hover_group are highlighted"
);

// --- hover off -> clear ---
fire("pointerleave", svgEl);
ok(!tip.classList.contains("vellumwidget-show"), "tooltip hides on mouseleave");
ok(!root.classList.contains("vellumwidget-hovering"), "hovering mode cleared");
ok(el.querySelectorAll(".vellumwidget-hl").length === 0, "highlight classes cleared");

// --- click -> select. "a" and "b" share hover_group "g1", so a click projects
//     to the whole group (field projection): every path of both keys selects. ---
fire("click", bPaths[0]);
ok(
  bPaths[0].classList.contains("vellumwidget-selected") && bPaths[1].classList.contains("vellumwidget-selected"),
  "click selects every path of the clicked key"
);
ok(aPaths[0].classList.contains("vellumwidget-selected"), "click projects selection across the shared hover_group");

// --- click again -> deselect the whole projected group ---
fire("click", bPaths[0]);
ok(el.querySelectorAll(".vellumwidget-selected").length === 0, "clicking a selected element deselects the group");

// --- tooltip falls back to the key when no tooltip text is provided ---
const { el: el2, svg: svg2 } = mount({
  svg: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><path data-key="k9" d="M1 1h2v2z"/></svg>',
  elements: [{ key: "k9" }],
  options: { tooltip: true, hover: true, select: true, selectMode: "multiple" }
});
const ev2 = new window.MouseEvent("pointermove", { bubbles: true });
Object.defineProperty(ev2, "target", { value: el2.querySelector('[data-key="k9"]') });
svg2.dispatchEvent(ev2);
ok(el2.querySelector(".vellumwidget-tip").textContent === "k9", "tooltip defaults to the data key");

// --- a text mark without a tooltip shows no key; over a bar, the bar's ---
{
  const { el: e, inst: iLabel, svg: svgLabel } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">' +
      '<path data-key="bar1" d="M10 10h20v80h-20z"/>' +
      '<text data-key="p1-1:l2:1" x="12" y="50">3</text>' +
      '<text data-key="p1-1:l2:2" x="60" y="50">5</text>' +
      '<text data-key="lab3" x="14" y="70">c</text></svg>',
    elements: [
      { key: "bar1", mark: "rect", tooltip: "Bar one", x0: 10, y0: 10, x1: 30, y1: 90 },
      { key: "p1-1:l2:1", mark: "text", x0: 12, y0: 44, x1: 20, y1: 52 },
      { key: "p1-1:l2:2", mark: "text", x0: 60, y0: 44, x1: 68, y1: 52 },
      // a label with a data_id (its own key): a mark like any other
      { key: "lab3", mark: "text", x0: 14, y0: 64, x1: 22, y1: 72 }
    ],
    options: { tooltip: true, hover: true, select: true, selectMode: "multiple" }
  });
  const tipLabel = e.querySelector(".vellumwidget-tip");
  const hoverLabel = (k, x, y) => {
    const ev = new window.MouseEvent("pointermove", { bubbles: true, clientX: x, clientY: y });
    Object.defineProperty(ev, "target", { value: e.querySelector('[data-key="' + k + '"]') });
    svgLabel.dispatchEvent(ev);
  };
  // the mark a tip-less label passes the hover to (jsdom lays nothing out, so
  // the client -> scene step is covered by the browser test)
  const notText = (k) => k.indexOf("p1-1:l2:") === 0;
  ok(iLabel._test.markUnder(16, 48, notText) === "bar1", "the bar is under the first label");
  ok(iLabel._test.markUnder(64, 48, notText) === null, "nothing is under the second label");
  ok(iLabel._test.markUnder(16, 48, () => false) === "p1-1:l2:1", "the topmost mark wins");
  hoverLabel("p1-1:l2:2", 64, 48);
  ok(!tipLabel.classList.contains("vellumwidget-show"), "a tip-less label over nothing shows no tooltip");
  ok(tipLabel.textContent !== "p1-1:l2:2", "its key is never the tooltip");
  ok(e.querySelector('[data-key="p1-1:l2:2"]').classList.contains("vellumwidget-hl"),
    "the label itself is still hovered");
  hoverLabel("lab3", 18, 68);
  ok(tipLabel.textContent === "lab3" && tipLabel.classList.contains("vellumwidget-show"),
    "a label with a data_id shows its key, as before (" + tipLabel.textContent + ")");
  ok(e.querySelector('[data-key="lab3"]').classList.contains("vellumwidget-hl") &&
    !e.querySelector('[data-key="bar1"]').classList.contains("vellumwidget-hl"),
    "a label with a data_id is hovered itself, over the bar");
  ok(T.isAutoKey("p1-1:l2:3") && T.isAutoKey("cell-2:p1-1:l1:4") && !T.isAutoKey("lab3") && !T.isAutoKey("p1"),
    "vellumplot's made-up keys are told from data_ids");
}

// ============ large-scene hover dims via overlay (O(hovered)) ============
// Above DIM_OVERLAY_MIN, hover must NOT toggle the O(n) `vellumwidget-hovering` dim
// rule; instead the holder is dimmed once and the hovered mark is cloned crisp into
// the overlay layer.
{
  const key = [], x0 = [], y0 = [], x1 = [], y1 = [];
  for (let i = 0; i < 2500; i++) { key.push("k" + i); x0.push(i); y0.push(0); x1.push(i + 1); y1.push(1); }
  const eBig = mount({
    // Only two marks are actually drawn in the SVG; the 2500 elements just push the
    // widget into large-dim mode (the overlay clones whichever hovered node exists).
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<path data-key="k0" d="M10 10h5v5z"/><path data-key="k1" d="M40 10h5v5z"/></svg>',
    elements: { key: key, x0: x0, y0: y0, x1: x1, y1: y1, tooltip: key },
    options: { tooltip: true, hover: true, select: true, selectMode: "multiple" }
  }, 200, 100).el;
  const holderBig = eBig.querySelector(".vellumwidget-svg-holder");
  const dimBig = eBig.querySelector(".vellumwidget-dim-layer");
  ok(!!dimBig, "large-dim: an overlay layer is present");
  fireOn(eBig.querySelector("svg"), "pointermove", eBig.querySelector('[data-key="k0"]'));
  ok(!eBig.classList.contains("vellumwidget-hovering"),
    "large-dim: hover does NOT add the O(n) vellumwidget-hovering dim class");
  ok(holderBig.style.opacity === "0.28", "large-dim: the holder is dimmed once on hover");
  ok(dimBig.childNodes.length === 1, "large-dim: the hovered mark is cloned into the overlay (crisp)");
  fireOn(eBig.querySelector("svg"), "pointerleave", eBig.querySelector("svg"));
  ok(holderBig.style.opacity === "" && dimBig.childNodes.length === 0,
    "large-dim: leaving clears the dim and empties the overlay");

  // Structural guard against the ring-offset bug: the feedback overlay must live
  // in the shrink-to-fit `.vellumwidget-stage` alongside the holder, NOT directly
  // in the root. htmlwidgets stamps an explicit (often taller) height on the root;
  // if the overlay filled the root instead of the svg box, its viewBox would
  // letterbox and every hover/select ring would draw offset from the real mark.
  const stageBig = eBig.querySelector(".vellumwidget-stage");
  ok(!!stageBig, "stage: a shrink-to-fit stage wraps the svg + overlays");
  ok(stageBig.parentNode === eBig, "stage: the stage is a direct child of the root");
  ok(holderBig.parentNode === stageBig && dimBig.parentNode === stageBig,
    "stage: the holder and the feedback overlay share the stage (so the overlay tracks the svg box, not the root)");
}

// ===================== unified hover (hover_mode "x"/"y") + crosshair =====================
{
  // Two series (s, t) at two x positions (10, 50); s marks sit high, t marks low.
  const svgU =
    '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="50" viewBox="0 0 60 50">' +
    '<path data-key="s1" d="M8 5h4v4z"/><path data-key="t1" d="M8 40h4v4z"/>' +
    '<path data-key="s2" d="M48 5h4v4z"/><path data-key="t2" d="M48 40h4v4z"/></svg>';
  const elemsU = [
    { key: "s1", tooltip: "s@10", x0: 8, y0: 5, x1: 12, y1: 9 },
    { key: "t1", tooltip: "t@10", x0: 8, y0: 40, x1: 12, y1: 44 },
    { key: "s2", tooltip: "s@50", x0: 48, y0: 5, x1: 52, y1: 9 },
    { key: "t2", tooltip: "t@50", x0: 48, y0: 40, x1: 52, y1: 44 }
  ];
  const elU = mount({
    svg: svgU, elements: elemsU,
    options: {
      tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true,
      nearest: true, selectMode: "multiple", hoverMode: "x", crosshair: true
    }
  }).el;
  const svgUEl = elU.querySelector("svg");
  const tipU = elU.querySelector(".vellumwidget-tip");

  // hover the top-left mark (x=10 column): both series' marks at x=10 highlight.
  fireOn(svgUEl, "pointermove", elU.querySelector('[data-key="s1"]'));
  ok(
    elU.querySelector('[data-key="s1"]').classList.contains("vellumwidget-hl") &&
      elU.querySelector('[data-key="t1"]').classList.contains("vellumwidget-hl"),
    "unified x: the whole x-column (both series at that x) is highlighted"
  );
  ok(
    !elU.querySelector('[data-key="s2"]').classList.contains("vellumwidget-hl") &&
      !elU.querySelector('[data-key="t2"]').classList.contains("vellumwidget-hl"),
    "unified x: the neighbouring x-column is not highlighted"
  );
  ok(
    tipU.textContent.indexOf("s@10") !== -1 && tipU.textContent.indexOf("t@10") !== -1,
    "unified x: the tooltip lists every mark in the column (one combined box)"
  );
  const chLayer = elU.querySelector(".vellumwidget-crosshair-layer");
  ok(!!chLayer, "crosshair: the crosshair overlay layer is present");
  ok(
    elU.querySelectorAll(".vellumwidget-crosshair-line").length === 1,
    "crosshair: unified x draws a single (vertical) guide rule"
  );
  // hover off -> crosshair + highlight clear
  fireOn(svgUEl, "pointerleave", svgUEl);
  ok(elU.querySelectorAll(".vellumwidget-crosshair-line").length === 0, "crosshair: cleared on hover-out");
  ok(elU.querySelectorAll(".vellumwidget-hl").length === 0, "unified x: highlight cleared on hover-out");
}
{
  // Exercise the column + nearest-axis helpers directly via the test seam.
  const iH = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="50" viewBox="0 0 60 50">' +
      '<path data-key="s1" d="M8 5h4v4z"/><path data-key="t1" d="M8 40h4v4z"/>' +
      '<path data-key="s2" d="M48 5h4v4z"/><path data-key="t2" d="M48 40h4v4z"/></svg>',
    elements: {
      key: ["s1", "t1", "s2", "t2"],
      x0: [8, 8, 48, 48], y0: [5, 40, 5, 40], x1: [12, 12, 52, 52], y1: [9, 44, 9, 44]
    },
    options: { hover: true, select: true, selectMode: "multiple", hoverMode: "x", crosshair: true }
  }).inst;
  ok(iH._test.hoverMode() === "x", "options: hoverMode round-trips into the runtime");
  ok(
    JSON.stringify(iH._test.columnKeys("s1", "x").sort()) === JSON.stringify(["s1", "t1"]),
    "columnKeys(x): groups the marks sharing an x, excludes the other column"
  );
  ok(
    JSON.stringify(iH._test.columnKeys("s1", "y").sort()) === JSON.stringify(["s1", "s2"]),
    "columnKeys(y): groups the marks sharing a y"
  );
  const nx = iH._test.nearestAxisKey("x", 11);
  ok(nx === "s1" || nx === "t1", "nearestAxisKey(x): seeds off the nearest x-position");
  const ny = iH._test.nearestAxisKey("x", 49);
  ok(ny === "s2" || ny === "t2", "nearestAxisKey(x): far cursor seeds the other column");
}
{
  // closest mode + crosshair -> a full cross (two rules) through the mark.
  const elX = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30"><path data-key="a" d="M10 10h5v5z"/></svg>',
    elements: [{ key: "a", tooltip: "A", x0: 10, y0: 10, x1: 15, y1: 15 }],
    options: { tooltip: true, hover: true, select: true, nearest: true, selectMode: "multiple", crosshair: true }
  }).el;
  fireOn(elX.querySelector("svg"), "pointermove", elX.querySelector('[data-key="a"]'));
  ok(
    elX.querySelectorAll(".vellumwidget-crosshair-line").length === 2,
    "crosshair: closest mode draws a full cross (vertical + horizontal)"
  );
  ok(elX.querySelector(".vellumwidget-tip").textContent === "A", "closest mode: single-mark tooltip unchanged");
}

// ===================== hover fast path: unchanged hover keys =====================
{
  const { el: e, inst: i, svg: sv } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
      '<g data-vellum-panel="panel-1-1"><path data-key="a" fill="#ff0000" d="M1 1h9v9z"/>' +
      '<path data-key="b" fill="#00ff00" d="M40 1h9v9z"/></g></svg>',
    elements: [{ key: "a", tooltip: "A", cond: ["hi:color"] }, { key: "b", tooltip: "B", cond: ["hi:color"] }],
    interactions: {
      selections: [{ name: "hi", kind: "point", on: "hover", empty: true }],
      conditions: [{ selection: "hi", aes: "color", if_false: "#cccccc", empty: true }]
    },
    options: { tooltip: true, hover: true }
  }, 200, 100);
  const tp = e.querySelector(".vellumwidget-tip");
  const a = e.querySelector('[data-key="a"]');
  const b = e.querySelector('[data-key="b"]');
  fireOn(sv, "pointermove", a, { clientX: 5, clientY: 20 });
  ok(tp.textContent === "A" && a.classList.contains("vellumwidget-hl") && b.style.fill,
    "hover fast path: the first move over a mark does the full hover pass");
  // Mark the drawn state; a second move over the same mark must leave it alone.
  tp.innerHTML = "sentinel";
  b.style.fill = "#123456";
  const tf0 = tp.style.transform;
  fireOn(sv, "pointermove", a, { clientX: 9, clientY: 20 });
  ok(tp.textContent === "sentinel", "hover fast path: same hovered key does not rebuild the tooltip");
  ok(b.style.fill === "rgb(18, 52, 86)" || b.style.fill === "#123456",
    "hover fast path: same hovered key does not re-run the condition pass");
  ok(tp.style.transform !== tf0 && /translate\(9px/.test(tp.style.transform),
    "hover fast path: the tooltip still follows the pointer");
  // A different mark redoes everything.
  fireOn(sv, "pointermove", b, { clientX: 45, clientY: 20 });
  ok(tp.textContent === "B" && b.classList.contains("vellumwidget-hl") && !a.classList.contains("vellumwidget-hl"),
    "hover fast path: a new hovered key redraws the highlight and tooltip");
  ok(!b.style.fill && (a.style.fill === "rgb(204, 204, 204)" || a.style.fill === "#cccccc"),
    "hover fast path: a new hovered key re-runs the conditions");
  // A view change invalidates the fast path (crosshair/overlay depend on the view).
  tp.innerHTML = "sentinel";
  i._test.setView({ x: 0, y: 0, w: 30, h: 15 });
  fireOn(sv, "pointermove", b, { clientX: 46, clientY: 20 });
  ok(tp.textContent === "B", "hover fast path: a view change forces a full redraw on the next move");
  // Leaving clears once; leaving again with nothing hovered is a no-op.
  fireOn(sv, "pointerleave", sv);
  ok(!tp.classList.contains("vellumwidget-show") && e.querySelectorAll(".vellumwidget-hl").length === 0 && !a.style.fill,
    "hover fast path: leaving clears the hover");
  a.classList.add("vellumwidget-hl"); // stand-in for state a redundant clear would sweep
  fireOn(sv, "pointerleave", sv);
  ok(a.classList.contains("vellumwidget-hl"), "hover fast path: clearHover is skipped when nothing is hovered");
  a.classList.remove("vellumwidget-hl");
  // After a clear, hovering the same mark again does the full pass.
  fireOn(sv, "pointermove", b, { clientX: 45, clientY: 20 });
  ok(tp.classList.contains("vellumwidget-show") && b.classList.contains("vellumwidget-hl"),
    "hover fast path: re-entering the same mark after a clear redraws it");
}

// ============ hover coordinate mapping under CSS scaling ============
// An svg with width/height attributes that is CSS-scaled (the widget's
// max-width:100%) must still snap hover to the mark under the cursor. The
// pointer is mapped through getBoundingClientRect + viewBox, not
// getScreenCTM(), which can report the attribute-based scale rather than the
// rendered one and so under-map the pointer toward the top-left.
{
  const svgZ =
    '<svg xmlns="http://www.w3.org/2000/svg" width="576" height="384" viewBox="0 0 576 384">' +
    '<g data-vellum-panel="p"><g data-vellum-pan="p">' +
    '<rect data-key="A" x="46" y="46" width="8" height="8"/>' +
    '<rect data-key="B" x="284" y="188" width="8" height="8"/>' +
    '<rect data-key="C" x="520" y="330" width="8" height="8"/>' +
    "</g></g></svg>";
  const elZ = mount({
    svg: svgZ,
    elements: [
      { key: "A", x0: 46, y0: 46, x1: 54, y1: 54 },
      { key: "B", x0: 284, y0: 188, x1: 292, y1: 196 },
      { key: "C", x0: 520, y0: 330, x1: 528, y1: 338 }
    ],
    options: { hover: true, tooltip: true, nearest: true }
  }, 576, 384).el;
  const svgZE = elZ.querySelector("svg");
  // Simulate a render scaled to 0.5: each mark's DOM node reports its true scaled
  // screen rect (scene coord * 0.5). A "buggy" svg getScreenCTM / rect that implies
  // scale 1 would offset hover toward the top-left; the calibrated hit-test (fit
  // screen<->bbox from the marks themselves) is immune. The dots' bbox centres are
  // 50, 288, 520 -> screen 25, 144, 260.
  const rectFor = (cx, cy) => () => ({ left: cx * 0.5 - 2, top: cy * 0.5 - 2, width: 4, height: 4, right: cx * 0.5 + 2, bottom: cy * 0.5 + 2 });
  elZ.querySelector('[data-key="A"]').getBoundingClientRect = rectFor(50, 50);
  elZ.querySelector('[data-key="B"]').getBoundingClientRect = rectFor(288, 192);
  elZ.querySelector('[data-key="C"]').getBoundingClientRect = rectFor(520, 330);
  // a misleading svg box (implies scale 1) — the calibration must ignore it
  svgZE.getBoundingClientRect = () => ({ left: 0, top: 0, width: 576, height: 384, right: 576, bottom: 384 });
  // cursor over dot B: scene centre (288,192) rendered at 0.5 -> client (144,96)
  const evZ = new window.MouseEvent("pointermove", { bubbles: true, clientX: 144, clientY: 96 });
  Object.defineProperty(evZ, "target", { value: svgZE, enumerable: true }); // open space -> nearest scan
  svgZE.dispatchEvent(evZ);
  const hlZ = Array.from(elZ.querySelectorAll(".vellumwidget-hl")).map((n) => n.getAttribute("data-key"));
  ok(hlZ.length === 1 && hlZ[0] === "B",
    "hover on a CSS-scaled svg snaps to the mark under the cursor (not offset top-left)");
}

// --- hover calibration: per panel, data marks only, cached ----------
// jsdom has no layout, so every mark's getBoundingClientRect is stubbed with the
// screen rect a real browser would report, and counted to check the cache.
{
  const svgCal =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100">' +
    '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)"><g data-vellum-pan="panel-1-1">' +
    '<rect data-key="a1" x="59" y="29" width="2" height="2"/><rect data-key="a2" x="139" y="69" width="2" height="2"/></g></g>' +
    '<g data-vellum-panel="panel-1-2" clip-path="url(#c1)"><g data-vellum-pan="panel-1-2">' +
    '<rect data-key="b1" x="259" y="29" width="2" height="2"/><rect data-key="b2" x="339" y="69" width="2" height="2"/></g></g>' +
    '<rect data-key="sw" x="389" y="4" width="2" height="2"/>' + // legend swatch, outside the panels
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-x-5"><text x="20" y="4" transform="matrix(1 0 0 1 220 90)" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g></svg>';
  const lin = (hi) => ({ type: "continuous", transform: "identity", data_lo: 0, data_hi: hi, native_lo: 0, native_hi: hi });
  const { el: eCal, inst: iCal, svg: svgCalE } = mount({
    svg: svgCal,
    elements: {
      key: ["a1", "a2", "b1", "b2", "sw"], mark: ["point", "point", "point", "point", "point"],
      legend_for: [null, null, null, null, "s1"],
      x0: [59, 139, 259, 339, 389], y0: [29, 69, 29, 69, 4], x1: [61, 141, 261, 341, 391], y1: [31, 71, 31, 71, 6]
    },
    panels: [
      { name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90, x: lin(100), y: lin(50) },
      { name: "panel-1-2", px0: 220, py0: 10, px1: 380, py1: 90, x: lin(100), y: lin(50) }
    ],
    options: { axisZoom: true, hover: true, zoom: true, nearest: true }
  }, 400, 100);
  let svgW = 400;
  svgCalE.getBoundingClientRect = () => ({ left: 0, top: 0, width: svgW, height: 100, right: svgW, bottom: 100 });
  ok(iCal._test.axisZoomActive() === true, "calibration: the two-facet fixture is axis-zoomable");
  // Each data mark is drawn at T_i(scene) of its own panel; the legend never moves.
  let T = [{ sx: 1, tx: 0, sy: 1, ty: 0 }, { sx: 1, tx: 0, sy: 1, ty: 0 }];
  let rectCalls = 0;
  const stub = (key, cx, cy, panel) => {
    eCal.querySelector('[data-key="' + key + '"]').getBoundingClientRect = () => {
      rectCalls++;
      const t = panel == null ? { sx: 1, tx: 0, sy: 1, ty: 0 } : T[panel];
      const x = t.sx * cx + t.tx, y = t.sy * cy + t.ty;
      return { left: x - t.sx, top: y - t.sy, width: 2 * t.sx, height: 2 * t.sy, right: x + t.sx, bottom: y + t.sy };
    };
  };
  stub("a1", 60, 30, 0); stub("a2", 140, 70, 0); stub("b1", 260, 30, 1); stub("b2", 340, 70, 1); stub("sw", 390, 5, null);
  const close = (p, x, y) => p && Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6;
  ok(close(iCal._test.clientToScene(100, 50), 100, 50) && close(iCal._test.clientToScene(300, 50), 300, 50),
    "calibration: unzoomed, client px map 1:1 onto the scene");
  // 2x about the reference panel's centre: T1 = (2, -100, 2, -50), T2 = (2, -300, 2, -50).
  iCal._test.setView({ x: 50, y: 25, w: 200, h: 50 });
  T = [{ sx: 2, tx: -100, sy: 2, ty: -50 }, { sx: 2, tx: -300, sy: 2, ty: -50 }];
  const c1 = iCal._test.clientToScene(100, 50);
  ok(close(c1, 100, 50), "calibration: zoomed, a point in panel 1 maps through panel 1's own fit");
  const c2 = iCal._test.clientToScene(300, 70);
  ok(close(c2, 300, 60), "calibration: zoomed, a point in panel 2 maps through panel 2's own fit");
  const c3 = iCal._test.clientToScene(41, 82); // T1(a1)=(20,10)... T1(a2)=(180,90): near a2's corner
  ok(close(c3, 70.5, 66), "calibration: the unscaled legend swatch does not skew the zoomed fit");
  // Cached: further lookups at the same view and size measure no marks.
  const n0 = rectCalls;
  for (let k = 0; k < 20; k++) iCal._test.clientToScene(100 + k, 50);
  ok(rectCalls === n0, "calibration: the fit is cached between hover frames (no per-frame mark layout)");
  // A view change re-measures.
  iCal._test.setView({ x: 0, y: 0, w: 200, h: 100 });
  T = [{ sx: 1, tx: 0, sy: 1, ty: 0 }, { sx: 1, tx: 0, sy: 1, ty: 0 }];
  ok(close(iCal._test.clientToScene(300, 50), 300, 50) && rectCalls > n0, "calibration: a view change invalidates the cached fit");
  // A resized svg box re-measures too (the browser rescales the marks).
  const n1 = rectCalls;
  svgW = 800;
  T = [{ sx: 2, tx: 0, sy: 1, ty: 0 }, { sx: 2, tx: 0, sy: 1, ty: 0 }];
  ok(close(iCal._test.clientToScene(600, 50), 300, 50) && rectCalls > n1, "calibration: a resized svg invalidates the cached fit");
  // Hovering in open space resolves the nearest mark through the per-panel fit.
  svgW = 400;
  T = [{ sx: 2, tx: -100, sy: 2, ty: -50 }, { sx: 2, tx: -300, sy: 2, ty: -50 }];
  iCal._test.setView({ x: 50, y: 25, w: 200, h: 50 });
  const evC = new window.MouseEvent("pointermove", { bubbles: true, clientX: 379, clientY: 89 }); // T2(b2) = (380, 90)
  Object.defineProperty(evC, "target", { value: svgCalE, enumerable: true });
  svgCalE.dispatchEvent(evC);
  const hlC = Array.from(eCal.querySelectorAll(".vellumwidget-hl")).map((n) => n.getAttribute("data-key"));
  ok(hlC.length === 1 && hlC[0] === "b2", "calibration: zoomed facet hover picks the mark under the cursor");
}

// --- nearest-hover skips graph edges (bbox of a diagonal edge is huge) -------
{
  const iG = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g data-vellum-panel="panel-1-1">' +
      '<circle data-key="n1" cx="1" cy="1" r="1"/><path data-key="ed" d="M0 0L100 100"/></g></svg>',
    // n1: a small node bbox at the corner; ed: an edge whose bbox spans the whole
    // 100x100 diagonal. source/target present only on the edge.
    elements: { key: ["n1", "ed"], x0: [0, 0], y0: [0, 0], x1: [2, 100], y1: [2, 100], source: [null, "n1"], target: [null, "n2"] },
    options: { hover: true }
  }, 200, 200).inst;
  const T2 = iG._test;
  // (90,10) is deep inside the edge's bbox (bbox-distance 0) but far from the node;
  // the snap must skip the edge and return the node, not the edge.
  ok(T2.nearestKeyAt(90, 10, 1000) === "n1", "nearest-hover in open space skips the edge (snaps to the node)");
  ok(T2.nearestKeyAt(1, 1, 1000) === "n1", "nearest-hover still finds a node when near it");
}

// A re-render while a mark is hovered: the new scene starts unhovered, so the
// old tooltip, the dimming and the hovering flag go with the old scene.
{
  const pay = {
    svg: svg,
    elements: [{ key: "a", tooltip: "Alpha" }, { key: "b", tooltip: "Beta" }],
    options: { tooltip: true, hover: true }
  };
  const { el: eR, inst: iR } = mount(pay, 400, 300);
  const sR = eR.querySelector("svg");
  fireOn(sR, "pointermove", sR.querySelector('[data-key="a"]'), { clientX: 20, clientY: 20 });
  const tR = eR.querySelector(".vellumwidget-tip");
  ok(iR._test.hovering() && tR.classList.contains("vellumwidget-show"), "re-render fixture: the mark is hovered");
  iR.renderValue(pay);
  ok(!iR._test.hovering(), "a re-render clears the hovering flag");
  ok(!tR.classList.contains("vellumwidget-show"), "a re-render hides the old tooltip");
  ok(!eR.classList.contains("vellumwidget-hovering"), "a re-render drops the hover dimming");
}

// The tip stays on screen: below the pointer when the widget's top is scrolled
// away, and inside the window when it is wider than the widget or the widget
// runs past the window's right edge.
{
  const m = mount({ svg: svg2paths, elements: [{ key: "x", tooltip: "X" }, { key: "y", tooltip: "Y" }], options: { tooltip: true, hover: true } }, 60, 30);
  const tp = m.el.querySelector(".vellumwidget-tip"), sv = m.el.querySelector("svg"), x = m.el.querySelector('[data-key="x"]');
  const saved = { w: window.innerWidth, h: window.innerHeight };
  window.innerWidth = 1024; window.innerHeight = 768;
  let box = { left: 0, top: 0, width: 200, height: 300 };
  m.el.getBoundingClientRect = () => ({ left: box.left, top: box.top, width: box.width, height: box.height, right: box.left + box.width, bottom: box.top + box.height });
  let tw = 100, th = 50;
  Object.defineProperty(tp, "offsetWidth", { configurable: true, get: () => tw });
  Object.defineProperty(tp, "offsetHeight", { configurable: true, get: () => th });
  const at = (cx, cy) => { fireOn(sv, "pointermove", x, { clientX: cx, clientY: cy }); return tp.style.transform; };
  // the widget's top is 100px above the window; the pointer 20px below the window's top
  box = { left: 0, top: -100, width: 200, height: 300 };
  ok(/translate\(-50%, 12px\)/.test(at(100, 20)), "tooltip: flips below when the room above is scrolled off screen [" + tp.style.transform + "]");
  fireOn(sv, "pointerleave", sv);
  // plenty of room above: stays above
  box = { left: 0, top: 0, width: 200, height: 300 };
  ok(/calc\(-100% - 12px\)/.test(at(100, 200)), "tooltip: stays above when there is room [" + tp.style.transform + "]");
  fireOn(sv, "pointerleave", sv);
  // a tip wider than the widget is centred on the pointer inside the window
  box = { left: 100, top: 0, width: 100, height: 300 }; tw = 300;
  ok(/^translate\(50px,/.test(at(150, 200)), "tooltip: wider than the widget, it stays centred in the window [" + tp.style.transform + "]");
  fireOn(sv, "pointerleave", sv);
  // a widget running past the window's right edge: the tip ends at the window's edge
  box = { left: 900, top: 0, width: 300, height: 300 }; tw = 100;
  ok(/^translate\(74px,/.test(at(1000, 200)), "tooltip: kept inside the window's right edge [" + tp.style.transform + "]");
  window.innerWidth = saved.w; window.innerHeight = saved.h;
  m.el.remove();
}

finish();
