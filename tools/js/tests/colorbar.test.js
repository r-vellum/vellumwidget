// The continuous colorbar filter (srcts/features/colorbar.ts).
"use strict";
const { ok, window, mount, fireOn, firePointer, finish } = require("./harness");

// ===================== continuous colorbar filter (#12) =====================
{
  function mountCB(withCb) {
    const payload = {
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100" viewBox="0 0 120 100">' +
        '<path data-key="m1" d="M10 10h4v4z"/><path data-key="m2" d="M20 10h4v4z"/>' +
        '<path data-key="m3" d="M30 10h4v4z"/><path data-key="m4" d="M40 10h4v4z"/></svg>',
      elements: {
        key: ["m1", "m2", "m3", "m4"],
        x0: [10, 20, 30, 40], y0: [10, 10, 10, 10], x1: [14, 24, 34, 44], y1: [14, 14, 14, 14],
        filter_value: [10, 20, 30, 40]
      },
      options: { hover: true, select: true, brush: true, selectMode: "multiple" }
    };
    if (withCb) payload.colorbar = { x0: 100, y0: 10, x1: 112, y1: 90, lo: 0, hi: 50, orientation: "v", reverse: false };
    return mount(payload);
  }
  // absent without a colorbar payload
  ok(mountCB(false).inst._test.hasColorbar() === false, "colorbar: no control without a colorbar payload");
  const C = mountCB(true);
  ok(C.inst._test.hasColorbar() === true, "colorbar: control built when the payload carries a colorbar");
  ok(C.inst._test.cbHandleCount() === 2, "colorbar: two draggable handles");
  // narrow the range to [15,35] -> m1(10) and m4(40) filtered out; m2/m3 kept
  C.inst._test.setColorRange(15, 35);
  ok(JSON.stringify(C.inst._test.colorHidden().sort()) === JSON.stringify(["m1", "m4"]),
    "colorbar: marks outside the value range are filtered out");
  ok(C.el.querySelector('[data-key="m1"]').classList.contains("vellumwidget-colorfiltered"), "colorbar: out-of-range mark is dimmed");
  ok(!C.el.querySelector('[data-key="m2"]').classList.contains("vellumwidget-colorfiltered"), "colorbar: in-range mark is not dimmed");
  // a colour-filtered mark is inert (hover skips it), like any other filter
  fireOn(C.el.querySelector("svg"), "pointermove", C.el.querySelector('[data-key="m1"]'));
  ok(!C.el.querySelector(".vellumwidget-tip").classList.contains("vellumwidget-show"), "colorbar: a filtered-out mark is not hovered");
  // widen back to the full range -> filter cleared
  C.inst._test.setColorRange(0, 50);
  ok(C.inst._test.colorHidden().length === 0, "colorbar: restoring the full range clears the filter");
  ok(C.el.querySelectorAll(".vellumwidget-colorfiltered").length === 0, "colorbar: no marks dimmed at the full range");
}

// ============ a re-render mid-drag ends the handle's window drag ============
{
  const P = () => ({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100" viewBox="0 0 120 100"><path data-key="m1" d="M10 10h4v4z"/><path data-key="m2" d="M20 10h4v4z"/></svg>',
    elements: { key: ["m1", "m2"], x0: [10, 20], y0: [10, 10], x1: [14, 24], y1: [14, 14], filter_value: [10, 40] },
    options: { hover: true },
    colorbar: { x0: 100, y0: 10, x1: 112, y1: 90, lo: 0, hi: 50, orientation: "v", reverse: false }
  });
  const C = mount(P());
  firePointer(C.el.querySelector('[data-cb="a"]'), "pointerdown", 1, 105, 80);
  C.inst.renderValue(P());
  firePointer(window, "pointermove", 1, 105, 50, true);
  firePointer(window, "pointerup", 1, 105, 50, true);
  ok(C.inst._test.colorHidden().length === 0, "a handle drag begun before a re-render does not narrow the new colorbar (" + C.inst._test.colorHidden() + ")");
}

// ============ a handle drag applies once per frame and touches only flipped marks ============
{
  const C = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100" viewBox="0 0 120 100">' +
      '<path data-key="m1" d="M10 10h4v4z"/><path data-key="m2" d="M20 10h4v4z"/>' +
      '<path data-key="m3" d="M30 10h4v4z"/><path data-key="m4" d="M40 10h4v4z"/></svg>',
    elements: { key: ["m1", "m2", "m3", "m4"], x0: [10, 20, 30, 40], y0: [10, 10, 10, 10], x1: [14, 24, 34, 44], y1: [14, 14, 14, 14], filter_value: [10, 20, 30, 40] },
    options: { hover: true },
    colorbar: { x0: 100, y0: 10, x1: 112, y1: 90, lo: 0, hi: 50, orientation: "v", reverse: false }
  });
  // client px = scene px
  C.el.querySelector("svg").getBoundingClientRect = () => ({ left: 0, top: 0, width: 120, height: 100, right: 120, bottom: 100 });
  const hidden = () => C.inst._test.colorHidden().slice().sort().join(",");
  const frames = [];
  const savedRaf = global.requestAnimationFrame, savedCaf = global.cancelAnimationFrame;
  global.requestAnimationFrame = function (cb) { frames.push(cb); return frames.length; };
  global.cancelAnimationFrame = function (id) { frames[id - 1] = null; };
  const runFrames = () => { const fs = frames.splice(0); fs.forEach((f) => f && f(0)); };
  const tl = window.DOMTokenList.prototype, origAdd = tl.add, origRemove = tl.remove;
  let flips = 0;
  try {
    // the top handle (the high end) dragged down: y 50 is the value 25
    firePointer(C.el.querySelector('[data-cb="b"]'), "pointerdown", 1, 106, 10);
    firePointer(window, "pointermove", 1, 106, 30, true);
    firePointer(window, "pointermove", 1, 106, 40, true);
    firePointer(window, "pointermove", 1, 106, 50, true);
    ok(hidden() === "" && frames.filter(Boolean).length === 1, "moves within a frame wait for it, as one update (" + frames.length + " frames asked)");
    runFrames();
    ok(hidden() === "m3,m4", "the frame applies the latest position (" + hidden() + ")");
    tl.add = function () { if (arguments[0] === "vellumwidget-colorfiltered") flips++; return origAdd.apply(this, arguments); };
    tl.remove = function () { if (arguments[0] === "vellumwidget-colorfiltered") flips++; return origRemove.apply(this, arguments); };
    // to the value 30: only m3 comes back
    firePointer(window, "pointermove", 1, 106, 42, true);
    runFrames();
    ok(hidden() === "m4" && flips === 1, "a small move touches only the mark whose state flipped (" + flips + " class changes)");
    // a move still waiting for its frame is applied at the release
    firePointer(window, "pointermove", 1, 106, 66, true);
    firePointer(window, "pointerup", 1, 106, 66, true);
    ok(hidden() === "m2,m3,m4", "releasing the handle applies the last move at once (" + hidden() + ")");
    runFrames();
    ok(hidden() === "m2,m3,m4", "the cancelled frame changes nothing after the release");
  } finally {
    tl.add = origAdd; tl.remove = origRemove;
    global.requestAnimationFrame = savedRaf; global.cancelAnimationFrame = savedCaf;
  }
}

finish();
