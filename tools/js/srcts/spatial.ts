// Spatial queries over the element table: brush / lasso membership, nearest
// mark, and sorted-column lookups. No widget state.

import { distToBbox, hasBbox, rectsIntersect } from "./geometry";
import type { Bbox, ElemMeta } from "./types";

// Distinct keys of every element whose bbox intersects the brush rectangle. A key
// that spans several elements (an error bar's segments, a box's rect + whiskers)
// is returned once, so the brush key list and the `_brush` Shiny event never
// over-count a multi-element mark.
export function brushKeys(elems: ElemMeta[], brush: Bbox): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < elems.length; i++) {
    const e = elems[i];
    if (hasBbox(e) && rectsIntersect(e, brush) && !seen[e.key]) {
      seen[e.key] = true;
      out.push(e.key);
    }
  }
  return out;
}

// Is (x, y) inside the polygon? Ray-casting (even-odd rule); `poly` is an ordered
// ring of vertices, the last implicitly joined to the first.
export interface Pt { x: number; y: number; }
export function pointInPolygon(x: number, y: number, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

// Distinct keys of every element whose bbox *centre* falls inside the lasso
// polygon. Centre-in-polygon (not full-bbox containment) matches how a lasso
// picks points and keeps a multi-element mark counted once.
export function lassoKeys(elems: ElemMeta[], poly: Pt[]): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  if (poly.length < 3) return out;
  for (let i = 0; i < elems.length; i++) {
    const e = elems[i];
    if (!hasBbox(e) || seen[e.key]) continue;
    if (pointInPolygon((e.x0 + e.x1) / 2, (e.y0 + e.y1) / 2, poly)) {
      seen[e.key] = true;
      out.push(e.key);
    }
  }
  return out;
}

// Axis-aligned bounds of a polygon (for prefiltering candidates via the index).
export function polyBounds(poly: Pt[]): Bbox {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    if (poly[i].x < x0) x0 = poly[i].x;
    if (poly[i].y < y0) y0 = poly[i].y;
    if (poly[i].x > x1) x1 = poly[i].x;
    if (poly[i].y > y1) y1 = poly[i].y;
  }
  return { x0: x0, y0: y0, x1: x1, y1: y1 };
}

// Key of the element nearest (x, y) within `maxDist`, else null.
export function nearestKey(elems: ElemMeta[], x: number, y: number, maxDist: number): string | null {
  let best: string | null = null;
  let bestD = maxDist;
  for (let i = 0; i < elems.length; i++) {
    const e = elems[i];
    if (!hasBbox(e)) continue;
    const d = distToBbox(x, y, e);
    if (d <= bestD) {
      bestD = d;
      best = e.key;
    }
  }
  return best;
}

// Index (into a coordinate array sorted ascending) of the value nearest `target`,
// by binary search — the seed for unified hover when the cursor is not over a mark
// (nearest on one axis only, so the shared readout appears anywhere along the
// perpendicular). Returns -1 for an empty array.
export function nearestSortedIdx(sorted: number[] | Float64Array, target: number): number {
  const n = sorted.length;
  if (!n) return -1;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  // `lo` is the first index >= target; compare it with its predecessor.
  if (lo > 0 && Math.abs(sorted[lo - 1] - target) <= Math.abs(sorted[lo] - target)) return lo - 1;
  return lo;
}

// Half the smallest positive gap between distinct sorted coordinates — the
// tolerance for grouping marks into one x- (or y-) column for unified hover:
// wide enough to catch a column's marks (which share a position, so gap ~0),
// narrow enough to exclude the neighbouring column. Falls back to 1 (user unit)
// when there are fewer than two distinct positions.
export function columnTolerance(sorted: number[] | Float64Array): number {
  let minGap = Infinity;
  for (let i = 1; i < sorted.length; i++) {
    const g = sorted[i] - sorted[i - 1];
    if (g > 1e-6 && g < minGap) minGap = g;
  }
  return isFinite(minGap) ? minGap / 2 : 1;
}

// --- connected marks under a brush ---
// A connected mark (a line, area or path drawn as one keyed element spanning a
// data range) is a whole series, not a datum. A brush that covers only part of it
// must not select it: the selected style restrokes the mark itself, so a partly
// brushed line turned the selection colour (near-white in a dark colour scheme)
// and vanished. Vega-Lite likewise leaves a line alone under an interval brush
// unless a condition() styles it.
function finite(v: unknown): v is number { return typeof v === "number" && isFinite(v); }
export function isSeriesElem(e: ElemMeta): boolean {
  if (e.mark !== "line" && e.mark !== "polygon") return false;
  return (finite(e.ixh) && finite(e.ix) && e.ixh !== e.ix) || (finite(e.iyh) && finite(e.iy) && e.iyh !== e.iy);
}

// The keys a brush may *select*: `keys` minus the connected marks the brushed
// region (`inside(element)`: is its whole bbox in the region?) does not cover in
// full. Points, bars, segments and multi-part marks (error bars, boxes) keep
// today's behaviour.
export function dropPartialSeries(elems: ElemMeta[], keys: string[], inside: (e: ElemMeta & Bbox) => boolean): string[] {
  if (!keys.length) return keys;
  const want: Record<string, boolean> = {};
  for (let i = 0; i < keys.length; i++) want[keys[i]] = true;
  const partial: Record<string, boolean> = {};
  let any = false;
  for (let i = 0; i < elems.length; i++) {
    const e = elems[i];
    if (!want[e.key] || !isSeriesElem(e)) continue;
    if (!hasBbox(e) || !inside(e)) { partial[e.key] = true; any = true; }
  }
  return any ? keys.filter(function (k) { return !partial[k]; }) : keys;
}

// Is the bbox inside the rectangle (half a pixel of slack)?
export function bboxInRect(e: Bbox, r: Bbox): boolean {
  return e.x0 >= r.x0 - 0.5 && e.x1 <= r.x1 + 0.5 && e.y0 >= r.y0 - 0.5 && e.y1 <= r.y1 + 0.5;
}

// Are all four bbox corners inside the polygon?
export function bboxInPolygon(e: Bbox, poly: Pt[]): boolean {
  return pointInPolygon(e.x0, e.y0, poly) && pointInPolygon(e.x1, e.y0, poly) &&
    pointInPolygon(e.x0, e.y1, poly) && pointInPolygon(e.x1, e.y1, poly);
}

// The boxes `seed` grown by every box (among `among`) that meets one already
// in, until none is added; returns their indices, seeds first. Breadth first:
// each box taken in scans the boxes still out once, in x order up to its
// right edge, and a box that joins leaves that list, so a long chain of
// overlapping boxes costs O(n^2) at worst rather than a pass per box.
export function boxClosure(
  x0: ArrayLike<number>, y0: ArrayLike<number>, x1: ArrayLike<number>, y1: ArrayLike<number>,
  seed: number[], among: (j: number) => boolean
): number[] {
  const n = x0.length;
  const inn = new Uint8Array(n);
  const out: number[] = [];
  for (let q = 0; q < seed.length; q++) if (!inn[seed[q]]) { inn[seed[q]] = 1; out.push(seed[q]); }
  const ord: number[] = [];
  // (a box with a NaN left edge meets nothing, and would break the x order)
  for (let j = 0; j < n; j++) if (!inn[j] && x0[j] === x0[j] && among(j)) ord.push(j);
  ord.sort(function (a, b) { return x0[a] - x0[b]; });
  // a linked list over `ord` of the boxes still out; slot L is its head
  const L = ord.length;
  const nxt = new Int32Array(L + 1);
  for (let p = 0; p < L; p++) nxt[p] = p + 1;
  nxt[L] = 0;
  for (let h = 0; h < out.length && nxt[L] < L; h++) {
    const i = out[h];
    for (let prev = L, p = nxt[L]; p < L && x0[ord[p]] < x1[i]; p = nxt[prev]) {
      const j = ord[p];
      if (x1[j] > x0[i] && y0[j] < y1[i] && y1[j] > y0[i]) {
        inn[j] = 1; out.push(j);
        nxt[prev] = nxt[p];
      } else {
        prev = p;
      }
    }
  }
  return out;
}
