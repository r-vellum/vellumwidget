// Styling: the widget theme, per-element grammar colours and scene-sized height
// (srcts/css.ts, srcts/features/runStyle.ts).
"use strict";
const { ok, window, document, widgetDef, mount, finish } = require("./harness");

// ===================== styling: widget theme =====================
const elS = document.createElement("div");
document.body.appendChild(elS);
widgetDef.factory(elS, 100, 100).renderValue({
  svg: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" viewBox="0 0 50 50"><path data-key="a" d="M1 1h9v9z"/></svg>',
  elements: [{ key: "a", x0: 1, y0: 1, x1: 10, y1: 10 }],
  options: {
    tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true,
    nearest: true, selectMode: "multiple",
    style: { hoverColor: "#ff0000", selectedColor: "#00ff00", dimOpacity: 0.5 }
  }
});
ok(elS.style.getPropertyValue("--vellumwidget-dim-opacity") === "0.5", "theme: dim-opacity var set on root");
ok(elS.style.getPropertyValue("--vellumwidget-hl-stroke") === "#ff0000", "theme: hover-stroke var set on root");
ok(elS.style.getPropertyValue("--vellumwidget-selected-stroke") === "#00ff00", "theme: selected-stroke var set on root");
ok(elS.classList.contains("vellumwidget-hc-all"), "theme: hover colour enables the widget-wide hover-stroke rule");

// ===================== styling: per-element grammar colours =====================
const elP = document.createElement("div");
document.body.appendChild(elP);
widgetDef.factory(elP, 100, 100).renderValue({
  svg:
    '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" viewBox="0 0 50 50">' +
    '<path data-key="a" d="M1 1h9v9z"/><path data-key="b" d="M20 20h9v9z"/></svg>',
  elements: [
    { key: "a", hover_color: "#123456", selected_color: "#654321", x0: 1, y0: 1, x1: 10, y1: 10 },
    { key: "b", x0: 20, y0: 20, x1: 29, y1: 29 } // no per-element style
  ],
  options: {
    tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true,
    nearest: true, selectMode: "multiple"
  }
});
const pa = elP.querySelector('[data-key="a"]');
const pb2 = elP.querySelector('[data-key="b"]');
ok(pa.style.getPropertyValue("--vellumwidget-hl-stroke") === "#123456", "per-element: hover-stroke var set on the element");
ok(pa.classList.contains("vellumwidget-hc"), "per-element: element opts into the hover-stroke rule");
ok(pa.style.getPropertyValue("--vellumwidget-selected-stroke") === "#654321", "per-element: selected-stroke var set on the element");
ok(pb2.style.getPropertyValue("--vellumwidget-hl-stroke") === "", "per-element: unstyled element gets no override");
ok(!pb2.classList.contains("vellumwidget-hc"), "per-element: unstyled element does not opt into the hover-stroke rule");
ok(!elP.classList.contains("vellumwidget-hc-all"), "per-element: no widget-wide rule when only some elements are styled");

// ===================== a scene-sized widget follows the svg's height =====================
{
  const svgWide = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300" viewBox="0 0 900 300"><path data-key="k" d="M1 1h5v5z"/></svg>';
  const fit = mount({ svg: svgWide, elements: [{ key: "k", x0: 1, y0: 1, x1: 6, y1: 6 }], options: { fitHeight: true } });
  ok(fit.classList.contains("vellumwidget-fit"), "fitHeight tags the root vellumwidget-fit");
  const fixed = mount({ svg: svgWide, elements: [{ key: "k", x0: 1, y0: 1, x1: 6, y1: 6 }], options: {} });
  ok(!fixed.classList.contains("vellumwidget-fit"), "an explicit height (no fitHeight) keeps the stamped height");
  const css = document.getElementById("vellumwidget-style");
  ok(css && /\.vellumwidget-root\.vellumwidget-fit\s*\{\s*height:\s*auto\s*!important/.test(css.textContent),
    "the fit class overrides htmlwidgets' inline height");
  // A static widget on a Shiny page (or in a shiny Rmd) still fits; only a real
  // Shiny output keeps its own height.
  window.HTMLWidgets.shinyMode = true;
  const st = mount({ svg: svgWide, elements: [{ key: "k", x0: 1, y0: 1, x1: 6, y1: 6 }], options: { fitHeight: true } });
  ok(st.classList.contains("vellumwidget-fit"), "a static widget on a Shiny page still fits");
  for (const cls of ["html-widget-output", "shiny-bound-output"]) {
    const e = document.createElement("div");
    e.className = cls;
    document.body.appendChild(e);
    widgetDef.factory(e, 100, 100).renderValue({ svg: svgWide, elements: [{ key: "k", x0: 1, y0: 1, x1: 6, y1: 6 }], options: { fitHeight: true } });
    ok(!e.classList.contains("vellumwidget-fit"), "a Shiny output (" + cls + ") keeps its own height");
  }
  delete window.HTMLWidgets.shinyMode;
}

finish();
