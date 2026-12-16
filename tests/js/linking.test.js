// Cross-widget linking: the widget bus, crosstalk, and lines under linked
// selections (srcts/linking.ts).
"use strict";
const { ok, untype, window, document, HTMLWidgets, T, installCrosstalk, mount, fireOn, firePointer, svg2paths, asyncChecks, slowChecks, finish } = require("./harness");

installCrosstalk();

// ===================== linking: own cross-widget bus (Option group) =====================

const linkOpts = () => ({
  svg: svg2paths,
  elements: [{ key: "x", x0: 1, y0: 1, x1: 10, y1: 10 }, { key: "y", x0: 40, y0: 1, x1: 49, y1: 10 }],
  options: {
    tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true,
    nearest: true, selectMode: "multiple", group: "L1"
  }
});
const elA = mount(linkOpts()).el;
const elB = mount(linkOpts()).el;
// click "x" in A -> B reflects the same selection (linked by data-key)
fireOn(elA.querySelector("svg"), "click", elA.querySelector('[data-key="x"]'));
ok(elA.querySelector('[data-key="x"]').classList.contains("vellumwidget-selected"), "own bus: local selection applied in A");
ok(elB.querySelector('[data-key="x"]').classList.contains("vellumwidget-selected"), "own bus: selection linked into B");
ok(!elB.querySelector('[data-key="y"]').classList.contains("vellumwidget-selected"), "own bus: only the linked key is selected in B");

// ===================== selection projection by field (hover_group) =====================
const elG = mount({
  svg: svg2paths,
  elements: [
    { key: "x", hover_group: "g", x0: 1, y0: 1, x1: 10, y1: 10 },
    { key: "y", hover_group: "g", x0: 40, y0: 1, x1: 49, y1: 10 }
  ],
  options: { tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true, nearest: true, selectMode: "multiple" }
}).el;
fireOn(elG.querySelector("svg"), "click", elG.querySelector('[data-key="x"]'));
ok(
  elG.querySelector('[data-key="x"]').classList.contains("vellumwidget-selected") &&
    elG.querySelector('[data-key="y"]').classList.contains("vellumwidget-selected"),
  "field projection: clicking one selects the whole hover_group"
);

// ===================== crosstalk bridge (selection + filter) =====================

const elC = mount({
  svg: svg2paths,
  elements: [{ key: "x", x0: 1, y0: 1, x1: 10, y1: 10 }, { key: "y", x0: 40, y0: 1, x1: 49, y1: 10 }],
  options: {
    tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true,
    nearest: true, selectMode: "multiple", crosstalk: "G"
  }
}).el;
// local select -> pushed to the crosstalk selection channel
fireOn(elC.querySelector("svg"), "click", elC.querySelector('[data-key="y"]'));
const selVal = window.crosstalk._ch("G", "selection")[0]._ls; // ensure handle exists
ok(window.crosstalk._ch("G", "selection").length >= 1, "crosstalk: widget created a SelectionHandle in the group");
// incoming selection from a peer handle -> applied in the widget
const peerSel = new window.crosstalk.SelectionHandle("G");
peerSel.set(["x"]);
ok(elC.querySelector('[data-key="x"]').classList.contains("vellumwidget-selected"), "crosstalk: incoming selection highlights the key");
ok(!elC.querySelector('[data-key="y"]').classList.contains("vellumwidget-selected"), "crosstalk: incoming selection replaces the prior one");
// incoming filter -> non-matching elements hidden (display-tier cross-filter)
const peerFilt = new window.crosstalk.FilterHandle("G");
peerFilt.set(["x"]);
ok(elC.querySelector('[data-key="y"]').classList.contains("vellumwidget-filtered"), "crosstalk: filter hides the non-matching element");
ok(!elC.querySelector('[data-key="x"]').classList.contains("vellumwidget-filtered"), "crosstalk: filter keeps the matching element");
peerFilt.set(null);
ok(!elC.querySelector('[data-key="y"]').classList.contains("vellumwidget-filtered"), "crosstalk: null filter clears the cross-filter");

// ===================== linking lifecycle: group change + removal =====================
{
  const lopts = (group, ct) => {
    const o = linkOpts();
    o.options = Object.assign({}, o.options, { group: group, crosstalk: ct });
    return o;
  };
  const mk = (group, ct) => mount(lopts(group, ct));
  const isSel = (w, k) => w.el.querySelector('[data-key="' + k + '"]').classList.contains("vellumwidget-selected");
  const click = (w, k) => fireOn(w.el.querySelector("svg"), "click", w.el.querySelector('[data-key="' + k + '"]'));
  const wA = mk("lifeA"), wB = mk("lifeA"), wC = mk("lifeB");
  ok(T.bus.lifeA.length === 2 && T.bus.lifeB.length === 1, "linking lifecycle: widgets join their groups");
  wB.inst.renderValue(lopts("lifeA")); // same group again: no duplicate membership
  ok(T.bus.lifeA.length === 2, "linking lifecycle: a re-render in the same group does not join twice");
  wB.inst.renderValue(lopts("lifeB")); // Shiny re-render with a new group
  ok(T.bus.lifeA.length === 1 && T.bus.lifeB.length === 2, "linking lifecycle: a group change leaves the old group and joins the new one");
  click(wA, "x");
  ok(!isSel(wB, "x"), "linking lifecycle: the old group's selections no longer reach the widget");
  click(wC, "y");
  ok(isSel(wB, "y"), "linking lifecycle: the new group's selections do");
  // Crosstalk: a changed group closes the old handles and opens new ones.
  const wX = mk(null, "lifeCt1");
  const oldSel = window.crosstalk._ch("lifeCt1", "selection")[0];
  wX.inst.renderValue(lopts(null, "lifeCt2"));
  ok(oldSel.closed && window.crosstalk._ch("lifeCt1", "selection").length === 0 && window.crosstalk._ch("lifeCt2", "selection").length === 1,
    "linking lifecycle: a crosstalk group change closes the old handles and opens new ones");
  const peerX = new window.crosstalk.SelectionHandle("lifeCt2");
  peerX.set(["y"]);
  peerX.close();
  ok(isSel(wX, "y"), "linking lifecycle: the new crosstalk group's selection is applied");
  // Removal: the element leaves the page -> bus membership and crosstalk handles are freed.
  wB.el.remove();
  wX.el.remove();
  asyncChecks.push(function () {
    ok(T.bus.lifeB.length === 1, "linking lifecycle: a removed widget is dropped from the bus");
    ok(window.crosstalk._ch("lifeCt2", "selection").length === 0 && window.crosstalk._ch("lifeCt2", "filter").length === 0,
      "linking lifecycle: a removed widget's crosstalk handles are closed");
    click(wC, "x"); // publishing to the group still works for the remaining member
    ok(isSel(wC, "x"), "linking lifecycle: the remaining member keeps working");
    wA.el.remove();
  });
  asyncChecks.push(function () {
    ok(T.bus.lifeA === undefined, "linking lifecycle: an emptied group is deleted from the bus");
  });
}

// ===================== a widget taken off the page and put back =====================
// A layout that moves a widget in two steps (off the page in one task, back
// in a later one) tears it down in between; back on the page, it links again.
{
  const lopts = () => {
    const o = linkOpts();
    o.options = Object.assign({}, o.options, { group: "moveG", crosstalk: "moveCt" });
    return o;
  };
  const wM = mount(lopts()), wP = mount(lopts());
  const isSel = (w, k) => w.el.querySelector('[data-key="' + k + '"]').classList.contains("vellumwidget-selected");
  const click = (w, k) => fireOn(w.el.querySelector("svg"), "click", w.el.querySelector('[data-key="' + k + '"]'));
  const parent = wM.el.parentNode;
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  wM.el.remove();
  slowChecks.push(tick().then(function () {
    ok(T.bus.moveG.length === 1 && window.crosstalk._ch("moveCt", "selection").length === 1,
      "re-attach: a widget off the page leaves the bus and closes its crosstalk handles");
    parent.appendChild(wM.el);
    return tick();
  }).then(function () {
    ok(T.bus.moveG.length === 2, "re-attach: back on the page, the widget rejoins the bus");
    ok(window.crosstalk._ch("moveCt", "selection").length === 2 && window.crosstalk._ch("moveCt", "filter").length === 2,
      "re-attach: back on the page, the widget opens its crosstalk handles again");
    click(wP, "y");
    ok(isSel(wM, "y"), "re-attach: a peer's selection over the bus reaches it again");
    const peer = new window.crosstalk.SelectionHandle("moveCt");
    peer.set(["x"]);
    peer.close();
    ok(isSel(wM, "x") && !isSel(wM, "y"), "re-attach: a crosstalk selection reaches it again");
    click(wM, "y");
    ok(isSel(wP, "y"), "re-attach: its own selection reaches its peers again");
    // taken off for good: it is torn down as before
    wM.el.remove();
    return tick();
  }).then(function () {
    ok(T.bus.moveG.length === 1 && window.crosstalk._ch("moveCt", "selection").length === 1,
      "re-attach: removed again, the widget leaves the bus and crosstalk again");
  }));
}

// ===================== a line series under a cross-filter / linked selection =====================
{
  // three line series keyed by their first row (r1, r11, r21), each listing its
  // rows; plus a point layer sharing the data_id (its r1 shares the a line's key)
  const rk = (lo, hi) => { const o = []; for (let i = lo; i <= hi; i++) o.push("r" + i); return o; };
  const dec = T && T.decodeRowKeys;
  ok(typeof dec === "function", "decodeRowKeys is exposed for tests");
  if (dec) {
    const d = dec({ at: [0, 2], v: [[["r", 1, 3], "x"], [["p1-1:l2:", 9, 2]]] }, 3);
    ok(JSON.stringify(d) === JSON.stringify([["r1", "r2", "r3", "x"], null, ["p1-1:l2:9", "p1-1:l2:10"]]),
      "row-key runs decode to their keys (" + JSON.stringify(d) + ")");
    const one = dec({ at: 1, v: [[["r", 11, 2]]] }, 2);
    ok(one && one[0] === null && JSON.stringify(one[1]) === '["r11","r12"]', "a lone entry (unboxed at) decodes");
  }
  // vellumplot keys each series apart from its rows: "<first row>␟s<layer>"
  const S = (k, l) => k + "␟s" + (l || 1);
  const ar = (lo, hi) => { const o = []; for (let i = lo; i <= hi; i++) o.push("r" + i); return o; };
  // lines (layer 1) and, with `pts`, a point per row 1..30 (layer 2); `pointsFirst` puts the points first
  function mountLines(group, pts, pointsFirst, shiny) {
    const lk = [S("r1"), S("r11"), S("r21")].map((k) => pts && pointsFirst ? k.replace("s1", "s2") : k);
    const lines = { key: lk, mark: ["line", "line", "line"], x0: [1, 1, 1], y0: [0, 9, 19], x1: [30, 30, 30], y1: [2, 11, 21],
      rk: [[["r", 1, 10]], [["r", 11, 10]], [["r", 21, 10]]] };
    const pk = pts ? ar(1, 30) : [];
    const points = { key: pk, mark: pk.map(() => "point"), x0: pk.map((_, i) => (i % 10) * 3), y0: pk.map((_, i) => Math.floor(i / 10) * 10),
      x1: pk.map((_, i) => (i % 10) * 3 + 2), y1: pk.map((_, i) => Math.floor(i / 10) * 10 + 2) };
    const first = pointsFirst ? points : lines, second = pointsFirst ? lines : points;
    const cat = (f) => first[f].concat(second[f]);
    const lineAt = pointsFirst ? [pk.length, pk.length + 1, pk.length + 2] : [0, 1, 2];
    const node = (k, m) => m === "line" ? '<path data-key="' + k + '" d="M1 1L30 1"/>' : '<circle data-key="' + k + '" cx="1" cy="1" r="1"/>';
    const keys = cat("key"), marks = cat("mark");
    if (shiny) { window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => shiny.push({ id: iid, v: v }) }; HTMLWidgets.shinyMode = true; }
    const { el: e, inst } = mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' + keys.map((k, i) => node(k, marks[i])).join("") + "</svg>",
      elements: { key: keys, mark: marks, x0: cat("x0"), y0: cat("y0"), x1: cat("x1"), y1: cat("y1"),
        row_keys: { at: lineAt, v: lines.rk } },
      options: { tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple", crosstalk: group }
    }, 100, 100, group);
    if (shiny) { HTMLWidgets.shinyMode = false; }
    return { el: e, inst: inst, lk: lk };
  }
  const L = mountLines("lineFilter");
  const el = L.el;
  const q = (k) => el.querySelector('[data-key="' + k + '"]');
  const filt = new window.crosstalk.FilterHandle("lineFilter");
  filt.set(["r2", "r3", "r4", "r5", "r11", "r12", "r13"]);
  ok(!q(S("r1")).classList.contains("vellumwidget-filtered"), "a filter keeping r2-r5 keeps the a line (its first row dropped)");
  ok(!q(S("r11")).classList.contains("vellumwidget-filtered"), "a filter keeping r11-r13 keeps the b line");
  ok(q(S("r21")).classList.contains("vellumwidget-filtered"), "a line none of whose rows is kept is hidden");
  filt.set(["r21", "r22"]);
  ok(q(S("r1")).classList.contains("vellumwidget-filtered") && q(S("r11")).classList.contains("vellumwidget-filtered") &&
     !q(S("r21")).classList.contains("vellumwidget-filtered"), "a filter keeping r21-r22 keeps only the c line");
  filt.set(["r30"]);
  ok(!q(S("r21")).classList.contains("vellumwidget-filtered"), "a filter keeping only a series' last row keeps it");
  filt.set(null);
  // linked selection: a row in a peer selects the line through it; a selected
  // line goes out as all its rows, never its series key
  const peer = new window.crosstalk.SelectionHandle("lineFilter");
  let sent = null;
  peer.on("change", (e) => { if (e.sender !== peer) sent = e.value; });
  peer.set(["r13"]);
  ok(q(S("r11")).classList.contains("vellumwidget-selected") && !q(S("r1")).classList.contains("vellumwidget-selected"),
    "an incoming selection of row r13 selects the b line");
  L.inst._call("clearSelection");
  fireOn(el.querySelector("svg"), "click", q(S("r21")));
  ok(sent && sent.length === 10 && sent.indexOf("r21") >= 0 && sent.indexOf("r30") >= 0 && !sent.some((k) => /␟/.test(k)),
    "a selected line is broadcast as every row it draws, without its series key (" + JSON.stringify(sent) + ")");
  // a point layer sharing the data_id, in both layer orders: no key collides
  for (const pf of [false, true]) {
    const tag = pf ? "points then line" : "line then points";
    const calls = [];
    const M = mountLines("linePeer" + (pf ? "b" : "a"), true, pf, calls);
    const qq = (k) => M.el.querySelector('[data-key="' + k + '"]');
    const ctf = new window.crosstalk.FilterHandle("linePeer" + (pf ? "b" : "a"));
    ctf.set(["r2", "r3", "r4", "r5"]);
    ok(!qq(M.lk[0]).classList.contains("vellumwidget-filtered") && qq("r1").classList.contains("vellumwidget-filtered") &&
       !qq("r3").classList.contains("vellumwidget-filtered") && qq(M.lk[1]).classList.contains("vellumwidget-filtered"),
      tag + ": keeping r2-r5 keeps line a and points r2-r5 and hides point r1 and line b");
    ctf.set(null);
    const pp = new window.crosstalk.SelectionHandle("linePeer" + (pf ? "b" : "a"));
    let got = null;
    pp.on("change", (e) => { if (e.sender !== pp) got = e.value; });
    window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v }) }; HTMLWidgets.shinyMode = true;
    pp.set(["r3"]);
    const lastSel = () => calls.filter((c) => c.id === M.el.id + "_selected").pop();
    ok(qq("r3").classList.contains("vellumwidget-selected") && qq(M.lk[0]).classList.contains("vellumwidget-selected") &&
       !qq("r1").classList.contains("vellumwidget-selected"),
      tag + ": a peer selecting r3 selects point r3 and line a, not point r1");
    ok(lastSel() && JSON.stringify(lastSel().v) === '["r3"]', tag + ": Shiny hears the incoming r3 (" + JSON.stringify(lastSel() && lastSel().v) + ")");
    M.inst._call("clearSelection");
    fireOn(M.el.querySelector("svg"), "click", qq(M.lk[1]));
    ok(got && JSON.stringify(got.slice().sort()) === JSON.stringify(ar(11, 20).sort()),
      tag + ": clicking line b broadcasts all its rows (" + JSON.stringify(got) + ")");
    ok(lastSel() && JSON.stringify(lastSel().v) === JSON.stringify(got), tag + ": input$<id>_selected matches crosstalk");
    HTMLWidgets.shinyMode = false; delete window.Shiny;
  }
  // row keys are a per-key union: a later element with the same key (and no
  // row keys, as an old first-row-keyed point would be) doesn't drop them
  {
    const e = mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30"><path data-key="r11" d="M1 1L30 1"/><circle data-key="r11" cx="1" cy="1" r="1"/></svg>',
      elements: { key: ["r11", "r11"], mark: ["line", "point"], x0: [1, 0], y0: [0, 0], x1: [30, 2], y1: [2, 2],
        row_keys: { at: 0, v: [[["r", 11, 3]]] } },
      options: { select: true, nearest: false, selectMode: "multiple", crosstalk: "lineHost" }
    }, 100, 100, "lineHost").el;
    let got = null;
    const pu = new window.crosstalk.SelectionHandle("lineHost");
    pu.on("change", (ev) => { if (ev.sender !== pu) got = ev.value; });
    fireOn(e.querySelector("svg"), "click", e.querySelector("path"));
    ok(JSON.stringify(got) === '["r11","r12","r13"]', "row keys survive a later element sharing the key (" + JSON.stringify(got) + ")");
  }
  // filter_by() across views keeps a line while any of its rows' joins is selected
  {
    const pk = ["cell-1:r1", "cell-1:r2", "cell-1:r3", "cell-1:r11"];
    const lk = [S("cell-2:r1"), S("cell-2:r11")];
    const keys = pk.concat(lk);
    const { el: e, inst } = mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
        keys.map((k) => '<path data-key="' + k + '" d="M1 1h2v2z"/>').join("") + "</svg>",
      elements: {
        key: keys, x0: [0, 3, 6, 9, 20, 20], y0: [0, 0, 0, 0, 0, 10], x1: [2, 5, 8, 11, 40, 40], y1: [2, 2, 2, 2, 2, 12],
        join: ["r1", "r2", "r3", "r11", "r1", "r11"],
        filt: [null, null, null, null, ["pick"], ["pick"]],
        row_keys: { at: [4, 5], v: [[["cell-2:r", 1, 10]], [["cell-2:r", 11, 10]]] },
        row_joins: { at: [4, 5], v: [[["r", 1, 10]], [["r", 11, 10]]] }
      },
      interactions: { selections: [{ name: "pick", kind: "point", on: "click", empty: true }], conditions: [], filters: [{ selection: "pick" }] },
      options: { tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple" }
    });
    const qf = (k) => e.querySelector('[data-key="' + k + '"]');
    inst._call("select", ["cell-1:r3"]);
    ok(!qf(lk[0]).classList.contains("vellumwidget-filtered") && qf(lk[1]).classList.contains("vellumwidget-filtered"),
      "filter_by() keeps the line through the selected row r3 (joined across cells) and hides the other");
    inst._call("select", ["cell-1:r11"]);
    ok(qf(lk[0]).classList.contains("vellumwidget-filtered") && !qf(lk[1]).classList.contains("vellumwidget-filtered"),
      "filter_by(): selecting its first row keeps only line b");
  }
}

// ===================== crosstalk in compositions, deduped and own keys =====================
{
  const S = (k, l) => k + "␟s" + (l || 1);
  // a two-cell composition: points p1..p3 in each cell (keys "cell-<k>:p<i>",
  // joins "p<i>") and, in cell 2, a line through all three rows
  function mountComp(id, opts) {
    const pk = ["cell-1:p1", "cell-1:p2", "cell-1:p3", "cell-2:p1", "cell-2:p2", "cell-2:p3"];
    const keys = pk.concat([S("cell-2:p1", 2)]);
    const { el: e, inst } = mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
        keys.map((k, i) => i < 6 ? '<circle data-key="' + k + '" cx="' + (i * 10 + 3) + '" cy="5" r="2"/>' : '<path data-key="' + k + '" d="M30 20L80 20"/>').join("") + "</svg>",
      elements: {
        key: keys, mark: ["point", "point", "point", "point", "point", "point", "line"],
        x0: [1, 11, 21, 31, 41, 51, 30], y0: [3, 3, 3, 3, 3, 3, 19], x1: [5, 15, 25, 35, 45, 55, 80], y1: [7, 7, 7, 7, 7, 7, 21],
        join: ["p1", "p2", "p3", "p1", "p2", "p3", "p1"],
        row_keys: { at: 6, v: [[["cell-2:p", 1, 3]]] },
        row_joins: { at: 6, v: [[["p", 1, 3]]] }
      },
      // a composition names its panels' cells
      panels: [{ name: "cell-1-panel-1-1", cell: "cell-1", px0: 0, py0: 0, px1: 28, py1: 30 },
        { name: "cell-2-panel-1-1", cell: "cell-2", px0: 30, py0: 0, px1: 90, py1: 30 }],
      options: Object.assign({ tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple" }, opts)
    }, 100, 100, id);
    return { el: e, inst: inst, q: (k) => e.querySelector('[data-key="' + k + '"]') };
  }
  const C = mountComp("comp", { crosstalk: "compCt" });
  const isF = (k) => C.q(k).classList.contains("vellumwidget-filtered");
  const isS = (k) => C.q(k).classList.contains("vellumwidget-selected");
  const line = S("cell-2:p1", 2);
  const filtComp = new window.crosstalk.FilterHandle("compCt");
  filtComp.set(["p1", "p2"]);
  ok(!isF("cell-1:p1") && !isF("cell-2:p2") && isF("cell-1:p3") && isF("cell-2:p3") && !isF(line),
    "a crosstalk filter matches composition marks by their join (p1, p2 kept in both cells, p3 hidden)");
  filtComp.set(["p3"]);
  ok(isF("cell-1:p1") && isF("cell-2:p2") && !isF("cell-1:p3") && !isF(line),
    "a line in a cell stays while any of its rows' joins is kept");
  filtComp.set(["cell-1:p2"]);
  ok(!isF("cell-1:p2") && isF("cell-2:p2"), "an element key (vw_filter() with a prefixed key) still matches that mark alone");
  filtComp.set(["cell-2:p3"]);
  ok(!isF(line) && !isF("cell-2:p3") && isF("cell-1:p3"), "a line stays when an element key of one of its rows is kept (vw_filter())");
  filtComp.set(null);
  const calls = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v }) };
  HTMLWidgets.shinyMode = true;
  const last = (id) => { const c = calls.filter((x) => x.id === id + "_selected"); return c.length ? c[c.length - 1].v : undefined; };
  const selComp = new window.crosstalk.SelectionHandle("compCt");
  let sent = null;
  selComp.on("change", (ev) => { if (ev.sender !== selComp) sent = ev.value; });
  selComp.set(["p2"]);
  ok(isS("cell-1:p2") && isS("cell-2:p2") && isS(line) && !isS("cell-1:p1"),
    "a peer selecting p2 selects p2 in both cells and the line through it");
  ok(JSON.stringify(last("comp")) === '["p2"]', "Shiny hears p2 (" + JSON.stringify(last("comp")) + ")");
  C.inst._call("clearSelection");
  fireOn(C.el.querySelector("svg"), "click", C.q("cell-1:p3"));
  ok(JSON.stringify(sent) === '["p3"]' && JSON.stringify(last("comp")) === '["p3"]',
    "clicking a composition mark sends its join, not its prefixed key (" + JSON.stringify(sent) + ")");
  C.inst._call("clearSelection");
  fireOn(C.el.querySelector("svg"), "click", C.q(line));
  ok(JSON.stringify(sent) === '["p1","p2","p3"]', "a selected line in a cell is sent as its rows' joins (" + JSON.stringify(sent) + ")");
  C.inst._call("clearSelection");
  // Shiny hears only the incoming keys this widget draws
  selComp.set(["p1", "p9", "legend:color:a"]);
  ok(JSON.stringify(last("comp")) === '["p1"]', "a linked selection reports only keys the widget draws (" + JSON.stringify(last("comp")) + ")");

  // Outside a composition a mark's join stays internal (facet
  // default keys join their source row; a flow branch joins its edge): the
  // keys go out and come in as the marks' own keys, as before
  {
    // flow branches in vellumplot's current ("<edge>\u0001flow") and next
    // ("<edge>\u241fflow", edge "v1\u241ev2\u241e1") formats
    const keys = ["p1-1:l1:1", "p1-1:l2:1", "p1-2:l1:2", "e1\u0001flow", "e1", "v1\u241ev2\u241e1\u241fflow"];
    const { el: e, inst } = mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30">' +
        keys.map((k, i) => '<circle data-key="' + k + '" cx="' + (i * 15 + 5) + '" cy="5" r="3"/>').join("") + "</svg>",
      elements: { key: keys, mark: ["point", "point", "point", "path", "path", "path"],
        x0: [2, 17, 32, 47, 62, 77], y0: [2, 2, 2, 2, 2, 2], x1: [8, 23, 38, 53, 68, 83], y1: [8, 8, 8, 8, 8, 8],
        join: ["1", "1", "2", "e1", null, "v1\u241ev2\u241e1"] },
      panels: [{ name: "panel-1-1", px0: 0, py0: 0, px1: 45, py1: 30 }, { name: "panel-1-2", px0: 45, py0: 0, px1: 90, py1: 30 }],
      options: { tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple", crosstalk: "compKeysCt" }
    }, 100, 100, "compkeys");
    const qf = (k) => e.querySelector('[data-key="' + k + '"]');
    const sf = new window.crosstalk.SelectionHandle("compKeysCt");
    let got = null;
    sf.on("change", (ev) => { if (ev.sender !== sf) got = ev.value; });
    fireOn(e.querySelector("svg"), "click", qf("p1-1:l1:1"));
    ok(JSON.stringify(got) === '["p1-1:l1:1"]' && JSON.stringify(last("compkeys")) === '["p1-1:l1:1"]',
      "a faceted plot sends a mark's own key, not its join (" + JSON.stringify(got) + ")");
    inst._call("clearSelection");
    inst._call("select", ["1"]);
    ok(!qf("p1-1:l1:1").classList.contains("vellumwidget-selected") && !qf("p1-1:l2:1").classList.contains("vellumwidget-selected"),
      "vw_select() of a facet join selects nothing outside a composition");
    inst._call("clearSelection");
    fireOn(e.querySelector("svg"), "click", qf("e1\u0001flow"));
    ok(got && got.length === 1 && got[0] === "e1\u0001flow", "a flow branch sends its own key, not its edge's (" + JSON.stringify(got) + ")");
    inst._call("clearSelection");
    fireOn(e.querySelector("svg"), "click", qf("v1\u241ev2\u241e1\u241fflow"));
    ok(got && got.length === 1 && got[0] === "v1\u241ev2\u241e1\u241fflow",
      "a flow branch in vellumplot's next key format sends its own key too (" + JSON.stringify(got) + ")");
    inst._call("clearSelection");
    const ff = new window.crosstalk.FilterHandle("compKeysCt");
    ff.set(["1", "e1", "v1\u241ev2\u241e1"]);
    ok(qf("p1-1:l1:1").classList.contains("vellumwidget-filtered") && qf("e1\u0001flow").classList.contains("vellumwidget-filtered") &&
       qf("v1\u241ev2\u241e1\u241fflow").classList.contains("vellumwidget-filtered") &&
       !qf("e1").classList.contains("vellumwidget-filtered"),
      "a filter matches a lone plot's marks by key only, not by join");
    ff.set(null);
  }

  // Two widgets on one bus group and one crosstalk group: a click in
  // A reaches B over both, and B applies and reports it once
  const A = mountComp("dedupa", { crosstalk: "dedupCt", group: "dedupBus" });
  const B = mountComp("dedupb", { crosstalk: "dedupCt", group: "dedupBus" });
  calls.length = 0;
  fireOn(A.el.querySelector("svg"), "click", A.q("cell-1:p2"));
  const bSel = calls.filter((x) => x.id === "dedupb_selected");
  ok(bSel.length === 1 && JSON.stringify(bSel[0].v) === '["p2"]' && B.q("cell-2:p2").classList.contains("vellumwidget-selected"),
    "a peer on both the bus and crosstalk applies and reports a selection once (" + JSON.stringify(bSel) + ")");
  // a crosstalk sender that isn't a vellumwidget (no message id) is never taken for a duplicate
  calls.length = 0;
  const other = new window.crosstalk.SelectionHandle("dedupCt");
  other.set(["p3"]);
  other.set(["p1"]);
  const bv = calls.filter((x) => x.id === "dedupb_selected").map((x) => x.v.join()).join("|");
  ok(bv === "p3|p1", "selections from other crosstalk senders still apply (" + bv + ")");

  // In a composition the hover, click and brush inputs report a mark's
  // join (its data_id without the cell prefix), as _selected does; _click and
  // _brush also carry the element keys
  {
    const H = mountComp("compbrush", { brush: true, zoom: true });
    const svgH = H.el.querySelector("svg");
    svgH.getBoundingClientRect = () => ({ left: 0, top: 0, width: 90, height: 30, right: 90, bottom: 30 });
    const lastOf = (ev) => { const c = calls.filter((x) => x.id === "compbrush_" + ev); return c.length ? c[c.length - 1] : undefined; };
    calls.length = 0;
    fireOn(svgH, "pointermove", H.q("cell-2:p3"));
    ok(lastOf("hover") && lastOf("hover").v === "p3", "_hover reports a composition mark's join (" + JSON.stringify(lastOf("hover") && lastOf("hover").v) + ")");
    fireOn(svgH, "pointermove", H.q(line));
    ok(lastOf("hover").v === "p1", "_hover reports a line in a cell as its first row's join (" + lastOf("hover").v + ")");
    fireOn(svgH, "click", H.q("cell-1:p2"));
    ok(lastOf("click") && JSON.stringify(lastOf("click").v) === '{"key":"p2","element":"cell-1:p2"}',
      "_click reports the join as key and the element key as element (" + JSON.stringify(lastOf("click").v) + ")");
    fireOn(svgH, "click", H.q(line));
    ok(lastOf("click").v.key === "p1" && lastOf("click").v.element === line, "_click on a line in a cell: key p1, element its series key");
    fireOn(svgH, "click", svgH);
    ok(JSON.stringify(lastOf("click").v) === '{"key":null,"element":null}', "an empty-space click reports key and element NULL");
    H.inst._call("clearSelection");
    calls.length = 0;
    firePointer(svgH, "pointerdown", 1, 0, 0);
    firePointer(svgH, "pointermove", 1, 89, 10, true);
    firePointer(svgH, "pointerup", 1, 89, 10, true);
    const br = lastOf("brush");
    ok(br && JSON.stringify(br.v.keys) === '["p1","p2","p3"]' && br.v.elements.length === 6 && br.v.elements.indexOf("cell-2:p3") >= 0,
      "_brush keys are the joins, once each; elements the brushed element keys (" + JSON.stringify(br && br.v) + ")");
  }
  // A plot that is not a composition reports exactly as before
  {
    calls.length = 0;
    const e = document.getElementById("compkeys");
    fireOn(e.querySelector("svg"), "click", e.querySelector('[data-key="p1-1:l1:1"]'));
    const c = calls.filter((x) => x.id === "compkeys_click").pop();
    ok(c && JSON.stringify(c.v) === '{"key":"p1-1:l1:1"}', "a faceted plot's _click is {key} with its own key, no element (" + JSON.stringify(c && c.v) + ")");
    fireOn(e.querySelector("svg"), "pointermove", e.querySelector('[data-key="p1-1:l2:1"]'));
    const h = calls.filter((x) => x.id === "compkeys_hover").pop();
    ok(h && h.v === "p1-1:l2:1", "a faceted plot's _hover is its own key, not its join");
  }

  // A and B on the bus and crosstalk, C on the bus only, D on
  // crosstalk only, P a plain crosstalk handle
  {
    const opt = (bus, ct) => Object.assign({}, bus ? { group: "echobus" } : {}, ct ? { crosstalk: "echoCt" } : {});
    const W = { a: mountComp("echoa", opt(1, 1)), b: mountComp("echob", opt(1, 1)), c: mountComp("echoc", opt(1, 0)), d: mountComp("echod", opt(0, 1)) };
    const P = new window.crosstalk.SelectionHandle("echoCt");
    let heard = [];
    P.on("change", (ev) => { if (ev.sender !== P) heard.push(ev.value == null ? "null" : ev.value.join()); });
    const report = () => ["a", "b", "c", "d"].map((w) => w + ":" + calls.filter((x) => x.id === "echo" + w + "_selected").map((x) => x.v.join()).join("/")).join(" ");
    calls.length = 0;
    P.set(["p3"]);
    ok(report() === "a:p3 b:p3 c:p3 d:p3", "a plain crosstalk peer's selection reaches the bus-only widget, each widget applying it once (" + report() + ")");
    ok(W.c.q("cell-1:p3").classList.contains("vellumwidget-selected") && W.c.q(line).classList.contains("vellumwidget-selected"),
      "the bus-only widget selects p3 in both cells and the line through it");
    ok(heard.length === 0, "nothing is sent back to the crosstalk sender (" + JSON.stringify(heard) + ")");
    // the reverse: a bus-only widget's selection reaches crosstalk once
    W.c.inst._call("clearSelection");
    calls.length = 0; heard = [];
    fireOn(W.c.el.querySelector("svg"), "click", W.c.q("cell-1:p1"));
    ok(report() === "a:p1 b:p1 c:p1 d:p1", "a bus-only widget's selection reaches the crosstalk-only widget, once each (" + report() + ")");
    ok(JSON.stringify(heard) === '["p1"]', "a plain crosstalk peer hears a bus-only widget's selection once (" + JSON.stringify(heard) + ")");
    // a crosstalk-only widget's selection reaches the bus-only one
    calls.length = 0; heard = [];
    W.d.inst._call("clearSelection");
    fireOn(W.d.el.querySelector("svg"), "click", W.d.q("cell-2:p2"));
    ok(report() === "a:/p2 b:/p2 c:/p2 d:/p2", "a crosstalk-only widget's clear and selection reach every widget once (" + report() + ")");
    ok(heard.join("|") === "|p2", "the plain peer hears the clear and the selection once each (" + JSON.stringify(heard) + ")");
    // a bus+crosstalk widget: the bus-only and crosstalk-only peers each hear it once
    W.a.inst._call("clearSelection");
    calls.length = 0; heard = [];
    fireOn(W.a.el.querySelector("svg"), "click", W.a.q("cell-1:p3"));
    ok(report() === "a:p3 b:p3 c:p3 d:p3", "a widget on both channels reaches every peer once (" + report() + ")");
    ok(heard.join("|") === "p3", "the plain peer hears it once (" + JSON.stringify(heard) + ")");
  }
  // A clear stays a clear (null, not []) when relayed across crosstalk
  // groups X and Y bridged by a bus group
  {
    const X = mountComp("echox", { group: "echobus2", crosstalk: "echoCtX" });
    const Y = mountComp("echoy", { group: "echobus2", crosstalk: "echoCtY" });
    const Z = mountComp("echoz", { group: "echobus2" });
    const PX = new window.crosstalk.SelectionHandle("echoCtX");
    const PY = new window.crosstalk.SelectionHandle("echoCtY");
    const got = [];
    PY.on("change", (ev) => { if (ev.sender !== PY) got.push(ev.value === undefined ? "undefined" : JSON.stringify(ev.value)); });
    PX.set(["p2"]);
    ok(got.join("|") === '["p2"]' && Y.q("cell-1:p2").classList.contains("vellumwidget-selected") && Z.q("cell-2:p2").classList.contains("vellumwidget-selected"),
      "a selection in crosstalk group X reaches group Y and the bus through the bridge (" + got.join("|") + ")");
    got.length = 0;
    PX.clear();
    ok(got.join("|") === "undefined" && !Y.q("cell-1:p2").classList.contains("vellumwidget-selected") && !Z.q("cell-2:p2").classList.contains("vellumwidget-selected"),
      "a crosstalk clear in X arrives in Y as a clear, not [] (" + got.join("|") + ")");
    PX.set(["p1"]);
    got.length = 0;
    Z.inst._call("clearSelection");
    ok(got.join("|") === "undefined", "a bus-only widget's clear arrives in crosstalk as a clear (" + got.join("|") + ")");
    ok(!X.q("cell-1:p1").classList.contains("vellumwidget-selected"), "and clears the other bridged widgets");
  }
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

// ===================== linked pan/zoom across a group (#9) =====================
{
  // Two grouped widgets of DIFFERENT sizes; zooming one links the other by the
  // *fraction* of each viewBox (size-independent), not raw device px.
  function mountVB(vbStr, size, group) {
    return mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + vbStr + '"><path data-key="k" d="M1 1h2v2z"/></svg>',
      elements: { key: ["k"], x0: [size * 0.4], y0: [size * 0.4], x1: [size * 0.6], y1: [size * 0.6] },
      options: { hover: true, select: true, zoom: true, brush: true, toolbar: true, selectMode: "multiple", group: group }
    });
  }
  const A = mountVB("0 0 100 100", 100, "lz");
  const B = mountVB("0 0 200 200", 200, "lz"); // 2x the size of A
  const Cungrouped = mountVB("0 0 100 100", 100, null);

  const vb0B = T.parseViewBox(B.svg.getAttribute("viewBox"));
  // Zoom A to its key (frames the mark's bbox) -> A broadcasts a view fraction.
  A.inst._call("zoom", ["k"]);
  const aVB = T.parseViewBox(A.svg.getAttribute("viewBox"));
  const bVB = T.parseViewBox(B.svg.getAttribute("viewBox"));
  ok(aVB.w < 100, "linked zoom: source A zoomed in (viewBox shrank)");
  ok(bVB.w < 200 && bVB.w > 0, "linked zoom: grouped peer B also zoomed");
  // same *fraction* of each widget's own viewBox (size-independent link)
  ok(Math.abs(aVB.w / 100 - bVB.w / 200) < 1e-6 && Math.abs(aVB.x / 100 - bVB.x / 200) < 1e-6,
    "linked zoom: peer tracks the same relative pan/zoom, scaled to its own viewBox");
  // an ungrouped widget is untouched
  ok(T.parseViewBox(Cungrouped.svg.getAttribute("viewBox")).w === 100, "linked zoom: an ungrouped widget is unaffected");
  // reset links too, and does not infinite-loop (a loop would hang the test)
  A.inst._call("resetZoom");
  ok(T.parseViewBox(B.svg.getAttribute("viewBox")).w === vb0B.w, "linked zoom: reset on A restores B's full view");
}

finish();
