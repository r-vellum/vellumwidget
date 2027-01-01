// Client-side axis re-ticking: nice linear ticks, log ticks, date/datetime ticks
// (with strftime-style formatting), and the per-axis dispatcher.

import { asColumn } from "./elements";
import { nativeToData } from "./scales";
import type { AxisScale, SecAxisMap } from "./types";

// "Nice" round tick values covering [lo, hi] (1/2/5 x 10^k steps), a handful of
// them. The client-side re-ticker for a linear axis: vellum's own ticks span the
// full data range and don't follow a zoom, so we regenerate for the visible range.
export function niceTicks(lo: number, hi: number, count: number): number[] {
  if (!isFinite(lo) || !isFinite(hi) || hi <= lo || count < 1) return [];
  const step0 = (hi - lo) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  // A range only a few ulps wide (nanosecond epochs stored as doubles, zoomed
  // in) has no ticks a double can tell apart, and a step below half an ulp
  // never advances the loop: leave the axis unticked.
  const big = Math.max(Math.abs(lo), Math.abs(hi));
  if (hi - lo < big * 4e-16 * count || lo + step === lo || hi - step === hi) return [];
  const out: number[] = [];
  // The cap backs up the guard: a nice step gives at most count * 2 + 1 ticks.
  const cap = count * 4 + 2;
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9 && out.length < cap; v += step) {
    out.push(Math.round(v / step) * step); // snap to the grid (kill fp drift)
  }
  return out;
}
// Format a linear tick value for a given step: enough decimals to tell adjacent
// ticks apart, trailing zeros trimmed. (Log, date and discrete axes have their own
// generators below; this formats the plain linear numbers.)
export function fmtTick(v: number, step: number): string {
  if (v === 0) return "0";
  const decimals = Math.min(20, Math.max(0, -Math.floor(Math.log10(Math.abs(step)) + 1e-9)));
  let s = v.toFixed(decimals);
  if (s.indexOf(".") >= 0) s = s.replace(/\.?0+$/, "");
  return s;
}
// Forward axis transform data -> native (inverse of nativeToData).
export function dataToNative(ax: AxisScale, d: number): number {
  switch (ax.transform) {
    case "log10": return Math.log10(d);
    case "sqrt": return Math.sqrt(d);
    default: return d; // identity, reverse (the flip lives in the decreasing domain)
  }
}

// --- axis-zoom tick generators (log10 / date / datetime / discrete) ---
// Each returns the ticks for a VISIBLE native range [lo, hi] as {n, label}: `n`
// is the tick position in native (viewport) units, which the re-ticker maps to
// device px through the panel affine and the pan transform. Labels follow the
// format vellumplot uses for that axis type, so an un-zoomed re-tick reads like
// the static axis it replaces.
export interface Tick { n: number; label: string; }

// R's `format(x, scientific = FALSE)` for a numeric vector: one common number of
// decimals (enough for 7 significant digits of every value), so `c(0.1, 1, 10)`
// reads "0.1", "1.0", "10.0" exactly as vellumplot's static log axis does.
export function fmtRNum(vals: number[]): string[] {
  let dec = 0;
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (!isFinite(v) || v === 0) continue;
    const target = Number(v.toPrecision(7));
    let d = 0;
    while (d < 15 && Math.abs(Number(v.toFixed(d)) - target) > Math.abs(target) * 1e-9) d++;
    if (d > dec) dec = d;
  }
  return vals.map(function (v) { return isFinite(v) ? v.toFixed(dec) : String(v); });
}

// Ticks for a log10 axis over the visible native (log10) range [lo, hi], with
// their data values. Mirrors `scales::breaks_log()` (vellumplot's static log
// breaks): whole decades when at least n-2 of them are in view (thinned to every
// `by`-th decade on a wide range), else progressively denser 1-3 / 1-2-5 /
// 1-2-3-5 / 1..9 subdivisions of each decade, else (deep zoom inside one decade)
// plain linear ticks in data space.
export interface LogTicks { ticks: { n: number; d: number }[]; linear: boolean; }
export function logTicks(lo: number, hi: number, n: number): LogTicks {
  if (!isFinite(lo) || !isFinite(hi) || hi <= lo) return { ticks: [], linear: false };
  const need = Math.max(2, n - 2);
  const p0 = Math.ceil(lo - 1e-9), p1 = Math.floor(hi + 1e-9);
  if (p1 - p0 + 1 >= need) {
    // Thin to every `by`-th decade, aligned to multiples of `by` so a pan keeps
    // the same decades rather than re-phasing them.
    const by = Math.floor((hi - lo) / n) + 1;
    const out: { n: number; d: number }[] = [];
    for (let k = Math.ceil(p0 / by) * by; k <= p1; k += by) {
      out.push({ n: k, d: Number(Math.pow(10, k).toPrecision(12)) });
    }
    if (out.length >= need || by === 1) return { ticks: out, linear: false };
  }
  const sets = [[1, 3], [1, 2, 5], [1, 2, 3, 5], [1, 2, 3, 4, 5, 6, 7, 8, 9]];
  for (let s = 0; s < sets.length; s++) {
    const out: { n: number; d: number }[] = [];
    for (let k = Math.floor(lo) - 1; k <= Math.ceil(hi); k++) {
      for (let j = 0; j < sets[s].length; j++) {
        const m = sets[s][j];
        const nv = k + Math.log10(m);
        if (nv < lo - 1e-9 || nv > hi + 1e-9) continue;
        out.push({ n: nv, d: Number((m * Math.pow(10, k)).toPrecision(12)) });
      }
    }
    if (out.length >= need) return { ticks: out, linear: false };
  }
  // Zoomed inside a decade: linear ticks in data space.
  const dlo = Math.pow(10, lo), dhi = Math.pow(10, hi);
  const lin = niceTicks(dlo, dhi, n).filter(function (d) { return d > 0; })
    .map(function (d) { return { n: Math.log10(d), d: d }; });
  return { ticks: lin, linear: true };
}

// A minimal strftime over a UTC instant (`ms` since the epoch). Covers the
// conversions date axes use (vellumplot's `date_labels` are R strftime formats);
// month/day names are English, like R in the C locale.
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];
export const WDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function pad2(v: number): string { return v < 10 ? "0" + v : String(v); }
export function strftimeUTC(fmt: string, ms: number): string {
  const d = new Date(ms);
  if (isNaN(d.getTime())) return "";
  return fmt.replace(/%([a-zA-Z%])/g, function (_m: string, c: string): string {
    switch (c) {
      case "Y": return String(d.getUTCFullYear());
      case "y": return pad2(((d.getUTCFullYear() % 100) + 100) % 100);
      case "m": return pad2(d.getUTCMonth() + 1);
      case "d": return pad2(d.getUTCDate());
      case "e": return (d.getUTCDate() < 10 ? " " : "") + d.getUTCDate();
      case "H": return pad2(d.getUTCHours());
      case "I": return pad2(((d.getUTCHours() + 11) % 12) + 1);
      case "p": return d.getUTCHours() < 12 ? "AM" : "PM";
      case "M": return pad2(d.getUTCMinutes());
      case "S": return pad2(d.getUTCSeconds());
      case "b": case "h": return MONTHS[d.getUTCMonth()].slice(0, 3);
      case "B": return MONTHS[d.getUTCMonth()];
      case "a": return WDAYS[d.getUTCDay()].slice(0, 3);
      case "A": return WDAYS[d.getUTCDay()];
      case "j": {
        const doy = Math.floor((ms - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1;
        return (doy < 10 ? "00" : doy < 100 ? "0" : "") + doy;
      }
      case "%": return "%";
      default: return "%" + c;
    }
  });
}
// The finest calendar unit a format shows: 0 second, 1 minute, 2 hour, 3 day,
// 4 month, 5 year. A format is fine enough for a tick step when its rank is no
// coarser than the step's (a "%b %Y" label can't tell two days apart).
export function fmtRank(fmt: string): number {
  if (/%S/.test(fmt)) return 0;
  if (/%M/.test(fmt)) return 1;
  if (/%[HIp]/.test(fmt)) return 2;
  if (/%[deja]|%A/.test(fmt)) return 3;
  if (/%[mbBh]/.test(fmt)) return 4;
  return 5;
}
// The coarsest calendar unit a format shows (same ranks as fmtRank). A format
// is coarse enough for a tick step when it shows that step's unit or a coarser
// one: "%S" ("00") can't tell two minutes apart, "%H:%M" two days.
export function fmtCoarsest(fmt: string): number {
  if (/%[Yy]/.test(fmt)) return 5;
  if (/%[mbBh]/.test(fmt)) return 4;
  if (/%[deja]|%A/.test(fmt)) return 3;
  if (/%[HIp]/.test(fmt)) return 2;
  if (/%M/.test(fmt)) return 1;
  if (/%S/.test(fmt)) return 0;
  return 5;
}
// Candidate formats tried against a date axis's static labels, finest first so an
// ambiguous match keeps the most detail. ("%S" is what pretty() writes on a
// sub-minute datetime axis: "00", "05", "10"; never tried on a Date axis.)
export const TIME_FORMATS = [
  "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%H:%M:%S", "%H:%M", "%S", "%b %d %H:%M",
  "%Y-%m-%d", "%Y/%m/%d", "%d/%m/%Y", "%m/%d/%Y", "%d.%m.%Y", "%m/%d", "%d/%m",
  "%b %d", "%d %b", "%b %d %Y", "%d %b %Y", "%B %d", "%d %B", "%B %d, %Y", "%e %b",
  "%Y-%m", "%b %Y", "%B %Y", "%b %y", "%m/%Y", "%b", "%B", "%Y", "%y"
];
// UTC offsets (ms) tried for a datetime axis, nearest-to-UTC first: the scene
// carries epoch seconds but its labels were formatted in the plot's time zone.
export const TZ_OFFSETS: number[] = (function () {
  const out = [0];
  for (let q = 1; q <= 56; q++) out.push(q * 900000, -q * 900000);
  return out;
})();
// `off` is the axis's UTC offset at its first break; `tz`, when set, is an IANA
// zone that reproduces every static label, so each tick gets its own offset
// (so a DST change inside the view shifts no label by an hour).
export interface TimeFormatInfo { fmt: string | null; off: number; tz?: string; }
export const timeFmtCache: WeakMap<AxisScale, TimeFormatInfo> = new WeakMap();

// UTC offset (ms) of IANA zone `tz` at instant `ms`, via Intl; null when the
// runtime has no time-zone data for it.
const tzFormatters: Record<string, Intl.DateTimeFormat | null> = {};
export function zoneOffset(tz: string, ms: number): number | null {
  let f = tzFormatters[tz];
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, hour12: false, year: "numeric", month: "numeric", day: "numeric",
        hour: "numeric", minute: "numeric", second: "numeric"
      });
    } catch (e) { f = null; }
    tzFormatters[tz] = f;
  }
  if (!f || !isFinite(ms)) return null;
  const parts = f.formatToParts(new Date(ms));
  const get = (t: string) => { for (let i = 0; i < parts.length; i++) if (parts[i].type === t) return Number(parts[i].value); return NaN; };
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return isFinite(wall) ? wall - Math.floor(ms / 1000) * 1000 : null;
}

function browserZone(): string | null {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { return null; }
}

function allZones(): string[] {
  const I = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  try { return typeof I.supportedValuesOf === "function" ? I.supportedValuesOf("timeZone") : []; } catch (e) { return []; }
}

// Recover the strftime format (and, for datetime, the time zone) that produced a
// date axis's static labels, by formatting its static breaks with each candidate
// until one reproduces every label. `fmt` is null when nothing matches (custom
// label functions) — the generator then picks a format per tick step.
//
// For a datetime axis the labels were formatted in the plot's time zone, which
// the payload does not name. Candidates are fixed offsets (nearest UTC first) and
// IANA zones (the viewer's own first; every zone when no fixed offset fits, or
// when a day-level format's breaks are not all on local midnight). Among the
// candidates that reproduce every label, the one putting the most breaks on a
// local midnight wins (vellumplot places day-or-coarser breaks there); ties go
// to the viewer's zone, then the fixed offset.
export function detectTimeFormat(ax: AxisScale): TimeFormatInfo {
  const hit = timeFmtCache.get(ax);
  if (hit) return hit;
  const breaks = asColumn(ax.breaks), labels = asColumn(ax.labels).map(String);
  const unitMs = ax.time_unit === "second" ? 1000 : 86400000;
  let info: TimeFormatInfo = { fmt: null, off: 0 };
  if (breaks.length && breaks.length === labels.length) {
    const ms = breaks.map(function (b) { return Number(b) * unitMs; });
    const lab = labels.map(function (l) { return l.trim(); });
    if (ax.time_unit !== "second") {
      for (let f = 0; f < TIME_FORMATS.length; f++) {
        if (TIME_FORMATS[f] === "%S") continue;
        let all = true;
        for (let i = 0; i < ms.length && all; i++) all = strftimeUTC(TIME_FORMATS[f], ms[i]) === lab[i];
        if (all) { info = { fmt: TIME_FORMATS[f], off: 0 }; break; }
      }
    } else {
      for (let f = 0; f < TIME_FORMATS.length; f++) {
        const r = detectZone(TIME_FORMATS[f], ms, lab);
        if (r) { info = r; break; }
      }
    }
  }
  timeFmtCache.set(ax, info);
  return info;
}

function detectZone(fmt: string, ms: number[], lab: string[]): TimeFormatInfo | null {
  const DAY = 86400000;
  // Per break, the offsets (15-minute steps, which cover every zone) under
  // which it formats to its label; a break no offset fits rules the format out.
  const ok: Record<number, boolean>[] = [];
  for (let i = 0; i < ms.length; i++) {
    const set: Record<number, boolean> = {};
    let any = false;
    for (let o = 0; o < TZ_OFFSETS.length; o++) {
      if (strftimeUTC(fmt, ms[i] + TZ_OFFSETS[o]) === lab[i]) { set[TZ_OFFSETS[o]] = true; any = true; }
    }
    if (!any) return null;
    ok.push(set);
  }
  const fits = (i: number, o: number) => ok[i][o] === true;
  // The fixed offset (nearest UTC first) that reproduces every label.
  let fixed: number | null = null;
  for (let o = 0; o < TZ_OFFSETS.length && fixed === null; o++) {
    let all = true;
    for (let i = 0; i < ms.length && all; i++) all = fits(i, TZ_OFFSETS[o]);
    if (all) fixed = TZ_OFFSETS[o];
  }
  // A format that shows no hour ("%S", "%M:%S") fits every whole-hour offset
  // alike: the labels can't name a zone, so keep the nearest-UTC fixed offset
  // (as an unmatched format did) rather than guess the viewer's.
  if (fmtCoarsest(fmt) < 2) return fixed === null ? null : { fmt: fmt, off: fixed };
  const midnights = (offs: number[]) => {
    let c = 0;
    for (let i = 0; i < ms.length; i++) if ((((ms[i] + offs[i]) % DAY) + DAY) % DAY === 0) c++;
    return c;
  };
  const zoneOffs = (tz: string): number[] | null => {
    const out: number[] = [];
    for (let i = 0; i < ms.length; i++) {
      const o = zoneOffset(tz, ms[i]);
      if (o === null || !fits(i, o)) return null;
      out.push(o);
    }
    return out;
  };
  let best: TimeFormatInfo | null = null, bestScore = -1;
  const own = browserZone();
  if (own) {
    const zo = zoneOffs(own);
    if (zo) { best = { fmt: fmt, off: zo[0], tz: own }; bestScore = midnights(zo); }
  }
  if (fixed !== null) {
    const sc = midnights(ms.map(function () { return fixed as number; }));
    if (sc > bestScore) { best = { fmt: fmt, off: fixed }; bestScore = sc; }
  }
  const dayLevel = fmtRank(fmt) >= 3;
  if (fixed === null || (dayLevel && bestScore < ms.length)) {
    const zones = allZones();
    for (let z = 0; z < zones.length; z++) {
      if (zones[z] === own) continue;
      const zo = zoneOffs(zones[z]);
      if (!zo) continue;
      const sc = midnights(zo);
      if (sc > bestScore) { best = { fmt: fmt, off: zo[0], tz: zones[z] }; bestScore = sc; }
      if (bestScore === ms.length) break;
    }
  }
  return best;
}

// Calendar tick steps, finest first: rank (see fmtRank), a nominal length in ms
// (to pick the step), and how to lay ticks out — a fixed `ms` stride, or every
// `mo` months / `yr` years on calendar boundaries.
export interface TimeStep { rank: number; ms: number; mo?: number; yr?: number; }
export const TIME_STEPS: TimeStep[] = (function () {
  const s = 1000, mi = 60 * s, h = 60 * mi, d = 24 * h;
  const out: TimeStep[] = [];
  [1, 2, 5, 10, 15, 30].forEach(function (k) { out.push({ rank: 0, ms: k * s }); });
  [1, 2, 5, 10, 15, 30].forEach(function (k) { out.push({ rank: 1, ms: k * mi }); });
  [1, 3, 6, 12].forEach(function (k) { out.push({ rank: 2, ms: k * h }); });
  [1, 2, 7].forEach(function (k) { out.push({ rank: 3, ms: k * d }); });
  [1, 2, 3, 6].forEach(function (k) { out.push({ rank: 4, ms: k * 30.4375 * d, mo: k }); });
  [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].forEach(function (k) {
    out.push({ rank: 5, ms: k * 365.25 * d, yr: k });
  });
  return out;
})();
// Ticks for a date (epoch days) or datetime (epoch seconds) axis over the visible
// range [lo, hi] in those units: the coarsest-but-dense-enough calendar step
// (seconds .. years, at most ~`n` ticks), placed on calendar boundaries in the
// axis's own time zone and labelled with the static axis's format when it is fine
// enough for the step, else a step-appropriate ISO-style format.
export function timeTicks(ax: AxisScale, lo: number, hi: number, n: number): Tick[] {
  if (!isFinite(lo) || !isFinite(hi) || hi <= lo) return [];
  const isDate = ax.time_unit !== "second";
  const unitMs = isDate ? 86400000 : 1000;
  const info = detectTimeFormat(ax);
  const off = info.off;
  const tz = !isDate && info.tz ? info.tz : null;
  // The axis's offset at an instant: per tick in a detected zone, else fixed.
  const offAt = (t: number): number => {
    if (!tz) return off;
    const o = zoneOffset(tz, t);
    return o === null ? off : o;
  };
  const slo = lo * unitMs + offAt(lo * unitMs), shi = hi * unitMs + offAt(hi * unitMs); // the axis's wall clock
  const span = shi - slo;
  let step: TimeStep | null = null;
  for (let i = 0; i < TIME_STEPS.length; i++) {
    const st = TIME_STEPS[i];
    if (isDate && st.rank < 3) continue; // a Date axis has no time of day
    if (span / st.ms <= n) { step = st; break; }
  }
  if (!step) {
    // Beyond the table: nice 1/2/5 x 10^k years.
    const yrs = span / (365.25 * 86400000);
    const raw = yrs / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const k = (raw / mag < 2 ? 2 : raw / mag < 5 ? 5 : 10) * mag;
    step = { rank: 5, ms: k * 365.25 * 86400000, yr: k };
  }
  const walls: number[] = [];
  if (step.yr) {
    const y0 = new Date(slo).getUTCFullYear(), y1 = new Date(shi).getUTCFullYear();
    for (let y = Math.ceil(y0 / step.yr) * step.yr; y <= y1; y += step.yr) walls.push(Date.UTC(y, 0, 1));
  } else if (step.mo) {
    const a = new Date(slo), b = new Date(shi);
    let mIdx = a.getUTCFullYear() * 12 + a.getUTCMonth();
    mIdx = Math.ceil(mIdx / step.mo) * step.mo;
    const mEnd = b.getUTCFullYear() * 12 + b.getUTCMonth();
    for (; mIdx <= mEnd; mIdx += step.mo) walls.push(Date.UTC(Math.floor(mIdx / 12), mIdx % 12, 1));
  } else {
    // Fixed strides; weeks start on a Monday (1970-01-05 is epoch day 4).
    const origin = step.ms === 7 * 86400000 ? 4 * 86400000 : 0;
    for (let t = Math.ceil((slo - origin) / step.ms - 1e-9) * step.ms + origin; t <= shi + 1e-6; t += step.ms) {
      walls.push(t);
    }
  }
  const defFmt = step.rank >= 5 ? "%Y" : step.rank === 4 ? "%Y-%m" : step.rank === 3 ? "%Y-%m-%d"
    : step.rank === 0 ? "%H:%M:%S" : "%H:%M";
  const useStatic = info.fmt != null && fmtRank(info.fmt) <= step.rank && fmtCoarsest(info.fmt) >= step.rank;
  // One format for the whole tick set: sub-day ticks that span two or more
  // days all carry their day, as R's pretty() labels them ("Jan 16 12:00"),
  // rather than a date at midnight between bare times.
  let fmt = useStatic ? info.fmt! : defFmt;
  if (!useStatic && step.rank <= 2) {
    const inView = walls.filter(function (w) { return w >= slo - 1e-6 && w <= shi + 1e-6; });
    const DAY = 86400000;
    if (inView.length && Math.floor(inView[0] / DAY) !== Math.floor(inView[inView.length - 1] / DAY)) {
      fmt = step.rank === 0 ? "%b %d %H:%M:%S" : "%b %d %H:%M";
    }
  }
  const out: Tick[] = [];
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (w < slo - 1e-6 || w > shi + 1e-6) continue;
    let inst = w - off;
    if (tz) {
      // Wall -> instant: refine once (the offset at the instant may differ from
      // the guess near a DST change); skip a wall time the change skips over.
      inst = w - offAt(w - offAt(w));
      if (inst + offAt(inst) !== w) continue;
    }
    out.push({ n: inst / unitMs, label: strftimeUTC(fmt, w) });
  }
  return out;
}

// Transforms the re-ticker generates nice data-space ticks for (anything else
// re-positions the static breaks).
export const NICE_TRANSFORMS: Record<string, boolean> = { identity: true, reverse: true, sqrt: true };
// Does the axis carry its static breaks + labels (needed to re-position discrete /
// binned / custom-transform ticks, and to match a date axis's label format)?
export function hasStaticBreaks(ax: AxisScale): boolean {
  const b = asColumn(ax.breaks), l = asColumn(ax.labels);
  return b.length > 0 && b.length === l.length;
}
// Can the re-ticker follow a zoom on this axis? (An absent axis is trivially fine.)
export function axisRetickable(ax: AxisScale | undefined): boolean {
  if (!ax) return true;
  if (ax.type === "discrete" || ax.type === "binned") return hasStaticBreaks(ax);
  if (ax.time_unit === "day" || ax.time_unit === "second") return true;
  if (ax.transform === "log10") return true;
  if (ax.type === "continuous" && NICE_TRANSFORMS[ax.transform]) return true;
  return hasStaticBreaks(ax);
}
// The static render's own breaks and labels inside the native range [lo, hi].
export function staticTicks(ax: AxisScale, lo: number, hi: number): Tick[] {
  const b = asColumn(ax.breaks), l = asColumn(ax.labels);
  const tol = Math.abs(hi - lo) * 1e-6;
  const out: Tick[] = [];
  for (let i = 0; i < b.length && i < l.length; i++) {
    const v = Number(b[i]);
    if (isFinite(v) && v >= lo - tol && v <= hi + tol) out.push({ n: v, label: String(l[i]) });
  }
  return out;
}

// Minor gridline positions for a set of major breaks, as vellumplot's
// `.minor_breaks()` places them: the midpoints, plus half the local gap beyond
// each end. Fewer than two breaks give none.
export function minorBreaks(b: number[]): number[] {
  const s = b.filter(isFinite).slice().sort(function (p, q) { return p - q; });
  const n = s.length;
  if (n < 2) return [];
  const out: number[] = [s[0] - (s[1] - s[0]) / 2];
  for (let i = 0; i + 1 < n; i++) out.push((s[i] + s[i + 1]) / 2);
  out.push(s[n - 1] + (s[n - 1] - s[n - 2]) / 2);
  return out;
}

// A `date_minor_breaks` interval ("1 week", "2 months", "6 hours", "30 secs",
// as R's seq() reads it): a stride in ms, or a number of months; null for
// anything else. As in R, seconds to weeks step elapsed time (a "1 day" step
// across a DST change lands an hour off midnight), while a `DSTday` (`wall`),
// month, quarter or year steps the wall clock.
export interface TimeInterval { ms?: number; mo?: number; wall?: boolean; }
export function parseInterval(s: string): TimeInterval | null {
  const m = /^\s*(\d+(?:\.\d+)?)?\s*([A-Za-z]+?)s?\s*$/.exec(String(s));
  if (!m) return null;
  const k = m[1] === undefined ? 1 : Number(m[1]);
  if (!(k > 0)) return null;
  const sec = 1000, min = 60 * sec, hour = 60 * min, day = 24 * hour;
  const fixed: Record<string, number> = {
    sec: sec, second: sec, min: min, minute: min, hour: hour, day: day, DSTday: day, week: 7 * day
  };
  const months: Record<string, number> = { month: 1, quarter: 3, year: 12 };
  const unit = m[2];
  if (fixed[unit] !== undefined) return unit === "DSTday" ? { ms: k * fixed[unit], wall: true } : { ms: k * fixed[unit] };
  if (months[unit] !== undefined && k === Math.floor(k)) return { mo: k * months[unit] };
  return null;
}

// The minor gridlines of a date or time axis that vellumplot stepped by its
// `date_minor_breaks` interval (`ax.minor_interval`), over the visible native
// range [lo, hi]: stepped by that interval from one of its static minor
// breaks as R's seq() steps it (`parseInterval()`; months in the axis's own
// wall clock, so a month later is the same day and time), leaving out those
// on a major tick (`majors`), as vellumplot does.
// Null when the axis has no interval, or the view would hold more than
// `max` of them: the caller then draws them midway between the ticks.
export function minorTimeBreaks(ax: AxisScale, lo: number, hi: number, majors: number[], max = 500): number[] | null {
  if (!ax.minor_interval || (ax.time_unit !== "day" && ax.time_unit !== "second")) return null;
  const iv = parseInterval(String(ax.minor_interval));
  if (!iv || !isFinite(lo) || !isFinite(hi) || hi < lo) return null;
  const anchors = asColumn(ax.minor_breaks).map(Number).filter(isFinite);
  const anchor = anchors.length ? anchors[0] : asColumn(ax.breaks).map(Number).filter(isFinite)[0];
  if (anchor === undefined) return null;
  const isDate = ax.time_unit !== "second";
  const unitMs = isDate ? 86400000 : 1000;
  const info = detectTimeFormat(ax);
  const tz = !isDate && info.tz ? info.tz : null;
  const offAt = (t: number): number => {
    if (!tz) return info.off;
    const o = zoneOffset(tz, t);
    return o === null ? info.off : o;
  };
  const aMs = anchor * unitMs;
  const aW = aMs + offAt(aMs);
  const slo = lo * unitMs + offAt(lo * unitMs), shi = hi * unitMs + offAt(hi * unitMs);
  const walls: number[] = [];
  const insts: number[] = [];
  if (iv.ms && !iv.wall) {
    // elapsed time: instants a fixed stride apart (a date has no DST)
    const ilo = lo * unitMs, ihi = hi * unitMs;
    const k0 = Math.ceil((ilo - aMs) / iv.ms - 1e-9), k1 = Math.floor((ihi - aMs) / iv.ms + 1e-9);
    if (k1 - k0 + 1 > max) return null;
    for (let k = k0; k <= k1; k++) insts.push(aMs + k * iv.ms);
  } else if (iv.ms) {
    const k0 = Math.ceil((slo - aW) / iv.ms - 1e-9), k1 = Math.floor((shi - aW) / iv.ms + 1e-9);
    if (k1 - k0 + 1 > max) return null;
    for (let k = k0; k <= k1; k++) walls.push(aW + k * iv.ms);
  } else if (iv.mo) {
    const a = new Date(aW);
    const at = (k: number) => Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + k * iv.mo!, a.getUTCDate(),
      a.getUTCHours(), a.getUTCMinutes(), a.getUTCSeconds(), a.getUTCMilliseconds());
    const avg = iv.mo * 30.4375 * 86400000;
    let k0 = Math.floor((slo - aW) / avg) - 1, k1 = Math.ceil((shi - aW) / avg) + 1;
    if (k1 - k0 + 1 > max) return null;
    for (let k = k0; k <= k1; k++) {
      const w = at(k);
      if (w >= slo - 1e-6 && w <= shi + 1e-6) walls.push(w);
    }
  }
  // wall-clock steps as instants, in the axis's zone
  for (let i = 0; i < walls.length; i++) {
    let inst = walls[i] - info.off;
    if (tz) {
      inst = walls[i] - offAt(walls[i] - offAt(walls[i]));
      if (inst + offAt(inst) !== walls[i]) continue;
    }
    insts.push(inst);
  }
  // in native units, with a tolerance for a major tick at the same place
  const tol = 1e-9 * Math.max(1, Math.abs(hi - lo));
  const out: number[] = [];
  for (let i = 0; i < insts.length; i++) {
    const n = insts[i] / unitMs;
    let onMajor = false;
    for (let j = 0; j < majors.length && !onMajor; j++) onMajor = Math.abs(majors[j] - n) <= tol;
    if (!onMajor) out.push(n);
  }
  return out;
}

// The ticks to draw for an axis whose visible native range is [lo, hi] (lo < hi):
//  - discrete / binned / other transforms: vellumplot's own breaks that are still
//    in view, with their labels (categories don't re-tick, they re-position);
//  - date / datetime: calendar steps (timeTicks), or the static breaks under
//    a labeller no known format matches;
//  - log10: decades + subdivisions (logTicks), labelled like the static axis;
//  - linear / reverse / sqrt: nice 1-2-5 steps in data space (niceTicks).
// A numeric labeller the re-ticker can't reproduce keeps the static breaks,
// or unlabelled re-ticks when none is in view.
export function axisTicks(ax: AxisScale, lo: number, hi: number, n: number): Tick[] {
  if (!(hi > lo)) return [];
  const statics = function (): Tick[] { return staticTicks(ax, lo, hi); };
  if (ax.type === "discrete" || ax.type === "binned") return statics();
  if (ax.time_unit === "day" || ax.time_unit === "second") {
    // A date labeller no known format reproduces keeps the static ticks, as
    // a numeric one does; zoomed in until fewer than two are in view (one
    // would leave a lone tick), calendar re-ticks in a format for their
    // step (a date stays a date).
    if (detectTimeFormat(ax).fmt === null && hasStaticBreaks(ax)) {
      const s = statics();
      if (s.length >= 2) return s;
    }
    return timeTicks(ax, lo, hi, n);
  }
  if (ax.transform === "log10") {
    const lt = logTicks(lo, hi, n), t = lt.ticks;
    // A labeller the re-ticker can't reproduce keeps the static ticks,
    // and between two of them unlabelled gridlines.
    const f = labelFormat(ax);
    if (f === null) return staticsOrBare(statics(), t);
    // Decades/subdivisions read like R's format(); a deep-zoom linear fallback
    // uses the linear formatter for its step.
    const step = t.length > 1 ? t[1].d - t[0].d : 1;
    const ds = t.map(function (x) { return x.d * f.mult; });
    const labs = f.sci ? fmtSci(ds) : lt.linear ? ds.map(function (d) { return fmtTick(d, step * f.mult); }) : fmtRNum(ds);
    return t.map(function (x, i) { return { n: x.n, label: decorate(labs[i], f) }; });
  }
  if (NICE_TRANSFORMS[ax.transform]) {
    // native -> data at both ends (sqrt squares; identity/reverse pass through).
    // (A sqrt axis's expanded domain can dip below 0; clamp, sqrt data is >= 0.)
    const sq = ax.transform === "sqrt";
    const a = nativeToData(ax, sq ? Math.max(lo, 0) : lo), b = nativeToData(ax, sq ? Math.max(hi, 0) : hi);
    const dlo = Math.min(a, b), dhi = Math.max(a, b);
    const f = labelFormat(ax);
    if (f === null) {
      return staticsOrBare(statics(), niceTicks(dlo, dhi, n).map(function (d) { return { n: dataToNative(ax, d), d: d }; }));
    }
    // Nice steps in the labels' own units, which is what a reader sees: under
    // x 2.5 a data step of 0.5 would write 11.25 as "11".
    const m = f.mult;
    const llo = Math.min(dlo * m, dhi * m), lhi = Math.max(dlo * m, dhi * m);
    let vals = niceTicks(llo, lhi, n);
    let step = vals.length > 1 ? vals[1] - vals[0] : lhi - llo;
    // Integer-coded breaks under a word ("Q1", "Week 3") stay on whole
    // numbers: "Q2.5" is no label the plot could have shown.
    if (f.intOnly && !(step >= 1)) {
      vals = [];
      for (let v = Math.ceil(llo - 1e-9); v <= lhi + 1e-9; v++) vals.push(v);
      step = 1;
    }
    // A currency labeller writes cents once a value has any, as
    // scales::label_currency() does: "CHF 3.20", not "CHF 3.2". Not under a
    // scale ("$2.2M", "EUR 30.2k"): its decimals are millions, not cents.
    const ff = f.currency && m === 1 && f.minDec === 0 && step < 1 && step >= 0.01 ? Object.assign({}, f, { minDec: 2 }) : f;
    const labs = f.sci ? fmtSci(vals) : vals.map(function (v) { return fmtTick(v, step); });
    return vals.map(function (v, i) { return { n: dataToNative(ax, v / m), label: decorate(labs[i], ff) }; });
  }
  return statics();
}

// The static ticks of an axis whose labeller the re-ticker can't reproduce;
// when fewer than two are in view (a zoom between two of them, or onto
// one), the re-ticked positions as unlabelled ticks and gridlines, so the
// panel keeps its grid, with the one static tick in view, labelled, in place
// of the re-ticks nearest it. No label on a re-tick: a number the plot's
// labeller never wrote (85 on an axis labelled x + 1900) would misread the
// data.
function staticsOrBare(statics: Tick[], ticks: { n: number }[]): Tick[] {
  if (statics.length >= 2) return statics;
  const bare = ticks.map(function (t) { return { n: t.n, label: "" }; });
  if (!statics.length) return bare;
  const s = statics[0];
  // (re-ticks closer than half their step to it would crowd its label)
  const half = bare.length > 1 ? Math.abs(bare[1].n - bare[0].n) / 2 : 0;
  const out = bare.filter(function (t) { return Math.abs(t.n - s.n) > half * (1 - 1e-9); });
  out.push(s);
  out.sort(function (a, b) { return a.n - b.n; });
  return out;
}

// R's `format(x, scientific = TRUE)` for a vector of tick values, as
// scales::label_scientific() writes them: one common number of mantissa
// decimals (the fewest that write every value exactly, at most 14) and a
// signed exponent of at least two digits ("2.5e+04", "3.0e+04", "0.0e+00").
export function fmtSci(vals: number[]): string[] {
  let k = 0;
  const exact = function (v: number, d: number): boolean {
    const back = Number(v.toExponential(d));
    return Math.abs(back - v) <= 1e-9 * Math.max(Math.abs(v), 1e-300);
  };
  while (k < 14 && vals.some(function (v) { return isFinite(v) && !exact(v, k); })) k++;
  return vals.map(function (v) {
    if (!isFinite(v)) return String(v);
    return v.toExponential(k).replace(/e([-+])(\d)$/, "e$10$2");
  });
}

// --- custom labellers ---
// How a continuous axis's static labels write their break values: a number
// times `mult` (100 for a percent labeller), with thousands commas and at
// least `minDec` decimals, between a prefix and a suffix shared by every
// label ("$2", "200%", "2,000", "2 t", "$2.50"); a negative one carries
// `minus` ("-" or the unicode minus) before the prefix ("-$4", `signOutside`)
// or after it. `intOnly`: integer breaks under a prefix of words ("Q1",
// "Week 3"), which count things, re-ticked on whole numbers only; a symbol
// ("$3") or a suffix ("3 kg") is a quantity and re-ticks freely. The default
// labels are the plain case.
// `currency`: a currency symbol ("$", "\u20ac", "US$") or a three-letter
// code ("CHF ", " EUR") in the prefix or suffix: a quantity, not a
// count, re-ticked with cents.
// `sci`: every label in scientific notation ("2.5e+04", label_scientific()),
// so re-ticks are written in it too rather than as "30000".
export interface LabelFormat {
  prefix: string; suffix: string; comma: boolean; mult: number;
  minDec: number; minus: string; signOutside: boolean; intOnly: boolean; currency: boolean;
  sci: boolean;
}
const PLAIN_FORMAT: LabelFormat = { prefix: "", suffix: "", comma: false, mult: 1, minDec: 0, minus: "-", signOutside: false, intOnly: false, currency: false, sci: false };
// A byte size ("50 B", "2 kB", "1.5 MiB"): scales::label_bytes() picks a
// unit per value and rounds to whole units, so a re-tick written under a
// fixed " B" suffix ("101.2 B") is no label it would write. It always puts
// a space before the unit; "1.5B" (billions, cut_short_scale()) is no byte.
// The multiplier mantissas a whole-number labeller may scale by besides a
// whole number or a power of ten: x 1.5, x 2.5 (x 0.25) and x 5 (x 0.5).
const HALF_STEPS = [1.5, 2.5, 5];
const BYTE_SUFFIX = /^[\s\u00a0](?:[kKMGTPEZY]i?)?B$/;
const CURRENCY_SYMBOL = /\p{Sc}/u;
// ISO 4217 codes in use: only these read as a currency, so a count under a
// three-letter word ("LAP 3", "SKU 12") or a unit (" MPH", " PSI") does not.
const ISO_4217: Record<string, boolean> = (function () {
  const out: Record<string, boolean> = {};
  `
  AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB
  BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP
  DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF
  IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK
  LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN
  NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF
  SAR SBD SCR SDG SEK SGD SHP SLE SLL SOS SRD SSP STN SVC SYP SZL THB TJS TMT
  TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XCG XOF
  XPF YER ZAR ZMW ZWG ZWL
  `.trim().split(/\s+/).forEach(function (c) { out[c] = true; });
  return out;
})();
const CURRENCY_PREFIX = /^(?:([A-Z]{3})|Fr\.|Rs\.?)[\s\u00a0]?$/;
const CURRENCY_SUFFIX = /^[\s\u00a0]?(?:([A-Z]{3})|kr\.?|Fr\.)$/;
// Codes that are also English words ("TOP 3", "ALL 2"): read as words.
const WORD_CODES: Record<string, boolean> = { ALL: true, BOB: true, CUP: true, MOP: true, PEN: true, SOS: true, TOP: true, TRY: true };
function currencyAffix(re: RegExp, s: string): boolean {
  const m = re.exec(s);
  return m !== null && (m[1] === undefined || (ISO_4217[m[1]] === true && !WORD_CODES[m[1]]));
}
function isCurrency(prefix: string, suffix: string): boolean {
  return CURRENCY_SYMBOL.test(prefix) || CURRENCY_SYMBOL.test(suffix) ||
    currencyAffix(CURRENCY_PREFIX, prefix) || currencyAffix(CURRENCY_SUFFIX, suffix);
}
const formatCache: WeakMap<AxisScale, LabelFormat | null> = new WeakMap();

// The format that reproduces every static label of `ax` from its break, or
// null when none does (a labeller such as `function(x) letters[x]`, labels
// rounded past their breaks, or separators this can't read for sure, such as
// "1.000" for a thousand): the re-ticker then keeps the static breaks and
// labels, re-positioned, rather than write numbers the plot never showed.
// An axis without static labels is plain.
export function labelFormat(ax: AxisScale): LabelFormat | null {
  const hit = formatCache.get(ax);
  if (hit !== undefined) return hit;
  const f = findLabelFormat(ax);
  formatCache.set(ax, f);
  return f;
}

// One label read as [outer sign][prefix][inner sign]number[suffix]; null
// when it is not one decorated number (prefix and suffix hold no digit).
const LABEL_RE = /^([-\u2212]?)([^\d\-\u2212]*?)([-\u2212]?)((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][-+]?\d+)?)([^\d]*)$/;

function findLabelFormat(ax: AxisScale): LabelFormat | null {
  if (!hasStaticBreaks(ax)) return PLAIN_FORMAT;
  const b = asColumn(ax.breaks).map(Number), labs = asColumn(ax.labels).map(String);
  const d: number[] = [], l: string[] = [];
  for (let i = 0; i < b.length; i++) {
    if (!isFinite(b[i])) continue;
    const v = nativeToData(ax, b[i]);
    if (isFinite(v)) { d.push(v); l.push(labs[i].trim()); }
  }
  if (!d.length) return PLAIN_FORMAT;
  let prefix: string | null = null, suffix = "", comma = false, minus = "", outside: boolean | null = null;
  let minDec = Infinity, wholeLabels = true, sciLabels = true;
  const vals: number[] = [];
  for (let i = 0; i < l.length; i++) {
    const m = LABEL_RE.exec(l[i]);
    if (!m || (m[1] && m[3])) return null;
    if (prefix === null) { prefix = m[2]; suffix = m[5]; }
    else if (m[2] !== prefix || m[5] !== suffix) return null;
    const sg = m[1] || m[3];
    if (sg) {
      if (minus && sg !== minus) return null;
      minus = sg;
      const out = !!m[1];
      if (outside !== null && outside !== out) return null;
      outside = out;
    }
    const num = m[4];
    if (/[.eE]/.test(num)) wholeLabels = false;
    if (!/[eE]/.test(num)) sciLabels = false;
    if (num.indexOf(",") >= 0) comma = true;
    const mant = num.replace(/[eE].*$/, "");
    const dot = mant.indexOf(".");
    if (!/[eE]/.test(num)) minDec = Math.min(minDec, dot < 0 ? 0 : mant.length - dot - 1);
    const v = Number(num.replace(/,/g, "")) * (sg ? -1 : 1);
    if (!isFinite(v)) return null;
    vals.push(v);
  }
  if (!isFinite(minDec)) minDec = 0;
  if (BYTE_SUFFIX.test(suffix)) return null;
  // The multiplier, from the break farthest from zero, rounded to 6
  // significant digits (100, 1000, 0.001, ...); all-zero breaks need none.
  let at = 0;
  for (let i = 1; i < d.length; i++) if (Math.abs(d[i]) > Math.abs(d[at])) at = i;
  let mult = 1;
  if (Math.abs(d[at]) > 0) {
    mult = vals[at] / d[at];
    if (!isFinite(mult) || mult === 0) return null;
    mult = Number(mult.toPrecision(6));
  }
  // Every label must be its break times `mult`, up to the label's own rounding.
  for (let i = 0; i < d.length; i++) {
    const m = /\.(\d+)/.exec(l[i].replace(/[eE][-+]?\d+/, ""));
    const half = 0.5 * Math.pow(10, -(m ? m[1].length : 0));
    const e = /[eE]([-+]?\d+)/.exec(l[i]);
    const tol = (e ? half * Math.pow(10, Number(e[1])) : half) + 1e-9 * Math.max(1, Math.abs(vals[i]));
    if (Math.abs(vals[i] - d[i] * mult) > tol) return null;
  }
  // Whole-number labels pin a multiplier only to their rounding: round(x *
  // 2.20462) on breaks 10, 20, 30 writes 22, 44, 66, which reads as exactly
  // 2.2, and every decimal re-tick would be 0.2% off. Such labels prove a
  // whole-number multiplier (a percent, x 60), a power of ten ("2k" for
  // 2000), or a half step of one (x 2.5, x 0.5, x 1.5, x 0.25) that every
  // break times it writes exactly, on at least three non-zero breaks with a
  // label of 50 or more: only then does a label's rounding pin the
  // multiplier to 1%, so round(x * 2.54) on 2, 4, 6 ("5", "10", "15") or
  // round(x * 0.3048) on 0, 4, 8 is not read as x 2.5 or x 0.25.
  if (mult !== 1 && wholeLabels) {
    const p10 = Math.log10(Math.abs(mult));
    if (Math.abs(mult - Math.round(mult)) > 1e-9 && Math.abs(p10 - Math.round(p10)) > 1e-9) {
      const mant = Math.abs(mult) / Math.pow(10, Math.floor(p10 + 1e-9));
      if (!HALF_STEPS.some(function (h) { return Math.abs(mant - h) < 1e-9; })) return null;
      let nonzero = 0, top = 0;
      for (let i = 0; i < d.length; i++) {
        if (Math.abs(vals[i] - d[i] * mult) > 1e-9 * Math.max(1, Math.abs(vals[i]))) return null;
        if (d[i] !== 0) nonzero++;
        top = Math.max(top, Math.abs(vals[i]));
      }
      if (nonzero < 3 || top < 50) return null;
    }
  }
  const pre = prefix || "";
  // Plain numbers, as the default labels write them ("2", "2.5", "1e+05"):
  // the re-ticker's own formatting, as before.
  // Scientific only when fmtSci() writes every label back ("1e5" or
  // "1E+05" is not R's form): else they are plain numbers, as before.
  let sci = false;
  if (sciLabels && !comma) {
    const back = fmtSci(d.map(function (x) { return x * mult; }));
    sci = true;
    for (let i = 0; i < d.length && sci; i++) {
      const sg = back[i].charAt(0) === "-";
      const body = sg ? back[i].slice(1) : back[i];
      sci = l[i] === (sg ? (minus || "-") : "") + pre + body + suffix || l[i] === pre + (sg ? (minus || "-") : "") + body + suffix;
    }
  }
  if (mult === 1 && !pre && !suffix && !comma && !sci && minus !== "\u2212") return PLAIN_FORMAT;
  let integer = true;
  for (let i = 0; i < d.length && integer; i++) integer = Math.abs(d[i] - Math.round(d[i])) < 1e-9;
  const currency = isCurrency(pre, suffix);
  const f: LabelFormat = {
    prefix: pre, suffix: suffix, comma: comma, mult: mult, minDec: minDec,
    minus: minus || "-", signOutside: outside === true, intOnly: integer && /[A-Za-z]/.test(pre) && !currency,
    currency: currency, sci: sci
  };
  // A decorated format holds only if it writes every static label back
  // exactly: "1.000" read as one (mult 0.001) or "0,250" as 250 (mult 1000)
  // fails here, as the plot's decimal mark may be a comma.
  // (each static value at the fewest decimals that write them all exactly:
  // a 2.5 step needs one, which a 1/2/5 step formatter would not give it)
  let k = 0;
  while (k < 15 && d.some(function (x) { const v = x * mult * Math.pow(10, k); return Math.abs(v - Math.round(v)) > 1e-6 * Math.max(1, Math.abs(v)); })) k++;
  const step = Math.pow(10, -k);
  const logAx = ax.transform === "log10";
  const nums = sci ? fmtSci(d.map(function (x) { return x * mult; })) : logAx ? fmtRNum(d.map(function (x) { return x * mult; })) : null;
  for (let i = 0; i < d.length; i++) {
    const s = nums ? nums[i] : fmtTick(d[i] * mult, step);
    if (decorate(s, f) !== l[i]) return null;
  }
  return f;
}

// A formatted number with thousands commas in its integer part.
function groupThousands(s: string): string {
  const neg = s.charAt(0) === "-";
  const body = neg ? s.slice(1) : s;
  const dot = body.indexOf(".");
  const int = dot < 0 ? body : body.slice(0, dot);
  return (neg ? "-" : "") + int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (dot < 0 ? "" : body.slice(dot));
}

// A formatted number (already scaled by `f.mult`) dressed as the static labels.
function decorate(s: string, f: LabelFormat): string {
  if (f === PLAIN_FORMAT) return s;
  const neg = s.charAt(0) === "-";
  let body = neg ? s.slice(1) : s;
  if (f.minDec > 0 && !/[eE]/.test(body)) {
    const dot = body.indexOf(".");
    const have = dot < 0 ? 0 : body.length - dot - 1;
    if (have < f.minDec) body = (dot < 0 ? body + "." : body) + new Array(f.minDec - have + 1).join("0");
  }
  if (f.comma) body = groupThousands(body);
  const sign = neg ? f.minus : "";
  return f.signOutside ? sign + f.prefix + body + f.suffix : f.prefix + sign + body + f.suffix;
}

// The linear ticks for the visible native range [lo, hi] with labels of at
// most `dec` decimals: the finest 1/2/5 x 10^-dec step that leaves at
// least two ticks in view (and not more than 2n), so the labels stay exact and
// distinct, only coarser. Null when the axis is not a plain linear one, or no
// such step leaves two ticks.
export function axisTicksAtDecimals(ax: AxisScale, lo: number, hi: number, n: number, dec: number): Tick[] | null {
  if (!(hi > lo) || dec < 0 || ax.type === "discrete" || ax.type === "binned") return null;
  if (ax.time_unit === "day" || ax.time_unit === "second" || !NICE_TRANSFORMS[ax.transform]) return null;
  // Plain labels only: a labeller's decimals count in its own units, and one
  // the re-ticker can't reproduce keeps its static ticks.
  const f = labelFormat(ax);
  if (f !== PLAIN_FORMAT) return null;
  const sq = ax.transform === "sqrt";
  const a = nativeToData(ax, sq ? Math.max(lo, 0) : lo), b = nativeToData(ax, sq ? Math.max(hi, 0) : hi);
  const dlo = Math.min(a, b), dhi = Math.max(a, b);
  const mults = [1, 2, 5];
  for (let m = 0; m < mults.length; m++) {
    const step = mults[m] * Math.pow(10, -dec);
    const vals: number[] = [];
    for (let v = Math.ceil(dlo / step - 1e-9) * step; v <= dhi + step * 1e-9 && vals.length <= 2 * n + 1; v += step) {
      vals.push(Math.round(v / step) * step);
    }
    if (vals.length < 2) return null; // a coarser step leaves fewer still
    if (vals.length <= Math.max(2, 2 * n) || m === mults.length - 1) {
      return vals.map(function (d) { return { n: dataToNative(ax, d), label: fmtTick(d, step) }; });
    }
  }
  return null;
}

// The most decimals any of `labels` shows (0 for whole numbers or none).
export function labelDecimals(labels: string[]): number {
  let dec = 0;
  for (let i = 0; i < labels.length; i++) {
    const m = /\.(\d+)\D*$/.exec(labels[i]); // (past a suffix such as "%" or " t")
    if (m && m[1].length > dec) dec = m[1].length;
  }
  return dec;
}

// --- secondary axes ---
// Parse a secondary axis's static labels as numbers, keeping any decoration
// shared by every label (a unit prefix/suffix such as "$" or " km", thousands
// commas). Null when any label is not a plain decorated number.
export function parseSecLabels(labels: string[]): { vals: number[]; prefix: string; suffix: string; comma: boolean } | null {
  if (labels.length < 2) return null;
  const NUM = /[-+\u2212]?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?(?:[eE][-+]?\d+)?/;
  let prefix: string | null = null, suffix: string | null = null, comma = false;
  const vals: number[] = [];
  for (let i = 0; i < labels.length; i++) {
    const t = labels[i].trim();
    // The first run that looks like a number (with at least one digit).
    const re = new RegExp(NUM.source, "g");
    let m: RegExpExecArray | null = null, hit: RegExpExecArray | null = null;
    while ((m = re.exec(t)) !== null) {
      if (/\d/.test(m[0])) { hit = m; break; }
      re.lastIndex = m.index + 1;
    }
    if (!hit) return null;
    const pre = t.slice(0, hit.index), suf = t.slice(hit.index + hit[0].length);
    if (/\d/.test(pre) || /\d/.test(suf)) return null;
    if (prefix === null) { prefix = pre; suffix = suf; }
    else if (pre !== prefix || suf !== suffix) return null;
    if (hit[0].indexOf(",") >= 0) comma = true;
    const v = Number(hit[0].replace(/,/g, "").replace("\u2212", "-"));
    if (!isFinite(v)) return null;
    vals.push(v);
  }
  return { vals: vals, prefix: prefix || "", suffix: suffix || "", comma: comma };
}

// Build the primary-native -> secondary-value map from matched pairs. Needs two
// distinct positions and strictly monotone values; null otherwise.
export function secAxisMap(native: number[], labels: string[]): SecAxisMap | null {
  const parsed = parseSecLabels(labels);
  if (!parsed || native.length !== parsed.vals.length) return null;
  const idx = native.map(function (_, i) { return i; }).filter(function (i) { return isFinite(native[i]); });
  idx.sort(function (a, b) { return native[a] - native[b]; });
  const n = idx.map(function (i) { return native[i]; });
  const v = idx.map(function (i) { return parsed.vals[i]; });
  if (n.length < 2) return null;
  const up = v[1] > v[0];
  for (let i = 1; i < n.length; i++) {
    if (!(n[i] > n[i - 1])) return null;
    if (up ? !(v[i] > v[i - 1]) : !(v[i] < v[i - 1])) return null;
  }
  // Linear when every pair sits on the line through the end pairs.
  const k = (v[n.length - 1] - v[0]) / (n[n.length - 1] - n[0]);
  const span = Math.abs(v[n.length - 1] - v[0]) || 1;
  let linear = true;
  for (let i = 1; i < n.length - 1 && linear; i++) linear = Math.abs(v[0] + k * (n[i] - n[0]) - v[i]) <= 1e-6 * span;
  return { n: n, v: v, linear: linear, prefix: parsed.prefix, suffix: parsed.suffix, comma: parsed.comma };
}

// Piecewise-linear interpolation through (xs, ys) (xs ascending or descending),
// extrapolating along the end segments.
function interp(xs: number[], ys: number[], x: number): number {
  const m = xs.length;
  const asc = xs[m - 1] > xs[0];
  let j = 1;
  while (j < m - 1 && (asc ? x > xs[j] : x < xs[j])) j++;
  const x0 = xs[j - 1], x1 = xs[j];
  return ys[j - 1] + (ys[j] - ys[j - 1]) * (x - x0) / (x1 - x0);
}

export function secForward(m: SecAxisMap, native: number): number {
  if (m.linear) {
    const L = m.n.length - 1;
    return m.v[0] + (m.v[L] - m.v[0]) * (native - m.n[0]) / (m.n[L] - m.n[0]);
  }
  return interp(m.n, m.v, native);
}

export function secInverse(m: SecAxisMap, value: number): number {
  if (m.linear) {
    const L = m.n.length - 1;
    return m.n[0] + (m.n[L] - m.n[0]) * (value - m.v[0]) / (m.v[L] - m.v[0]);
  }
  return interp(m.v, m.n, value);
}

// Ticks for a secondary axis over the visible primary-native range [lo, hi]:
// nice steps in secondary units, placed back on the primary native scale and
// labelled with the static labels' decoration.
export function secTicks(m: SecAxisMap, lo: number, hi: number, count: number): Tick[] {
  const a = secForward(m, lo), b = secForward(m, hi);
  const vals = niceTicks(Math.min(a, b), Math.max(a, b), count);
  if (!vals.length) return [];
  const step = vals.length > 1 ? Math.abs(vals[1] - vals[0]) : Math.abs(vals[0]) || 1;
  const out: Tick[] = [];
  for (let i = 0; i < vals.length; i++) {
    let s = fmtTick(vals[i], step);
    if (m.comma) s = groupThousands(s);
    out.push({ n: secInverse(m, vals[i]), label: m.prefix + s + m.suffix });
  }
  return out;
}
