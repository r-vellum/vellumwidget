"use strict";
const { ok, untype, window, document, HTMLWidgets, widgetDef, T, mount, fireOn, slowChecks, finish } = require("./harness");

// ===================== legend interaction =====================
const elL = mount({
  svg:
    '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
    '<path data-key="p1" d="M1 1h5v5z"/><path data-key="p2" d="M10 1h5v5z"/>' +
    '<path data-key="q1" d="M20 1h5v5z"/>' +
    '<path data-key="legend:color:s" d="M70 1h5v5z"/>' +
    '<path data-key="legend:color:t" d="M70 12h5v5z"/></svg>',
  elements: [
    { key: "p1", legend: ["color:s"], x0: 1, y0: 1, x1: 6, y1: 6 },
    { key: "p2", legend: ["color:s"], x0: 10, y0: 1, x1: 15, y1: 6 },
    { key: "q1", legend: ["color:t"], x0: 20, y0: 1, x1: 25, y1: 6 },
    { key: "legend:color:s", legend_for: "color:s", tooltip: "s", x0: 70, y0: 1, x1: 75, y1: 6 },
    { key: "legend:color:t", legend_for: "color:t", tooltip: "t", x0: 70, y0: 12, x1: 75, y1: 17 }
  ],
  options: { tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true, nearest: false, selectMode: "multiple" }
});
const swatchS = elL.querySelector('[data-key="legend:color:s"]');
ok(!!swatchS, "legend swatch element is present with its colon key");
ok(swatchS.classList.contains("vellumwidget-legend"), "legend swatch is tagged vellumwidget-legend (stays visible on hover)");
// hover the "s" swatch -> its whole series (p1, p2) highlights, but not q1
fireOn(elL.querySelector("svg"), "pointermove", swatchS);
ok(
  elL.querySelector('[data-key="p1"]').classList.contains("vellumwidget-hl") &&
    elL.querySelector('[data-key="p2"]').classList.contains("vellumwidget-hl"),
  "hovering a legend swatch highlights its whole series"
);
ok(!elL.querySelector('[data-key="q1"]').classList.contains("vellumwidget-hl"), "other series is not highlighted");
fireOn(elL.querySelector("svg"), "pointerleave", elL.querySelector("svg"));
// click the "s" swatch -> selects the series
fireOn(elL.querySelector("svg"), "click", swatchS);
ok(
  elL.querySelector('[data-key="p1"]').classList.contains("vellumwidget-selected") &&
    elL.querySelector('[data-key="p2"]').classList.contains("vellumwidget-selected"),
  "clicking a legend swatch selects its whole series"
);
ok(!elL.querySelector('[data-key="q1"]').classList.contains("vellumwidget-selected"), "other series is not selected");

// ===================== VW-67: a cross-filter leaves the legend alone =====================
{
  const el67 = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
      '<path data-key="p1" d="M1 1h5v5z"/><path data-key="p2" d="M10 1h5v5z"/>' +
      '<path data-key="q1" d="M20 1h5v5z"/>' +
      '<path data-key="legend:color:s" d="M70 1h5v5z"/>' +
      '<path data-key="legend:color:t" d="M70 12h5v5z"/></svg>',
    elements: [
      { key: "p1", legend: ["color:s"], x0: 1, y0: 1, x1: 6, y1: 6 },
      { key: "p2", legend: ["color:s"], x0: 10, y0: 1, x1: 15, y1: 6 },
      { key: "q1", legend: ["color:t"], x0: 20, y0: 1, x1: 25, y1: 6 },
      { key: "legend:color:s", legend_for: "color:s", tooltip: "s", x0: 70, y0: 1, x1: 75, y1: 6 },
      { key: "legend:color:t", legend_for: "color:t", tooltip: "t", x0: 70, y0: 12, x1: 75, y1: 17 }
    ],
    options: { tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple", legendClick: "hide", legendDblclickMs: 0, crosstalk: "VW67" }
  });
  const q = (k) => el67.querySelector('[data-key="' + k + '"]');
  const filt = new window.crosstalk.FilterHandle("VW67");
  filt.set(["p1", "p2"]); // a crosstalk filter keeping series s
  ok(q("q1").classList.contains("vellumwidget-filtered"), "VW-67: the filter hides the dropped series' mark");
  ok(!q("p1").classList.contains("vellumwidget-filtered"), "VW-67: the filter keeps the kept series' marks");
  ok(!q("legend:color:s").classList.contains("vellumwidget-filtered") && !q("legend:color:t").classList.contains("vellumwidget-filtered"),
    "VW-67: no legend swatch is hidden by the filter (kept or dropped series)");
  // Legend hide still works under the filter: clicking the s swatch hides p1/p2
  // and dims (not hides) the swatch.
  fireOn(el67.querySelector("svg"), "click", q("legend:color:s"));
  ok(q("p1").classList.contains("vellumwidget-legend-hidden") && q("legend:color:s").classList.contains("vellumwidget-legend-off") &&
    !q("legend:color:s").classList.contains("vellumwidget-filtered"),
    "VW-67: a legend click under a filter hides its series and dims its swatch");
  fireOn(el67.querySelector("svg"), "click", q("legend:color:s"));
  filt.set(null);
  ok(!q("legend:color:t").classList.contains("vellumwidget-legend-empty"), "VW-67: clearing the filter un-dims every swatch");
  ok(!q("q1").classList.contains("vellumwidget-filtered") && !q("p1").classList.contains("vellumwidget-legend-hidden"),
    "VW-67: clearing the filter and the legend toggle restores every mark");
}

// ===================== VW-67: a swatch whose whole series is filtered out is inert =====================
{
  function setup67(policy, group) {
    return mount({
      svg:
        '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
        '<path data-key="p1" d="M1 1h5v5z"/><path data-key="p2" d="M10 1h5v5z"/>' +
        '<path data-key="q1" d="M20 1h5v5z"/>' +
        '<path data-key="legend:color:s" d="M70 1h5v5z"/>' +
        '<path data-key="legend:color:t" d="M70 12h5v5z"/></svg>',
      elements: [
        { key: "p1", legend: ["color:s"], x0: 1, y0: 1, x1: 6, y1: 6 },
        { key: "p2", legend: ["color:s"], x0: 10, y0: 1, x1: 15, y1: 6 },
        { key: "q1", legend: ["color:t"], x0: 20, y0: 1, x1: 25, y1: 6 },
        { key: "legend:color:s", legend_for: "color:s", tooltip: "s", x0: 70, y0: 1, x1: 75, y1: 6 },
        { key: "legend:color:t", legend_for: "color:t", tooltip: "t", x0: 70, y0: 12, x1: 75, y1: 17 }
      ],
      options: Object.assign({ tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple", crosstalk: group }, policy ? { legendClick: policy, legendDblclickMs: 0 } : {})
    });
  }
  // select policy: the t series (q1) is filtered out entirely
  const el = setup67(null, "VW67b");
  const q = (k) => el.querySelector('[data-key="' + k + '"]');
  const svgE = el.querySelector("svg");
  let sent = null;
  const peer = new window.crosstalk.SelectionHandle("VW67b");
  peer.on("change", (e) => { if (e.sender !== peer) sent = e.value; });
  const filt = new window.crosstalk.FilterHandle("VW67b");
  filt.set(["p1", "p2"]);
  ok(q("legend:color:t").classList.contains("vellumwidget-legend-empty") && !q("legend:color:s").classList.contains("vellumwidget-legend-empty"),
    "VW-67: only the swatch of a fully filtered series is dimmed");
  fireOn(svgE, "pointermove", q("legend:color:t"), { clientX: 72, clientY: 14 });
  ok(!el.classList.contains("vellumwidget-hovering"), "VW-67: hovering an emptied swatch dims nothing");
  fireOn(svgE, "click", q("legend:color:t"), { clientX: 72, clientY: 14 });
  ok(!q("q1").classList.contains("vellumwidget-selected") && sent === null,
    "VW-67: clicking an emptied swatch selects no hidden rows and broadcasts nothing");
  // a partly filtered series: hover and select touch only its visible marks
  filt.set(["p1", "q1"]);
  ok(!q("legend:color:s").classList.contains("vellumwidget-legend-empty") && !q("legend:color:t").classList.contains("vellumwidget-legend-empty"),
    "VW-67: a partly filtered series keeps its swatch live");
  fireOn(svgE, "pointermove", q("legend:color:s"), { clientX: 72, clientY: 3 });
  ok(q("p1").classList.contains("vellumwidget-hl") && !q("p2").classList.contains("vellumwidget-hl"),
    "VW-67: hovering a partly filtered series' swatch highlights only its visible marks");
  fireOn(svgE, "pointerleave", svgE);
  fireOn(svgE, "click", q("legend:color:s"), { clientX: 72, clientY: 3 });
  ok(q("p1").classList.contains("vellumwidget-selected") && sent && sent.indexOf("p1") >= 0 && sent.indexOf("p2") < 0,
    "VW-67: clicking it selects and broadcasts only the visible rows (" + JSON.stringify(sent) + ")");
  filt.set(null);
  // hide policy: an emptied swatch's click does not toggle its series
  const elH = setup67("hide", "VW67c");
  const qh = (k) => elH.querySelector('[data-key="' + k + '"]');
  new window.crosstalk.FilterHandle("VW67c").set(["p1", "p2"]);
  fireOn(elH.querySelector("svg"), "click", qh("legend:color:t"), { clientX: 72, clientY: 14 });
  ok(!qh("legend:color:t").classList.contains("vellumwidget-legend-off"), "VW-67: under legend_click = 'hide' an emptied swatch's click is a no-op");
}

// ===================== VW-73: a legend swatch key never leaves the widget =====================
{
  const calls = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v, o: o }) };
  HTMLWidgets.shinyMode = true;
  const e = document.createElement("div");
  e.id = "vw73";
  document.body.appendChild(e);
  const inst = widgetDef.factory(e, 100, 100);
  inst.renderValue({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
      '<path data-key="p1" d="M1 1h5v5z"/><path data-key="q1" d="M20 1h5v5z"/>' +
      '<path data-key="legend:color:s" d="M70 1h5v5z"/></svg>',
    elements: [
      { key: "p1", legend: ["color:s"], x0: 1, y0: 1, x1: 6, y1: 6 },
      { key: "q1", legend: ["color:t"], x0: 20, y0: 1, x1: 25, y1: 6 },
      { key: "legend:color:s", legend_for: "color:s", tooltip: "s", x0: 70, y0: 1, x1: 75, y1: 6 }
    ],
    options: { tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple", crosstalk: "VW73", group: "VW73bus" }
  });
  let ct = null;
  const peer = new window.crosstalk.SelectionHandle("VW73");
  peer.on("change", (ev) => { if (ev.sender !== peer) ct = ev.value; });
  const sw = e.querySelector('[data-key="legend:color:s"]');
  fireOn(e.querySelector("svg"), "click", sw, { clientX: 72, clientY: 3 });
  ok(e.querySelector('[data-key="p1"]').classList.contains("vellumwidget-selected"), "VW-73 setup: a swatch click selects its series");
  ok(sw.classList.contains("vellumwidget-selected"), "VW-73: the swatch keeps its own selected styling");
  ok(JSON.stringify(ct) === '["p1"]', "VW-73: crosstalk gets the series' data keys only (" + JSON.stringify(ct) + ")");
  const sel = calls.filter((c) => c.id === "vw73_selected").pop();
  ok(sel && JSON.stringify(sel.v) === '["p1"]', "VW-73: input$<id>_selected carries no legend key (" + JSON.stringify(sel && sel.v) + ")");
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

// ===================== legend click-to-hide / -isolate =====================
{
  // Three series (s, t, u), each with two member marks, plus one swatch per series.
  const legendSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" viewBox="0 0 100 40">' +
    '<path data-key="s1" d="M1 1h5v5z"/><path data-key="s2" d="M8 1h5v5z"/>' +
    '<path data-key="t1" d="M20 1h5v5z"/><path data-key="t2" d="M27 1h5v5z"/>' +
    '<path data-key="u1" d="M40 1h5v5z"/><path data-key="u2" d="M47 1h5v5z"/>' +
    '<path data-key="legend:color:s" d="M80 1h5v5z"/>' +
    '<path data-key="legend:color:t" d="M80 12h5v5z"/>' +
    '<path data-key="legend:color:u" d="M80 23h5v5z"/></svg>';
  const legendElems = [
    { key: "s1", legend: ["color:s"], tooltip: "s1", x0: 1, y0: 1, x1: 6, y1: 6 },
    { key: "s2", legend: ["color:s"], tooltip: "s2", x0: 8, y0: 1, x1: 13, y1: 6 },
    { key: "t1", legend: ["color:t"], tooltip: "t1", x0: 20, y0: 1, x1: 25, y1: 6 },
    { key: "t2", legend: ["color:t"], tooltip: "t2", x0: 27, y0: 1, x1: 32, y1: 6 },
    { key: "u1", legend: ["color:u"], tooltip: "u1", x0: 40, y0: 1, x1: 45, y1: 6 },
    { key: "u2", legend: ["color:u"], tooltip: "u2", x0: 47, y0: 1, x1: 52, y1: 6 },
    { key: "legend:color:s", legend_for: "color:s", tooltip: "s", x0: 80, y0: 1, x1: 85, y1: 6 },
    { key: "legend:color:t", legend_for: "color:t", tooltip: "t", x0: 80, y0: 12, x1: 85, y1: 17 },
    { key: "legend:color:u", legend_for: "color:u", tooltip: "u", x0: 80, y0: 23, x1: 85, y1: 28 }
  ];
  const legOpts = (policy) => ({
    svg: legendSvg, elements: legendElems,
    options: {
      tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true,
      nearest: false, selectMode: "multiple", legendClick: policy, legendDblclickMs: 0
    }
  });

  // --- policy "hide": single click hides the series, does NOT select it ---
  const elHide = mount(legOpts("hide"));
  const swatchT = elHide.querySelector('[data-key="legend:color:t"]');
  fireOn(elHide.querySelector("svg"), "click", swatchT);
  ok(
    elHide.querySelector('[data-key="t1"]').classList.contains("vellumwidget-legend-hidden") &&
      elHide.querySelector('[data-key="t2"]').classList.contains("vellumwidget-legend-hidden"),
    'legend "hide": clicking a swatch hides its series\' marks'
  );
  ok(
    !elHide.querySelector('[data-key="t1"]').classList.contains("vellumwidget-selected"),
    'legend "hide": clicking a swatch does not select the series'
  );
  ok(swatchT.classList.contains("vellumwidget-legend-off"), 'legend "hide": the toggled-off swatch is dimmed');
  // hovering the hidden series' (still-indexed) mark shows nothing
  fireOn(elHide.querySelector("svg"), "pointermove", elHide.querySelector('[data-key="t1"]'));
  ok(
    !elHide.querySelector(".vellumwidget-tip").classList.contains("vellumwidget-show"),
    'legend "hide": a hidden mark is not hovered (no tooltip)'
  );
  // click again -> show
  fireOn(elHide.querySelector("svg"), "click", swatchT);
  ok(
    !elHide.querySelector('[data-key="t1"]').classList.contains("vellumwidget-legend-hidden"),
    'legend "hide": a second click shows the series again'
  );

  // --- double-click isolates; double-click again restores ---
  // A real double-click arrives as click (detail 1), click (detail 2), dblclick.
  function fireDbl(svg, target) {
    fireOn(svg, "click", target, { detail: 1 });
    fireOn(svg, "click", target, { detail: 2 });
    fireOn(svg, "dblclick", target, { detail: 2 });
  }
  const elIso = mount(legOpts("hide"));
  fireDbl(elIso.querySelector("svg"), elIso.querySelector('[data-key="legend:color:s"]'));
  ok(
    !elIso.querySelector('[data-key="s1"]').classList.contains("vellumwidget-legend-hidden") &&
      elIso.querySelector('[data-key="t1"]').classList.contains("vellumwidget-legend-hidden") &&
      elIso.querySelector('[data-key="u1"]').classList.contains("vellumwidget-legend-hidden"),
    'legend double-click: isolates the clicked series (hides all others)'
  );
  fireDbl(elIso.querySelector("svg"), elIso.querySelector('[data-key="legend:color:s"]'));
  ok(
    elIso.querySelectorAll(".vellumwidget-legend-hidden").length === 0,
    'legend double-click: a second double-click restores every series'
  );

  // --- policy "mute": dims instead of removing ---
  const elMute = mount(legOpts("mute"));
  fireOn(elMute.querySelector("svg"), "click", elMute.querySelector('[data-key="legend:color:u"]'));
  ok(
    elMute.querySelector('[data-key="u1"]').classList.contains("vellumwidget-legend-muted") &&
      !elMute.querySelector('[data-key="u1"]').classList.contains("vellumwidget-legend-hidden"),
    'legend "mute": clicking a swatch mutes (does not remove) the series'
  );

  // --- default policy "select" is unchanged: click selects, no hide ---
  const elSel = mount(legOpts("select"));
  fireOn(elSel.querySelector("svg"), "click", elSel.querySelector('[data-key="legend:color:s"]'));
  ok(
    elSel.querySelector('[data-key="s1"]').classList.contains("vellumwidget-selected") &&
      elSel.querySelectorAll(".vellumwidget-legend-hidden").length === 0,
    'legend "select" (default): clicking a swatch still selects the series, hides nothing'
  );
}

// VW-62: a legend column with two aesthetics ships as a dictionary of value
// sets (`{levels, rv, rl}` or `{levels, cb}`, each level the element's array),
// which decodes to the same per-element arrays as the list form, so legend
// hover, hide and mute behave identically.
{
  const keys = ["s1", "s2", "t1", "legend:color:s", "legend:color:t"];
  const legList = [["color:s", "shape:s"], ["color:s", "shape:s"], ["color:t", "shape:t"], [], []];
  const base = {
    key: keys, mark: ["point", "point", "point", "rect", "rect"],
    x0: [1, 10, 20, 70, 70], y0: [1, 1, 1, 1, 12], x1: [6, 15, 25, 75, 75], y1: [6, 6, 6, 6, 17],
    legend_for: [null, null, null, "color:s", "color:t"], tooltip: [null, null, null, "s", "t"]
  };
  const lv = [["color:s", "shape:s"], ["color:t", "shape:t"]];
  const runs = Object.assign({}, base, { legend: { levels: lv, rv: [0, 1, -1], rl: [2, 1, 2] } });
  const typed = Object.assign({}, base, {
    legend: { levels: lv, cb: { type: "u8", n: 5, data: Buffer.from([1, 1, 2, 0, 0]).toString("base64") } }
  });
  const plain = Object.assign({}, base, { legend: legList });
  const dec = (c) => T.normalizeElements(c).map((e) => JSON.stringify(e.legend || null));
  const want = dec(plain);
  ok(JSON.stringify(dec(runs)) === JSON.stringify(want), "VW-62: run-coded legend sets decode as the list form");
  ok(JSON.stringify(dec(typed)) === JSON.stringify(want), "VW-62: typed-code legend sets decode as the list form");
  ok(JSON.parse(want[0]).length === 2 && JSON.parse(want[3]) === null, "VW-62: two series per mark, none on a swatch");
  const svg62 = '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
    '<path data-key="s1" d="M1 1h5v5z"/><path data-key="s2" d="M10 1h5v5z"/><path data-key="t1" d="M20 1h5v5z"/>' +
    '<path data-key="legend:color:s" d="M70 1h5v5z"/><path data-key="legend:color:t" d="M70 12h5v5z"/></svg>';
  // (a later block's own `mount` leaks out of its block, so mount directly)
  const mount62 = (opts) => {
    const e = document.createElement("div");
    document.body.appendChild(e);
    widgetDef.factory(e, 100, 100).renderValue(opts);
    return e;
  };
  const state = (policy, elements) => {
    const el = mount62({ svg: svg62, elements: elements, options: { tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple", legendClick: policy, legendDblclickMs: 0 } });
    fireOn(el.querySelector("svg"), "click", el.querySelector('[data-key="legend:color:s"]'));
    return ["s1", "s2", "t1"].map((k) => el.querySelector('[data-key="' + k + '"]').getAttribute("class") || "").join("|");
  };
  for (const policy of ["hide", "mute"]) {
    const ref = state(policy, plain);
    ok(/legend-(hidden|muted)/.test(ref), "VW-62: the list form " + policy + "s the clicked series (" + ref + ")");
    ok(state(policy, runs) === ref && state(policy, typed) === ref,
      "VW-62: legend " + policy + " is identical with the encoded sets");
  }
}

// ============ VW-89: a double-click isolates without first hiding ============
{
  const svg89 =
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" viewBox="0 0 100 40">' +
    '<path data-key="s1" d="M1 1h5v5z"/><path data-key="t1" d="M20 1h5v5z"/>' +
    '<path data-key="legend:color:s" d="M80 1h5v5z"/><path data-key="legend:color:t" d="M80 12h5v5z"/></svg>';
  const els89 = [
    { key: "s1", legend: ["color:s"], x0: 1, y0: 1, x1: 6, y1: 6 },
    { key: "t1", legend: ["color:t"], x0: 20, y0: 1, x1: 25, y1: 6 },
    { key: "legend:color:s", legend_for: "color:s", x0: 80, y0: 1, x1: 85, y1: 6 },
    { key: "legend:color:t", legend_for: "color:t", x0: 80, y0: 12, x1: 85, y1: 17 }
  ];
  const mk = (policy) => mount({
    svg: svg89, elements: els89,
    options: { hover: true, select: true, nearest: false, selectMode: "multiple", legendClick: policy }
  });
  const hidden = (e, k) => e.querySelector('[data-key="' + k + '"]').classList.contains("vellumwidget-legend-hidden");
  // a single click toggles once the double-click window has passed
  const e1 = mk("hide");
  fireOn(e1.querySelector("svg"), "click", e1.querySelector('[data-key="legend:color:s"]'), { detail: 1 });
  ok(!hidden(e1, "s1"), "VW-89: a swatch's single click waits out the double-click window");
  // a double-click never hides the series it isolates
  const e2 = mk("hide");
  const sw2 = e2.querySelector('[data-key="legend:color:s"]');
  fireOn(e2.querySelector("svg"), "click", sw2, { detail: 1 });
  fireOn(e2.querySelector("svg"), "click", sw2, { detail: 2 });
  const blink = hidden(e2, "s1");
  fireOn(e2.querySelector("svg"), "dblclick", sw2, { detail: 2 });
  ok(!blink && !hidden(e2, "s1") && hidden(e2, "t1"), "VW-89: a double-click isolates the series without hiding it first");
  // mute: a double-click on the isolated series restores every series
  const e3 = mk("mute");
  const sw3 = e3.querySelector('[data-key="legend:color:t"]');
  const dbl = () => {
    fireOn(e3.querySelector("svg"), "click", sw3, { detail: 1 });
    fireOn(e3.querySelector("svg"), "click", sw3, { detail: 2 });
    fireOn(e3.querySelector("svg"), "dblclick", sw3, { detail: 2 });
  };
  dbl();
  const iso3 = e3.querySelector('[data-key="s1"]').classList.contains("vellumwidget-legend-muted") &&
    !e3.querySelector('[data-key="t1"]').classList.contains("vellumwidget-legend-muted");
  dbl();
  ok(iso3 && e3.querySelectorAll(".vellumwidget-legend-muted").length === 0,
    "VW-89 (mute): double-click isolates, a second one restores every series");
  // two quick clicks on two swatches toggle both
  const e4 = mk("hide");
  fireOn(e4.querySelector("svg"), "click", e4.querySelector('[data-key="legend:color:s"]'), { detail: 1 });
  fireOn(e4.querySelector("svg"), "click", e4.querySelector('[data-key="legend:color:t"]'), { detail: 1 });
  ok(hidden(e4, "s1") && !hidden(e4, "t1"), "VW-89: a click on another swatch toggles the pending series at once");
  slowChecks.push(new Promise(function (resolve) {
    setTimeout(function () {
      ok(hidden(e4, "s1") && hidden(e4, "t1"), "VW-89: two quick clicks on two swatches toggle both");
      ok(hidden(e1, "s1"), "VW-89: the single click toggles the series once the window has passed");
      ok(!hidden(e2, "s1") && hidden(e2, "t1"), "VW-89: no stale single-click toggle fires after a double-click");
      ok(e3.querySelectorAll(".vellumwidget-legend-muted").length === 0, "VW-89 (mute): no stale toggle after two double-clicks");
      resolve();
    }, 500);
  }));
}

finish();
