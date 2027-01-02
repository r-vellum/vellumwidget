// Accessibility: screen-reader names, the keyboard cursor and the data table
// (srcts/features/a11y.ts).
"use strict";
const { ok, window, document, mount, svg2paths, finish } = require("./harness");

// A tip-less auto-keyed label reads its own text to a screen
// reader: a text mark's own text, a label box the unkeyed text anchored in it
// (from the SVG's coordinates: jsdom has no layout, as a hidden widget). A box
// whose text can't be found is left out of the traversal and the data table.
{
  const e = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
      '<g data-vellum-id="layer-1-bar-g1"><path data-key="p1-1:l1:1" d="M1 1h9v9z"/></g>' +
      '<g data-vellum-id="layer-2-text-g2"><text data-key="p1-1:l2:1" x="5" y="5">42</text></g>' +
      '<g data-vellum-id="layer-3-label-g3"><path data-key="p1-1:l3:1" d="M20 1h9v9z"/><path data-key="p1-1:l3:2" d="M40 1h9v9z"/></g>' +
      '<g data-vellum-id="layer-3-label-g4"><text x="4" y="5" transform="matrix(1 0 0 1 20 0)">b</text>' +
      '<text x="44" y="25">far</text></g></svg>',
    elements: [
      { key: "p1-1:l1:1", mark: "rect", tooltip: "bar a", x0: 1, y0: 1, x1: 10, y1: 10 },
      { key: "p1-1:l2:1", mark: "text", x0: 3, y0: 3, x1: 7, y1: 7 },
      { key: "p1-1:l3:1", mark: "roundrect", x0: 20, y0: 1, x1: 29, y1: 10 },
      { key: "p1-1:l3:2", mark: "roundrect", x0: 40, y0: 1, x1: 49, y1: 10 }
    ],
    options: { tooltip: true, hover: true, select: true, nearest: true, a11y: true }
  }).el;
  const txt = e.querySelector('[data-key="p1-1:l2:1"]');
  ok(txt.getAttribute("aria-label") === "42", "a tip-less text mark is named by its text (" + txt.getAttribute("aria-label") + ")");
  const box = e.querySelector('[data-key="p1-1:l3:1"]');
  ok(box.getAttribute("aria-label") === "b", "a label box is named by the text anchored in it, through its transform (" + box.getAttribute("aria-label") + ")");
  const lost = e.querySelector('[data-key="p1-1:l3:2"]');
  ok(!lost.hasAttribute("aria-label") && !lost.hasAttribute("tabindex"),
    "a label box whose text can't be found gets no key for a name and is not focusable");
  const ths = [].map.call(e.querySelectorAll("table.vellumwidget-data-table th[scope=row]"), (t) => t.textContent);
  ok(JSON.stringify(ths) === JSON.stringify(["bar 1", "42", "b"]),
    "the data table lists a tip-less label by its text and never by its made-up key (" + JSON.stringify(ths) + ")");
}

// Any other auto-keyed mark is named from its data, never its key:
// its kind and row, its place on each axis (a discrete level, a glyph's value,
// a bar's span) and its legend series.
{
  const e = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">' +
      '<g data-vellum-panel="panel-1-1"><g data-vellum-id="layer-1-bar-g1">' +
      '<path data-key="p1-1:l1:1" d="M10 50h20v50h-20z"/><path data-key="p1-1:l1:2" d="M60 0h20v100h-20z"/></g>' +
      '<g data-vellum-id="layer-2-point-g2"><circle data-key="p1-1:l2:1" cx="20" cy="50" r="2"/>' +
      '<circle data-key="p1-1:l2:2" cx="70" cy="40" r="2"/></g></g></svg>',
    elements: [
      { key: "p1-1:l1:1", mark: "rect", x0: 10, y0: 50, x1: 30, y1: 100, legend: "fill:u" },
      { key: "p1-1:l1:2", mark: "rect", x0: 60, y0: 0, x1: 80, y1: 100, legend: "fill:v" },
      { key: "p1-1:l2:1", mark: "point", x0: 18, y0: 48, x1: 22, y1: 52 },
      { key: "p1-1:l2:2", mark: "point", tooltip: "Beta", x0: 68, y0: 38, x1: 72, y1: 42 }
    ],
    panels: [{
      name: "panel-1-1", px0: 0, py0: 0, px1: 100, py1: 100,
      x: { type: "discrete", transform: "identity", aes: "x", data_lo: 0.5, data_hi: 2.5, native_lo: 0.5, native_hi: 2.5, levels: ["a", "b"] },
      y: { type: "continuous", transform: "identity", aes: "y", data_lo: 0, data_hi: 10, native_lo: 0, native_hi: 10 }
    }],
    options: { tooltip: true, hover: true, select: true, nearest: true, a11y: true }
  }).el;
  const name = (k) => e.querySelector('[data-key="' + k + '"]').getAttribute("aria-label");
  ok(name("p1-1:l1:1") === "bar 1, x a, y 0 to 5, fill u", "a key-less bar is named from its data (" + name("p1-1:l1:1") + ")");
  ok(name("p1-1:l1:2") === "bar 2, x b, y 0 to 10, fill v", "the second bar (" + name("p1-1:l1:2") + ")");
  ok(name("p1-1:l2:1") === "point 1, x a, y 5", "a key-less point reads its value (" + name("p1-1:l2:1") + ")");
  ok(name("p1-1:l2:2") === "Beta", "a tooltip still names its mark");
  const rows = [].map.call(e.querySelectorAll("table.vellumwidget-data-table tr"), (r) => [].map.call(r.children, (c) => c.textContent));
  const flat = [].concat.apply([], rows);
  ok(!flat.some((t) => /p1-1:l\d+:\d+/.test(t)), "no data-table cell shows a made-up key (" + JSON.stringify(rows) + ")");
  ok(JSON.stringify(rows[4]) === JSON.stringify(["point 2, x b, y 6", "Beta"]),
    "a mark with a tooltip is listed by its data, described by its tooltip (" + JSON.stringify(rows[4]) + ")");
}

// A rect is named by the plot mark that drew it (a heatmap's tiles are no
// bars), and marks of a kind two layers share name their layer too; a
// legend series reads as the aesthetic its tag names ("color" or "fill").
{
  const e = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">' +
      '<g data-vellum-panel="panel-1-1"><g data-vellum-id="layer-1-tile-g1">' +
      '<path data-key="p1-1:l1:1" d="M0 50h50v50h-50z"/></g>' +
      '<g data-vellum-id="layer-2-rect-g1"><path data-key="p1-1:l2:1" d="M50 0h50v50h-50z"/></g>' +
      '<g data-vellum-id="layer-3-point-g1"><circle data-key="p1-1:l3:1" cx="25" cy="75" r="2"/></g>' +
      '<g data-vellum-id="layer-4-point-g1"><circle data-key="p1-1:l4:1" cx="75" cy="25" r="2"/></g>' +
      '<g data-vellum-id="layer-5-line-g1"><path data-key="p1-1:l5:1" d="M0 0L100 100"/></g></g></svg>',
    elements: [
      { key: "p1-1:l1:1", mark: "rect", x0: 0, y0: 50, x1: 50, y1: 100, legend: "fill:u" },
      { key: "p1-1:l2:1", mark: "rect", x0: 50, y0: 0, x1: 100, y1: 50, legend: "color:v" },
      { key: "p1-1:l3:1", mark: "point", x0: 23, y0: 73, x1: 27, y1: 77 },
      { key: "p1-1:l4:1", mark: "point", x0: 73, y0: 23, x1: 77, y1: 27 },
      { key: "p1-1:l5:1", mark: "line", x0: 0, y0: 0, x1: 100, y1: 100 }
    ],
    panels: [{
      name: "panel-1-1", px0: 0, py0: 0, px1: 100, py1: 100,
      x: { type: "discrete", transform: "identity", aes: "x", data_lo: 0.5, data_hi: 2.5, native_lo: 0.5, native_hi: 2.5, levels: ["a", "b"] },
      y: { type: "discrete", transform: "identity", aes: "y", data_lo: 0.5, data_hi: 2.5, native_lo: 0.5, native_hi: 2.5, levels: ["p", "q"] }
    }],
    options: { tooltip: true, hover: true, select: true, nearest: true, a11y: true }
  }).el;
  const name = (k) => e.querySelector('[data-key="' + k + '"]').getAttribute("aria-label");
  ok(name("p1-1:l1:1") === "tile 1, x a, y p, fill u", "a heatmap tile is named a tile, its fill series 'fill' (" + name("p1-1:l1:1") + ")");
  ok(name("p1-1:l2:1") === "rect 1, x b, y q, color v", "a mark_rect() rect is a rect, a colour series 'color' (" + name("p1-1:l2:1") + ")");
  ok(name("p1-1:l3:1") === "point 1, layer 3, x a, y p" && name("p1-1:l4:1") === "point 1, layer 4, x b, y q",
    "points of two layers name their layer (" + name("p1-1:l3:1") + " / " + name("p1-1:l4:1") + ")");
  ok(/^line 1(,|$)/.test(name("p1-1:l5:1")), "a kind only one layer has names no layer (" + name("p1-1:l5:1") + ")");
}

// On a log axis a small value keeps its digits (a step from
// the data span would round 10 to 0 on a 1 to 1e6 axis).
{
  const e = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">' +
      '<g data-vellum-panel="panel-1-1"><g data-vellum-id="layer-1-point-g1">' +
      '<circle data-key="p1-1:l1:1" cx="8.333" cy="50" r="1"/><circle data-key="p1-1:l1:2" cx="16.667" cy="50" r="1"/>' +
      '<circle data-key="p1-1:l1:3" cx="83.333" cy="50" r="1"/></g></g></svg>',
    elements: [
      { key: "p1-1:l1:1", mark: "point", x0: 7.333, y0: 49, x1: 9.333, y1: 51 },
      { key: "p1-1:l1:2", mark: "point", x0: 15.667, y0: 49, x1: 17.667, y1: 51 },
      { key: "p1-1:l1:3", mark: "point", x0: 82.333, y0: 49, x1: 84.333, y1: 51 }
    ],
    panels: [{
      name: "panel-1-1", px0: 0, py0: 0, px1: 100, py1: 100,
      x: { type: "continuous", transform: "log10", aes: "x", data_lo: 1, data_hi: 1e6, native_lo: 0, native_hi: 6 },
      y: { type: "continuous", transform: "identity", aes: "y", data_lo: 0, data_hi: 10, native_lo: 0, native_hi: 10 }
    }],
    options: { tooltip: true, hover: true, select: true, a11y: true }
  }).el;
  const name = (k) => e.querySelector('[data-key="' + k + '"]').getAttribute("aria-label");
  ok(name("p1-1:l1:1") === "point 1, x 3.162, y 5" && name("p1-1:l1:2") === "point 2, x 10, y 5" && name("p1-1:l1:3") === "point 3, x 100000, y 5",
    "log-axis values keep their digits (" + [1, 2, 3].map((i) => name("p1-1:l1:" + i)).join(" / ") + ")");
}

// ===================== accessibility (a11y): SR + keyboard =====================
{
  const elA11y = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
      '<path data-key="x" d="M1 1h9v9z"/><path data-key="y" d="M40 1h9v9z"/></svg>',
    elements: [
      { key: "x", tooltip: "Point <b>X</b>", x0: 1, y0: 1, x1: 10, y1: 10 },
      { key: "y", tooltip: "Point Y", x0: 40, y0: 1, x1: 49, y1: 10 }
    ],
    options: {
      tooltip: true, hover: true, select: true, brush: true, zoom: true, toolbar: true,
      nearest: true, a11y: true, selectMode: "multiple"
    }
  }).el;
  const svgA = elA11y.querySelector("svg");
  const xNode = elA11y.querySelector('[data-key="x"]');
  const yNode = elA11y.querySelector('[data-key="y"]');

  ok(svgA.getAttribute("role") === "graphics-document", "a11y: svg is a graphics-document (not role=img)");
  ok(svgA.getAttribute("aria-roledescription") === "interactive chart", "a11y: svg has an interactive-chart roledescription");
  ok(svgA.getAttribute("aria-label") === "Interactive chart", "a11y: svg gets a generic name when none supplied");
  ok(xNode.getAttribute("role") === "graphics-symbol", "a11y: a mark is a graphics-symbol");
  ok(xNode.getAttribute("aria-label") === "Point X", "a11y: mark aria-label is its tooltip with tags stripped");
  ok(xNode.getAttribute("tabindex") === "0", "a11y: first mark holds the roving tabindex (0)");
  ok(yNode.getAttribute("tabindex") === "-1", "a11y: other marks are -1 (roving tabindex)");

  const live = elA11y.querySelector('[aria-live="polite"]');
  ok(!!live, "a11y: an aria-live announcer is present");
  const table = elA11y.querySelector("table.vellumwidget-data-table");
  ok(!!table, "a11y: a hidden data table is present");
  ok(table.querySelectorAll("tr").length === 3, "a11y: data table has a header + one row per mark");
  ok(table.textContent.indexOf("Point Y") !== -1, "a11y: data table lists a mark's description");

  // focus a mark -> announced, focus ring on
  xNode.dispatchEvent(new window.FocusEvent("focusin", { bubbles: true }));
  ok(xNode.classList.contains("vellumwidget-focus"), "a11y: focusing a mark draws the focus ring");
  ok(live.textContent === "Point X", "a11y: focusing a mark announces its label");
  // focus leaving the marks ends the traversal; moving to another mark does not
  xNode.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true, relatedTarget: yNode }));
  ok(xNode.classList.contains("vellumwidget-focus"), "a11y: focus moving to another mark keeps the traversal");
  xNode.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
  ok(!xNode.classList.contains("vellumwidget-focus"), "a11y: focus leaving the marks clears the focus ring");
  xNode.dispatchEvent(new window.FocusEvent("focusin", { bubbles: true }));

  // ArrowRight -> roving tabindex moves to the next mark
  svgA.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  ok(yNode.getAttribute("tabindex") === "0" && xNode.getAttribute("tabindex") === "-1",
    "a11y: ArrowRight moves the roving tabindex to the next mark");
  ok(live.textContent === "Point Y", "a11y: arrow navigation announces the newly focused mark");

  // Enter -> selects the focused mark, announced
  svgA.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  ok(yNode.classList.contains("vellumwidget-selected"), "a11y: Enter selects the focused mark");
  ok(live.textContent.indexOf("selected") !== -1, "a11y: selection is announced");
  // Ctrl/Cmd + Enter still toggles the focused mark (selecting without
  // following a link); Alt + arrow is left to the browser
  svgA.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
  ok(!yNode.classList.contains("vellumwidget-selected"), "a11y: Ctrl+Enter toggles the focused mark's selection off");
  svgA.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
  ok(yNode.classList.contains("vellumwidget-selected"), "a11y: Ctrl+Enter selects the focused mark");
  svgA.dispatchEvent(new window.KeyboardEvent("keydown", { key: " ", metaKey: true, bubbles: true }));
  ok(!yNode.classList.contains("vellumwidget-selected"), "a11y: Cmd+Space toggles the focused mark");
  const altNav = new window.KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, bubbles: true, cancelable: true });
  svgA.dispatchEvent(altNav);
  ok(yNode.getAttribute("tabindex") === "0" && !altNav.defaultPrevented, "a11y: Alt+ArrowLeft is left to the browser");

  // a11y OFF -> no chart role override, no focusable marks, no table
  const elOff = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 30" role="img"><path data-key="x" d="M1 1h9v9z"/></svg>',
    elements: [{ key: "x", tooltip: "X", x0: 1, y0: 1, x1: 10, y1: 10 }],
    options: { tooltip: true, hover: true, select: true, a11y: false, selectMode: "multiple" }
  }).el;
  ok(elOff.querySelector("svg").getAttribute("role") === "img", "a11y off: svg role is left untouched");
  ok(elOff.querySelector('[data-key="x"]').getAttribute("tabindex") === null, "a11y off: marks are not focusable");
  ok(!elOff.querySelector("table.vellumwidget-data-table"), "a11y off: no data table is built");

  // as_widget(alt=) must win over vellum's inherited <title>/<desc>: vellum labels
  // the SVG with aria-labelledby, which outranks aria-label, so the widget must
  // drop it for the explicit alt to become the accessible name.
  const elAlt = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 30" role="img" aria-labelledby="p-t p-d">' +
      '<title id="p-t">Auto title</title><desc id="p-d">Auto description.</desc>' +
      '<path data-key="x" d="M1 1h9v9z"/></svg>',
    elements: [{ key: "x", tooltip: "X", x0: 1, y0: 1, x1: 10, y1: 10 }],
    options: { tooltip: true, hover: true, select: true, a11y: true, alt: "My explicit alt.", selectMode: "multiple" }
  }).el;
  const svgAlt = elAlt.querySelector("svg");
  ok(svgAlt.getAttribute("aria-label") === "My explicit alt.", "alt: explicit alt becomes the aria-label");
  ok(svgAlt.getAttribute("aria-labelledby") === null, "alt: vellum's aria-labelledby is removed so alt wins the accessible name");

  // roving tabindex skips marks hidden by a cross-filter. Drive the real filter
  // path (_call("filter", showKeys)) rather than poking the class, so the runtime's
  // filtered-key state (which the skip now consults) is populated.
  const { el: elFdiv, inst: instF, svg: svgF } = mount({
    svg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 30">' +
      '<path data-key="a" d="M1 1h9v9z"/><path data-key="b" d="M30 1h9v9z"/><path data-key="c" d="M60 1h9v9z"/></svg>',
    elements: [
      { key: "a", tooltip: "A", x0: 1, y0: 1, x1: 10, y1: 10 },
      { key: "b", tooltip: "B", x0: 30, y0: 1, x1: 39, y1: 10 },
      { key: "c", tooltip: "C", x0: 60, y0: 1, x1: 69, y1: 10 }
    ],
    options: { tooltip: true, hover: true, select: true, a11y: true, selectMode: "multiple" }
  });
  const aN = elFdiv.querySelector('[data-key="a"]');
  const bN = elFdiv.querySelector('[data-key="b"]');
  const cN = elFdiv.querySelector('[data-key="c"]');
  instF._call("filter", ["a", "c"]); // cross-filter hiding "b"
  ok(bN.classList.contains("vellumwidget-filtered"), "a11y: filter hides 'b' via the real filter path");
  aN.dispatchEvent(new window.FocusEvent("focusin", { bubbles: true })); // cursor on "a"
  svgF.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  ok(cN.getAttribute("tabindex") === "0" && bN.getAttribute("tabindex") !== "0",
    "a11y: ArrowRight skips a cross-filtered (hidden) mark");
}

// The data table lists at most 500 marks, then a row counting the rest; the
// keyboard traversal still reaches every mark.
{
  const n = 620;
  let paths = "";
  const els = [];
  for (let i = 0; i < n; i++) {
    const x = (i % 31) * 3, y = Math.floor(i / 31) * 3;
    paths += '<path data-key="m' + i + '" d="M' + x + " " + y + 'h2v2z"/>';
    els.push({ key: "m" + i, tooltip: "Mark " + i, x0: x, y0: y, x1: x + 2, y1: y + 2 });
  }
  const { el } = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 70">' + paths + "</svg>",
    elements: els,
    options: { tooltip: true, hover: true, select: true, a11y: true, selectMode: "multiple" }
  });
  const table = el.querySelector("table.vellumwidget-data-table");
  const rows = table.querySelectorAll("tr");
  ok(rows.length === 1 + 500 + 1, "data table: a header, 500 marks and a summary row (" + rows.length + " rows)");
  ok(table.querySelector("caption").textContent === "Data table, first 500 of 620 marks",
    "data table: the caption says how many marks it lists");
  const last = rows[rows.length - 1];
  ok(last.children[0].textContent === "120 more" && /arrow keys/.test(last.children[1].textContent),
    "data table: the summary row counts the marks left out and points to the keyboard traversal");
  ok(table.textContent.indexOf("Mark 499") !== -1 && table.textContent.indexOf("Mark 500") === -1,
    "data table: the first 500 marks are listed, in order");
  ok(el.querySelectorAll('[role="graphics-symbol"]').length === n, "data table: every mark stays focusable");
  // the arrow keys reach the marks past the table's 500
  const m499 = el.querySelector('[data-key="m499"]'), m500 = el.querySelector('[data-key="m500"]');
  m499.dispatchEvent(new window.FocusEvent("focusin", { bubbles: true }));
  el.querySelector("svg").dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  ok(m500.getAttribute("tabindex") === "0" && m499.getAttribute("tabindex") === "-1",
    "data table: ArrowRight from mark 499 moves the roving tabindex to mark 500");
  const short = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 70">' + paths + "</svg>",
    elements: els.slice(0, 500),
    options: { tooltip: true, hover: true, select: true, a11y: true, selectMode: "multiple" }
  }).el.querySelector("table.vellumwidget-data-table");
  ok(short.querySelectorAll("tr").length === 501 && short.querySelector("caption").textContent === "Data table",
    "data table: 500 marks are all listed, with no summary row");
}

// A re-render keeps keyboard focus on the mark that had it.
{
  const P = { svg: svg2paths, elements: [{ key: "x", tooltip: "X", x0: 1, y0: 1, x1: 10, y1: 10 }, { key: "y", tooltip: "Y", x0: 40, y0: 1, x1: 49, y1: 10 }], options: { hover: true, a11y: true } };
  const m = mount(P);
  m.el.querySelector('[data-key="y"]').focus();
  m.inst.renderValue(P);
  const a = document.activeElement, ny = m.el.querySelector('[data-key="y"]');
  ok(a === ny && ny.getAttribute("tabindex") === "0" && m.el.querySelector('[data-key="x"]').getAttribute("tabindex") === "-1",
    "a11y: a re-render moves focus and the roving tabindex to the focused mark's new node");
  m.el.querySelector("svg").dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  ok(ny.classList.contains("vellumwidget-focus") === false && document.activeElement === m.el.querySelector('[data-key="x"]'),
    "a11y: the restored mark is the keyboard cursor (an arrow key moves on from it)");
  // A mark the new scene lacks: focus is not forced anywhere.
  m.inst.renderValue({ svg: svg2paths, elements: [{ key: "y", tooltip: "Y", x0: 40, y0: 1, x1: 49, y1: 10 }], options: { hover: true, a11y: true } });
  ok(!m.el.contains(document.activeElement) && m.el.querySelector('[data-key="y"]').getAttribute("tabindex") === "0",
    "a11y: without the focused mark in the new scene the first mark takes the tabindex");
}

finish();
