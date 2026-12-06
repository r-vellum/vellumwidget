// Element-table ingestion: keyed statistical marks, the columnar and compact
// encodings, bbox columns (srcts/elements.ts).
"use strict";
const { ok, window, document, widgetDef, T, fireOn, finish } = require("./harness");

// ============ keyed statistical marks (error bars & boxplots) ============
// A statistical mark draws several SVG elements sharing ONE data-key (an error
// bar = vertical bar + two caps; a box = rect + median + whiskers). They must
// hover, tooltip, and select as one unit, and the brush key list must not
// double-count a key that spans several elements.
{
  const eb = document.createElement("div");
  document.body.appendChild(eb);
  const iEb = widgetDef.factory(eb, 200, 100);
  const ebSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1">' +
    '<line data-key="eb1" x1="30" y1="20" x2="30" y2="80"/>' + // bar
    '<line data-key="eb1" x1="25" y1="80" x2="35" y2="80"/>' + // lower cap
    '<line data-key="eb1" x1="25" y1="20" x2="35" y2="20"/>' + // upper cap
    '<line data-key="eb2" x1="90" y1="30" x2="90" y2="70"/>' +
    "</g></svg>";
  iEb.renderValue({
    svg: ebSvg,
    elements: [
      { key: "eb1", tooltip: "Group A", x0: 25, y0: 20, x1: 35, y1: 80 },
      { key: "eb1", tooltip: "Group A", x0: 25, y0: 80, x1: 35, y1: 80 },
      { key: "eb1", tooltip: "Group A", x0: 25, y0: 20, x1: 35, y1: 20 },
      { key: "eb2", tooltip: "Group B", x0: 85, y0: 30, x1: 95, y1: 70 }
    ],
    options: { tooltip: true, hover: true, select: true, selectMode: "multiple" }
  });
  const svgEb = eb.querySelector("svg");
  const eb1 = eb.querySelectorAll('[data-key="eb1"]');
  ok(eb1.length === 3, "error bar: three segments share one data-key");

  fireOn(svgEb, "pointermove", eb1[1]); // hover the lower cap
  ok(
    eb1[0].classList.contains("vellumwidget-hl") &&
      eb1[1].classList.contains("vellumwidget-hl") &&
      eb1[2].classList.contains("vellumwidget-hl"),
    "error bar: hovering any segment highlights the whole bar"
  );
  ok(eb.querySelector(".vellumwidget-tip").textContent === "Group A", "error bar: tooltip from the shared key");
  fireOn(svgEb, "pointerleave", svgEb);

  fireOn(svgEb, "click", eb1[2]); // click the upper cap
  ok(
    eb1[0].classList.contains("vellumwidget-selected") && eb1[2].classList.contains("vellumwidget-selected"),
    "error bar: clicking any segment selects the whole bar"
  );

  const TB = window.__vellumwidgetTest;
  const ebEls = [
    { key: "eb1", x0: 25, y0: 20, x1: 35, y1: 80 },
    { key: "eb1", x0: 25, y0: 80, x1: 35, y1: 80 },
    { key: "eb1", x0: 25, y0: 20, x1: 35, y1: 20 },
    { key: "eb2", x0: 85, y0: 30, x1: 95, y1: 70 }
  ];
  const brushed = TB.brushKeys(ebEls, { x0: 0, y0: 0, x1: 200, y1: 100 });
  ok(
    JSON.stringify(brushed.slice().sort()) === JSON.stringify(["eb1", "eb2"]),
    "brushKeys: a key spanning several elements is returned once (no double-count)"
  );
}

{
  const bx = document.createElement("div");
  document.body.appendChild(bx);
  const iBx = widgetDef.factory(bx, 200, 100);
  const bxSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1">' +
    '<rect data-key="c6" x="20" y="30" width="30" height="40"/>' + // box
    '<line data-key="c6" x1="20" y1="50" x2="50" y2="50"/>' + // median
    '<line data-key="c6" x1="35" y1="10" x2="35" y2="30"/>' + // whisker
    '<circle data-key="c6-out1" cx="35" cy="5" r="2"/>' + // outlier (own key)
    "</g></svg>";
  iBx.renderValue({
    svg: bxSvg,
    elements: [
      { key: "c6", tooltip: "cyl 6", x0: 20, y0: 10, x1: 50, y1: 70 },
      { key: "c6", tooltip: "cyl 6", x0: 20, y0: 50, x1: 50, y1: 50 },
      { key: "c6", tooltip: "cyl 6", x0: 35, y0: 10, x1: 35, y1: 30 },
      { key: "c6-out1", tooltip: "outlier", x0: 33, y0: 3, x1: 37, y1: 7 }
    ],
    options: { tooltip: true, hover: true, select: true, selectMode: "multiple" }
  });
  const svgBx = bx.querySelector("svg");
  const box = bx.querySelectorAll('[data-key="c6"]');
  ok(box.length === 3, "boxplot: rect + median + whisker share the category key");
  fireOn(svgBx, "pointermove", box[0]); // hover the rect
  ok(
    box[0].classList.contains("vellumwidget-hl") &&
      box[1].classList.contains("vellumwidget-hl") &&
      box[2].classList.contains("vellumwidget-hl"),
    "boxplot: hovering the box highlights rect + median + whisker together"
  );
  ok(
    !bx.querySelector('[data-key="c6-out1"]').classList.contains("vellumwidget-hl"),
    "boxplot: an outlier (its own key) is not part of the box's highlight"
  );
}

// ============ columnar payload ingestion (the wire format) ============
// R now ships `elements` as a columnar object (one array per field) instead of an
// array of per-element records — far cheaper to serialise at large N. The runtime
// decodes it back to the same ElemMeta[] via normalizeElements(); a legacy record
// array (used by the tests above) is still accepted.
{
  const T2 = window.__vellumwidgetTest;
  ok(typeof T2.normalizeElements === "function", "columnar: normalizeElements exposed for testing");

  // n = 1: htmlwidgets auto-unboxes a length-1 column to a scalar; must re-wrap.
  const one = T2.normalizeElements({ key: "a", x0: 1, y0: 2, x1: 3, y1: 4, tooltip: "A" });
  ok(one.length === 1 && one[0].key === "a" && one[0].x0 === 1 && one[0].tooltip === "A",
    "columnar: a single-element (auto-unboxed scalar) payload expands correctly");

  // multi-element: sparse tooltip (null where absent) + ragged legend list-column
  const many = T2.normalizeElements({
    key: ["a", "b", "c"],
    x0: [0, 10, 20], y0: [0, 0, 0], x1: [5, 15, 25], y1: [5, 5, 5],
    tooltip: ["A", null, "C"],
    legend: ["color:s", ["color:s", "color:t"], []]
  });
  ok(many.length === 3, "columnar: expands one ElemMeta per key");
  ok(many[0].tooltip === "A" && many[1].tooltip === undefined && many[2].tooltip === "C",
    "columnar: a null in a column means that element lacks the field");
  ok(many[0].legend === "color:s" && Array.isArray(many[1].legend) && many[1].legend.length === 2,
    "columnar: legend list-column keeps scalar vs multi-series shape");
  ok(many[2].legend === undefined, "columnar: an empty ([]) legend entry is treated as absent");
  ok(T2.brushKeys(many, { x0: -1, y0: -1, x1: 6, y1: 6 }).length === 1,
    "columnar: expanded elements carry usable bboxes for hit-testing");

  // The compact encoding (raster mode): dictionary {levels, codes} + sparse {at, v}.
  const enc = T2.normalizeElements({
    key: ["a", "b", "c", "d"],
    x0: [0, 10, 20, 30], y0: [0, 0, 0, 0], x1: [5, 15, 25, 35], y1: [5, 5, 5, 5],
    mark: { levels: "point", codes: [0, 0, 0, 0] },
    legend: { levels: ["color:s", "color:t"], codes: [0, 1, null, 0] },
    tooltip: { at: 3, v: "D" },
    legend_for: { at: [1, 2], v: ["legend:x", "legend:y"] },
    filter_value: { at: [0], v: [2.5] },
    cond: { levels: ["s:color"], codes: [0, null, 0, null] }
  });
  ok(enc.every((e) => e.mark === "point"), "encoded: a one-level (unboxed) dictionary column decodes for every element");
  ok(enc[0].legend === "color:s" && enc[1].legend === "color:t" && enc[2].legend === undefined,
    "encoded: dictionary codes map to levels, a null code is absent");
  ok(enc[3].tooltip === "D" && enc[0].tooltip === undefined && enc[2].tooltip === undefined,
    "encoded: a sparse column (unboxed index) sets only the listed element");
  ok(enc[1].legend_for === "legend:x" && enc[2].legend_for === "legend:y" && enc[0].legend_for === undefined,
    "encoded: a sparse column with several indices");
  ok(enc[0].filter_value === 2.5 && enc[1].filter_value === undefined, "encoded: a sparse numeric column");
  ok(Array.isArray(enc[0].cond) && enc[0].cond[0] === "s:color" && enc[1].cond === undefined,
    "encoded: a flattened one-value cond column is re-wrapped as an array");
  ok(T2.brushKeys(enc, { x0: -1, y0: -1, x1: 16, y1: 6 }).length === 2, "encoded: bboxes still hit-test");
  ok(T2.normalizeElements([{ key: "z" }]).length === 1, "columnar: a legacy record array is still accepted");
  ok(T2.normalizeElements([]).length === 0 && T2.normalizeElements(null).length === 0,
    "columnar: empty / null payloads yield no elements");

  // integration: renderValue accepts the columnar payload and hover still works
  const elCol = document.createElement("div");
  document.body.appendChild(elCol);
  widgetDef.factory(elCol, 200, 100).renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<path data-key="a" d="M10 10h5v5z"/><path data-key="b" d="M40 10h5v5z"/></svg>',
    elements: { key: ["a", "b"], x0: [10, 40], y0: [10, 10], x1: [15, 45], y1: [15, 15], tooltip: ["Alpha", "Beta"] },
    options: { tooltip: true, hover: true, select: true, selectMode: "multiple" }
  });
  fireOn(elCol.querySelector("svg"), "pointermove", elCol.querySelector('[data-key="a"]'));
  ok(elCol.querySelector(".vellumwidget-tip").textContent === "Alpha",
    "columnar: renderValue ingests the columnar payload end-to-end (hover tooltip works)");
}

// ============ compact tooltip columns (typed dictionary codes, templates) ============
{
  const T3 = window.__vellumwidgetTest;
  // bit-pack values LSB first, as R's `.uint_column(pack = TRUE)` does
  const pack = (xs, k) => {
    const bytes = new Uint8Array(Math.ceil((xs.length * k) / 8));
    let pos = 0;
    for (const x of xs) for (let b = 0; b < k; b++, pos++) if (Math.floor(x / 2 ** b) % 2) bytes[pos >> 3] |= 1 << (pos & 7);
    return Buffer.from(bytes).toString("base64");
  };
  const xs = [0, 3, 5, 7, 1, 2, 6, 4, 0, 7];
  ok(Array.from(T3.dlColumn({ type: "u8", n: 10, bits: 3, data: pack(xs, 3) })).join() === xs.join(), "a bit-packed column decodes");
  const big = [0, 1800, 77, 1024, 2047];
  ok(Array.from(T3.dlColumn({ type: "u16", n: 5, bits: 11, data: pack(big, 11) })).join() === big.join(), "11-bit codes decode");
  // dictionary with typed codes (code + 1, 0 = none)
  const lv = ["north", "<b>south</b>", "日本 é"];
  const dict = T3.normalizeElements({ key: ["a", "b", "c", "d", "e"], tooltip: { levels: lv, cb: { type: "u8", n: 5, bits: 2, data: pack([1, 0, 3, 2, 3], 2) } } });
  ok(dict.map((e) => (e.tooltip === undefined ? "-" : e.tooltip)).join("|") === "north|-|日本 é|<b>south</b>|日本 é", "typed dictionary codes decode (0 = none)");
  // template: "key" stream (the key's trailing integer, as text), deltas and values
  const keys = ["p1-1:l2:7", "p1-1:l2:12", "legend:a", "p1-1:l2:0", "p1-1:l2:1005"];
  const tc = { type: "u8", n: 5, data: Buffer.from([1, 2, 0, 1, 3]).toString("base64") };
  const tpl = T3.normalizeElements({
    key: keys,
    tooltip: { tpl: [["<b>pt ", "</b> of ", ""], ["x=", ".", " é"], "plain"], tc: tc, tn: ["key", { d: [40, -38, 3] }] }
  }).map((e) => (e.tooltip === undefined ? "-" : e.tooltip));
  ok(tpl.join("|") === "<b>pt 7</b> of 40|x=12.2 é|-|<b>pt 0</b> of 5|plain", "a template column pastes parts, key integers and number streams back");
  const tv = T3.normalizeElements({ key: ["1", "2"], tooltip: { tpl: [["n", ""]], tc: { type: "u8", n: 2, const: 1 }, tn: { v: [9, 1000000000] } } });
  ok(tv[0].tooltip === "n9" && tv[1].tooltip === "n1000000000", "a value stream (auto-unboxed list) decodes");
  // Zero-padded runs carry their width, one for all or one per value
  const tw = T3.normalizeElements({ key: ["1", "2", "3"], tooltip: { tpl: [["id ", " / ", ".", ""]], tc: { type: "u8", n: 3, const: 1 },
    tn: [{ d: [42, 1, 958], w: 5 }, { v: [0, 0, 12] }, { v: [5, 50, 0], w: { type: "u8", n: 3, data: Buffer.from([2, 2, 3]).toString("base64") } }] } });
  ok(tw.map((e) => e.tooltip).join("|") === "id 00042 / 0.05|id 00043 / 0.50|id 01001 / 12.000",
    "template numbers are zero-padded to their width (fixed or per value)");
  const tb = T3.normalizeElements({ key: ["1", "2", "3", "4"], tooltip: { tpl: [["t = ", ".", " s"]], tc: { type: "u8", n: 4, const: 1 },
    tn: [{ db: { type: "u8", n: 4, rle: { values: [0], lengths: [4] } }, dx: [3], dv: [12] },
         { vb: { type: "u8", n: 4, bits: 7, data: pack([5, 10, 95, 0], 7) }, w: 2 }] } });
  ok(tb.map((e) => e.tooltip).join("|") === "t = 0.05 s|t = 0.10 s|t = 0.95 s|t = 12.00 s",
    "binary difference and value streams decode");
  const tk = T3.normalizeElements({ key: ["p:7", "p:12", "legend:a", "p:1234567"], tooltip: { tpl: [["id ", ""], "x"], tc: { type: "u8", n: 4, data: Buffer.from([1, 1, 2, 1]).toString("base64") },
    tn: { key: 1, w: { type: "u8", n: 3, data: Buffer.from([5, 3, 7]).toString("base64") } } } });
  ok(tk.map((e) => e.tooltip).join("|") === "id 00007|id 012|x|id 1234567", "a zero-padded key stream pads each key integer");
  // Binary key differences: a bit-packed column with exceptions at dx
  const kd = T3.decodeKeys({ db: { type: "u8", n: 6, bits: 3, data: pack([5, 2, 0, 1, 7, 0], 3) }, dx: [2, 5], dv: [-6, 1000000000000],
    at: [3], v: ["legend:a"] });
  ok(kd.join(",") === "5,7,1,legend:a,2,9,1000000000009", "binary key differences decode, exceptions (negative, huge) included");
  const kr = T3.decodeKeys({ db: { type: "u8", n: 4, rle: { values: [1], lengths: [4] } }, dx: [], dv: [], at: [], v: [],
    pre: { levels: "p1-1:l2:", rv: 0, rl: 4 } });
  ok(kr.join(",") === "p1-1:l2:1,p1-1:l2:2,p1-1:l2:3,p1-1:l2:4", "a run-length key column with a prefix decodes");
  // hover in raster mode shows the template tooltip byte for byte
  const N = 12, key = [], x0 = [], y0 = [], x1 = [], y1 = [];
  for (let i = 0; i < N; i++) { key.push("k" + i); x0.push(i * 10); y0.push(0); x1.push(i * 10 + 4); y1.push(4); }
  const eT = document.createElement("div");
  document.body.appendChild(eT);
  const iT = widgetDef.factory(eT, 120, 20);
  iT.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="20" viewBox="0 0 120 20" role="img"><image width="120" height="20" href="data:,"/></svg>',
    elements: { key: key, x0: x0, y0: y0, x1: x1, y1: y1,
      tooltip: { tpl: [["<b>pt ", "</b><br>café 😀"]], tc: { type: "u8", n: N, const: 1 }, tn: "key" } },
    options: { tooltip: true, hover: true, select: true, nearest: true, raster: true }
  });
  fireOn(eT.querySelector("svg"), "pointermove", eT.querySelector("image"));
  const tipT = eT.querySelector(".vellumwidget-tip");
  ok(tipT.classList.contains("vellumwidget-show") && tipT.innerHTML === "<b>pt 0</b><br>café 😀",
    "hovering a raster mark shows its template tooltip unchanged");
}

// ============ the integer bbox and sparse bbox columns ============
{
  const T = window.__vellumwidgetTest;
  const b64 = (a) => Buffer.from(a).toString("base64");
  const els = T.normalizeElements({
    key: ["a", "b", "c"],
    bbox: { n: 3, lo: [-250, 1000, 300, 299],
      x0: { type: "u8", n: 3, data: b64([0, 5, 200]) }, y0: { type: "u8", n: 3, data: b64([1, 0, 2]) },
      w: { type: "u8", n: 3, rle: { values: 1, lengths: 3 } }, h: { type: "u8", n: 3, const: 2 }, na: 1 }
  });
  ok(els[0].x0 === -250 / 100 && els[0].y0 === 1001 / 100 && els[0].x1 === (-250 + 301) / 100 && els[0].y1 === (1001 + 301) / 100,
    "integer bbox: a box is the plain 1/100 px doubles");
  ok(els[1].x0 === undefined && els[1].x1 === undefined, "integer bbox: a row in `na` has no box");
  ok(els[2].x0 === -50 / 100 && els[2].y1 === (1002 + 301) / 100, "integer bbox: offsets and extents add up per row");
  const ex = T.decodeBbox({ n: 2, lo: [0, 0, 1, 1], x0: { type: "u8", n: 2, const: 3 }, y0: { type: "u8", n: 2, const: 4 },
    w: { type: "u8", n: 2, const: 0 }, h: { type: "u8", n: 2, const: 0 }, ex: { at: [1], x0: [500.25], y0: [10], x1: [530.5], y1: [40] } });
  ok(ex.x0[0] === 0.03 && ex.x1[0] === 0.04 && ex.x0[1] === 500.25 && ex.y1[1] === 40, "integer bbox: rows in `ex` take their plain boxes");
  // bit-packed 17-bit corners, as R's .uint_column(pack = TRUE) writes them
  const vals = [0, 70000, 131071, 12345];
  const bits = [];
  vals.forEach((v) => { for (let j = 0; j < 17; j++) bits.push((v >> j) & 1); });
  while (bits.length % 8) bits.push(0);
  const bytes = [];
  for (let i = 0; i < bits.length; i += 8) { let x = 0; for (let j = 0; j < 8; j++) x |= bits[i + j] << j; bytes.push(x); }
  const pk = T.decodeBbox({ n: 4, lo: [0, 0, 0, 0], x0: { type: "u32", n: 4, bits: 17, data: b64(bytes) },
    y0: { type: "u8", n: 4, const: 0 }, w: { type: "u8", n: 4, const: 0 }, h: { type: "u8", n: 4, const: 0 } });
  ok(pk.x0.join() === vals.map((v) => v / 100).join(), "integer bbox: 17-bit packed corners decode");
  // sparse bbox columns (a display list covers the rest): the uncovered boxes survive
  const sp = T.normalizeElements({ key: ["1", "2", "legend:a"], x0: { at: 2, v: 520.5 }, y0: { at: 2, v: 10 }, x1: { at: 2, v: 535 }, y1: { at: 2, v: 25 } });
  ok(sp[2].x0 === 520.5 && sp[2].y1 === 25 && sp[0].x0 === undefined, "sparse bbox columns: the listed rows keep their boxes");
}

finish();
