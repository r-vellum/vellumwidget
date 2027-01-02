// The overview navigator (srcts/features/navigator.ts).
"use strict";
const { ok, window, T, mount, miniSvg, firePointer, finish } = require("./harness");

// ===================== overview navigator (#6) =====================
{
  function mountNav(opts) {
    return mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" viewBox="0 0 100 40">' +
        '<defs><clipPath id="c0"><path d="M0 0h100v40H0z"/></clipPath></defs>' +
        '<g clip-path="url(#c0)"><path data-key="k" d="M40 15h20v10z"/></g></svg>',
      elements: { key: ["k"], x0: [40], y0: [15], x1: [60], y1: [25] },
      options: Object.assign({ hover: true, select: true, zoom: true, brush: true, toolbar: true, selectMode: "multiple" }, opts)
    });
  }
  // off by default
  ok(mountNav({}).inst._test.hasNavigator() === false, "navigator: absent by default");
  // present + structured when enabled
  const N = mountNav({ navigator: true });
  ok(N.inst._test.hasNavigator() === true, "navigator: strip built when navigator=true");
  ok(!!N.el.querySelector(".vellumwidget-nav .vellumwidget-nav-window"), "navigator: has a window element");
  ok(N.el.querySelectorAll(".vellumwidget-nav-handle").length === 2, "navigator: window has two resize handles");
  const mini = miniSvg(N.el);
  ok(!!mini && mini.tagName.toLowerCase() === "svg", "navigator: the mini-render is an image of the svg");
  ok(N.el.querySelectorAll(".vellumwidget-nav-mini *").length === 1,
    "navigator: the mini-render adds one node to the page, not a copy of every mark");
  ok(mini.querySelector("[data-key]") === null, "navigator: mini clone is inert (no data-key)");
  ok(mini.querySelector("defs") === null && mini.querySelector("[clip-path]") === null,
    "navigator: mini clone drops <defs> and clip paths");
  ok(N.el.querySelector(".vellumwidget-nav-mini img").getAttribute("alt") === "", "navigator: the image is decorative");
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
  // (A width-only change fit by `meet` merely re-centers; a uniform zoom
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

// ============ the navigator window stays on the strip under max_zoom ============
{
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" viewBox="0 0 100 40"><path data-key="k" d="M40 15h20v10z"/></svg>';
  const M = mount({ svg: svg, elements: { key: ["k"], x0: [40], y0: [15], x1: [60], y1: [25] }, options: { hover: true, zoom: true, navigator: true, maxZoom: 2 } });
  M.inst._test.navToView(0, 0.05);
  const v = T.parseViewBox(M.svg.getAttribute("viewBox")), f = M.inst._test.navWindowFrac();
  ok(Math.abs(v.x) < 1e-6 && Math.abs(v.w - 50) < 1e-6 && Math.abs(f.left) < 1e-6 && Math.abs(f.width - 50) < 1e-6,
    "navigator: a window narrower than max_zoom allows widens at the left edge, not off the strip (" + M.svg.getAttribute("viewBox") + ")");
  M.inst._test.navToView(0.99, 0.05);
  const f2 = M.inst._test.navWindowFrac();
  ok(Math.abs(f2.left - 50) < 1e-6 && Math.abs(f2.width - 50) < 1e-6, "navigator: and at the right edge");
}

// ============ the mini-map's strokes do not squash ============
{
  const e = mount({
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
  }).el;
  const mini = miniSvg(e);
  const q = (sel) => mini.querySelector(sel);
  ok(mini.getAttribute("preserveAspectRatio") === "none", "the mini-map still stretches to fill the strip");
  ok(q(".grid").getAttribute("vector-effect") === "non-scaling-stroke" && q(".grid").getAttribute("stroke-width") === "1",
    "a thin stroke is non-scaling and raised to the 1 px minimum");
  ok(q(".rule").getAttribute("vector-effect") === "non-scaling-stroke" && q(".rule").getAttribute("stroke-width") === "2.5",
    "a stroke above the minimum keeps its own width");
  ok(q(".tick").getAttribute("vector-effect") === "non-scaling-stroke" && q(".tick").getAttribute("stroke-width") === "1",
    "a stroke inherited from a group is found and raised too");
  ok(!q(".bg").hasAttribute("vector-effect") && !q(".nostroke").hasAttribute("vector-effect") && !q(".bg").hasAttribute("stroke-width"),
    "unstroked shapes are left alone");
  ok(!e.querySelector(".vellumwidget-svg-holder svg .grid").hasAttribute("vector-effect") &&
    e.querySelector(".vellumwidget-svg-holder svg .grid").getAttribute("stroke-width") === "0.5",
    "the live plot's strokes are untouched");
}

// The mini-render's blob URL is given back once its image loads (or fails,
// when the data URL takes over), and by a rebuild before that.
{
  const made = [], revoked = [];
  const URLs = window.URL;
  const createObjectURL = URLs.createObjectURL, revokeObjectURL = URLs.revokeObjectURL;
  URLs.createObjectURL = function () { const u = "blob:nav-" + made.length; made.push(u); return u; };
  URLs.revokeObjectURL = function (u) { revoked.push(u); };
  const payload = {
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" viewBox="0 0 100 40">' +
      '<path data-key="k" d="M40 15h20v10z"/></svg>',
    elements: { key: ["k"], x0: [40], y0: [15], x1: [60], y1: [25] },
    options: { hover: true, select: true, zoom: true, navigator: true }
  };
  const N = mount(payload);
  const img0 = N.el.querySelector(".vellumwidget-nav-mini img");
  ok(made.length === 1 && img0.getAttribute("src") === "blob:nav-0",
    "navigator: the mini-render is a blob URL where the browser has them");
  ok(revoked.length === 0, "navigator: the URL is kept while the image loads");
  img0.dispatchEvent(new window.Event("load"));
  ok(revoked.length === 1 && revoked[0] === "blob:nav-0", "navigator: the URL is revoked once the image loads");
  ok(img0.getAttribute("src") === "blob:nav-0" && !!img0.isConnected, "navigator: the loaded image stays in the strip");
  // a re-render before the new image loads revokes its URL
  N.inst.renderValue(payload);
  N.inst.renderValue(payload);
  ok(revoked.indexOf("blob:nav-1") >= 0 && made.length === 3,
    "navigator: a re-render revokes the URL of an image still loading");
  ok(N.el.querySelectorAll(".vellumwidget-nav").length === 1, "navigator: a re-render leaves one strip");
  // a refused blob URL (a CSP without blob:) falls back to the data URL
  const img2 = N.el.querySelector(".vellumwidget-nav-mini img");
  img2.dispatchEvent(new window.Event("error"));
  ok(revoked.indexOf("blob:nav-2") >= 0 && /^data:image\/svg\+xml/.test(img2.getAttribute("src")),
    "navigator: an image that fails to load from its blob URL takes the data URL");
  URLs.createObjectURL = createObjectURL;
  URLs.revokeObjectURL = revokeObjectURL;
}

// ============ a re-render mid-drag ends the strip's window drag ============
{
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" viewBox="0 0 100 40"><path data-key="k" d="M40 15h20v10z"/></svg>';
  const P = (nav) => ({ svg, elements: { key: ["k"], x0: [40], y0: [15], x1: [60], y1: [25] }, options: { hover: true, zoom: true, navigator: nav } });
  const strip = (m) => { m.el.querySelector(".vellumwidget-nav").getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 56 }); };
  const errors = [];
  const onErr = (e) => { errors.push(e.message || String(e.error)); e.preventDefault(); };
  window.addEventListener("error", onErr);
  const N = mount(P(true));
  strip(N);
  N.inst._test.navToView(0.25, 0.5);
  firePointer(N.el.querySelector(".vellumwidget-nav-window"), "pointerdown", 1, 30, 10);
  N.inst.renderValue(P(false));
  const v0 = N.el.querySelector("svg").getAttribute("viewBox");
  let threw = null;
  try {
    firePointer(window, "pointermove", 1, 50, 10, true);
    firePointer(window, "pointerup", 1, 50, 10, true);
  } catch (e) { threw = e.message; }
  ok(threw === null && errors.length === 0 && N.el.querySelector("svg").getAttribute("viewBox") === v0,
    "after a re-render without a navigator, the old drag's pointer events do nothing (" + (threw || errors.join("; ") || "quiet") + ")");
  const M = mount(P(true));
  strip(M);
  M.inst._test.navToView(0.25, 0.5);
  firePointer(M.el.querySelector(".vellumwidget-nav-window"), "pointerdown", 1, 30, 10);
  M.inst.renderValue(P(true));
  strip(M);
  const m0 = M.el.querySelector("svg").getAttribute("viewBox");
  firePointer(window, "pointermove", 1, 60, 10, true);
  ok(M.el.querySelector("svg").getAttribute("viewBox") === m0, "a drag begun before a re-render does not pan the rebuilt navigator's scene");
  firePointer(window, "pointerup", 1, 60, 10, true);
  window.removeEventListener("error", onErr);
}

finish();
