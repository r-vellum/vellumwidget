// Axis tick generation and labeller reproduction for re-ticked axes
// (srcts/ticks.ts).
"use strict";
const { ok, document, T, mount, finish } = require("./harness");

// The re-ticker writes its labels as the plot's labeller did, or keeps
// the static ticks when it can't.
{
  const axb = (breaks, labels) => ({ type: "continuous", transform: "identity", data_lo: Math.min.apply(null, breaks) - 1,
    data_hi: Math.max.apply(null, breaks) + 1, native_lo: Math.min.apply(null, breaks) - 1, native_hi: Math.max.apply(null, breaks) + 1,
    breaks: breaks, labels: labels });
  const ax = (labels) => axb([2, 3, 4, 5], labels);
  const lab = (a, lo, hi) => T.axisTicks(a, lo, hi, 5).map((t) => t.label);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const plain = T.labelFormat(ax(["2", "3", "4", "5"]));
  ok(plain && plain.mult === 1 && !plain.prefix && !plain.suffix && !plain.comma, "default labels are plain");
  const pct = T.labelFormat(axb([0.2, 0.3, 0.4], ["20%", "30%", "40%"]));
  ok(pct && pct.mult === 100 && pct.suffix === "%" && !pct.intOnly, "a percent labeller is found (" + JSON.stringify(pct) + ")");
  ok(T.labelFormat(ax(["a", "b", "c", "d"])) === null, "a labeller with no numbers can't be reproduced");
  ok(T.labelFormat(ax(["2", "3", "5", "4"])) === null, "labels that are not their breaks can't be reproduced");
  const dol = axb([0.2, 0.3, 0.4, 0.5], ["$0.2", "$0.3", "$0.4", "$0.5"]);
  ok(lab(dol, 0.2, 0.3).every((l) => /^\$0\.\d+$/.test(l)) && lab(dol, 0.2, 0.3).length > 2,
    "re-ticked labels keep a prefix (" + lab(dol, 0.2, 0.3) + ")");
  const t = axb([0.2, 0.3, 0.4, 0.5], ["0.2 t", "0.3 t", "0.4 t", "0.5 t"]);
  ok(same(lab(t, 0.2, 0.3), ["0.2 t", "0.22 t", "0.24 t", "0.26 t", "0.28 t", "0.3 t"]),
    "re-ticked labels keep a suffix (" + lab(t, 0.2, 0.3) + ")");
  ok(same(lab(ax(["2,000", "3,000", "4,000", "5,000"]), 2, 3).slice(0, 2), ["2,000", "2,200"]),
    "a scaled labeller with thousands commas is carried");
  ok(same(lab(ax(["a", "b", "c", "d"]), 1.5, 4.5), ["a", "b", "c"]),
    "an unreproducible labeller keeps the static ticks in view");
  // European separators can't be read for sure -> static ticks
  ok(T.labelFormat(axb([0, 1000, 2000, 3000], ["0", "1.000", "2.000", "3.000"])) === null,
    "'1.000' for a thousand (big.mark '.') is not read as one");
  ok(T.labelFormat(axb([0, 0.25, 0.5, 0.75, 1], ["0,000", "0,250", "0,500", "0,750", "1,000"])) === null,
    "'0,250' (decimal mark ',') is not read as 250");
  // integer-coded breaks under a word stay on whole numbers
  const q = axb([1, 2, 3, 4], ["Q1", "Q2", "Q3", "Q4"]);
  ok(same(lab(q, 1.5, 3.5), ["Q2", "Q3"]) && same(lab(q, 1.8, 2.2), ["Q2"]),
    "'Q1'..'Q4' re-tick on whole numbers (" + lab(q, 1.5, 3.5) + " / " + lab(q, 1.8, 2.2) + ")");
  ok(same(lab(axb([1, 2, 3], ["Week 1", "Week 2", "Week 3"]), 2.5, 3.7), ["Week 3"]), "'Week 3', never 'Week 3.6'");
  // a dollar labeller across zero ("-$4") and a fixed number of decimals
  const sd = axb([-4, 0, 4], ["-$4", "$0", "$4"]);
  ok(T.labelFormat(sd) && same(lab(sd, -3, 3).filter((l) => l.charAt(0) === "-").slice(0, 1), ["-$3"]),
    "label_dollar's sign before the prefix (" + lab(sd, -3, 3) + ")");
  const cents = axb([0.5, 1, 1.5], ["$0.50", "$1.00", "$1.50"]);
  ok(same(lab(cents, 0.5, 1), ["$0.50", "$0.60", "$0.70", "$0.80", "$0.90", "$1.00"]), "cents keep two decimals (" + lab(cents, 0.5, 1) + ")");
  // the unicode minus is kept
  const um = axb([-0.2, 0, 0.2], ["\u22120.2", "0.0", "0.2"]);
  ok(lab(um, -0.2, 0).some((l) => l.charAt(0) === "\u2212") && !lab(um, -0.2, 0).some((l) => l.charAt(0) === "-"),
    "a unicode minus stays (" + lab(um, -0.2, 0) + ")");
}

// Re-ticked labels: unreproducible labellers, currencies, units, scaled
// multipliers and date formats.
{
  const axb = (breaks, labels, extra) => Object.assign({ type: "continuous", transform: "identity", data_lo: Math.min.apply(null, breaks) - 10,
    data_hi: Math.max.apply(null, breaks) + 10, native_lo: Math.min.apply(null, breaks) - 10, native_hi: Math.max.apply(null, breaks) + 10,
    breaks: breaks, labels: labels }, extra || {});
  const lab = (a, lo, hi) => T.axisTicks(a, lo, hi, 5).map((t) => t.label);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const B = [50, 75, 100, 125, 150];
  // Zoomed between two static breaks of a labeller the re-ticker
  // can't reproduce: unlabelled gridlines, never an empty panel
  for (const [nm, labels] of [["x + 1900", ["1950", "1975", "2000", "2025", "2050"]],
    ["label_bytes", ["50 B", "75 B", "100 kB", "125 kB", "150 MB"]],
    ["cut_short_scale", ["50", "75", "100", "125K", "150K"]],
    ["style_positive", ["-50", "0", "+50", "+75", "+100"]]]) {
    const a = axb(B, labels);
    const deep = T.axisTicks(a, 101, 102, 5);
    ok(T.labelFormat(a) === null && deep.length >= 2 && deep.every((t) => t.label === ""),
      "" + nm + " between two breaks keeps unlabelled gridlines (" + deep.length + " ticks)");
    ok(same(lab(a, 60, 110), [labels[1], labels[2]]), "" + nm + " still shows its static breaks in view");
  }
  const lg = axb([0, 1, 2], ["one", "ten", "hundred"], { transform: "log10" });
  const lgDeep = T.axisTicks(lg, 0.2, 0.25, 5);
  ok(lgDeep.length >= 2 && lgDeep.every((t) => t.label === ""), "a log axis between two breaks keeps unlabelled gridlines");
  // A word-prefixed currency is a quantity, with cents
  for (const pre of ["CHF ", "USD ", "EUR ", "US$", "\u20ac"]) {
    const a = axb(B, B.map((b) => pre + b));
    const f = T.labelFormat(a);
    ok(f && !f.intOnly && f.currency, "'" + pre + "' is a currency, not a count");
    ok(same(lab(a, 101, 102).slice(0, 2), [pre + "101.00", pre + "101.20"]), "'" + pre + "' re-ticks with cents (" + lab(a, 101, 102) + ")");
    ok(same(lab(a, 60, 70).slice(0, 2), [pre + "60", pre + "62"]), "'" + pre + "' keeps whole units on a whole step");
  }
  ok(same(lab(axb(B, B.map((b) => "$" + b)), 101, 101.5).slice(0, 2), ["$101.00", "$101.10"]), "label_dollar writes cents");
  ok(T.labelFormat(axb([1, 2, 3, 4], ["Q1", "Q2", "Q3", "Q4"])).intOnly, "'Q1' still counts");
  ok(T.labelFormat(axb([1, 2, 3], ["Lap 1", "Lap 2", "Lap 3"])).intOnly, "'Lap 1' still counts");
  // Whole-number labels can't pin a fractional multiplier
  ok(T.labelFormat(axb([0, 10, 20, 30], ["0", "22", "44", "66"])) === null, "round(x * 2.20462) is not read as x 2.2");
  const kg = axb([0, 10, 20, 30], ["0", "22", "44", "66"]);
  ok(same(lab(kg, 5, 25), ["22", "44"]), "it keeps its static ticks (" + lab(kg, 5, 25) + ")");
  const pc = T.labelFormat(axb([0.25, 0.5, 0.75], ["25%", "50%", "75%"]));
  ok(pc && pc.mult === 100, "a percent (whole multiplier) is still read");
  const k = T.labelFormat(axb([1000, 2000, 3000], ["1k", "2k", "3k"]));
  ok(k && Math.abs(k.mult - 0.001) < 1e-12, "a power-of-ten scale ('2k') is still read");
  const half = T.labelFormat(axb([0.5, 1, 1.5], ["1.1", "2.2", "3.3"]));
  ok(half && Math.abs(half.mult - 2.2) < 1e-12, "labels with decimals still pin x 2.2");
  // A half-step multiplier every break writes exactly is read from
  // whole-number labels large enough to pin it, so the axis re-ticks
  // instead of keeping its breaks
  const x25 = axb([20, 40, 60, 80], ["50", "100", "150", "200"]);
  ok(T.labelFormat(x25) && T.labelFormat(x25).mult === 2.5, "x 2.5 on whole-number labels is read");
  const z25 = lab(x25, 41, 59);
  ok(same(z25, ["110", "120", "130", "140"]), "and re-ticks between its breaks, on steps of its labels (" + z25 + ")");
  ok(T.axisTicks(x25, 41, 59, 5).every((t) => Math.abs(t.n * 2.5 - Number(t.label)) < 1e-9), "each at the break its label names");
  const x05 = T.labelFormat(axb([200, 400, 600], ["100", "200", "300"]));
  ok(x05 && x05.mult === 0.5, "x 0.5 on whole-number labels is read");
  ok(T.labelFormat(axb([1, 3, 5], ["2", "8", "12"])) === null, "a half step the breaks only round to is not");
  ok(T.labelFormat(axb([2, 4, 6], ["5", "10", "15"])) === null, "round(x * 2.54) on 2, 4, 6 is not read as x 2.5");
  ok(T.labelFormat(axb([0, 4, 8], ["0", "1", "2"])) === null, "round(x * 0.3048) on 0, 4, 8 is not read as x 0.25");
  ok(T.labelFormat(axb([20, 40, 60, 80], ["55", "110", "165", "220"])) === null, "x 2.75 (no half step) is not read");
  // label_bytes(): a unit per value, whole units -- never a fixed " B" suffix
  const by = axb(B, ["50 B", "75 B", "100 B", "125 B", "150 B"]);
  ok(T.labelFormat(by) === null, "'50 B' is not read as a ' B' suffix");
  ok(lab(by, 101, 102).every((l) => l === ""), "between two byte breaks, unlabelled gridlines (" + lab(by, 101, 102) + ")");
  ok(T.labelFormat(axb(B, B.map((b) => b + " kB"))) === null && T.labelFormat(axb(B, B.map((b) => b + " MiB"))) === null,
    "nor ' kB' or ' MiB'");
  ok(T.labelFormat(axb(B, B.map((b) => b + " t"))).suffix === " t", "an other unit still is");
  // billions ("1.5B", cut_short_scale()) have no space: no bytes
  const bn = axb([1e9, 1.5e9, 2e9, 2.5e9, 3e9], ["1.0B", "1.5B", "2.0B", "2.5B", "3.0B"]);
  ok(same(lab(bn, 1.6e9, 1.9e9).slice(0, 2), ["1.6B", "1.65B"]), "'1.5B' billions still re-tick (" + lab(bn, 1.6e9, 1.9e9) + ")");
  const dbn = axb([1e9, 2e9, 3e9], ["$1B", "$2B", "$3B"]);
  ok(lab(dbn, 1.6e9, 1.9e9).length >= 2 && lab(dbn, 1.6e9, 1.9e9).every((l) => /^\$1\.\d+B$/.test(l)), "'$1B' still re-ticks (" + lab(dbn, 1.6e9, 1.9e9) + ")");
  // label_scientific(): re-ticks stay in scientific notation
  const sc = axb([0, 25000, 50000], ["0.0e+00", "2.5e+04", "5.0e+04"]);
  const scf = T.labelFormat(sc);
  ok(scf && scf.sci, "'2.5e+04' labels are read as scientific");
  const scl = lab(sc, 25000, 35000);
  ok(scl.length >= 2 && scl.every((l) => /^\d\.\de\+04$/.test(l)) && scl.indexOf("3.0e+04") >= 0,
    "and re-tick in scientific notation (" + scl + ")");
  // exponents R would not write ("1e5", "1E+05") stay plain numbers
  for (const labs of [["1e5", "2e5", "3e5"], ["1E+05", "2E+05", "3E+05"]]) {
    const a = axb([1e5, 2e5, 3e5], labs);
    const f = T.labelFormat(a);
    ok(f && !f.sci && f.mult === 1 && !f.suffix, "'" + labs[0] + "' labels read as plain numbers");
    ok(same(lab(a, 150000, 170000).slice(0, 2), ["150000", "155000"]), "and re-tick as before (" + lab(a, 150000, 170000) + ")");
  }
  ok(T.fmtSci([0, 1e5, 2e5]).join(",") === "0e+00,1e+05,2e+05" && T.fmtSci([2.5e-5, 3e-5]).join(",") === "2.5e-05,3.0e-05",
    "fmtSci writes R's common mantissa decimals and two-digit exponents");
  // One static break of an unreproducible labeller in view: it stays,
  // labelled, among unlabelled re-ticks, not alone
  const yr = axb(B, ["1950", "1975", "2000", "2025", "2050"]);
  const one = T.axisTicks(yr, 70, 90, 5);
  ok(one.length >= 3 && one.filter((t) => t.label !== "").length === 1 && one.some((t) => t.label === "1975" && t.n === 75),
    "one static break in view keeps its label among unlabelled gridlines (" + JSON.stringify(one) + ")");
  // A date labeller no format matches keeps its static ticks
  const dAx = { type: "date", transform: "identity", time_unit: "day", data_lo: 18250, data_hi: 18340, native_lo: 18250, native_hi: 18340,
    breaks: [18262, 18293, 18322], labels: ["Jan '20", "Feb '20", "Mar '20"] };
  ok(T.detectTimeFormat(dAx).fmt === null, "the labeller matches no known format");
  ok(same(lab(dAx, 18255, 18335), ["Jan '20", "Feb '20", "Mar '20"]), "its static ticks stay (" + lab(dAx, 18255, 18335) + ")");
  ok(same(lab(dAx, 18255, 18300), ["Jan '20", "Feb '20"]), "re-positioned when zoomed");
  const dOne = lab(dAx, 18280, 18300);
  ok(dOne.length >= 2 && dOne.every((l) => /^2020-0[12]-\d\d$/.test(l)),
    "one static break in view gives calendar re-ticks, not a lone tick (" + dOne + ")");
  const dDeep = lab(dAx, 18270, 18276);
  ok(dDeep.length >= 2 && dDeep.every((l) => /^2020-01-\d\d$/.test(l)), "between two breaks, calendar re-ticks (" + dDeep + ")");
  // three capital letters are a currency only as an ISO 4217 code
  for (const pre of ["LAP ", "ABC ", "DAY ", "SKU "]) {
    const a = axb([1, 2, 3, 4], [1, 2, 3, 4].map((v) => pre + v));
    ok(T.labelFormat(a).intOnly && !T.labelFormat(a).currency && same(lab(a, 2.2, 2.8), []),
      "'" + pre + "' still counts (" + lab(a, 2.2, 2.8) + ")");
  }
  for (const suf of [" MPH", " PSI", " RPM"]) {
    const a = axb([20, 30, 40], [20, 30, 40].map((v) => v + suf));
    ok(!T.labelFormat(a).currency && same(lab(a, 30, 31).slice(0, 2), ["30" + suf, "30.2" + suf]),
      "'" + suf + "' is a unit, not a currency (" + lab(a, 30, 31) + ")");
  }
  ok(T.labelFormat(axb([20, 30, 40], ["20 CHF", "30 CHF", "40 CHF"])).currency, "a code as a suffix is a currency");
  // no cents under a scale
  const mil = axb([2e6, 3e6, 4e6], ["$2M", "$3M", "$4M"]);
  ok(same(lab(mil, 2e6, 3e6).slice(0, 2), ["$2M", "$2.2M"]), "'$2M' (a scale) gets no cents (" + lab(mil, 2e6, 3e6) + ")");
  const ek = axb([30000, 40000, 50000], ["EUR 30k", "EUR 40k", "EUR 50k"]);
  ok(same(lab(ek, 30000, 31000).slice(0, 2), ["EUR 30k", "EUR 30.2k"]), "'EUR 30k' gets no cents (" + lab(ek, 30000, 31000) + ")");
  // pretty()'s "%S" labels on a sub-minute datetime axis are the
  // default format, not a custom labeller
  const t0 = Date.UTC(2020, 0, 15, 3, 17, 0) / 1000;
  const sAx = { type: "datetime", transform: "identity", time_unit: "second", data_lo: t0 - 2, data_hi: t0 + 32, native_lo: t0 - 2, native_hi: t0 + 32,
    breaks: [0, 5, 10, 15, 20, 25, 30].map((k) => t0 + k), labels: ["00", "05", "10", "15", "20", "25", "30"] };
  ok(T.detectTimeFormat(sAx).fmt === "%S", "a 30 s axis's '00', '05' labels are recognised (" + T.detectTimeFormat(sAx).fmt + ")");
  const sl = lab(sAx, t0 + 11, t0 + 19);
  ok(sl.length >= 3 && sl.every((l) => /^\d\d$/.test(l)) && sl.indexOf("12") >= 0, "it re-ticks by the second (" + sl + ")");
  // a zoom out past the static format's coarsest unit switches format
  const sOut = lab(sAx, t0 - 300, t0 + 300), hOut = lab(sAx, t0 - 3600, t0 + 3600);
  ok(T.detectTimeFormat(sAx).off === 0 && !T.detectTimeFormat(sAx).tz && sOut[0] === "03:12",
    "'%S' labels name no zone, so it stays UTC as before (" + sOut[0] + ")");
  ok(sOut.length >= 3 && new Set(sOut).size === sOut.length && hOut.length >= 3 && new Set(hOut).size === hOut.length,
    "a '%S' axis zoomed out to minutes / hours reads distinct labels (" + sOut + " / " + hOut + ")");
  const hm = { type: "datetime", transform: "identity", time_unit: "second", data_lo: t0, data_hi: t0 + 4 * 3600, native_lo: t0, native_hi: t0 + 4 * 3600,
    breaks: [1, 2, 3, 4].map((k) => Math.floor(t0 / 3600) * 3600 + k * 3600), labels: ["04:00", "05:00", "06:00", "07:00"] };
  const hm10 = lab(hm, t0 - 5 * 86400, t0 + 5 * 86400);
  ok(T.detectTimeFormat(hm).fmt === "%H:%M" && hm10.length >= 3 && new Set(hm10).size === hm10.length,
    "a '%H:%M' axis at a 10-day view reads distinct labels (" + hm10 + ")");
  for (const pre of ["TOP ", "ALL ", "TRY "]) {
    const a = axb([1, 2, 3, 4], [1, 2, 3, 4].map((v) => pre + v));
    ok(T.labelFormat(a).intOnly && !T.labelFormat(a).currency, "'" + pre + "' (a code that is a word) still counts");
  }
  const isoAx = Object.assign({}, dAx, { labels: ["2020-01-01", "2020-02-01", "2020-03-01"] });
  ok(lab(isoAx, 18270, 18300).length >= 3 && lab(isoAx, 18270, 18300).every((l) => /^2020-0[12]-\d\d$/.test(l)),
    "a known format still re-ticks (" + lab(isoAx, 18270, 18300) + ")");
}

// ============ axis-zoom tick generators: log / date / discrete / multi-panel ============
{
  const labelsOf = (ticks) => ticks.map((t) => t.label);
  const near = (a, b, tol) => Math.abs(a - b) < (tol || 1e-6);

  // --- log10: decades, thinned decades, 1-3 / 1-2-5 subdivisions, linear deep zoom.
  // Expectations are vellumplot's own static breaks/labels for the same ranges.
  const logAx = { type: "continuous", transform: "log10" };
  ok(JSON.stringify(labelsOf(T.axisTicks(logAx, 0, 5, 5))) === JSON.stringify(["1", "100", "10000"]),
    "log ticks: a 5-decade range thins to every 2nd decade (1, 100, 10000), as vellumplot draws it");
  ok(JSON.stringify(labelsOf(T.axisTicks(logAx, 0, 3, 5))) === JSON.stringify(["1", "10", "100", "1000"]),
    "log ticks: a 3-decade range ticks every decade");
  ok(JSON.stringify(labelsOf(T.axisTicks(logAx, Math.log10(0.03), Math.log10(7), 5))) ===
    JSON.stringify(["0.03", "0.10", "0.30", "1.00", "3.00"]),
    "log ticks: < 3 decades adds 1-3 subdivisions, labelled with R's common decimals");
  ok(JSON.stringify(labelsOf(T.axisTicks(logAx, Math.log10(2), Math.log10(7), 5))) === JSON.stringify(["2", "3", "5"]),
    "log ticks: inside one decade -> 2/3/5 subdivisions (matches vellumplot)");
  const lt = T.axisTicks(logAx, Math.log10(1.5), Math.log10(9), 5);
  ok(labelsOf(lt).indexOf("2") >= 0 && labelsOf(lt).indexOf("5") >= 0,
    "log ticks: zoomed in to under a decade -> 2/5 subdivisions");
  ok(lt.every((t) => near(Math.pow(10, t.n), Number(t.label))),
    "log ticks: each tick's native position is log10 of its labelled value");
  const deep = labelsOf(T.axisTicks(logAx, Math.log10(2), Math.log10(2.5), 5));
  ok(deep.indexOf("2.1") >= 0 && deep.indexOf("2.5") >= 0,
    "log ticks: a deep zoom inside one decade falls back to linear ticks (2.1, 2.2, ...)");
  ok(T.fmtRNum([0.1, 1, 10]).join(",") === "0.1,1.0,10.0" && T.fmtRNum([1, 10, 100]).join(",") === "1,10,100",
    "fmtRNum: R format() common decimals");

  // --- strftime + date-format detection from the static labels
  ok(T.strftimeUTC("%d %b %Y %H:%M", Date.UTC(2021, 2, 5, 7, 9)) === "05 Mar 2021 07:09",
    "strftimeUTC: day/month-name/year/hour/minute");
  ok(T.strftimeUTC("%j %B %y", Date.UTC(2020, 1, 1)) === "032 February 20", "strftimeUTC: %j %B %y");
  const dateAx = {
    type: "date", transform: "identity", time_unit: "day",
    breaks: [18262, 18353, 18444, 18536], labels: ["2020-01-01", "2020-04-01", "2020-07-01", "2020-10-01"]
  };
  ok(T.detectTimeFormat(dateAx).fmt === "%Y-%m-%d", "detectTimeFormat: a default date axis is ISO %Y-%m-%d");
  const monAx = {
    type: "date", transform: "identity", time_unit: "day",
    breaks: [18262, 18322, 18383, 18444, 18506], labels: ["Jan 2020", "Mar 2020", "May 2020", "Jul 2020", "Sep 2020"]
  };
  ok(T.detectTimeFormat(monAx).fmt === "%b %Y", "detectTimeFormat: recovers a date_labels format (%b %Y)");
  const zrhAx = {
    type: "datetime", transform: "identity", time_unit: "second",
    breaks: [1577833200, 1577854800, 1577876400],
    labels: ["2020-01-01 00:00:00", "2020-01-01 06:00:00", "2020-01-01 12:00:00"]
  };
  const zi = T.detectTimeFormat(zrhAx);
  ok(zi.fmt === "%Y-%m-%d %H:%M:%S" && zi.off === 3600000,
    "detectTimeFormat: a datetime axis drawn in UTC+1 recovers its format and offset");
  ok(T.detectTimeFormat({ type: "date", transform: "identity", time_unit: "day", breaks: [18262], labels: ["Q1"] }).fmt === null,
    "detectTimeFormat: custom labels -> no format (generator picks one per step)");

  // --- date ticks: calendar steps, the static format when fine enough
  ok(JSON.stringify(labelsOf(T.axisTicks(dateAx, 18262, 18627, 5))) ===
    JSON.stringify(["2020-01-01", "2020-04-01", "2020-07-01", "2020-10-01"]),
    "date ticks: a year-long view -> quarterly ticks in the static ISO format");
  const d10 = T.axisTicks(dateAx, 18262, 18272, 5);
  ok(d10.length === 6 && d10[0].label === "2020-01-01" && d10[1].label === "2020-01-03" && d10[1].n === 18264,
    "date ticks: a 10-day view -> every 2nd day, positioned in epoch days");
  ok(labelsOf(T.axisTicks(monAx, 18262, 18627, 5))[1] === "Apr 2020",
    "date ticks: month steps keep a %b %Y axis's own format");
  ok(labelsOf(T.axisTicks(monAx, 18262, 18272, 5))[0] === "2020-01-01",
    "date ticks: day steps outgrow a %b %Y format -> ISO day labels");
  ok(T.axisTicks(dateAx, 18262, 18262.5, 5).length <= 1,
    "date ticks: a Date axis never ticks below one day");
  ok(labelsOf(T.axisTicks(dateAx, 0, 365.25 * 300, 5)).every((l) => /^\d{4}$/.test(l) || /^\d{4}-\d\d-\d\d$/.test(l)),
    "date ticks: a centuries-wide view ticks on whole years");
  const utcAx = {
    type: "datetime", transform: "identity", time_unit: "second",
    breaks: [1577836800, 1585699200, 1593561600], labels: ["2020-01-01", "2020-04-01", "2020-07-01"]
  };
  ok(JSON.stringify(labelsOf(T.axisTicks(utcAx, 1577836800, 1577836800 + 21600, 5))) ===
    JSON.stringify(["00:00", "03:00", "06:00"]),
    "datetime ticks: zoomed to hours within a day -> %H:%M on every tick, midnight too");
  const across = labelsOf(T.axisTicks(utcAx, 1577836800 + 6 * 3600, 1577836800 + 42 * 3600, 5));
  ok(across.length >= 3 && across.every((l) => /^Jan 0[12] \d\d:00$/.test(l)),
    "datetime ticks: sub-day ticks across days carry their day on every tick, one format (" + across + ")");
  const zt = T.axisTicks(zrhAx, 1577833200, 1577833200 + 21600, 5);
  ok(zt.length === 3 && zt[1].n === 1577833200 + 10800 && zt[1].label === "2020-01-01 03:00:00",
    "datetime ticks: hour ticks land on the axis's own (UTC+1) wall clock");
  // A Central-European datetime axis whose static breaks straddle DST: one fixed
  // offset cannot reproduce them all, so a zone is detected and every tick gets
  // its own offset.
  const cetAx = {
    type: "datetime", transform: "identity", time_unit: "second",
    breaks: [1577833200, 1585692000, 1593554400], labels: ["2020-01-01", "2020-04-01", "2020-07-01"]
  };
  const ci = T.detectTimeFormat(cetAx);
  ok(ci.fmt === "%Y-%m-%d" && !!ci.tz && ci.off === 3600000,
    "detectTimeFormat: breaks on local midnights across DST recover a time zone (" + ci.tz + ")");
  const dst = T.axisTicks(cetAx, 1585436400, 1585458000, 5); // 2020-03-29 00:00 CET .. 07:00 CEST
  ok(JSON.stringify(labelsOf(dst)) === JSON.stringify(["00:00", "03:00", "06:00"]) &&
    dst[0].n === 1585436400 && dst[1].n === 1585443600 && dst[2].n === 1585454400,
    "datetime ticks: across the spring DST change each tick uses its own offset (03:00 CEST = 01:00 UTC)");
  const gap = labelsOf(T.axisTicks(cetAx, 1585436400, 1585450800, 5));
  ok(gap.indexOf("02:00") < 0 && gap.indexOf("03:00") >= 0 && gap.indexOf("01:00") >= 0,
    "datetime ticks: the wall time skipped by the DST change gets no tick");
  ok(T.detectTimeFormat(utcAx).tz === undefined || T.detectTimeFormat(utcAx).off === 0,
    "detectTimeFormat: a UTC axis keeps a zero offset");
  ok(JSON.stringify(labelsOf(T.axisTicks(utcAx, 1585436400, 1585458000, 5))) === JSON.stringify(["03:00", "06:00"]) ||
    JSON.stringify(labelsOf(T.axisTicks(utcAx, 1585436400, 1585458000, 5))) === JSON.stringify(["00:00", "03:00"]),
    "datetime ticks: a UTC axis is not shifted by the viewer's zone");

  // --- discrete / binned / custom transform: static breaks re-positioned, kept in view
  const discAx = { type: "discrete", transform: "identity", breaks: [1, 2, 3, 4], labels: ["a", "b", "c", "d"] };
  ok(JSON.stringify(labelsOf(T.axisTicks(discAx, 1.6, 3.4, 5))) === JSON.stringify(["b", "c"]),
    "discrete ticks: only the categories still in view, at their own positions");
  ok(T.axisTicks({ type: "discrete", transform: "identity", breaks: 1, labels: "a" }, 0.5, 1.5, 5)[0].label === "a",
    "discrete ticks: a single unboxed break/label still works");
  ok(T.axisRetickable(discAx) && !T.axisRetickable({ type: "discrete", transform: "identity" }),
    "axisRetickable: a discrete axis needs its static breaks");
  ok(T.axisRetickable({ type: "continuous", transform: "log-2", breaks: [0, 1], labels: ["1", "2"] }) &&
    !T.axisRetickable({ type: "continuous", transform: "log-2" }),
    "axisRetickable: a custom transform re-positions its static breaks, or declines without them");
  ok(T.axisRetickable({ type: "continuous", transform: "sqrt" }) && T.axisRetickable(logAx) && T.axisRetickable(dateAx),
    "axisRetickable: sqrt / log10 / date generate their own ticks");
  // conjugatePan: identity A leaves T alone; a shifted panel keeps scale, moves translation.
  const tc = T.conjugatePan({ sx: 2, sy: 2, tx: -100, ty: -50 }, 1, 200, 1, 0);
  ok(tc.sx === 2 && tc.tx === -300 && tc.ty === -50, "conjugatePan: a panel shifted 200px right gets T's zoom about its own point");

  // --- integration: log / date / discrete axes re-tick on zoom (single panel)
  const svgOne =
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)"><g data-vellum-pan="panel-1-1">' +
    '<g role="grid"><path d="M0 0 L0 80" stroke="#ffffff" stroke-width="1"/></g>' +
    '<path data-key="a" d="M100 50h2v2z"/></g></g>' +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">x</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">y</text></g></svg>';
  const yLin = { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 };
  function mountOne(xAx) {
    return mount({
      svg: svgOne,
      elements: { key: ["a"], x0: [100], y0: [50], x1: [102], y1: [52] },
      panels: { name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90, x: xAx, y: yLin },
      options: { axisZoom: true, hover: true, select: true, zoom: true }
    }, 200, 100).inst;
  }
  // x labels sit on the scraped x-axis baseline (94); y labels at x = 16.
  const xLabels = (i) => i._test.retickLabels().filter((l) => near(l.y, 94)).map((l) => l.text);

  const logW = mountOne({ type: "continuous", transform: "log10", data_lo: 1, data_hi: 1000, native_lo: 0, native_hi: 3 });
  ok(logW._test.axisZoomActive() === true, "axis_zoom log: a log10 axis is now axis-zoomable");
  ok(JSON.stringify(xLabels(logW)) === JSON.stringify(["1", "10", "100", "1000"]),
    "axis_zoom log: full view ticks every decade");
  logW._test.setView({ x: 50, y: 25, w: 100, h: 50 }); // visible native 0.75 .. 2.25
  ok(JSON.stringify(xLabels(logW)) === JSON.stringify(["10", "30", "100"]),
    "axis_zoom log: zoomed in, the decades gain 1-3 subdivisions");

  const dateW = mountOne(Object.assign({ data_lo: 18262, data_hi: 18627, native_lo: 18262, native_hi: 18627 }, dateAx));
  ok(dateW._test.axisZoomActive() === true, "axis_zoom date: a date axis is axis-zoomable");
  ok(JSON.stringify(xLabels(dateW)) === JSON.stringify(["2020-01-01", "2020-04-01", "2020-07-01", "2020-10-01"]),
    "axis_zoom date: full view matches the static quarterly ISO labels");
  dateW._test.setView({ x: 50, y: 25, w: 100, h: 50 }); // ~Apr 1 .. Sep 30
  ok(JSON.stringify(xLabels(dateW)) === JSON.stringify(["2020-05-01", "2020-07-01", "2020-09-01"]),
    "axis_zoom date: zoomed to half a year -> bi-monthly calendar ticks");

  const discW = mountOne(Object.assign({ data_lo: 1, data_hi: 4, native_lo: 0.5, native_hi: 4.5 }, discAx));
  ok(discW._test.axisZoomActive() === true, "axis_zoom discrete: a discrete axis with breaks is axis-zoomable");
  ok(JSON.stringify(xLabels(discW)) === JSON.stringify(["a", "b", "c", "d"]), "axis_zoom discrete: all categories at full view");
  discW._test.setView({ x: 50, y: 25, w: 100, h: 50 }); // visible native 1.5 .. 3.5
  const dl = discW._test.retickLabels().filter((l) => near(l.y, 94));
  ok(dl.map((l) => l.text).join(",") === "b,c", "axis_zoom discrete: zoomed in, only the categories still in view remain");
  ok(near(dl[0].x, 60), "axis_zoom discrete: a category label follows its zoomed position");
  // The frame stays at the base view under axis_zoom, so a client point maps into
  // vb0 first and THEN through T⁻¹ (mapping it into the zoomed view first would
  // undo the zoom twice and drift the wheel anchor off the cursor).
  document.body.lastChild.querySelector("svg").getBoundingClientRect =
    () => ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100 });
  const tv = discW._test.toView(150, 50);
  ok(near(tv.x, 125) && near(tv.y, 50), "axis_zoom: toView maps a client point through the base frame, then T⁻¹");

  // a datetime axis whose static labels vellum wrapped onto two lines re-ticks
  // wrapped too (date over time), centred on the tick.
  const wrapSvg = svgOne.replace(
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">x</text></g>',
    '<g data-vellum-panel="axis-x-3"><text x="-8" y="16" transform="matrix(1 0 0 1 20 90)" text-anchor="start" dominant-baseline="alphabetic" font-size="12">2020-01-01</text>' +
    '<text x="-1" y="30.4" transform="matrix(1 0 0 1 20 90)" text-anchor="start" dominant-baseline="alphabetic" font-size="12">00:00:00</text></g>');
  const e2 = mount({
    svg: wrapSvg,
    elements: { key: ["a"], x0: [100], y0: [50], x1: [102], y1: [52] },
    panels: { name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90, y: yLin,
      x: Object.assign({ data_lo: 1577836800, data_hi: 1577923200, native_lo: 1577836800, native_hi: 1577923200 }, {
        type: "datetime", transform: "identity", time_unit: "second",
        breaks: [1577836800, 1577858400], labels: ["2020-01-01 00:00:00", "2020-01-01 06:00:00"] }) },
    options: { axisZoom: true, zoom: true }
  }, 200, 100).el;
  const wl = e2.querySelector(".vellumwidget-retick-layer text");
  const wts = wl ? wl.querySelectorAll("tspan") : [];
  ok(wts.length === 2 && near(parseFloat(wts[1].getAttribute("dy")), 14.4),
    "axis_zoom datetime: a wrapped static axis re-ticks as two lines with the same spacing");
  ok(wl && wl.getAttribute("text-anchor") === "middle" && wl.querySelector("tspan").textContent === "2020-01-01",
    "axis_zoom datetime: wrapped labels are centred, date on the first line");

  // Rotated static tick labels (element_text(angle = 45, hjust = 1))
  // re-tick rotated about their anchor, with vellum's own end anchoring.
  const rotSvg = svgOne.replace(
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">x</text></g>',
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90) rotate(-45 20 4)" text-anchor="end" dominant-baseline="text-before-edge" font-size="12">x</text></g>');
  const e3 = mount({
    svg: rotSvg,
    elements: { key: ["a"], x0: [100], y0: [50], x1: [102], y1: [52] },
    panels: { name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90, y: yLin,
      x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 } },
    options: { axisZoom: true, zoom: true }
  }, 200, 100).el;
  const rl = [...e3.querySelectorAll(".vellumwidget-retick-layer text")].filter((t) => Math.abs(parseFloat(t.getAttribute("y")) - 94) < 1e-6);
  const rtr = rl.length ? rl[0].getAttribute("transform") : "";
  ok(rl.length > 0 && rl.every((t) => /^rotate\(-45 [-\d.e]+ 94\)$/.test(t.getAttribute("transform") || "") &&
       (t.getAttribute("transform") || "").indexOf(" " + t.getAttribute("x") + " ") > 0),
    "axis_zoom: rotated static tick labels re-tick rotated about their own anchor [" + rtr + "]");
  ok(rl.length > 0 && rl[0].getAttribute("text-anchor") === "end" && rl[0].getAttribute("dominant-baseline") === "text-before-edge",
    "axis_zoom: rotated tick labels keep vellum's anchoring");

  // --- integration: multi-panel (facets) zoom together, each re-ticked
  const facetSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100">' +
    '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)"><g data-vellum-pan="panel-1-1">' +
    '<g role="grid"><path d="M0 0 L0 80" stroke="#ffffff" stroke-width="1"/></g>' +
    '<path data-key="a" d="M99 49h2v2z"/></g></g>' +
    '<g data-vellum-panel="panel-1-2" clip-path="url(#c1)"><g data-vellum-pan="panel-1-2">' +
    '<path data-key="b" d="M299 49h2v2z"/></g></g>' +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-x-5"><text x="20" y="4" transform="matrix(1 0 0 1 220 90)" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g></svg>';
  const xLin = { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 };
  const facetPanels = [
    { name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90, x: xLin, y: yLin },
    { name: "panel-1-2", px0: 220, py0: 10, px1: 380, py1: 90, x: xLin, y: yLin }
  ];
  function mountFacet(svgStr, panels) {
    const { el: e, inst: i } = mount({
      svg: svgStr || facetSvg,
      elements: { key: ["a", "b"], mark: ["point", "point"], x0: [99, 299], y0: [49, 49], x1: [101, 301], y1: [51, 51] },
      panels: panels || facetPanels,
      options: { axisZoom: true, hover: true, select: true, zoom: true, selectMode: "multiple" }
    }, 400, 100);
    e.querySelector("svg").getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 100, right: 400, bottom: 100 });
    return { el: e, inst: i };
  }
  const fw = mountFacet();
  ok(fw.inst._test.axisZoomActive() === true, "axis_zoom facets: a two-panel scene is axis-zoomable");
  ok(fw.inst._test.panTransforms().length === 2, "axis_zoom facets: each panel's pan group is driven");
  const anc = fw.inst._test.axisAnchors();
  ok(anc[0].x && anc[0].y && anc[1].x && !anc[1].y,
    "axis_zoom facets: x labels for both panels, y labels only for the outer (left) panel");
  ok(near(anc[1].x.pos, 94), "axis_zoom facets: the second panel's x labels sit on its own axis baseline");
  fw.inst._test.setView({ x: 50, y: 25, w: 200, h: 50 }); // 2x about the reference panel's centre
  const pt = fw.inst._test.panTransforms();
  ok(pt[0].transform === "matrix(2 0 0 2 -100 -50)" && pt[1].transform === "matrix(2 0 0 2 -300 -50)",
    "axis_zoom facets: the second panel zooms 2x about its own corresponding point");
  const fl = fw.inst._test.retickLabels();
  const x30 = fl.filter((l) => l.text === "30" && near(l.y, 94));
  ok(x30.length === 2 && x30.some((l) => l.x > 200) && x30.some((l) => l.x < 200),
    "axis_zoom facets: both panels re-tick their x axis for the zoomed range (25..75)");
  ok(fl.filter((l) => near(l.x, 16)).length > 0 && fl.filter((l) => l.x > 380).length === 0,
    "axis_zoom facets: y labels drawn once, left of the outer panel");
  ok(fw.inst._test.retickGridCount() > 0 &&
    fw.el.querySelectorAll('[data-vellum-panel="panel-1-2"] .vellumwidget-retick-grid line').length > 0,
    "axis_zoom facets: each panel gets its own re-ticked gridlines");
  // hit-testing: a client point in panel 2 inverts through panel 2's transform
  const sv = fw.inst._test.toView(340, 50);
  ok(near(sv.x, 320) && near(sv.y, 50), "axis_zoom facets: toView inverts the panel under the cursor (T_2⁻¹)");
  // gesture anchor: the same spot in either panel anchors the same reference point
  const a1 = fw.inst._test.toAnchor(140, 50), a2 = fw.inst._test.toAnchor(340, 50);
  ok(near(a1.x, a2.x) && near(a1.y, a2.y) && near(a1.x, 120),
    "axis_zoom facets: a wheel/pinch in panel 2 anchors at the corresponding reference point");
  // zoom-to-selection in panel 2 frames the same region of every panel
  fw.inst._test.setView({ x: 0, y: 0, w: 400, h: 100 });
  fw.inst._test.zoomTo({ x0: 250, y0: 20, x1: 350, y1: 80 }, 0);
  const zv = fw.inst._test.getView();
  ok(zv && near(zv.x, 50) && near(zv.w, 100) && near(zv.y, 20) && near(zv.h, 60),
    "axis_zoom facets: zoom-to a region in panel 2 maps onto the reference frame");
  fw.inst._test.setView({ x: 0, y: 0, w: 400, h: 100 });
  ok(fw.inst._test.panTransforms().every((p) => p.transform === "matrix(1 0 0 1 0 0)"),
    "axis_zoom facets: reset restores identity on every panel");
  // A pannable group with no described panel is skipped: the described
  // panel zooms, the other keeps its static view
  const one = mountFacet(facetSvg, [facetPanels[0]]);
  ok(one.inst._test.axisZoomActive() === true && one.inst._test.panTransforms().length === 1,
    "axis_zoom facets: an undescribed pannable panel is skipped, the other zooms");
}

// A range narrower than a double can tick (nanosecond epochs stored as
// doubles, zoomed in) gives no ticks instead of looping forever.
{
  ok(T.niceTicks(1e6, 1e6 + 1e-10, 5).length === 0, "a sub-ulp range has no nice ticks");
  ok(T.niceTicks(1.7e18, 1.7e18 + 600, 5).length === 0, "a range a few ulps wide has no nice ticks");
  const wide = T.niceTicks(1.7e18, 1.7e18 + 1e6, 5);
  ok(wide.length >= 2 && wide.length <= 11, "a range many ulps wide still ticks (" + wide.length + " ticks)");
  const ns = { type: "continuous", transform: "identity", data_lo: 1.7e18, data_hi: 1.7e18 + 1000,
    native_lo: 1.7e18, native_hi: 1.7e18 + 1000, breaks: [1.7e18], labels: ["1.7e+18"] };
  ok(Array.isArray(T.axisTicks(ns, 1.7e18 + 300, 1.7e18 + 700, 5)), "re-ticking a sub-ulp zoomed axis returns");
}

finish();
