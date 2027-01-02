// Legend interaction: hover, click-to-hide/isolate, double-click and cross-
// filters (srcts/features/legend.ts).
"use strict";
const { ok, untype, window, HTMLWidgets, T, installCrosstalk, mount, fireOn, firePointer, slowChecks, finish } = require("./harness");

installCrosstalk();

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
}).el;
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

// ===================== a cross-filter leaves the legend alone =====================
{
  const elFiltered = mount({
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
    options: { tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple", legendClick: "hide", legendDblclickMs: 0, crosstalk: "legendFilt" }
  }).el;
  const q = (k) => elFiltered.querySelector('[data-key="' + k + '"]');
  const filt = new window.crosstalk.FilterHandle("legendFilt");
  filt.set(["p1", "p2"]); // a crosstalk filter keeping series s
  ok(q("q1").classList.contains("vellumwidget-filtered"), "the filter hides the dropped series' mark");
  ok(!q("p1").classList.contains("vellumwidget-filtered"), "the filter keeps the kept series' marks");
  ok(!q("legend:color:s").classList.contains("vellumwidget-filtered") && !q("legend:color:t").classList.contains("vellumwidget-filtered"),
    "no legend swatch is hidden by the filter (kept or dropped series)");
  // Legend hide still works under the filter: clicking the s swatch hides p1/p2
  // and dims (not hides) the swatch.
  fireOn(elFiltered.querySelector("svg"), "click", q("legend:color:s"));
  ok(q("p1").classList.contains("vellumwidget-legend-hidden") && q("legend:color:s").classList.contains("vellumwidget-legend-off") &&
    !q("legend:color:s").classList.contains("vellumwidget-filtered"),
    "a legend click under a filter hides its series and dims its swatch");
  fireOn(elFiltered.querySelector("svg"), "click", q("legend:color:s"));
  filt.set(null);
  ok(!q("legend:color:t").classList.contains("vellumwidget-legend-empty"), "clearing the filter un-dims every swatch");
  ok(!q("q1").classList.contains("vellumwidget-filtered") && !q("p1").classList.contains("vellumwidget-legend-hidden"),
    "clearing the filter and the legend toggle restores every mark");
}

// ===================== a swatch whose whole series is filtered out is inert =====================
{
  function setupFiltered(policy, group) {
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
    }).el;
  }
  // select policy: the t series (q1) is filtered out entirely
  const el = setupFiltered(null, "legendFiltB");
  const q = (k) => el.querySelector('[data-key="' + k + '"]');
  const svgE = el.querySelector("svg");
  let sent = null;
  const peer = new window.crosstalk.SelectionHandle("legendFiltB");
  peer.on("change", (e) => { if (e.sender !== peer) sent = e.value; });
  const filt = new window.crosstalk.FilterHandle("legendFiltB");
  filt.set(["p1", "p2"]);
  ok(q("legend:color:t").classList.contains("vellumwidget-legend-empty") && !q("legend:color:s").classList.contains("vellumwidget-legend-empty"),
    "only the swatch of a fully filtered series is dimmed");
  fireOn(svgE, "pointermove", q("legend:color:t"), { clientX: 72, clientY: 14 });
  ok(!el.classList.contains("vellumwidget-hovering"), "hovering an emptied swatch dims nothing");
  fireOn(svgE, "click", q("legend:color:t"), { clientX: 72, clientY: 14 });
  ok(!q("q1").classList.contains("vellumwidget-selected") && sent === null,
    "clicking an emptied swatch selects no hidden rows and broadcasts nothing");
  // a partly filtered series: hover and select touch only its visible marks
  filt.set(["p1", "q1"]);
  ok(!q("legend:color:s").classList.contains("vellumwidget-legend-empty") && !q("legend:color:t").classList.contains("vellumwidget-legend-empty"),
    "a partly filtered series keeps its swatch live");
  fireOn(svgE, "pointermove", q("legend:color:s"), { clientX: 72, clientY: 3 });
  ok(q("p1").classList.contains("vellumwidget-hl") && !q("p2").classList.contains("vellumwidget-hl"),
    "hovering a partly filtered series' swatch highlights only its visible marks");
  fireOn(svgE, "pointerleave", svgE);
  fireOn(svgE, "click", q("legend:color:s"), { clientX: 72, clientY: 3 });
  ok(q("p1").classList.contains("vellumwidget-selected") && sent && sent.indexOf("p1") >= 0 && sent.indexOf("p2") < 0,
    "clicking it selects and broadcasts only the visible rows (" + JSON.stringify(sent) + ")");
  filt.set(null);
  // hide policy: an emptied swatch's click does not toggle its series
  const elH = setupFiltered("hide", "legendFiltC");
  const qh = (k) => elH.querySelector('[data-key="' + k + '"]');
  new window.crosstalk.FilterHandle("legendFiltC").set(["p1", "p2"]);
  fireOn(elH.querySelector("svg"), "click", qh("legend:color:t"), { clientX: 72, clientY: 14 });
  ok(!qh("legend:color:t").classList.contains("vellumwidget-legend-off"), "under legend_click = 'hide' an emptied swatch's click is a no-op");
}

// ===================== a legend swatch key never leaves the widget =====================
{
  const calls = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v, o: o }) };
  HTMLWidgets.shinyMode = true;
  const e = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
      '<path data-key="p1" d="M1 1h5v5z"/><path data-key="q1" d="M20 1h5v5z"/>' +
      '<path data-key="legend:color:s" d="M70 1h5v5z"/></svg>',
    elements: [
      { key: "p1", legend: ["color:s"], x0: 1, y0: 1, x1: 6, y1: 6 },
      { key: "q1", legend: ["color:t"], x0: 20, y0: 1, x1: 25, y1: 6 },
      { key: "legend:color:s", legend_for: "color:s", tooltip: "s", x0: 70, y0: 1, x1: 75, y1: 6 }
    ],
    options: { tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple", crosstalk: "swatchCt", group: "swatchBus" }
  }, 100, 100, "swatchkey").el;
  let ct = null;
  const peer = new window.crosstalk.SelectionHandle("swatchCt");
  peer.on("change", (ev) => { if (ev.sender !== peer) ct = ev.value; });
  const sw = e.querySelector('[data-key="legend:color:s"]');
  fireOn(e.querySelector("svg"), "click", sw, { clientX: 72, clientY: 3 });
  ok(e.querySelector('[data-key="p1"]').classList.contains("vellumwidget-selected"), "setup: a swatch click selects its series");
  ok(sw.classList.contains("vellumwidget-selected"), "the swatch keeps its own selected styling");
  ok(JSON.stringify(ct) === '["p1"]', "crosstalk gets the series' data keys only (" + JSON.stringify(ct) + ")");
  const sel = calls.filter((c) => c.id === "swatchkey_selected").pop();
  ok(sel && JSON.stringify(sel.v) === '["p1"]', "input$<id>_selected carries no legend key (" + JSON.stringify(sel && sel.v) + ")");
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

// ============ a data mark keyed "legend:..." is data, not a swatch ============
// Only `legend_for` makes an element a swatch; a user's data_id that happens to
// start with "legend:" reaches _selected, crosstalk and _brush$keys.
{
  const calls = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v, o: o }) };
  HTMLWidgets.shinyMode = true;
  const e = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
      '<path data-key="legend:a" d="M1 1h9v9z"/><path data-key="b" d="M20 1h9v9z"/></svg>',
    elements: [{ key: "legend:a", x0: 1, y0: 1, x1: 10, y1: 10 }, { key: "b", x0: 20, y0: 1, x1: 29, y1: 10 }],
    options: { hover: true, select: true, brush: true, zoom: true, nearest: false, selectMode: "multiple", crosstalk: "legendIdCt" }
  }, 60, 30, "legendid").el;
  let ct = null;
  const peer = new window.crosstalk.SelectionHandle("legendIdCt");
  peer.on("change", (ev) => { if (ev.sender !== peer) ct = ev.value; });
  const svgL = e.querySelector("svg");
  fireOn(svgL, "click", e.querySelector('[data-key="legend:a"]'), { clientX: 5, clientY: 5 });
  const sel = calls.filter((c) => c.id === "legendid_selected").pop();
  ok(sel && JSON.stringify(sel.v) === '["legend:a"]', "a data mark keyed legend:a reaches input$<id>_selected (" + JSON.stringify(sel && sel.v) + ")");
  ok(JSON.stringify(ct) === '["legend:a"]', "a data mark keyed legend:a reaches crosstalk (" + JSON.stringify(ct) + ")");
  fireOn(svgL, "click", e.querySelector('[data-key="legend:a"]'), { clientX: 5, clientY: 5 });
  svgL.getBoundingClientRect = () => ({ left: 0, top: 0, width: 60, height: 30, right: 60, bottom: 30 });
  firePointer(svgL, "pointerdown", 1, 0, 0);
  firePointer(svgL, "pointermove", 1, 59, 20, true);
  firePointer(svgL, "pointerup", 1, 59, 20, true);
  const br = calls.filter((c) => c.id === "legendid_brush").pop();
  ok(br && JSON.stringify(br.v.keys) === '["legend:a","b"]', "a data mark keyed legend:a is in _brush$keys (" + JSON.stringify(br && br.v.keys) + ")");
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
  const elHide = mount(legOpts("hide")).el;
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
  const elIso = mount(legOpts("hide")).el;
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
  const elMute = mount(legOpts("mute")).el;
  fireOn(elMute.querySelector("svg"), "click", elMute.querySelector('[data-key="legend:color:u"]'));
  ok(
    elMute.querySelector('[data-key="u1"]').classList.contains("vellumwidget-legend-muted") &&
      !elMute.querySelector('[data-key="u1"]').classList.contains("vellumwidget-legend-hidden"),
    'legend "mute": clicking a swatch mutes (does not remove) the series'
  );

  // --- default policy "select" is unchanged: click selects, no hide ---
  const elSel = mount(legOpts("select")).el;
  fireOn(elSel.querySelector("svg"), "click", elSel.querySelector('[data-key="legend:color:s"]'));
  ok(
    elSel.querySelector('[data-key="s1"]').classList.contains("vellumwidget-selected") &&
      elSel.querySelectorAll(".vellumwidget-legend-hidden").length === 0,
    'legend "select" (default): clicking a swatch still selects the series, hides nothing'
  );
}

// A legend column with two aesthetics ships as a dictionary of value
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
  ok(JSON.stringify(dec(runs)) === JSON.stringify(want), "run-coded legend sets decode as the list form");
  ok(JSON.stringify(dec(typed)) === JSON.stringify(want), "typed-code legend sets decode as the list form");
  ok(JSON.parse(want[0]).length === 2 && JSON.parse(want[3]) === null, "two series per mark, none on a swatch");
  const svgDict = '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
    '<path data-key="s1" d="M1 1h5v5z"/><path data-key="s2" d="M10 1h5v5z"/><path data-key="t1" d="M20 1h5v5z"/>' +
    '<path data-key="legend:color:s" d="M70 1h5v5z"/><path data-key="legend:color:t" d="M70 12h5v5z"/></svg>';
  const state = (policy, elements) => {
    const el = mount({ svg: svgDict, elements: elements, options: { tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple", legendClick: policy, legendDblclickMs: 0 } }).el;
    fireOn(el.querySelector("svg"), "click", el.querySelector('[data-key="legend:color:s"]'));
    return ["s1", "s2", "t1"].map((k) => el.querySelector('[data-key="' + k + '"]').getAttribute("class") || "").join("|");
  };
  for (const policy of ["hide", "mute"]) {
    const ref = state(policy, plain);
    ok(/legend-(hidden|muted)/.test(ref), "the list form " + policy + "s the clicked series (" + ref + ")");
    ok(state(policy, runs) === ref && state(policy, typed) === ref,
      "legend " + policy + " is identical with the encoded sets");
  }
}

// ============ a double-click isolates without first hiding ============
{
  const svgDbl =
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" viewBox="0 0 100 40">' +
    '<path data-key="s1" d="M1 1h5v5z"/><path data-key="t1" d="M20 1h5v5z"/>' +
    '<path data-key="legend:color:s" d="M80 1h5v5z"/><path data-key="legend:color:t" d="M80 12h5v5z"/></svg>';
  const elsDbl = [
    { key: "s1", legend: ["color:s"], x0: 1, y0: 1, x1: 6, y1: 6 },
    { key: "t1", legend: ["color:t"], x0: 20, y0: 1, x1: 25, y1: 6 },
    { key: "legend:color:s", legend_for: "color:s", x0: 80, y0: 1, x1: 85, y1: 6 },
    { key: "legend:color:t", legend_for: "color:t", x0: 80, y0: 12, x1: 85, y1: 17 }
  ];
  const mk = (policy) => mount({
    svg: svgDbl, elements: elsDbl,
    options: { hover: true, select: true, nearest: false, selectMode: "multiple", legendClick: policy }
  }).el;
  const hidden = (e, k) => e.querySelector('[data-key="' + k + '"]').classList.contains("vellumwidget-legend-hidden");
  // a single click toggles once the double-click window has passed
  const e1 = mk("hide");
  fireOn(e1.querySelector("svg"), "click", e1.querySelector('[data-key="legend:color:s"]'), { detail: 1 });
  ok(!hidden(e1, "s1"), "a swatch's single click waits out the double-click window");
  // a double-click never hides the series it isolates
  const e2 = mk("hide");
  const sw2 = e2.querySelector('[data-key="legend:color:s"]');
  fireOn(e2.querySelector("svg"), "click", sw2, { detail: 1 });
  fireOn(e2.querySelector("svg"), "click", sw2, { detail: 2 });
  const blink = hidden(e2, "s1");
  fireOn(e2.querySelector("svg"), "dblclick", sw2, { detail: 2 });
  ok(!blink && !hidden(e2, "s1") && hidden(e2, "t1"), "a double-click isolates the series without hiding it first");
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
    "mute: double-click isolates, a second one restores every series");
  // two quick clicks on two swatches toggle both
  const e4 = mk("hide");
  fireOn(e4.querySelector("svg"), "click", e4.querySelector('[data-key="legend:color:s"]'), { detail: 1 });
  fireOn(e4.querySelector("svg"), "click", e4.querySelector('[data-key="legend:color:t"]'), { detail: 1 });
  ok(hidden(e4, "s1") && !hidden(e4, "t1"), "a click on another swatch toggles the pending series at once");
  slowChecks.push(new Promise(function (resolve) {
    setTimeout(function () {
      ok(hidden(e4, "s1") && hidden(e4, "t1"), "two quick clicks on two swatches toggle both");
      ok(hidden(e1, "s1"), "the single click toggles the series once the window has passed");
      ok(!hidden(e2, "s1") && hidden(e2, "t1"), "no stale single-click toggle fires after a double-click");
      ok(e3.querySelectorAll(".vellumwidget-legend-muted").length === 0, "mute: no stale toggle after two double-clicks");
      resolve();
    }, 500);
  }));
}

// ===================== legend state from the server, and input$<id>_legend =====================
{
  const calls = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v, o: o }) };
  HTMLWidgets.shinyMode = true;
  function mountLegend(id, policy) {
    return mount({
      svg:
        '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
        '<path data-key="p1" d="M1 1h5v5z"/><path data-key="q1" d="M20 1h5v5z"/><path data-key="r1" d="M40 1h5v5z"/>' +
        '<path data-key="legend:color:s" d="M70 1h5v5z"/><path data-key="legend:color:t" d="M70 12h5v5z"/>' +
        '<path data-key="legend:shape:s" d="M80 1h5v5z"/></svg>',
      elements: [
        { key: "p1", legend: ["color:s", "shape:s"], x0: 1, y0: 1, x1: 6, y1: 6 },
        { key: "q1", legend: ["color:t"], x0: 20, y0: 1, x1: 25, y1: 6 },
        { key: "r1", x0: 40, y0: 1, x1: 45, y1: 6 },
        { key: "legend:color:s", legend_for: "color:s", x0: 70, y0: 1, x1: 75, y1: 6 },
        { key: "legend:color:t", legend_for: "color:t", x0: 70, y0: 12, x1: 75, y1: 17 },
        { key: "legend:shape:s", legend_for: "shape:s", x0: 80, y0: 1, x1: 85, y1: 6 }
      ],
      options: Object.assign({ hover: true, select: true, nearest: false, selectMode: "multiple", legendDblclickMs: 0 },
        policy ? { legendClick: policy } : {})
    }, 90, 30, id);
  }
  const last = (id) => calls.filter((c) => c.id === id + "_legend").pop();
  const W = mountLegend("lgsel"); // legend_click = "select": no pointer toggles
  const q = (k) => W.el.querySelector('[data-key="' + k + '"]');
  ok(JSON.stringify(last("lgsel").v) === '{"color":{"hidden":[],"muted":[]},"shape":{"hidden":[],"muted":[]}}',
    "legend input: a render reports every legend with nothing hidden or muted");

  W.inst._call("legend", { series: ["color:t"], state: "hidden" });
  ok(q("q1").classList.contains("vellumwidget-legend-hidden") && q("legend:color:t").classList.contains("vellumwidget-legend-off"),
    "proxy legend: hides a series' marks and dims its swatch, even under the select policy");
  ok(W.inst._test.inert("q1"), "proxy legend: a hidden series' marks take no hover or brush");
  ok(JSON.stringify(last("lgsel").v.color) === '{"hidden":["t"],"muted":[]}', "legend input: reports the hidden value");

  calls.length = 0;
  W.inst._call("legend", { series: "s", state: "muted" }); // a bare value: every legend's "s"
  ok(q("p1").classList.contains("vellumwidget-legend-muted") && !q("p1").classList.contains("vellumwidget-legend-hidden"),
    "proxy legend: mutes a series, faded but kept");
  const v = last("lgsel").v;
  ok(JSON.stringify(v.color.muted) === '["s"]' && JSON.stringify(v.shape.muted) === '["s"]',
    "proxy legend: a bare value stands for that value in every legend");

  calls.length = 0;
  W.inst._call("legend", { series: ["color:t"], state: "hidden" }); // no change
  ok(!last("lgsel"), "legend input: an unchanged state is not sent again");

  W.inst._call("legend", { state: "shown" });
  ok(!W.el.querySelector(".vellumwidget-legend-hidden, .vellumwidget-legend-muted, .vellumwidget-legend-off"),
    "proxy legend: show with no series shows every series");
  ok(JSON.stringify(last("lgsel").v.color) === '{"hidden":[],"muted":[]}', "legend input: reports the series shown again");
  W.inst._call("legend", { series: ["color:s"], state: "bogus" });
  ok(!W.el.querySelector(".vellumwidget-legend-off"), "proxy legend: an unknown state changes nothing");

  // a user's swatch click reports too, and returns the series to the policy
  const H = mountLegend("lghide", "mute");
  H.inst._call("legend", { series: ["color:t"], state: "hidden" });
  const qh = (k) => H.el.querySelector('[data-key="' + k + '"]');
  fireOn(H.el.querySelector("svg"), "click", qh("legend:color:s"));
  ok(qh("p1").classList.contains("vellumwidget-legend-muted"), "legend click: toggles under the widget's policy (mute)");
  ok(JSON.stringify(last("lghide").v.color) === '{"hidden":["t"],"muted":["s"]}',
    "legend input: reports a user's click beside the server's state");
  fireOn(H.el.querySelector("svg"), "click", qh("legend:color:t"));
  ok(!qh("q1").classList.contains("vellumwidget-legend-hidden") && JSON.stringify(last("lghide").v.color.hidden) === "[]",
    "legend click: a series the server hid toggles back on");

  // no legend series: NULL
  const N = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path data-key="k" d="M1 1h2v2z"/></svg>',
    elements: [{ key: "k", x0: 1, y0: 1, x1: 3, y1: 3 }],
    options: { hover: true, select: true }
  }, 10, 10, "lgnone");
  ok(last("lgnone") && last("lgnone").v === null, "legend input: NULL for a plot without legend series");

  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

// ============ a double-click isolates within its own legend ============
{
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" viewBox="0 0 100 40">' +
    '<path data-key="a" d="M1 1h5v5z"/><path data-key="b" d="M8 1h5v5z"/><path data-key="c" d="M20 1h5v5z"/>' +
    '<path data-key="legend:color:s" d="M80 1h5v5z"/><path data-key="legend:color:t" d="M80 12h5v5z"/>' +
    '<path data-key="legend:shape:x" d="M90 1h5v5z"/><path data-key="legend:shape:y" d="M90 12h5v5z"/></svg>';
  const els = [
    { key: "a", legend: ["color:s", "shape:x"], x0: 1, y0: 1, x1: 6, y1: 6 },
    { key: "b", legend: ["color:t", "shape:y"], x0: 8, y0: 1, x1: 13, y1: 6 },
    { key: "c", legend: ["color:s", "shape:y"], x0: 20, y0: 1, x1: 25, y1: 6 },
    { key: "legend:color:s", legend_for: "color:s", x0: 80, y0: 1, x1: 85, y1: 6 },
    { key: "legend:color:t", legend_for: "color:t", x0: 80, y0: 12, x1: 85, y1: 17 },
    { key: "legend:shape:x", legend_for: "shape:x", x0: 90, y0: 1, x1: 95, y1: 6 },
    { key: "legend:shape:y", legend_for: "shape:y", x0: 90, y0: 12, x1: 95, y1: 17 },
  ];
  const m = mount({ svg, elements: els, options: { hover: true, select: true, legendClick: "hide", legendDblclickMs: 0 } });
  const s = m.el.querySelector("svg");
  const dbl = (k) => {
    const t = m.el.querySelector('[data-key="legend:' + k + '"]');
    fireOn(s, "click", t, { detail: 1 }); fireOn(s, "click", t, { detail: 2 }); fireOn(s, "dblclick", t, { detail: 2 });
  };
  const hidden = () => Array.from(m.el.querySelectorAll(".vellumwidget-legend-hidden"))
    .map((e) => e.getAttribute("data-key")).filter((k) => k.indexOf("legend:") !== 0).sort().join(",");
  dbl("color:s");
  ok(hidden() === "b" && JSON.stringify(m.inst._test.legendOff()) === '["color:t"]',
    "with two legends a double-click hides only the other keys of its own legend (hidden: " + hidden() + ")");
  dbl("shape:y");
  ok(hidden() === "a,b", "isolating in a second legend keeps the first legend's isolation (hidden: " + hidden() + ")");
  dbl("color:s");
  ok(hidden() === "a", "a second double-click restores only its own legend (hidden: " + hidden() + ")");
}

finish();
