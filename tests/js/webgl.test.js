"use strict";
const { ok, document, widgetDef, finish } = require("./harness");

// Mount an instance.
const el = document.createElement("div");
document.body.appendChild(el);
const inst = widgetDef.factory(el, 400, 300);

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
  '<g data-vellum-panel="panel-1-1">' +
  '<path data-key="a" d="M10 10h5v5h-5z"/>' +
  '<path data-key="b" d="M40 10h5v5h-5z"/>' +
  '<path data-key="b" d="M40 10h5v5h-5z"/>' + // same datum drawn twice (fill+stroke)
  '<rect x="0" y="0" width="200" height="100" fill="none"/>' + // un-keyed decoration
  "</g></svg>";

inst.renderValue({
  svg: svg,
  elements: [
    { key: "a", tooltip: "Alpha", hover_group: "g1" },
    { key: "b", tooltip: "Beta", hover_group: "g1" }
  ],
  options: { tooltip: true, hover: true, select: true, selectMode: "multiple" }
});

// --- F-25: the WebGL painter's pure parts (jsdom has no WebGL2) ---
{
  const t = inst._test;
  // A hand-made display list: a red point, a hollow blue-stroked square, a
  // half-transparent rect, and a flagged point the image draws.
  const mkDl = function () {
    return {
      n: 4,
      kind: Uint8Array.from([0, 0, 1, 0]), row: Uint32Array.from([0, 1, 0, 2]),
      flags: Uint8Array.from([0, 0, 0, 16]), paint: Uint32Array.from([0, 1, 2, 0]),
      key: Uint32Array.from([0, 1, 2, 3]), clip: Uint32Array.from([0, 1, 0, 0]),
      panel: Uint32Array.from([1, 1, 1, 1]), group: new Uint32Array(4), run: new Uint32Array(4),
      cx: Float32Array.from([10, 20, 30]), cy: Float32Array.from([11, 21, 31]), r: Float32Array.from([2, 3, 4]),
      shape: Uint8Array.from([0, 1, 0]),
      rx: Float32Array.from([5]), ry: Float32Array.from([6]), rw: Float32Array.from([7]), rh: Float32Array.from([8]),
      paints: [
        { fill: "#ff0000", stroke: null, width: 0, dash: null, grad: 0 },
        { fill: null, stroke: "#0000ff", width: 1.5, dash: null, grad: 0 },
        { fill: "#00ff0080", stroke: "#000000", width: 1, dash: null, grad: 0 }
      ],
      clips: [{ x0: 0, y0: 0, x1: 100, y1: 100, ps: 0, pn: 0 }],
      panels: ["panel-1-1"], keys: ["a", "b", "c", "d"], runImgs: null
    };
  };
  const dl = mkDl();
  ok(t.glUnsupported(dl) === null, "F-25: points and rects with solid paints are drawable by WebGL");
  const inst4 = t.glInstances(dl, null);
  ok(inst4.n === 3 && Array.from(inst4.rec).join() === "0,1,2", "F-25: the flagged record is skipped, the rest kept in paint order");
  ok(inst4.meta[4 * 1 + 1] === 1 && inst4.meta[4 * 1 + 3] === 1 && (inst4.meta[4 * 2] & 15) === 1,
    "F-25: an instance carries its shape, clip slot and kind");
  ok(inst4.pos[4] === 5 && inst4.size[4] === 7 && inst4.size[5] === 8, "F-25: a rect instance is its corner and size");
  ok(inst4.width[0] === 0 && inst4.width[1] === 1.5, "F-25: the stroke width only where there is a stroke");
  // VW-75: an inexact list (a painting flagged record, no run images) draws
  // only the records after its last flagged one; the rest stay the image's
  {
    const dx = mkDl();
    dx.flags[1] = 4; dx.exact = false; dx.above = 2;
    const ix = t.glInstances(dx, null);
    ok(t.glUnsupported(dx) === null && ix.n === 1 && ix.rec[0] === 2,
      "VW-75: the GL painter takes an inexact list and draws only the records above its last flagged one");
  }
  const ord = t.glInstances(dl, Uint32Array.from([1, 2, 0, 3]));
  ok(Array.from(ord.rec).join() === "1,2,0", "F-25: instances follow the raise order");
  let c = t.glColors(dl, inst4, null);
  ok(Array.from(c.fill.slice(0, 4)).join() === "255,0,0,255" && c.stroke[3] === 0, "F-25: a filled point: its fill, no stroke");
  ok(c.fill[7] === 0 && Array.from(c.stroke.slice(4, 8)).join() === "0,0,255,255", "F-25: a hollow marker: no fill, its stroke");
  ok(c.fill[11] === 128, "F-25: a paint's own alpha is kept");
  // style state: key 0 dimmed, key 1 recoloured, key 2 hidden
  const st = {
    flags: Uint8Array.from([1, 0, 2, 0]), color: Uint32Array.from([0, 1, 0, 0]), palette: ["#00aa00"],
    dimAlpha: 0.25, alpha: null, alphaPal: []
  };
  c = t.glColors(dl, inst4, st);
  ok(c.fill[3] === 64, "F-25: a dimmed key is drawn at the dim alpha (" + c.fill[3] + ")");
  ok(Array.from(c.stroke.slice(4, 8)).join() === "0,170,0,255" && c.fill[7] === 0,
    "F-25: a condition colour replaces the stroke, and a hollow marker stays hollow");
  ok(c.fill[11] === 0 && c.stroke[11] === 0, "F-25: a hidden key is not drawn");
  const stM = { flags: Uint8Array.from([4, 0, 0, 0]), color: new Uint32Array(4), palette: [], dimAlpha: 0.25, alpha: null, alphaPal: [] };
  const mutedA = t.glColors(dl, inst4, stM).fill[3];
  ok(mutedA === Math.round(255 * 0.12), "F-25: a legend-muted key is drawn at the muted alpha, 0.12 (" + mutedA + ")");
  // a condition colour without alpha keeps the paint's (as the canvas does)
  const st2 = { flags: new Uint8Array(4), color: Uint32Array.from([0, 0, 1, 0]), palette: ["#112233"], dimAlpha: 0.25, alpha: null, alphaPal: [] };
  c = t.glColors(dl, inst4, st2);
  ok(Array.from(c.fill.slice(8, 12)).join() === "17,34,51,128", "F-25: a #rrggbb condition colour keeps the paint's alpha");
  const st3 = { flags: new Uint8Array(4), color: Uint32Array.from([0, 0, 1, 0]), palette: ["#11223340"], dimAlpha: 0.25, alpha: null, alphaPal: [] };
  ok(t.glColors(dl, inst4, st3).fill[11] === 64, "F-25: a condition colour with its own alpha keeps it");
  const st4 = { flags: new Uint8Array(4), color: Uint32Array.from([0, 0, 1, 0]), palette: ["no-such-colour"], dimAlpha: 0.25, alpha: null, alphaPal: [] };
  ok(t.glColors(dl, inst4, st4) === null, "F-25: an unreadable condition colour leaves the state to the canvas");
  ok(t.glStyleReadable(Uint32Array.from([0, 0, 1, 0]), ["no-such-colour"]) === false &&
    t.glStyleReadable(Uint32Array.from([0, 0, 2, 0]), ["no-such-colour", "#123456"]) === true,
    "F-25: only a condition colour some key uses decides for the canvas");
  const dlc = mkDl(); dlc.paints[1].cap = "round"; dlc.paints[2].cap = "square";
  const ic = t.glInstances(dlc, null);
  ok((ic.meta[4] >> 4) === 1 && (ic.meta[8] >> 4) === 2 && (ic.meta[8] & 15) === 1 && (ic.meta[0] >> 4) === 0,
    "F-25: an instance carries its paint's line cap above its kind");
  // what keeps a list on the canvas
  const why = function (f) { const d = mkDl(); f(d); return t.glUnsupported(d); };
  ok(why((d) => { d.kind[0] = 7; }) === "kinds", "F-25: a record kind it doesn't know keeps the list on the canvas");
  ok(why((d) => { d.paints[0].grad = 1; }) === "gradients", "F-25: a gradient keeps the list on the canvas");
  ok(why((d) => { d.paints[1].dash = [2, 2]; }) === "dashes", "F-25: a dashed stroke keeps the list on the canvas");
  ok(why((d) => { d.group[0] = 1; }) === "groups", "F-25: an opacity group keeps the list on the canvas");
  ok(why((d) => { d.clips[0].pn = 1; }) === "clip paths", "F-25: a clip path keeps the list on the canvas");
  ok(why((d) => { d.runImgs = []; d.run[3] = 1; }) === "runs", "F-25: a run image keeps the list on the canvas");
  ok(why((d) => { d.paints[0].fill = "not-a-colour"; }) === "colours", "F-25: an unreadable colour keeps the list on the canvas");
  ok(why((d) => { d.panels = new Array(60).fill("p"); }) === "panels", "F-25: too many panels keep the list on the canvas");
  // no WebGL2 here: the painter is unavailable and the canvas path is used
  const gs = t.glState();
  ok(gs.on === false, "F-25: without WebGL2 no GL layer is shown");
}

// --- F-29: paths as a mesh for the WebGL painter ---
{
  const t = inst._test;
  // records: point, closed square path with a square hole (fill + stroke),
  // point, open 3-vertex line (stroke, round cap)
  const sq = function (c, r) { return [c - r, c - r, c + r, c - r, c + r, c + r, c - r, c + r]; };
  const xy = sq(10, 4).concat(sq(10, 2)).concat([0, 0, 5, 0, 5, 5]);
  const dl = {
    n: 4,
    kind: Uint8Array.from([0, 2, 0, 2]), row: Uint32Array.from([0, 0, 1, 1]),
    flags: new Uint8Array(4), paint: Uint32Array.from([0, 1, 0, 2]),
    key: Uint32Array.from([0, 1, 2, 3]), clip: new Uint32Array(4), panel: Uint32Array.from([1, 1, 1, 1]),
    group: new Uint32Array(4), run: new Uint32Array(4),
    cx: Float32Array.from([1, 2]), cy: Float32Array.from([1, 2]), r: Float32Array.from([1, 1]), shape: new Uint8Array(2),
    rx: new Float32Array(0), ry: new Float32Array(0), rw: new Float32Array(0), rh: new Float32Array(0),
    xy: Float32Array.from(xy), runOff: Uint32Array.from([0, 4, 8, 11]), pathOff: Uint32Array.from([0, 2, 3]),
    closed: Uint8Array.from([1, 0]), evenodd: Uint8Array.from([1, 0]),
    paints: [
      { fill: "#ff0000", stroke: null, width: 0, dash: null, grad: 0, cap: "round" },
      { fill: "#00ff00", stroke: "#000000", width: 1, dash: null, grad: 0, cap: "butt" },
      { fill: null, stroke: "#0000ff", width: 2, dash: null, grad: 0, cap: "round" }
    ],
    clips: [], panels: ["panel-1-1"], keys: ["a", "b", "c", "d"], runImgs: null
  };
  ok(t.glUnsupported(dl) === null, "F-29: points and paths together are drawable by WebGL");
  const m = t.glMesh(dl);
  // square with a hole: 8 triangles of fill; 4 + 4 stroke segments on the two
  // rings; the open line: 2 segments
  const r1 = m.recRange.get(1), r3 = m.recRange.get(3);
  ok(r1 && (r1[1] - r1[0]) === 3 * 8 + 6 * 8, "F-29: a square with a hole meshes as 8 fill triangles and 8 stroke quads (" + (r1 && r1[1] - r1[0]) + ")");
  ok(r3 && (r3[1] - r3[0]) === 6 * 2 && r3[0] === r1[1], "F-29: the open line is 2 stroke quads, after the polygon");
  // the stroke corners of the open line carry round caps at its two ends
  const metaOf = function (v) { return m.meta[4 * v]; };
  const lineV = Array.from(m.idx.slice(r3[0], r3[1]));
  const firstSegMode = metaOf(lineV[0]), lastSegMode = metaOf(lineV[lineV.length - 1]);
  ok((firstSegMode & 1) === 1 && ((firstSegMode >> 1) & 1) === 1 && ((firstSegMode >> 1) & 2) === 0,
    "F-29: the first segment of an open line has a round cap at its start only");
  ok(((lastSegMode >> 1) & 2) === 2 && ((lastSegMode >> 1) & 1) === 0, "F-29: the last segment has a round cap at its end only");
  ok(Array.from(m.stroke).filter(function (x) { return x === 0; }).length === 8, "F-29: the fill's 8 vertices (outer + hole ring) are fill vertices");
  // fill triangles cover the ring minus the hole: area 64 - 16 = 48
  const tri = t.fillTriangles([sq(10, 4), sq(10, 2)]);
  let area = 0;
  for (let k = 0; k < tri.idx.length; k += 3) {
    const a = tri.idx[k], b = tri.idx[k + 1], c = tri.idx[k + 2];
    area += Math.abs((tri.xy[2 * b] - tri.xy[2 * a]) * (tri.xy[2 * c + 1] - tri.xy[2 * a + 1]) - (tri.xy[2 * c] - tri.xy[2 * a]) * (tri.xy[2 * b + 1] - tri.xy[2 * a + 1])) / 2;
  }
  ok(Math.abs(area - 48) < 1e-9, "F-29: a ring inside a ring is a hole (filled area " + area + ")");
  const two = t.fillTriangles([sq(0, 1), sq(10, 1)]);
  ok(two.idx.length === 12, "F-29: two disjoint rings are both filled");
  // batches alternate in paint order
  const bt = t.glBatches(dl, null, m.recRange);
  ok(bt.length === 4 && !bt[0].mesh && bt[1].mesh && !bt[2].mesh && bt[3].mesh && bt[2].a === 1 && bt[2].b === 2,
    "F-29: marks and paths draw as alternating batches in paint order");
  const ordR = Uint32Array.from([0, 2, 1, 3]);
  const moR = t.glMeshOrder(m, ordR);
  const btR = t.glBatches(dl, ordR, moR.recRange);
  ok(btR.length === 2 && !btR[0].mesh && btR[0].b - btR[0].a === 2, "F-29: consecutive records of one kind share a batch");
  // the raise order reorders the index ranges only (no re-triangulation)
  const ordS = Uint32Array.from([0, 2, 3, 1]);
  const moS = t.glMeshOrder(m, ordS);
  const rS3 = moS.recRange.get(3), rS1 = moS.recRange.get(1);
  ok(rS3[0] === 0 && rS1[0] === rS3[1] && moS.idx.length === m.idx.length &&
    Array.from(moS.idx.slice(rS1[0], rS1[1])).join() === Array.from(m.idx.slice(m.recRange.get(1)[0], m.recRange.get(1)[1])).join(),
    "F-29: a draw order moves each record's index range whole");
  const z = t.zOf(dl, ordS);
  ok(z[0] === 0 && z[2] === 2 && z[3] === 4 && z[1] === 6, "F-29: depth slots follow the draw order (2 per record)");
  ok(t.meshVerts(dl, 1) >= Array.from(m.rec).filter((r) => r === 1).length &&
    t.meshVerts(dl, 3) >= Array.from(m.rec).filter((r) => r === 3).length, "F-29: meshVerts bounds the vertices glMesh emits");
  // ring nesting (review of #125)
  const many = [sq(100, 40), sq(100, 20)];
  for (let k = 0; k < 200; k++) many.push(sq(300 + 3 * k, 1));
  const triMany = t.fillTriangles(many);
  let areaMany = 0;
  for (let k = 0; k < triMany.idx.length; k += 3) {
    const a = triMany.idx[k], b = triMany.idx[k + 1], c = triMany.idx[k + 2];
    areaMany += Math.abs((triMany.xy[2 * b] - triMany.xy[2 * a]) * (triMany.xy[2 * c + 1] - triMany.xy[2 * a + 1]) - (triMany.xy[2 * c] - triMany.xy[2 * a]) * (triMany.xy[2 * b + 1] - triMany.xy[2 * a + 1])) / 2;
  }
  ok(Math.abs(areaMany - (6400 - 1600 + 200 * 4)) < 1e-6, "F-29: with over 200 rings the hole is still a hole (area " + areaMany + ")");
  const A = [0, 0, 10, 0, 10, 10, 0, 10], B = [5, 5, -5, 5, -5, -5, 5, -5];
  ok(t.ringNesting([A, B], true) === null, "F-29: rings that cross don't nest (the canvas paints them)");
  ok(t.ringNesting([sq(0, 2), sq(0, 2)], true) === null, "F-29: two identical rings don't nest");
  const cw = sq(0, 4), inner = sq(0, 2), innerRev = inner.slice(0, 2).concat([inner[6], inner[7], inner[4], inner[5], inner[2], inner[3]]);
  ok(t.ringNesting([cw, inner], false) === null && t.ringNesting([cw, innerRev], false) !== null,
    "F-29: non-zero: a nested ring wound like its parent is filled by the canvas (not meshed); wound against it, a hole");
  ok(t.ringNesting([cw, inner], true) !== null, "F-29: even-odd: a nested ring is a hole whatever its winding");
  const crossDl = Object.assign({}, dl, { xy: Float32Array.from(A.concat(B).concat([0, 0, 5, 0, 5, 5])) });
  ok(t.glUnsupported(crossDl) === "complex paths", "F-29: a filled record with crossing rings keeps the list on the canvas");
  // vertex colours: the fill's vertices green, the strokes black / blue; a hidden key paints nothing
  const mc = t.glMeshColors(dl, m, null);
  const fv = Array.from(m.stroke).indexOf(0);
  ok(mc[4 * fv + 1] === 255 && mc[4 * fv] === 0, "F-29: a fill vertex takes its record's fill");
  const sv = m.idx[r3[0]];
  ok(mc[4 * sv + 2] === 255 && mc[4 * sv + 3] === 255, "F-29: a stroke corner takes its record's stroke");
  const mcH = t.glMeshColors(dl, m, { flags: Uint8Array.from([0, 2, 0, 0]), color: new Uint32Array(4), palette: [], dimAlpha: 0.3, alpha: null, alphaPal: [] });
  ok(mcH[4 * fv + 3] === 0, "F-29: a hidden key's path is not drawn");
}

finish();
