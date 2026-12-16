// Click-to-source: inspect_source() payloads, the popover and per-mark source
// tables (srcts/features/source.ts).
"use strict";
const { ok, untype, window, document, HTMLWidgets, widgetDef, T, mount, finish } = require("./harness");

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

finish();
