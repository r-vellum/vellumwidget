"use strict";
const { ok, window, document, widgetDef, T, finish } = require("./harness");

// ===================== overview navigator (#6) =====================
{
  function mountNav(opts) {
    const e = document.createElement("div");
    document.body.appendChild(e);
    const i = widgetDef.factory(e);
    i.renderValue({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" viewBox="0 0 100 40">' +
        '<defs><clipPath id="c0"><path d="M0 0h100v40H0z"/></clipPath></defs>' +
        '<g clip-path="url(#c0)"><path data-key="k" d="M40 15h20v10z"/></g></svg>',
      elements: { key: ["k"], x0: [40], y0: [15], x1: [60], y1: [25] },
      options: Object.assign({ hover: true, select: true, zoom: true, brush: true, toolbar: true, selectMode: "multiple" }, opts)
    });
    return { el: e, inst: i, svg: e.querySelector("svg") };
  }
  // off by default
  ok(mountNav({}).inst._test.hasNavigator() === false, "navigator: absent by default");
  // present + structured when enabled
  const N = mountNav({ navigator: true });
  ok(N.inst._test.hasNavigator() === true, "navigator: strip built when navigator=true");
  ok(!!N.el.querySelector(".vellumwidget-nav .vellumwidget-nav-window"), "navigator: has a window element");
  ok(N.el.querySelectorAll(".vellumwidget-nav-handle").length === 2, "navigator: window has two resize handles");
  ok(!!N.el.querySelector(".vellumwidget-nav-mini svg"), "navigator: mini-render (svg clone) present");
  ok(N.el.querySelector(".vellumwidget-nav-mini [data-key]") === null, "navigator: mini clone is inert (no data-key)");
  ok(N.el.querySelector(".vellumwidget-nav-mini defs") === null, "navigator: mini clone drops <defs> (no duplicate ids)");
  // full view -> window spans the whole strip
  ok(N.inst._test.navWindowFrac().left === 0 && N.inst._test.navWindowFrac().width === 100, "navigator: window spans full strip at the full view");
  // the navigator drives an x-only zoom: a non-uniform (preserveAspectRatio="none")
  // view so the marked x-range fills the width while the FULL y-range stays.
  ok(N.svg.getAttribute("preserveAspectRatio") === "none",
    "navigator: base svg maps non-uniformly (x-only range zoom)");
  // navToView maps fractions -> viewBox and moves the window
  N.inst._test.navToView(0.25, 0.5);
  const v = T.parseViewBox(N.svg.getAttribute("viewBox"));
  ok(Math.abs(v.x - 25) < 1e-6 && Math.abs(v.w - 50) < 1e-6, "navigator: navToView(0.25,0.5) sets the x-range to [25, +50] of vb0");
  // x-only: the y-extent is untouched (full range), so no values scroll off screen.
  // (Regression: a width-only change fit by `meet` merely re-centers; a uniform zoom
  // would crop y.)
  ok(Math.abs(v.y - 0) < 1e-6 && Math.abs(v.h - 40) < 1e-6,
    "navigator: x-only zoom keeps the full y-range (y/h unchanged)");
  const wf = N.inst._test.navWindowFrac();
  ok(Math.abs(wf.left - 25) < 1e-6 && Math.abs(wf.width - 50) < 1e-6, "navigator: window reflects the new view (25%/50%)");
  // clamp: can't push the window off the right edge
  N.inst._test.navToView(0.9, 0.5);
  ok(Math.abs(N.inst._test.navWindowFrac().left - 50) < 1e-6, "navigator: left clamped so left+width <= 100%");
  // two-way sync: zooming the main view via the proxy moves the window
  N.inst._call("resetZoom");
  ok(N.inst._test.navWindowFrac().width === 100, "navigator: reset restores the full-width window");
  N.inst._call("zoom", ["k"]); // frame the mark -> narrower view
  ok(N.inst._test.navWindowFrac().width < 100, "navigator: a main-view zoom narrows the window (two-way sync)");
}

// ============ VW-31: the mini-map's strokes do not squash ============
{
  const e = document.createElement("div");
  document.body.appendChild(e);
  const i = widgetDef.factory(e);
  i.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<g data-vellum-panel="panel-1-1">' +
      '<path class="grid" d="M0 50H200" fill="none" stroke="#fff" stroke-width="0.5"/>' +
      '<path class="rule" d="M0 30H200" fill="none" stroke="#f00" stroke-width="2.5"/>' +
      '<g stroke="#333" stroke-width="0.25"><line class="tick" x1="0" y1="90" x2="5" y2="90"/></g>' +
      '<rect class="bg" x="0" y="0" width="200" height="100" fill="#eee"/>' +
      '<rect class="nostroke" x="0" y="0" width="10" height="10" fill="#000" stroke="none"/>' +
      '<path data-key="k" d="M40 15h20v10z" fill="#00f"/>' +
      '</g></svg>',
    elements: { key: ["k"], x0: [40], y0: [15], x1: [60], y1: [25] },
    options: { hover: true, select: true, zoom: true, navigator: true }
  });
  const mini = e.querySelector(".vellumwidget-nav-mini svg");
  const q = (sel) => mini.querySelector(sel);
  ok(mini.getAttribute("preserveAspectRatio") === "none", "VW-31: the mini-map still stretches to fill the strip");
  ok(q(".grid").getAttribute("vector-effect") === "non-scaling-stroke" && q(".grid").getAttribute("stroke-width") === "1",
    "VW-31: a thin stroke is non-scaling and raised to the 1 px minimum");
  ok(q(".rule").getAttribute("vector-effect") === "non-scaling-stroke" && q(".rule").getAttribute("stroke-width") === "2.5",
    "VW-31: a stroke above the minimum keeps its own width");
  ok(q(".tick").getAttribute("vector-effect") === "non-scaling-stroke" && q(".tick").getAttribute("stroke-width") === "1",
    "VW-31: a stroke inherited from a group is found and raised too");
  ok(!q(".bg").hasAttribute("vector-effect") && !q(".nostroke").hasAttribute("vector-effect") && !q(".bg").hasAttribute("stroke-width"),
    "VW-31: unstroked shapes are left alone");
  ok(!e.querySelector(".vellumwidget-svg-holder svg .grid").hasAttribute("vector-effect") &&
    e.querySelector(".vellumwidget-svg-holder svg .grid").getAttribute("stroke-width") === "0.5",
    "VW-31: the live plot's strokes are untouched");
}

finish();
