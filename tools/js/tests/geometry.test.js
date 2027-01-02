// Geometry helpers: rectangles, brushes, nearest keys and viewBoxes
// (srcts/geometry.ts, srcts/viewbox.ts).
"use strict";
const { ok, T, mount, finish } = require("./harness");

// ===================== geometry helpers (pure) =====================
ok(!!T, "pure geometry helpers exposed for testing");

ok(T.rectsIntersect({ x0: 0, y0: 0, x1: 2, y1: 2 }, { x0: 1, y0: 1, x1: 3, y1: 3 }), "rectsIntersect: overlap");
ok(!T.rectsIntersect({ x0: 0, y0: 0, x1: 1, y1: 1 }, { x0: 2, y0: 2, x1: 3, y1: 3 }), "rectsIntersect: disjoint");

const els = [
  { key: "a", x0: 0, y0: 0, x1: 10, y1: 10 },
  { key: "b", x0: 50, y0: 50, x1: 60, y1: 60 },
  { key: "c", x0: 5, y0: 5, x1: 15, y1: 15 }
];
{
  const t = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"></svg>',
    elements: els, options: { hover: true, brush: true, nearest: true, selectMode: "multiple" }
  }).inst._test;
  ok(JSON.stringify(t.brushKeysIn({ x0: -1, y0: -1, x1: 12, y1: 12 }).sort()) === JSON.stringify(["a", "c"]),
    "brush: selects elements intersecting the brush (a, c)");
  ok(t.brushKeysIn({ x0: 100, y0: 100, x1: 200, y1: 200 }).length === 0, "brush: empty when nothing intersects");
  ok(t.nearestKeyAt(55, 55, 100) === "b", "nearest: point inside b -> b");
  ok(t.nearestKeyAt(200, 200, 5) === null, "nearest: nothing within radius -> null");
  ok(["a", "c"].indexOf(t.nearestKeyAt(12, 12, 100)) >= 0, "nearest: picks a nearby element");
}

const vb = T.parseViewBox("0 0 200 100");
ok(vb && vb.w === 200 && vb.h === 100, "parseViewBox parses 'x y w h'");
const zvb = T.zoomViewBox(vb, 2, 100, 50);
ok(zvb.w === 100 && zvb.h === 50, "zoomViewBox halves extent at factor 2");
ok(Math.abs(zvb.x - 50) < 1e-9 && Math.abs(zvb.y - 25) < 1e-9, "zoomViewBox keeps the anchor point fixed");
ok(T.parseViewBox("garbage") === null, "parseViewBox rejects malformed input");

const ub = T.unionBbox(els, { a: true, b: true });
ok(ub.x0 === 0 && ub.y0 === 0 && ub.x1 === 60 && ub.y1 === 60, "unionBbox spans the selected keys");

finish();
