// The toolbar, wheel/pinch/keyboard zoom wiring and SVG export
// (srcts/features/toolbar.ts, srcts/features/viewport.ts).
"use strict";
const { ok, window, T, mount, firePointer, finish } = require("./harness");

// ===================== toolbar + zoom DOM wiring =====================
const { el: el3, svg: svg3 } = mount({
  svg:
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<path data-key="a" d="M0 0h10v10z"/><path data-key="b" d="M50 50h10v10z"/></svg>',
  elements: [
    { key: "a", tooltip: "A", x0: 0, y0: 0, x1: 10, y1: 10 },
    { key: "b", tooltip: "B", x0: 50, y0: 50, x1: 60, y1: 60 }
  ],
  options: {
    tooltip: true, hover: true, select: true, brush: true, zoom: true,
    toolbar: true, nearest: true, selectMode: "multiple"
  }
}, 200, 100);
const toolbar = el3.querySelector(".vellumwidget-toolbar");
ok(!!toolbar, "toolbar is rendered");
ok(!!el3.querySelector(".vellumwidget-brush"), "brush overlay element exists");
ok(el3.querySelectorAll(".vellumwidget-toolbar button").length >= 5, "toolbar has the expected buttons");

// mode toggle -> pan
const modeBtn = el3.querySelector('.vellumwidget-toolbar [data-act="mode"]');
ok(!!modeBtn, "mode toggle button present");
// With brush + lasso + pan all enabled (defaults), the button cycles
// brush -> lasso -> pan -> brush.
modeBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
ok(el3.classList.contains("vellumwidget-mode-lasso"), "mode cycle: brush -> lasso");
modeBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
ok(el3.classList.contains("vellumwidget-mode-pan") && !el3.classList.contains("vellumwidget-mode-lasso"), "mode cycle: lasso -> pan");
modeBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
ok(!el3.classList.contains("vellumwidget-mode-pan") && !el3.classList.contains("vellumwidget-mode-lasso"), "mode cycle: pan -> brush");

// wheel zoom shrinks the viewBox; reset restores it
const before = svg3.getAttribute("viewBox");
const wheel = new window.WheelEvent("wheel", { deltaY: -120, bubbles: true, cancelable: true, clientX: 0, clientY: 0 });
Object.defineProperty(wheel, "target", { value: svg3 });
svg3.dispatchEvent(wheel);
const after = T.parseViewBox(svg3.getAttribute("viewBox"));
ok(after && after.w < 200, "wheel zoom-in shrinks the viewBox width");
el3.querySelector('.vellumwidget-toolbar [data-act="reset"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
ok(svg3.getAttribute("viewBox") === before, "reset restores the original viewBox");

// ===================== touch: pinch-zoom + keyboard pan =====================
ok(el3.classList.contains("vellumwidget-gesture"), "gesture class set (touch-action:none) when zoom/brush on");
const vbPre = T.parseViewBox(svg3.getAttribute("viewBox"));
// two fingers down 40px apart, then spread to 80px -> zoom in (viewBox shrinks)
firePointer(svg3, "pointerdown", 1, 80, 50);
firePointer(svg3, "pointerdown", 2, 120, 50);
firePointer(svg3, "pointermove", 2, 160, 50, true);
const vbPinch = T.parseViewBox(svg3.getAttribute("viewBox"));
ok(vbPinch.w < vbPre.w, "two-finger spread pinch-zooms in (viewBox shrinks)");
firePointer(svg3, "pointerup", 1, 80, 50, true);
firePointer(svg3, "pointerup", 2, 160, 50, true);

// keyboard: ArrowRight pans the viewBox in +x; 0 resets
const vbBeforeKey = T.parseViewBox(svg3.getAttribute("viewBox"));
el3.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
ok(T.parseViewBox(svg3.getAttribute("viewBox")).x > vbBeforeKey.x, "ArrowRight pans the viewBox right");
el3.dispatchEvent(new window.KeyboardEvent("keydown", { key: "0", bubbles: true }));
ok(svg3.getAttribute("viewBox") === before, "key 0 resets the viewBox");

// ===================== export: copy-PNG button (feature-detected) =====================
// jsdom has no Clipboard API, so the copy button is (correctly) absent. The
// positive path (button present when navigator.clipboard.write + ClipboardItem
// exist) is a trivial feature-detect exercised in real browsers.
ok(!el3.querySelector('.vellumwidget-toolbar [data-act="copy"]'), "copy button absent when the Clipboard API is unavailable");
ok(!!el3.querySelector('.vellumwidget-toolbar [data-act="png"]'), "PNG download button always present");

// ============ SVG-mode export keeps class-based state styles ============
{
  const svgS =
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1">' +
    '<path data-key="s1" fill="#f00" d="M5 5h4v4h-4z"/>' +
    '<path data-key="s2" fill="#0f0" d="M20 5h4v4h-4z"/>' +
    '<path data-key="s3" fill="#00f" opacity="0.5" d="M35 5h4v4h-4z"/>' +
    '<path data-key="s4" fill="#000" d="M50 5h4v4h-4z"/>' +
    "</g></svg>";
  const { el: e, inst } = mount({
    svg: svgS,
    elements: [{ key: "s1", cond: ["pick:color"] }, { key: "s2", cond: ["pick:color"] }, { key: "s3", cond: ["pick:color"] }, { key: "s4", cond: ["pick:color"] }],
    interactions: {
      selections: [{ name: "pick", kind: "point", on: "click", empty: true }],
      conditions: [{ selection: "pick", aes: "color", empty: true }]
    },
    options: { hover: true, select: true, selectMode: "multiple" }
  }, 200, 100);
  inst._call("select", ["s1"]);
  e.querySelector('[data-key="s4"]').classList.add("vellumwidget-filtered");
  function exportSvgS(selector) {
    let captured = null;
    const saved = { Blob: global.Blob, XS: global.XMLSerializer, cou: URL.createObjectURL, rou: URL.revokeObjectURL };
    global.Blob = function (parts) { captured = parts.join(""); };
    global.XMLSerializer = window.XMLSerializer;
    URL.createObjectURL = function () { return "blob:x"; };
    URL.revokeObjectURL = function () {};
    const aClick = window.HTMLAnchorElement.prototype.click;
    window.HTMLAnchorElement.prototype.click = function () {};
    e.querySelector(selector).click();
    window.HTMLAnchorElement.prototype.click = aClick;
    global.Blob = saved.Blob; global.XMLSerializer = saved.XS;
    URL.createObjectURL = saved.cou; URL.revokeObjectURL = saved.rou;
    return new window.DOMParser().parseFromString(captured || "<svg/>", "image/svg+xml");
  }
  const s1 = e.querySelector('[data-key="s1"]'), s2 = e.querySelector('[data-key="s2"]');
  ok(s1.classList.contains("vellumwidget-selected") && s2.classList.contains("vellumwidget-cond-dim"),
    "setup: s1 selected, s2 condition-dimmed");
  const doc = exportSvgS('[data-act="svg"]');
  const x1 = doc.querySelector('[data-key="s1"]'), x2 = doc.querySelector('[data-key="s2"]'),
    x3 = doc.querySelector('[data-key="s3"]'), x4 = doc.querySelector('[data-key="s4"]');
  ok(x2 && parseFloat(x2.style.opacity) === 0.28, "export: a condition-dimmed node carries its opacity inline");
  ok(x3 && parseFloat(x3.style.opacity) === 0.28 && x3.getAttribute("opacity") === "0.5",
    "export: the dim overrides an opacity attribute, as the stylesheet does on screen");
  ok(x1 && !x1.style.opacity && x1.style.stroke !== "" && parseFloat(x1.style.strokeWidth) === 1.4,
    "export: the selected node keeps its outline (stroke + width) and is not dimmed");
  ok(x4 && x4.style.display === "none", "export: a filtered node is hidden in the export");
  // A themed dim opacity (custom property on the root) is resolved on the live node.
  e.style.setProperty("--vellumwidget-dim-opacity", "0.5");
  const themed = exportSvgS('[data-act="svg"]').querySelector('[data-key="s2"]');
  const cv = window.getComputedStyle(s2).getPropertyValue("--vellumwidget-dim-opacity").trim();
  ok(parseFloat(themed.style.opacity) === (cv ? parseFloat(cv) : 0.28),
    "export: the dim opacity follows the theme's custom property where it resolves");
  e.style.removeProperty("--vellumwidget-dim-opacity");
  // the live DOM is untouched
  ok(!s2.style.opacity && !s1.style.stroke, "export: the on-screen nodes are not restyled");
  // clearing the selection: nothing left inline
  inst._call("clearSelection");
  const cleared = exportSvgS('[data-act="svg"]');
  ok(!cleared.querySelector('[data-key="s2"]').style.opacity && !cleared.querySelector('[data-key="s1"]').style.stroke,
    "export: with no selection the nodes export unstyled");
}

// ============ toolbar buttons are plain buttons named by their action ============
{
  const { document } = require("./harness");
  const m = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><path data-key="x" d="M1 1h9v9z"/></svg>',
    elements: [{ key: "x", x0: 1, y0: 1, x1: 10, y1: 10 }],
    options: { toolbar: true, zoom: true, brush: true, select: true }
  }, 200, 100);
  const form = document.createElement("form");
  document.body.appendChild(form);
  form.appendChild(m.el);
  let submitted = 0;
  form.addEventListener("submit", (e) => { submitted++; e.preventDefault(); });
  m.el.querySelector('[data-act="reset"]').click();
  m.el.querySelector('[data-act="mode"]').click();
  ok(submitted === 0, "a toolbar button inside a form does not submit it (" + submitted + " submits)");
  const btns = Array.from(m.el.querySelectorAll(".vellumwidget-toolbar button"));
  ok(btns.every((b) => b.type === "button"), "every toolbar button is type=button");
  ok(btns.every((b) => b.getAttribute("aria-label") && b.getAttribute("aria-label") === b.title),
    "every toolbar button is named by its action (" + btns.map((b) => b.getAttribute("aria-label")).join(" | ") + ")");
  const mode = m.el.querySelector('[data-act="mode"]');
  ok(/^Lasso/.test(mode.getAttribute("aria-label")), "the mode button's name follows the mode (" + mode.getAttribute("aria-label") + ")");
  form.remove();
}

finish();
