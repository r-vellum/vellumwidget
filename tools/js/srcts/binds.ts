// Scale binds (vellumplot::bind_scale()): pure helpers that turn an
// interval selection's data range into a target panel's visible native domain,
// and that domain into the panel's pan transform. No widget state.

import { asColumn } from "./elements";
import { axisForEncoding } from "./scales";
import type { IntervalChannel } from "./scales";
import { dataToNative } from "./ticks";
import type { AxisScale, Bbox, PanelInfo } from "./types";
import type { PanTransform } from "./viewbox";

// A panel's bound visible domain, per screen axis, in its own native units:
// `h` the horizontal axis, `v` the vertical one ([lo, hi] in data order).
export interface BoundDomain { h?: number[]; v?: number[]; }

// Seconds per epoch unit, so a Date brush (days) can drive a POSIXct axis
// (seconds) and back.
const UNIT_SECONDS: Record<string, number> = { day: 86400, second: 1 };

// Map an interval channel brushed on axis `src` to the native [lo, hi] it covers
// on axis `dst`. A discrete target takes the band of the brushed levels it has
// (±0.5 around their positions); a continuous / date target maps the data range
// through its transform (converting the epoch unit when the two axes differ).
// Null when nothing maps (no shared levels, a non-finite or empty range).
export function channelToNative(ch: IntervalChannel, src: AxisScale | undefined, dst: AxisScale): number[] | null {
  if (dst.type === "discrete") {
    if (!ch.levels) return null;
    const levels = dst.levels != null ? asColumn<string>(dst.levels).map(String) : [];
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < ch.levels.length; i++) {
      const k = levels.indexOf(String(ch.levels[i]));
      if (k < 0) continue;
      lo = Math.min(lo, k + 1 - 0.5);
      hi = Math.max(hi, k + 1 + 0.5);
    }
    return isFinite(lo) && isFinite(hi) ? [lo, hi] : null;
  }
  if (ch.levels) return null; // a discrete brush cannot place a continuous axis
  let a = ch.lo, b = ch.hi;
  const su = src && src.time_unit ? UNIT_SECONDS[src.time_unit] : undefined;
  const du = dst.time_unit ? UNIT_SECONDS[dst.time_unit] : undefined;
  if (su && du && su !== du) { a = a * su / du; b = b * su / du; }
  const na = dataToNative(dst, a), nb = dataToNative(dst, b);
  if (!isFinite(na) || !isFinite(nb) || na === nb) return null;
  return [Math.min(na, nb), Math.max(na, nb)];
}

// The pan transform that shows native domain `b` across panel `p`, replacing
// the bound axis of the shared transform `t` (an unbound axis keeps `t`). On the
// horizontal axis the scene px of native n is px0 + (n - native_lo) * k; the
// bound view draws it at px0 + (n - d0) * k' instead, with k' spanning the panel
// over the bound domain. Orientation is kept: a reversed axis (decreasing native
// domain) stays reversed. The vertical axis is the same with py, top-down.
// `maxZoom`: a bound domain narrower than the panel's native span over
// `maxZoom` is widened to it about its centre, so a sliver of a brush zooms
// the bound panel no further than the wheel could.
export function boundPan(p: PanelInfo, t: PanTransform, b: BoundDomain, maxZoom?: number): PanTransform {
  const out: PanTransform = { sx: t.sx, sy: t.sy, tx: t.tx, ty: t.ty };
  const cap = typeof maxZoom === "number" && isFinite(maxZoom) && maxZoom >= 1 ? maxZoom : 0;
  // [d0, d1] widened so that |native span / (d1 - d0)| <= cap, orientation kept.
  const capped = (d0: number, d1: number, span: number): number[] => {
    if (!cap || Math.abs(d1 - d0) * cap >= Math.abs(span)) return [d0, d1];
    const mid = (d0 + d1) / 2, half = (Math.abs(span) / cap / 2) * (d1 >= d0 ? 1 : -1);
    return [mid - half, mid + half];
  };
  if (b.h && p.x && p.px1 !== p.px0 && p.x.native_hi !== p.x.native_lo) {
    const ax = p.x;
    const rising = ax.native_hi > ax.native_lo;
    const [d0, d1] = capped(rising ? b.h[0] : b.h[1], rising ? b.h[1] : b.h[0], ax.native_hi - ax.native_lo);
    const k = (p.px1 - p.px0) / (ax.native_hi - ax.native_lo);
    const k2 = (p.px1 - p.px0) / (d1 - d0);
    out.sx = k2 / k;
    out.tx = p.px0 * (1 - out.sx) + (ax.native_lo - d0) * k2;
  }
  if (b.v && p.y && p.py1 !== p.py0 && p.y.native_hi !== p.y.native_lo) {
    const ay = p.y;
    const rising = ay.native_hi > ay.native_lo;
    const [d0, d1] = capped(rising ? b.v[0] : b.v[1], rising ? b.v[1] : b.v[0], ay.native_hi - ay.native_lo);
    const k = (p.py1 - p.py0) / (ay.native_hi - ay.native_lo);
    const k2 = (p.py1 - p.py0) / (d1 - d0);
    out.sy = k2 / k;
    out.ty = p.py0 * (1 - out.sy) + (d1 - ay.native_hi) * k2;
  }
  return out;
}

// Equality of two bound-domain maps (to skip a redundant redraw).
export function sameBounds(a: Record<string, BoundDomain>, b: Record<string, BoundDomain>): boolean {
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  const eq = (x?: number[], y?: number[]): boolean =>
    (!x && !y) || (!!x && !!y && Math.abs(x[0] - y[0]) < 1e-9 && Math.abs(x[1] - y[1]) < 1e-9);
  for (let i = 0; i < ka.length; i++) {
    const p = a[ka[i]], q = b[ka[i]];
    if (!q || !eq(p.h, q.h) || !eq(p.v, q.v)) return false;
  }
  return true;
}

// A range in data units on one position aesthetic, as a proxy call sends it
// (vw_brush(), vw_zoom_range()): `lo`/`hi` on a continuous, date or date-time
// axis (`unit` "day" or "second" for a date or date-time), or the `levels`
// it spans on a discrete one.
export interface DataRange { lo?: number; hi?: number; levels?: string[] | string; unit?: string; }

// The device-px rect (in the panel's unzoomed frame, where the marks' boxes
// are) that ranges on `x` and/or `y` cover in panel `p`. An aesthetic without
// a range spans the whole panel. Null when no range is given, or one does not
// map onto the panel (no such axis, a discrete range on a continuous axis, no
// shared level, an empty or non-finite range).
export function dataRect(p: PanelInfo, ranges: { x?: DataRange | null; y?: DataRange | null }): Bbox | null {
  const out: Bbox = {
    x0: Math.min(p.px0, p.px1), x1: Math.max(p.px0, p.px1),
    y0: Math.min(p.py0, p.py1), y1: Math.max(p.py0, p.py1)
  };
  let any = false;
  for (const enc of ["x", "y"] as const) {
    const r = ranges[enc];
    if (!r) continue;
    any = true;
    const hit = axisForEncoding(p, enc);
    if (!hit) return null;
    const ch: IntervalChannel = r.levels != null
      ? { lo: NaN, hi: NaN, levels: asColumn<string>(r.levels).map(String) }
      : { lo: Number(r.lo), hi: Number(r.hi) };
    const src = r.unit ? ({ time_unit: r.unit } as AxisScale) : undefined;
    const dom = channelToNative(ch, src, hit.ax);
    if (!dom) return null;
    const ax = hit.ax;
    const span = ax.native_hi - ax.native_lo;
    if (!span) return null;
    if (hit.horizontal) {
      const a = p.px0 + ((dom[0] - ax.native_lo) / span) * (p.px1 - p.px0);
      const b = p.px0 + ((dom[1] - ax.native_lo) / span) * (p.px1 - p.px0);
      out.x0 = Math.min(a, b); out.x1 = Math.max(a, b);
    } else {
      const a = p.py0 + ((ax.native_hi - dom[0]) / span) * (p.py1 - p.py0);
      const b = p.py0 + ((ax.native_hi - dom[1]) / span) * (p.py1 - p.py0);
      out.y0 = Math.min(a, b); out.y1 = Math.max(a, b);
    }
  }
  return any ? out : null;
}
