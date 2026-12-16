// What a re-render keeps and what it starts over (srcts/features/render.ts,
// with the per-render state of srcts/state.ts).
"use strict";
const { ok, window, mount, firePointer, finish } = require("./harness");

const scene = (keys) => ({
  svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    keys.map((k, i) => '<path data-key="' + k + '" d="M' + (20 + 40 * i) + ' 40h10v10z"/>').join("") + "</svg>",
  elements: {
    key: keys,
    x0: keys.map((_, i) => 20 + 40 * i), y0: keys.map(() => 40),
    x1: keys.map((_, i) => 30 + 40 * i), y1: keys.map(() => 50)
  },
  options: { toolbar: false }
});

// jsdom has no layout: give the svg its 200 x 100 box, so client and scene
// coordinates agree.
const laidOut = (el) => {
  const svg = el.querySelector("svg");
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100 });
  return svg;
};

// ===================== a re-render during a drag =====================
{
  const w = mount(scene(["a", "b"]), 200, 100);
  laidOut(w.el);
  const brush = w.el.querySelector(".vellumwidget-brush");
  firePointer(w.svg, "pointerdown", 1, 0, 0);
  firePointer(w.svg, "pointermove", 1, 120, 90, true);
  ok(brush.style.display !== "none", "drag: the brush box shows while dragging");
  w.inst.renderValue(scene(["c", "d", "e"]));
  const svg2 = laidOut(w.el);
  ok(brush.style.display === "none", "drag: a re-render hides the brush box of the drag it interrupts");
  firePointer(w.svg, "pointermove", 1, 190, 95, true);
  ok(brush.style.display === "none", "drag: moving on after a re-render does not draw a brush on the new scene");
  firePointer(w.svg, "pointerup", 1, 190, 95, true);
  ok(w.inst._test.selectedKeys().length === 0, "drag: releasing after a re-render selects nothing in the new scene");
  // the next press starts a fresh gesture
  firePointer(svg2, "pointerdown", 2, 0, 0);
  firePointer(svg2, "pointermove", 2, 200, 100, true);
  firePointer(svg2, "pointerup", 2, 200, 100, true);
  ok(w.inst._test.selectedKeys().sort().join() === "c,d,e", "drag: a new drag on the new scene brushes its marks");
}

// ===================== a re-render during a pinch or a pan =====================
{
  const w = mount(Object.assign(scene(["a"]), { options: { toolbar: false, axisZoom: false } }), 200, 100);
  laidOut(w.el);
  firePointer(w.svg, "pointerdown", 11, 90, 50);
  firePointer(w.svg, "pointerdown", 12, 110, 50);
  w.inst.renderValue(Object.assign(scene(["b"]), { options: { toolbar: false, axisZoom: false } }));
  const svg2 = laidOut(w.el);
  const before = svg2.getAttribute("viewBox");
  firePointer(svg2, "pointermove", 12, 190, 50, true);
  ok(svg2.getAttribute("viewBox") === before, "pinch: spreading the fingers after a re-render does not zoom the new scene");
  firePointer(svg2, "pointerup", 11, 90, 50, true);
  firePointer(svg2, "pointerup", 12, 190, 50, true);

  w.inst._test.setMode("pan");
  firePointer(svg2, "pointerdown", 3, 50, 50);
  firePointer(svg2, "pointermove", 3, 80, 50, true);
  ok(w.el.classList.contains("vellumwidget-panning"), "pan: the widget is marked panning during a pan");
  w.inst.renderValue(Object.assign(scene(["c"]), { options: { toolbar: false, axisZoom: false } }));
  ok(!w.el.classList.contains("vellumwidget-panning"), "pan: a re-render ends the pan it interrupts");
  const svg3 = laidOut(w.el);
  const v3 = svg3.getAttribute("viewBox");
  firePointer(svg3, "pointermove", 3, 150, 50, true);
  firePointer(svg3, "pointerup", 3, 150, 50, true);
  ok(svg3.getAttribute("viewBox") === v3, "pan: moving on after a re-render does not pan the new scene");
}

// ===================== options start from the defaults on every render =====================
{
  const w = mount(Object.assign(scene(["a"]), { options: { toolbar: false, maxZoom: 5, hoverMode: "x" } }), 200, 100);
  ok(w.inst._test.hoverMode() === "x", "options: a payload's option overrides the default");
  w.inst.renderValue(scene(["a"]));
  ok(w.inst._test.hoverMode() === "closest", "options: a re-render without the option is back at the default");
  w.inst._test.setView({ x: 100, y: 50, w: 0.01, h: 0.005 });
  ok(Math.abs(w.inst._test.getView().w - 2) < 1e-6, "options: the default maximum zoom (100x) applies again after the re-render");
}

finish();
