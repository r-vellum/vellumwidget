// Click-to-source: inspect_source() payloads, the popover and per-mark source
// tables (srcts/features/source.ts).
"use strict";
const { ok, untype, window, document, HTMLWidgets, widgetDef, T, mount, fireOn, firePointer, finish } = require("./harness");

// --- click-to-source (inspect_source): click a grob -> Shiny input + DOM event -
{
  const eS = document.createElement("div");
  eS.id = "wid_src";
  document.body.appendChild(eS);
  const iS = widgetDef.factory(eS, 200, 100);

  // capture Shiny read-back
  const shinyCalls = [];
  HTMLWidgets.shinyMode = true;
  window.Shiny = { setInputValue: (nm, v, o, id = untype(nm)) => shinyCalls.push({ id: id, v: v }) };
  // capture the bubbling DOM event
  let sourceEvent = null;
  document.addEventListener("vellum:source", (e) => (sourceEvent = e));

  iS.renderValue({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<g data-vellum-panel="panel-1-1">' +
      '<path data-key="a" data-vellum-id="layer-1-point-g1" d="M10 10h5v5h-5z"/>' +
      '<path data-key="b" data-vellum-id="layer-1-point-g2" d="M40 10h5v5h-5z"/>' +
      '<path data-key="c" data-vellum-id="layer-1-point-g3" d="M70 10h5v5h-5z"/>' +
      "</g></svg>",
    elements: [{ key: "a" }, { key: "b" }, { key: "c" }],
    provenance: {
      on: "click",
      // g3's rows is a SCALAR, not an array: htmlwidgets auto-unboxes a
      // single-element group. The runtime must still handle it.
      byId: { "layer-1-point-g1": [1, 3, 5], "layer-1-point-g2": [2, 4], "layer-1-point-g3": 2 },
      fields: ["wt", "mpg"],
      values: [
        { wt: 2.1, mpg: 22 }, { wt: 3.4, mpg: 18 }, { wt: 1.9, mpg: 30 },
        { wt: 3.9, mpg: 15 }, { wt: 2.5, mpg: 24 }
      ]
    },
    options: { select: true, selectMode: "multiple" }
  });

  const svgS = eS.querySelector("svg");
  const nodeA = eS.querySelector('[data-key="a"]');
  const clickS = (target) => {
    const ev = new window.MouseEvent("click", { bubbles: true, clientX: 12, clientY: 12 });
    Object.defineProperty(ev, "target", { value: target, enumerable: true });
    svgS.dispatchEvent(ev);
  };

  clickS(nodeA);
  ok(sourceEvent !== null, "clicking a grob fires a vellum:source event");
  ok(
    sourceEvent && JSON.stringify(sourceEvent.detail.rows) === JSON.stringify([1, 3, 5]),
    "the event carries the clicked grob's source rows (via data-vellum-id)"
  );
  ok(
    sourceEvent && sourceEvent.detail.values && sourceEvent.detail.values.length === 3,
    "values are resolved for the grob's rows when inspect_source(values=TRUE)"
  );
  const src = shinyCalls.find((c) => c.id === "wid_src_source");
  ok(!!src, "Shiny input$<id>_source is set on click");
  ok(src && JSON.stringify(src.v.rows) === JSON.stringify([1, 3, 5]), "the Shiny input carries the rows");
  ok(
    eS.querySelector(".vellumwidget-source") !== null,
    "a source popover is shown when values are present"
  );

  // a single-element group serialised as a scalar (auto-unbox) still resolves
  sourceEvent = null;
  clickS(eS.querySelector('[data-key="c"]'));
  ok(
    sourceEvent && JSON.stringify(sourceEvent.detail.rows) === JSON.stringify([2]),
    "a scalar (auto-unboxed single-row) group is coerced to a one-element array"
  );

  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

// --- click-to-source popover: data is shown as text, never parsed as HTML ---
// No XSS: the popover is never built through innerHTML, where a
// tag-stripping regex would let an UNTERMINATED tag slip past.
{
  const evil = "<img src=x onerror=alert(1) //";
  const evilField = "<svg onload=alert(2) ";
  const eX = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<g data-vellum-panel="panel-1-1">' +
      '<path data-key="a" data-vellum-id="layer-1-point-g1" d="M10 10h5v5h-5z"/>' +
      "</g></svg>",
    elements: [{ key: "a" }],
    provenance: {
      on: "click",
      byId: { "layer-1-point-g1": [1] },
      fields: ["name", evilField],
      values: [{ name: evil, [evilField]: "<b>bold</b>" }]
    },
    options: {}
  }, 200, 100, "wid_src_xss").el;
  const svgX = eX.querySelector("svg");
  const ev = new window.MouseEvent("click", { bubbles: true, clientX: 12, clientY: 12 });
  Object.defineProperty(ev, "target", { value: eX.querySelector('[data-key="a"]'), enumerable: true });
  svgX.dispatchEvent(ev);
  const pop = eX.querySelector(".vellumwidget-source");
  ok(pop !== null, "xss: the source popover is shown");
  ok(pop && pop.querySelector("img") === null, "xss: an unterminated <img> in a value creates no element");
  ok(pop && pop.querySelector("b") === null, "xss: markup in a value is not rendered");
  ok(
    pop && pop.querySelector("[onerror], [onload]") === null,
    "xss: no element carries an event-handler attribute"
  );
  ok(pop && pop.querySelectorAll("td")[0].textContent === evil, "xss: a value is shown literally, as text");
  ok(pop && pop.querySelectorAll("td")[1].textContent === "<b>bold</b>", "xss: markup is shown literally");
  ok(pop && pop.querySelectorAll("th")[1].textContent === evilField, "xss: a field name is shown literally");
}

// --- click-to-source popover: a re-render closes it (its rows belong to the old scene) ---
{
  const pay = {
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<g data-vellum-panel="panel-1-1">' +
      '<path data-key="a" data-vellum-id="layer-1-point-g1" d="M10 10h5v5h-5z"/>' +
      "</g></svg>",
    elements: [{ key: "a" }],
    provenance: { on: "click", byId: { "layer-1-point-g1": [1] }, fields: ["name"], values: [{ name: "A" }] },
    options: {}
  };
  const { el: eP, inst: iP } = mount(pay, 200, 100, "wid_src_rerender");
  const ev = new window.MouseEvent("click", { bubbles: true, clientX: 12, clientY: 12 });
  Object.defineProperty(ev, "target", { value: eP.querySelector('[data-key="a"]'), enumerable: true });
  eP.querySelector("svg").dispatchEvent(ev);
  ok(eP.querySelector(".vellumwidget-source") !== null, "re-render fixture: the source popover is open");
  iP.renderValue(pay);
  ok(eP.querySelector(".vellumwidget-source") === null, "a re-render closes the source popover");
}

// --- click-to-source: each mark reads its OWN source table ---
// A layer drawn from its own `data =` indexes that layer's table (`sourceOf` +
// `sources`), not the plot data; plot-data and untagged marks keep the top-level
// fields/values.
{
  // the pure resolver
  const provP = {
    on: "click",
    byId: {},
    fields: ["wt", "mpg"],
    values: [{ wt: 1, mpg: 2 }],
    sourceOf: { L: "layer:2", M: "layer:9" },
    sources: { "layer:2": { fields: "lab", values: [{ lab: "x" }] } }
  };
  const tP = T.sourceTable(provP, "P");
  ok(tP.source === "plot" && tP.fields === provP.fields, "sourceTable: an untagged id reads the plot data");
  const tL = T.sourceTable(provP, "L");
  ok(
    tL.source === "layer:2" && JSON.stringify(tL.fields) === '["lab"]' && tL.values[0].lab === "x",
    "sourceTable: a layer id reads its own table (an auto-unboxed field coerced to an array)"
  );
  const tM = T.sourceTable(provP, "M");
  ok(tM.source === "plot", "sourceTable: a source with no shipped table falls back to the plot data");
  const tOld = T.sourceTable({ on: "click", byId: {}, fields: ["a"] }, "L");
  ok(tOld.source === "plot" && tOld.fields[0] === "a", "sourceTable: an older payload reads the plot data");

  const eL = document.createElement("div");
  eL.id = "wid_src_layer";
  document.body.appendChild(eL);
  const iL = widgetDef.factory(eL, 200, 100);
  const shinyCallsL = [];
  HTMLWidgets.shinyMode = true;
  window.Shiny = { setInputValue: (nm, v, o, id = untype(nm)) => shinyCallsL.push({ id: id, v: v }) };
  let evL = null;
  eL.addEventListener("vellum:source", (e) => (evL = e));
  iL.renderValue({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<g data-vellum-panel="panel-1-1">' +
      '<path data-key="p" data-vellum-id="layer-1-point-g1" d="M10 10h5v5h-5z"/>' +
      '<path data-key="n" data-vellum-id="layer-2-point-g1" d="M40 10h5v5h-5z"/>' +
      "</g></svg>",
    elements: [{ key: "p" }, { key: "n" }],
    provenance: {
      on: "click",
      byId: { "layer-1-point-g1": [1, 2], "layer-2-point-g1": [2] },
      fields: ["wt", "mpg"],
      values: [{ wt: 2.6, mpg: 21 }, { wt: 2.9, mpg: 21.5 }],
      sourceOf: { "layer-2-point-g1": "layer:2" },
      sources: {
        "layer:2": {
          fields: ["wt", "mpg", "lab"],
          values: [{ wt: 2, mpg: 30, lab: "light" }, { wt: 5, mpg: 12, lab: "heavy" }]
        }
      }
    },
    options: {}
  });
  const svgL = eL.querySelector("svg");
  const clickL = (target) => {
    const ev = new window.MouseEvent("click", { bubbles: true, clientX: 12, clientY: 12 });
    Object.defineProperty(ev, "target", { value: target, enumerable: true });
    svgL.dispatchEvent(ev);
  };

  // a layer-data mark: its own fields and rows
  clickL(eL.querySelector('[data-key="n"]'));
  ok(evL && evL.detail.source === "layer:2", "layer source: the event names the mark's source table");
  ok(
    evL && JSON.stringify(evL.detail.fields) === '["wt","mpg","lab"]',
    "layer source: the event carries the layer's fields"
  );
  ok(
    evL && evL.detail.values.length === 1 && evL.detail.values[0].lab === "heavy",
    "layer source: rows index the layer's table, not the plot data"
  );
  const shL = shinyCallsL.filter((c) => c.id === "wid_src_layer_source").pop();
  ok(shL && shL.v.source === "layer:2" && shL.v.fields.length === 3, "layer source: the Shiny input carries source + fields");
  const popL = eL.querySelector(".vellumwidget-source");
  ok(
    popL && Array.from(popL.querySelectorAll("th")).map((t) => t.textContent).join(",") === "wt,mpg,lab",
    "layer source: the popover header shows the layer's fields"
  );
  ok(
    popL && Array.from(popL.querySelectorAll("td")).map((t) => t.textContent).join(",") === "5,12,heavy",
    "layer source: the popover shows the layer's row"
  );

  // a plot-data mark: unchanged
  evL = null;
  clickL(eL.querySelector('[data-key="p"]'));
  ok(evL && evL.detail.source === "plot", "plot source: the event names the plot table");
  ok(
    evL && JSON.stringify(evL.detail.fields) === '["wt","mpg"]' && evL.detail.values.length === 2,
    "plot source: plot fields and rows, as before"
  );
  const popP = eL.querySelector(".vellumwidget-source");
  ok(
    popP && Array.from(popP.querySelectorAll("th")).map((t) => t.textContent).join(",") === "wt,mpg",
    "plot source: the popover shows the plot fields"
  );

  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

// --- click-to-source: one grob, many elements -> the clicked element's rows ---
// A colour-mapped scatter is one grob; `elemAt` places its elements in the
// element table, so a click returns the clicked point's row, not the layer's.
{
  const shinyCallsE = [];
  HTMLWidgets.shinyMode = true;
  window.Shiny = { setInputValue: (nm, v, o, id = untype(nm)) => shinyCallsE.push({ id: id, v: v }) };
  const { el: eE } = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<g data-vellum-panel="panel-1-1">' +
      '<g data-vellum-id="layer-1-point-g1">' +
      '<circle data-key="a" cx="10" cy="10" r="3"/>' +
      '<circle data-key="b" cx="40" cy="10" r="3"/>' +
      '<circle data-key="c" cx="70" cy="10" r="3"/>' +
      "</g>" +
      '<g data-vellum-id="layer-2-bar-g1">' +
      '<path data-key="u" d="M10 50h10v40h-10z"/>' +
      '<path data-key="w" d="M40 50h10v40h-10z"/>' +
      "</g>" +
      '<g data-vellum-id="layer-3-hex-g1">' +
      '<path data-key="h" d="M100 50h10v10h-10z"/>' +
      "</g>" +
      "</g></svg>",
    elements: [{ key: "a" }, { key: "b" }, { key: "c" }, { key: "u" }, { key: "w" }, { key: "h" }],
    provenance: {
      on: "click",
      byId: { "layer-1-point-g1": [4, 5, 6], "layer-2-bar-g1": [1, 2, 3, 4, 5, 6], "layer-3-hex-g1": [1, 2, 3] },
      fields: ["v"],
      values: [{ v: 1 }, { v: 2 }, { v: 3 }, { v: 4 }, { v: 5 }, { v: 6 }],
      elemAt: { "layer-1-point-g1": 0, "layer-2-bar-g1": 3 },
      elemRows: { "layer-2-bar-g1": [1, 3, 5, 2, 4, 6] },
      elemOff: { "layer-2-bar-g1": [0, 3, 6] }
    },
    options: {}
  }, 200, 100, "wid_src_elem");
  let evE = null;
  eE.addEventListener("vellum:source", (e) => (evE = e));
  const clickE = (target) => {
    const ev = new window.MouseEvent("click", { bubbles: true, clientX: 42, clientY: 12 });
    Object.defineProperty(ev, "target", { value: target, enumerable: true });
    eE.querySelector("svg").dispatchEvent(ev);
  };

  clickE(eE.querySelector('[data-key="b"]'));
  ok(evE && JSON.stringify(evE.detail.rows) === "[5]", "element source: a point returns its own row, not its grob's");
  ok(evE && evE.detail.key === "b" && evE.detail.id === "layer-1-point-g1", "element source: the event names the element's key and grob");
  ok(evE && evE.detail.values.length === 1 && evE.detail.values[0].v === 5, "element source: values are the element's rows");
  const shE = shinyCallsE.filter((c) => c.id === "wid_src_elem_source").pop();
  ok(shE && shE.v.key === "b" && JSON.stringify(shE.v.rows) === "[5]", "element source: the Shiny input carries the key and the element's rows");

  evE = null;
  clickE(eE.querySelector('[data-key="w"]'));
  ok(evE && JSON.stringify(evE.detail.rows) === "[2,4,6]", "element source: a bar returns the rows it counts (cut by elemOff)");

  evE = null;
  clickE(eE.querySelector('[data-key="h"]'));
  ok(
    evE && JSON.stringify(evE.detail.rows) === "[1,2,3]" && evE.detail.key === null,
    "element source: a grob without element rows falls back to all its rows"
  );

  HTMLWidgets.shinyMode = false;
  delete window.Shiny;

  // the pure resolver: a raster click has a key but no grob
  const prov = {
    byId: { g1: [7, 8, 9], g2: 3 },
    elemAt: { g1: 0, g2: 3 },
    sourceOf: { g2: "layer:2" }
  };
  const r1 = T.elementSourceRows(prov, [1], null);
  ok(r1 && r1.id === "g1" && JSON.stringify(r1.rows) === "[8]", "elementSourceRows: a key's position finds its grob without a node");
  const r2 = T.elementSourceRows(prov, [0, 2], "g1");
  ok(r2 && JSON.stringify(r2.rows) === "[7,9]", "elementSourceRows: elements sharing a key union their rows");
  const r3 = T.elementSourceRows(prov, [3], null);
  ok(r3 && r3.id === "g2" && JSON.stringify(r3.rows) === "[3]", "elementSourceRows: an auto-unboxed one-row grob resolves");
  ok(T.elementSourceRows(prov, [1], "g2") === null, "elementSourceRows: a key outside the clicked grob is no hit");
  ok(T.elementSourceRows(prov, [9], null) === null, "elementSourceRows: a position no grob lists is no hit");
  ok(T.elementSourceRows({ byId: {} }, [0], null) === null, "elementSourceRows: an older payload has no element rows");
}

// --- click-to-source alone: keys that take no hover or selection ---
// inspect_source() on a plot that declares nothing else interactive keys its
// marks only so the click can name one; `srcOnly` places them, and the widget
// acts as on the unkeyed plot apart from the click-to-source answer.
{
  const calls = [];
  HTMLWidgets.shinyMode = true;
  window.Shiny = { setInputValue: (nm, v, o, id = untype(nm)) => calls.push({ id: id, v: v }) };
  const { el: eK, svg: svgK, inst: iK } = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
      '<g data-vellum-id="layer-1-point-g1">' +
      '<path data-key="p1-1:l1:1" d="M1 1h9v9z"/><path data-key="p1-1:l1:2" d="M40 1h9v9z"/>' +
      "</g>" +
      '<g data-vellum-id="layer-2-smooth-g1"><path d="M1 20L59 20"/></g>' +
      "</svg>",
    elements: [
      { key: "p1-1:l1:1", x0: 1, y0: 1, x1: 10, y1: 10 },
      { key: "p1-1:l1:2", x0: 40, y0: 1, x1: 49, y1: 10 }
    ],
    provenance: {
      on: "click",
      srcOnly: [0, 2],
      byId: { "layer-1-point-g1": [3, 7], "layer-2-smooth-g1": [1, 2, 3, 4, 5, 6, 7, 8] },
      fields: ["v"],
      elemAt: { "layer-1-point-g1": 0 },
      elemRows: { "layer-2-smooth-g1": [2, 4, 6] },
      elemOff: { "layer-2-smooth-g1": [0, 3] }
    },
    options: { tooltip: true, hover: true, select: true, brush: true, zoom: true, nearest: true, a11y: true, selectMode: "multiple" }
  }, 60, 30, "wid_src_keyed");
  const last = (name) => calls.filter((c) => c.id === "wid_src_keyed_" + name).pop();
  let evK = null;
  eK.addEventListener("vellum:source", (e) => (evK = e));
  const nodeB = eK.querySelector('[data-key="p1-1:l1:2"]');

  calls.length = 0;
  fireOn(svgK, "pointermove", nodeB);
  ok(eK.querySelectorAll(".vellumwidget-hl").length === 0, "source-only keys: hovering a mark highlights nothing");
  ok(!last("hover"), "source-only keys: hovering a mark sets no _hover");

  fireOn(svgK, "click", nodeB);
  ok(evK && JSON.stringify(evK.detail.rows) === "[7]", "source-only keys: a click still returns the mark's own row");
  ok(last("click") && last("click").v.key === null, "source-only keys: _click carries no key, as for an unkeyed mark");
  ok(eK.querySelectorAll(".vellumwidget-selected").length === 0, "source-only keys: a click selects nothing");
  const sel = last("selected");
  ok(!sel || sel.v.length === 0, "source-only keys: _selected stays empty");

  // an unkeyed one-element grob (a fitted smooth) answers with its own rows
  evK = null;
  fireOn(svgK, "click", eK.querySelector('[data-vellum-id="layer-2-smooth-g1"] path'));
  ok(evK && JSON.stringify(evK.detail.rows) === "[2,4,6]", "a fitted smooth returns its group's rows, not the layer's");

  ok(
    iK._test.dropInert(iK._test.brushKeysIn({ x0: 0, y0: 0, x1: 60, y1: 30 })).length === 0,
    "source-only keys: a brush over the marks takes none of them"
  );
  ok(eK.querySelectorAll('[tabindex="-1"][role="graphics-symbol"]').length === 0, "source-only keys: the marks are not focusable");
  ok(eK.querySelector(".vellumwidget-data-table") === null, "source-only keys: no data table of the keys");

  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

// --- a composition: a source-only cell beside an interactive cell ---
// Only the source-only cell's elements are inert; the other cell's marks hover,
// select and brush as they would without it, in either order.
for (const order of ["source-first", "source-last"]) {
  const calls = [];
  HTMLWidgets.shinyMode = true;
  window.Shiny = { setInputValue: (nm, v, o, id = untype(nm)) => calls.push({ id: id, v: v }) };
  const pts = '<g data-vellum-id="layer-1-point-g1"><path data-key="cell-1:p1-1:l1:1" d="M1 1h9v9z"/></g>';
  const bars = '<g data-vellum-id="layer-1-bar-g1"><path data-key="cell-2:b" d="M40 1h9v9z"/></g>';
  const ptEl = { key: "cell-1:p1-1:l1:1", join: "1", x0: 1, y0: 1, x1: 10, y1: 10 };
  const barEl = { key: "cell-2:b", join: "b", tooltip: "B", x0: 40, y0: 1, x1: 49, y1: 10 };
  const first = order === "source-first";
  const id = "wid_src_comp_" + order;
  const { el: eC, svg: svgC, inst: iC } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' + (first ? pts + bars : bars + pts) + "</svg>",
    elements: first ? [ptEl, barEl] : [barEl, ptEl],
    provenance: {
      on: "click",
      srcOnly: [first ? 0 : 1, 1],
      byId: { "layer-1-point-g1": [5] },
      fields: ["v"],
      elemAt: { "layer-1-point-g1": first ? 0 : 1 }
    },
    options: { tooltip: true, hover: true, select: true, brush: true, zoom: true, nearest: true, a11y: true, selectMode: "multiple" }
  }, 60, 30, id);
  const last = (name) => calls.filter((c) => c.id === id + "_" + name).pop();
  let evC = null;
  eC.addEventListener("vellum:source", (e) => (evC = e));
  const pt = eC.querySelector('[data-key="cell-1:p1-1:l1:1"]');
  const bar = eC.querySelector('[data-key="cell-2:b"]');

  fireOn(svgC, "pointermove", bar);
  ok(eC.querySelectorAll(".vellumwidget-hl").length > 0, order + ": the interactive cell's mark still hovers");
  ok(
    pt.classList.contains("vellumwidget-srconly") && !bar.classList.contains("vellumwidget-srconly"),
    order + ": only the source-only mark is exempt from the hover dimming"
  );
  fireOn(svgC, "pointermove", pt);
  ok(eC.querySelectorAll(".vellumwidget-hl").length === 0, order + ": the source-only cell's mark does not hover");

  fireOn(svgC, "click", bar);
  ok(bar.classList.contains("vellumwidget-selected"), order + ": the interactive cell's mark still selects");
  ok(last("selected") && JSON.stringify(last("selected").v) === '["cell-2:b"]', order + ": _selected carries it");

  calls.length = 0;
  evC = null;
  fireOn(svgC, "click", pt);
  ok(evC && JSON.stringify(evC.detail.rows) === "[5]", order + ": the source-only mark returns its row");
  ok(!pt.classList.contains("vellumwidget-selected"), order + ": the source-only mark does not select");

  const whole = { x0: 0, y0: 0, x1: 60, y1: 30 };
  ok(
    JSON.stringify(iC._test.dropInert(iC._test.brushKeysIn(whole))) === '["cell-2:b"]',
    order + ": a brush over both cells takes only the interactive mark"
  );
  ok(
    bar.getAttribute("role") === "graphics-symbol" && pt.getAttribute("role") === null,
    order + ": only the interactive mark is focusable"
  );
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

// --- click-to-source in raster mode: the click snaps to a key, no node ---
{
  let evR = null;
  const { el: eR, svg: svgR, inst: iR } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 100 50"><g data-vellum-panel="panel-1-1"></g></svg>',
    elements: { key: ["a", "b", "c"], mark: ["point", "point", "point"], x0: [9, 49, 89], y0: [24, 24, 24], x1: [11, 51, 91], y1: [26, 26, 26] },
    marks: { href: "data:image/png;base64,", width: 100, height: 50 },
    provenance: { on: "click", byId: { "layer-1-point-g1": [10, 20, 30] }, fields: ["v"], elemAt: { "layer-1-point-g1": 0 } },
    options: { raster: true, hover: true, select: true, nearest: true, selectMode: "multiple" }
  }, 100, 50, "wid_src_raster");
  ok(iR._test.rasterMode(), "raster source: the fixture renders in raster mode");
  svgR.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 50, right: 100, bottom: 50 });
  eR.addEventListener("vellum:source", (e) => (evR = e));
  const ev = new window.MouseEvent("click", { bubbles: true, clientX: 50, clientY: 25 });
  Object.defineProperty(ev, "target", { value: svgR, enumerable: true });
  svgR.dispatchEvent(ev);
  ok(evR && evR.detail.key === "b" && JSON.stringify(evR.detail.rows) === "[20]",
    "raster source: a click snapped to a mark returns that mark's row");
}

// --- source on hover: inspect_source(on = "hover") ---
// The hover reports the rows a click would under on = "click", once per mark
// reached; it enables nothing else, so a source-only mark still takes no hover
// highlight, `_hover` or selection, and a click reports no source.
{
  const calls = [];
  HTMLWidgets.shinyMode = true;
  window.Shiny = { setInputValue: (nm, v, o, id = untype(nm)) => calls.push({ id: id, v: v }) };
  const { el: eH, svg: svgH } = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
      '<g data-vellum-id="layer-1-point-g1">' +
      '<path data-key="p1-1:l1:1" d="M1 1h9v9z"/><path data-key="p1-1:l1:2" d="M40 1h9v9z"/>' +
      "</g>" +
      '<g data-vellum-id="layer-2-smooth-g1"><path d="M1 20L59 20"/></g>' +
      "</svg>",
    elements: [
      { key: "p1-1:l1:1", x0: 1, y0: 1, x1: 10, y1: 10 },
      { key: "p1-1:l1:2", x0: 40, y0: 1, x1: 49, y1: 10 }
    ],
    provenance: {
      on: "hover",
      srcOnly: [0, 2],
      byId: { "layer-1-point-g1": [3, 7], "layer-2-smooth-g1": [1, 2, 3, 4, 5, 6, 7, 8] },
      fields: ["v"],
      values: [1, 2, 3, 4, 5, 6, 7, 8].map((v) => ({ v: v })),
      elemAt: { "layer-1-point-g1": 0 },
      elemRows: { "layer-2-smooth-g1": [2, 4, 6] },
      elemOff: { "layer-2-smooth-g1": [0, 3] }
    },
    options: { tooltip: true, hover: true, select: true, brush: true, zoom: true, nearest: false, selectMode: "multiple" }
  }, 60, 30, "wid_src_hover");
  const sources = [];
  eH.addEventListener("vellum:source", (e) => sources.push(e.detail));
  const inputs = (name) => calls.filter((c) => c.id === "wid_src_hover_" + name);
  const nodeA = eH.querySelector('[data-key="p1-1:l1:1"]');
  const nodeB = eH.querySelector('[data-key="p1-1:l1:2"]');

  fireOn(svgH, "pointermove", nodeB);
  ok(sources.length === 1 && sources[0].key === "p1-1:l1:2" && JSON.stringify(sources[0].rows) === "[7]",
    "source on hover: hovering a mark reports its own row");
  ok(inputs("source").length === 1, "source on hover: the hover sets _source");
  ok(eH.querySelector(".vellumwidget-source") !== null, "source on hover: the popover shows the row's values");
  ok(eH.querySelector(".vellumwidget-source").style.pointerEvents === "none",
    "source on hover: the popover leaves the pointer to the mark");
  ok(eH.querySelectorAll(".vellumwidget-hl").length === 0, "source on hover: a source-only mark still takes no highlight");
  ok(inputs("hover").every((c) => c.v === null), "source on hover: a source-only mark still sets no _hover");

  fireOn(svgH, "pointermove", nodeB);
  ok(sources.length === 1, "source on hover: moving within the same mark reports nothing new");

  fireOn(svgH, "pointermove", nodeA);
  ok(sources.length === 2 && JSON.stringify(sources[1].rows) === "[3]", "source on hover: reaching another mark reports its row");

  fireOn(svgH, "pointermove", eH.querySelector('[data-vellum-id="layer-2-smooth-g1"] path'));
  ok(sources.length === 3 && JSON.stringify(sources[2].rows) === "[2,4,6]",
    "source on hover: an unkeyed fitted smooth reports its group's rows");

  fireOn(svgH, "pointermove", svgH);
  ok(eH.querySelector(".vellumwidget-source") === null, "source on hover: open space hides the popover");
  fireOn(svgH, "pointermove", nodeB);
  svgH.dispatchEvent(new window.MouseEvent("pointerleave"));
  ok(eH.querySelector(".vellumwidget-source") === null, "source on hover: leaving the plot hides the popover");

  const before = sources.length;
  fireOn(svgH, "click", nodeA);
  ok(sources.length === before, "source on hover: a click reports no source");
  ok(eH.querySelectorAll(".vellumwidget-selected").length === 0, "source on hover: a click on a source-only mark selects nothing");
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

// An interactive plot with source on hover: the mark hovers as it would
// without it, and reports its rows as well.
{
  const { el: eI, svg: svgI } = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
      '<g data-vellum-id="layer-1-point-g1"><path data-key="a" d="M1 1h9v9z"/><path data-key="b" d="M40 1h9v9z"/></g></svg>',
    elements: [
      { key: "a", tooltip: "A", x0: 1, y0: 1, x1: 10, y1: 10 },
      { key: "b", tooltip: "B", x0: 40, y0: 1, x1: 49, y1: 10 }
    ],
    provenance: { on: "hover", byId: { "layer-1-point-g1": [4, 9] }, fields: ["v"], elemAt: { "layer-1-point-g1": 0 } },
    options: { tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple" }
  }, 60, 30, "wid_src_hover_tip");
  let got = null;
  eI.addEventListener("vellum:source", (e) => (got = e.detail));
  fireOn(svgI, "pointermove", eI.querySelector('[data-key="b"]'));
  ok(eI.querySelectorAll(".vellumwidget-hl").length > 0, "source on hover: an interactive mark still hovers");
  ok(got && got.key === "b" && JSON.stringify(got.rows) === "[9]", "source on hover: …and reports its row");
}

// The popover lists at most 12 rows on click, where it scrolls, and at most 8
// on hover, where it takes no pointer and cannot scroll; a line counts the rest.
for (const on of ["click", "hover"]) {
  const { el: eM, svg: svgM } = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
      '<g data-vellum-id="layer-1-line-g1"><path d="M1 20L59 20"/></g></svg>',
    elements: [],
    provenance: {
      on: on,
      byId: { "layer-1-line-g1": Array.from({ length: 20 }, (_, i) => i + 1) },
      fields: ["v"],
      values: Array.from({ length: 20 }, (_, i) => ({ v: i + 1 }))
    },
    options: { tooltip: true, hover: true, select: true, nearest: false, selectMode: "multiple" }
  }, 60, 30, "wid_src_rows_" + on);
  fireOn(svgM, on === "hover" ? "pointermove" : "click", eM.querySelector("path"));
  const pop = eM.querySelector(".vellumwidget-source");
  const shown = on === "hover" ? 8 : 12;
  ok(pop && pop.querySelectorAll("tbody tr").length === shown, "source rows on " + on + ": the popover lists " + shown + " rows");
  ok(pop && pop.querySelector(".vw-src-more").textContent === "and " + (20 - shown) + " more",
    "source rows on " + on + ": a line counts the rows left out");
  ok(pop && (on === "hover" ? pop.style.maxHeight === "" && pop.style.overflow !== "auto" : pop.style.overflow === "auto"),
    "source rows on " + on + (on === "hover" ? ": the popover is not cut to a height it cannot scroll" : ": the popover scrolls"));
  if (on === "hover") {
    ok(pop && pop.style.overflowWrap === "anywhere", "source rows on hover: long values wrap within the popover");
  }
}

// The source popover stays inside the window: a widget at the window's
// bottom-right corner opens it up and to the left of the clicked mark.
{
  const e = document.createElement("div");
  document.body.appendChild(e);
  const inst = widgetDef.factory(e, 200, 100);
  inst.renderValue({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<path data-key="a" data-vellum-id="g1" d="M180 80h5v5h-5z"/></svg>',
    elements: [{ key: "a" }],
    provenance: { on: "click", byId: { g1: [1] }, fields: ["wt"], values: [{ wt: 2.1 }] },
    options: { select: true }
  });
  const saved = { w: window.innerWidth, h: window.innerHeight };
  window.innerWidth = 1024; window.innerHeight = 768;
  e.getBoundingClientRect = () => ({ left: 800, top: 600, width: 200, height: 100, right: 1000, bottom: 700 });
  const node = e.querySelector('[data-key="a"]');
  node.getBoundingClientRect = () => ({ left: 980, top: 680, width: 5, height: 5, right: 985, bottom: 685 });
  const proto = window.HTMLElement.prototype;
  const dW = Object.getOwnPropertyDescriptor(proto, "offsetWidth"), dH = Object.getOwnPropertyDescriptor(proto, "offsetHeight");
  Object.defineProperty(proto, "offsetWidth", { configurable: true, get() { return this.classList.contains("vellumwidget-source") ? 300 : 0; } });
  Object.defineProperty(proto, "offsetHeight", { configurable: true, get() { return this.classList.contains("vellumwidget-source") ? 150 : 0; } });
  const ev = new window.MouseEvent("click", { bubbles: true, clientX: 982, clientY: 682 });
  Object.defineProperty(ev, "target", { value: node, enumerable: true });
  e.querySelector("svg").dispatchEvent(ev);
  Object.defineProperty(proto, "offsetWidth", dW); Object.defineProperty(proto, "offsetHeight", dH);
  window.innerWidth = saved.w; window.innerHeight = saved.h;
  const pop = e.querySelector(".vellumwidget-source");
  const l = parseFloat(pop.style.left), t = parseFloat(pop.style.top);
  ok(800 + l >= 0 && 800 + l + 300 <= 1024 && 600 + t >= 0 && 600 + t + 150 <= 768,
    "source popover: kept inside the window (left " + pop.style.left + ", top " + pop.style.top + ")");
  e.remove();
}

finish();
