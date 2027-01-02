// The spatial index: nearest marks and brushes at scale (srcts/spatial.ts).
"use strict";
const { ok, T, mount, fireOn, finish } = require("./harness");

// ===================== large-N: node cache serves a hover =====================
{
  const N = 4000;
  let svgN = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">';
  const elemsN = [];
  for (let i = 0; i < N; i++) {
    const x = i % 200, y = Math.floor(i / 200);
    svgN += '<path data-key="p' + i + '" d="M' + x + " " + y + 'h1v1z"/>';
    elemsN.push({ key: "p" + i, tooltip: "pt " + i, x0: x, y0: y, x1: x + 1, y1: y + 1 });
  }
  svgN += "</svg>";
  const { el: elN, inst: iN } = mount({
    svg: svgN, elements: elemsN,
    options: { tooltip: true, hover: true, select: true, selectMode: "multiple" }
  }, 200, 200);
  const target = elN.querySelector('[data-key="p2500"]');
  fireOn(elN.querySelector("svg"), "pointermove", target);
  ok(target.classList.contains("vellumwidget-hl"), "large-N: hover over a mark highlights it (via node cache)");
  const picked = iN._test.brushKeysIn({ x0: 0.2, y0: 0.2, x1: 1.5, y1: 0.5 });
  ok(picked.indexOf("p0") !== -1 && picked.indexOf("p1") !== -1 && picked.indexOf("p3000") === -1,
    "large-N: a brush selects the overlapping marks and excludes far ones");
}

// ============ spatial index (nearest / brush) ============
// The runtime hit-tests hover (nearest) and brush against a Flatbush index instead
// of an O(n) scan. jsdom has no layout (client->user mapping is degenerate), so we
// drive the index-backed functions directly via the instance `_test` seam with
// explicit user-space coordinates, against the keys the grid puts there.
{
  // A grid of marks, shipped columnar (as R now does).
  const M = 2500; // > DIM_OVERLAY_MIN, so this also puts the widget in large-dim mode
  const key = [], x0 = [], y0 = [], x1 = [], y1 = [];
  for (let i = 0; i < M; i++) {
    const gx = (i % 50) * 4, gy = Math.floor(i / 50) * 4;
    key.push("p" + i); x0.push(gx); y0.push(gy); x1.push(gx + 2); y1.push(gy + 2);
  }
  const cols = { key: key, x0: x0, y0: y0, x1: x1, y1: y1 };

  const iIdx = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">' +
      '<path data-key="p0" d="M0 0h2v2z"/></svg>',
    elements: cols,
    options: { tooltip: true, hover: true, select: true, brush: true, zoom: true, nearest: true, selectMode: "multiple" }
  }, 200, 200).inst;

  ok(iIdx._test && iIdx._test.indexSize() === M, "index: built one entry per bboxed element");
  ok(iIdx._test.largeDim() === true, "index: >DIM_OVERLAY_MIN elements enables large-dim mode");

  // brush: the 3x3 grid cells the rectangle meets (cells at 0, 4 and 8 on each axis)
  const viaIndex = iIdx._test.brushKeysIn({ x0: -1, y0: -1, x1: 9, y1: 9 }).slice().sort();
  const want = ["p0", "p1", "p2", "p50", "p51", "p52", "p100", "p101", "p102"].sort();
  ok(JSON.stringify(viaIndex) === JSON.stringify(want), "index: a brush picks exactly the marks it meets (" + viaIndex.join(",") + ")");
  ok(iIdx._test.brushKeysIn({ x0: 300, y0: 300, x1: 400, y1: 400 }).length === 0, "index: a brush over no mark picks nothing");

  // nearest: (101, 101) lies inside the cell at (100, 100), row 25 column 25
  ok(iIdx._test.nearestKeyAt(101, 101, 1000) === "p1275", "index: the nearest mark to a point inside one is that mark");
  ok(iIdx._test.nearestKeyAt(103.5, 101, 1000) === "p1276", "index: the nearest mark to a point between two is the closer one");
  ok(iIdx._test.nearestKeyAt(5000, 5000, 3) === null, "index: nearest returns null beyond maxDist");

  // Correct even for a small scene (index still built; queries agree).
  const smallCols = { key: ["a", "b", "c"], x0: [0, 50, 5], y0: [0, 50, 5], x1: [10, 60, 15], y1: [10, 60, 15] };
  const iSmall = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path data-key="a" d="M0 0h1v1z"/></svg>',
    elements: smallCols,
    options: { hover: true, brush: true, nearest: true, selectMode: "multiple" }
  }).inst;
  ok(iSmall._test.largeDim() === false, "index: small scene stays on the CSS-dim path");
  ok(JSON.stringify(iSmall._test.brushKeysIn({ x0: -1, y0: -1, x1: 12, y1: 12 }).slice().sort()) ===
    JSON.stringify(["a", "c"]), "index: small-scene brush matches expected keys");
}

// ===================== pure helpers: nearestSortedIdx + columnTolerance =====================
ok(T.nearestSortedIdx([0, 10, 20, 30], 12) === 1, "nearestSortedIdx: 12 -> index of 10");
ok(T.nearestSortedIdx([0, 10, 20, 30], 26) === 3, "nearestSortedIdx: 26 -> index of 30");
ok(T.nearestSortedIdx([0, 10, 20, 30], -5) === 0, "nearestSortedIdx: below range -> first");
ok(T.nearestSortedIdx([], 1) === -1, "nearestSortedIdx: empty -> -1");
ok(T.columnTolerance([10, 10, 50, 50]) === 20, "columnTolerance: half the min gap between distinct positions");
ok(T.columnTolerance([7]) === 1, "columnTolerance: fewer than two distinct positions -> fallback 1");

// ===================== boxClosure: the region a run patch re-renders =====================
{
  // the pass-per-box growth the breadth-first closure replaces, as a reference
  function slowClosure(x0, y0, x1, y1, seed, among) {
    const inn = [], out = [];
    for (const s of seed) if (!inn[s]) { inn[s] = true; out.push(s); }
    for (let grew = true; grew;) {
      grew = false;
      for (let j = 0; j < x0.length; j++) {
        if (inn[j] || !among(j)) continue;
        if (out.some((i) => x0[j] < x1[i] && x1[j] > x0[i] && y0[j] < y1[i] && y1[j] > y0[i])) { inn[j] = true; out.push(j); grew = true; }
      }
    }
    return out;
  }
  const sorted = (a) => a.slice().sort((p, q) => p - q).join(",");
  // random boxes, random seeds and a random `among` filter agree with the reference
  let seedv = 7;
  const rnd = () => { seedv = (seedv * 16807) % 2147483647; return seedv / 2147483647; };
  let agree = true;
  for (let t = 0; t < 200 && agree; t++) {
    const n = 1 + Math.floor(rnd() * 40);
    const x0 = [], y0 = [], x1 = [], y1 = [];
    for (let j = 0; j < n; j++) {
      const x = rnd() * 100, y = rnd() * 100;
      x0.push(x); y0.push(y); x1.push(x + rnd() * 20); y1.push(y + rnd() * 20);
    }
    const seed = [Math.floor(rnd() * n), Math.floor(rnd() * n)];
    const skip = Math.floor(rnd() * n);
    const among = (j) => j !== skip;
    const a = T.boxClosure(x0, y0, x1, y1, seed, among), b = slowClosure(x0, y0, x1, y1, seed, among);
    if (sorted(a) !== sorted(b) || a.length !== new Set(a).size) agree = false;
  }
  ok(agree, "boxClosure finds the same region as growing pass by pass (200 random scenes)");
  ok(sorted(T.boxClosure([0, NaN, 5, 12], [0, 0, 0, 0], [10, NaN, 15, 20], [5, 5, 5, 5], [0], () => true)) === "0,2,3",
    "a box with NaN edges meets nothing and does not cut the chain past it");
  ok(T.boxClosure([0, 10], [0, 0], [10, 20], [5, 5], [0], () => true).length === 1,
    "boxes that only touch at an edge stay apart");
  // a chain of overlapping labels with the touched one last
  const m = 2000, cx0 = [], cy0 = [], cx1 = [], cy1 = [];
  for (let j = 0; j < m; j++) { cx0.push(10 * j); cx1.push(10 * j + 30); cy0.push(0); cy1.push(10); }
  const chain = T.boxClosure(cx0, cy0, cx1, cy1, [m - 1], () => true);
  ok(chain.length === m && chain[0] === m - 1, "a chain of overlapping boxes is taken in whole, seed first");
}

finish();
