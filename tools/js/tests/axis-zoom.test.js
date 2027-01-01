// Axis-aware zoom: re-ticked axes, constant-size marks, furniture and
// overlapping panels (srcts/features/axisZoom.ts).
"use strict";
const { ok, window, T, mount, fireOn, finish } = require("./harness");

// ===================== axis-aware zoom (#3) =====================
// Pure re-tick helpers (nice numbers, formatting, the T / T-inv seam), then the
// DOM wiring: a pannable linear panel gets a transformed pan group + re-ticked
// axes; non-linear / raster / multi-panel scenes fall back to viewBox zoom.
{
  // niceTicks: 1/2/5 * 10^k steps covering the range.
  ok(JSON.stringify(T.niceTicks(0, 100, 5)) === JSON.stringify([0, 20, 40, 60, 80, 100]),
    "niceTicks: [0,100] -> step 20");
  ok(JSON.stringify(T.niceTicks(1.31, 5.62, 5)) === JSON.stringify([2, 3, 4, 5]),
    "niceTicks: expanded mtcars-wt range -> 2,3,4,5 (matches vellum)");
  ok(T.niceTicks(5, 5, 5).length === 0 && T.niceTicks(NaN, 1, 5).length === 0,
    "niceTicks: degenerate/empty ranges yield no ticks");
  // fmtTick: decimals from the step, trailing zeros trimmed.
  ok(T.fmtTick(2, 1) === "2" && T.fmtTick(2.5, 0.5) === "2.5" && T.fmtTick(0, 20) === "0" && T.fmtTick(0.2, 0.2) === "0.2",
    "fmtTick: step-appropriate decimals, zeros trimmed");
  // viewToPan / panToView: T maps vb -> vb0, its inverse recovers the point.
  const vb0 = { x: 0, y: 0, w: 200, h: 100 };
  const vb = { x: 50, y: 25, w: 100, h: 50 }; // zoomed 2x, centred
  const t = T.viewToPan(vb, vb0);
  ok(Math.abs(t.sx - 2) < 1e-9 && Math.abs(t.sy - 2) < 1e-9, "viewToPan: 2x zoom -> scale 2");
  ok(Math.abs(t.tx - -100) < 1e-9 && Math.abs(t.ty - -50) < 1e-9, "viewToPan: translate offsets the scaled origin");
  const back = T.panToView(vb, vb0, t.sx * 130 + t.tx, t.sy * 40 + t.ty);
  ok(Math.abs(back.x - 130) < 1e-9 && Math.abs(back.y - 40) < 1e-9, "panToView: inverts T (device px under a base point)");
  ok(T.dataToNative({ transform: "log10" }, 1000) === 3 && T.dataToNative({ transform: "identity" }, 7) === 7,
    "dataToNative: forward transform (inverse of nativeToData)");

  // A synthetic pannable linear cartesian scene, mirroring vellumplot's SVG shape.
  const linPanels = {
    name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
  };
  const linSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)">' +
    '<g data-vellum-pan="panel-1-1">' +
    '<g role="grid"><path d="M0 0 L0 80" stroke="#ffffff" stroke-width="1"/></g>' +
    '<path data-key="a" d="M100 50h2v2z"/></g></g>' +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" fill="#333333" font-family="sans-serif" font-size="12">50</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" fill="#333333" font-family="sans-serif" font-size="12">25</text></g>' +
    '<g data-vellum-panel="axis-title-x"><text>wt</text></g></svg>';
  function mountAZ(opts, svgStr, panels, panelRects) {
    return mount({
      svg: svgStr || linSvg,
      elements: { key: ["a"], x0: [100], y0: [50], x1: [102], y1: [52] },
      panels: panels === undefined ? linPanels : panels,
      panelRects: panelRects,
      options: Object.assign({ hover: true, select: true, zoom: true, selectMode: "multiple" }, opts)
    }, 200, 100);
  }

  // off by default: no transform, static axes visible, viewBox zoom stands.
  const off = mountAZ({ axisZoom: false });
  ok(off.inst._test.axisZoomActive() === false, "axis_zoom: inactive by default");
  ok(off.inst._test.staticAxesHidden() === false, "axis_zoom: vellum's axes/gridlines stay visible when off");

  // on with a linear cartesian pannable panel: active, axes hidden, re-ticked.
  const on = mountAZ({ axisZoom: true });
  ok(on.inst._test.axisZoomActive() === true, "axis_zoom: active for a single linear cartesian pannable panel");
  ok(on.inst._test.staticAxesHidden() === true, "axis_zoom: vellum's static axes + gridlines are hidden");
  ok(on.inst._test.panTransform() && /^matrix\(/.test(on.inst._test.panTransform()), "axis_zoom: pan group carries a matrix transform");
  const labels0 = on.inst._test.retickLabels();
  ok(labels0.length > 0, "axis_zoom: re-ticked axis labels are drawn at the full view");
  ok(on.inst._test.retickGridCount() > 0, "axis_zoom: re-ticked gridlines are drawn");
  // the base viewBox is held fixed at vb0 (the scene frame doesn't move)
  ok(on.el.querySelector("svg").getAttribute("viewBox") === "0 0 200 100", "axis_zoom: base viewBox stays at vb0");

  // zoom in (via the test seam): the pan group scales up and the axes re-tick to
  // the narrower visible range (a denser/shifted label set).
  on.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 });
  const tm = /matrix\(([-\d.eE]+)/.exec(on.inst._test.panTransform());
  ok(tm && Math.abs(parseFloat(tm[1]) - 2) < 1e-6, "axis_zoom: zooming to a half-size view scales the pan group 2x");
  ok(on.el.querySelector("svg").getAttribute("viewBox") === "0 0 200 100", "axis_zoom: viewBox still fixed after zoom (only the data region moved)");
  const labelsZ = on.inst._test.retickLabels().map((l) => l.text);
  // visible x data now [25,75] (px 50..150 -> data via the panel affine): ticks 30..70
  ok(labelsZ.indexOf("30") >= 0 && labelsZ.indexOf("70") >= 0 && labelsZ.indexOf("0") < 0,
    "axis_zoom: re-ticked to the zoomed-in visible data range");

  // reset restores identity transform + the full-range ticks.
  on.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 });
  const tmR = /matrix\(([-\d.eE]+)/.exec(on.inst._test.panTransform());
  ok(tmR && Math.abs(parseFloat(tmR[1]) - 1) < 1e-6, "axis_zoom: reset to full view -> identity scale");

  // vellumplot scopes axis names by cell and inset in a composition
  // ("cell-2-inset-1-axis-x-3"); they are found as the unscoped ones are.
  {
    const scoped = linSvg
      .replace(/"panel-1-1"/g, '"cell-2-inset-1-panel-1-1"')
      .replace('"axis-x-3"', '"cell-2-inset-1-axis-x-3"')
      .replace('"axis-y-1"', '"cell-2-inset-1-axis-y-1"')
      .replace('"axis-title-x"', '"cell-2-inset-1-axis-title-x"');
    const sp = Object.assign({}, linPanels, { name: "cell-2-inset-1-panel-1-1" });
    const sz = mountAZ({ axisZoom: true }, scoped, [sp]);
    ok(sz.inst._test.axisZoomActive() === true, "scoped axis names: axis zoom is active");
    ok(sz.inst._test.staticAxesHidden() === true, "scoped axis groups are hidden under axis zoom");
    const unscopedN = on.inst._test.retickLabels().length;
    ok(unscopedN > 0 && sz.inst._test.retickLabels().length === unscopedN,
      "scoped axis groups anchor the re-ticked labels as unscoped ones do");
  }

  // At deep zoom the re-ticked y labels ("25.0002") outgrow the static
  // ones ("25"); the y title moves out by the difference, never past the canvas
  // edge, and goes back home when the labels fit again. (jsdom has no text
  // layout, so widths come from the 0.6 em per character fallback.)
  {
    const tPanels = Object.assign({}, linPanels, { px0: 80 });
    const tSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)">' +
      '<g data-vellum-pan="panel-1-1">' +
      '<g role="grid"><path d="M0 0 L0 80" stroke="#ffffff" stroke-width="1"/></g>' +
      '<path data-key="a" d="M100 50h2v2z"/></g></g>' +
      '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 80 90)" fill="#333333" font-family="sans-serif" font-size="12">50</text></g>' +
      '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 80 50)" fill="#333333" font-family="sans-serif" font-size="12" text-anchor="end">25</text></g>' +
      '<g data-vellum-panel="axis-title-y"><text x="40" y="50" transform="rotate(-90 40 50)" font-size="12" text-anchor="middle" dominant-baseline="central">y</text></g></svg>';
    const tz = mountAZ({ axisZoom: true, maxZoom: 1e6 }, tSvg, tPanels);
    ok(tz.inst._test.axisZoomActive() === true, "the titled fixture is axis-zoomable");
    const title = () => tz.el.querySelector('[data-vellum-panel="axis-title-y"] text');
    const shiftOf = () => {
      const m = /^translate\(([-\d.eE]+) 0\)/.exec(title().getAttribute("transform") || "");
      return m ? parseFloat(m[1]) : 0;
    };
    ok(shiftOf() === 0 && title().getAttribute("transform") === "rotate(-90 40 50)",
      "at the full view the y title keeps its static place");
    // a moderate zoom: labels like "24.5" (4 chars vs 2) need 2 * 0.6 * 12 = 14.4 px
    tz.inst._test.setView({ x: 90, y: 49, w: 2, h: 1 });
    const labs = tz.inst._test.retickLabels().map((l) => l.text);
    const wide = Math.max.apply(null, labs.filter((t) => t.indexOf(".") >= 0).map((t) => t.length));
    ok(wide > 2, "the zoomed y axis re-ticks to longer labels (" + labs.join(",") + ")");
    const sh = shiftOf();
    ok(sh < 0, "the y title moves left when the labels grow (" + sh + ")");
    ok(/rotate\(-90 40 50\)$/.test(title().getAttribute("transform")),
      "the title keeps its own rotation after the shift");
    // deep zoom: the shift is capped at the title's room (40 - 6 = 34 px)
    tz.inst._test.setView({ x: 90, y: 49.99, w: 0.0002, h: 0.0001 });
    ok(shiftOf() >= -34 - 1e-6 && shiftOf() < sh, "the shift grows with the labels but stops at the canvas edge (" + shiftOf() + ")");
    tz.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 });
    ok(title().getAttribute("transform") === "rotate(-90 40 50)", "back at the full view the title returns home");

    // With a browser measure, a label text is measured once per render and
    // every measure of a frame reads labels that are all in the layer, so
    // the frame lays out once; a guessed width (no layout) is not kept.
    const proto = window.SVGElement.prototype;
    let reads = 0, loose = 0;
    proto.getComputedTextLength = function () {
      reads++;
      if (!this.isConnected) loose++;
      return (this.textContent || "").length * 7;
    };
    try {
      tz.inst._test.setView({ x: 90, y: 49, w: 2, h: 1 });
      const first = reads;
      ok(first > 0 && loose === 0, "a fresh label is measured in the layer (" + first + " reads)");
      const shMeasured = shiftOf();
      tz.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 });
      tz.inst._test.setView({ x: 90, y: 49, w: 2, h: 1 });
      ok(shiftOf() === shMeasured, "a cached width moves the title as the measure did (" + shMeasured + ")");
      reads = 0;
      tz.inst._test.setView({ x: 90.5, y: 49, w: 2, h: 1 });
      ok(reads === 0, "panning over labels already measured reads no widths (" + reads + ")");
      // a web font that loads later: the widths are measured afresh
      const doc = window.document;
      const hadFonts = Object.prototype.hasOwnProperty.call(doc, "fonts");
      const fontSet = new window.EventTarget();
      Object.defineProperty(doc, "fonts", { configurable: true, value: fontSet });
      try {
        const tf = mountAZ({ axisZoom: true, maxZoom: 1e6 }, tSvg, tPanels);
        tf.inst._test.setView({ x: 90, y: 49, w: 2, h: 1 });
        tf.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 });
        reads = 0;
        tf.inst._test.setView({ x: 90, y: 49, w: 2, h: 1 });
        const cached = reads;
        fontSet.dispatchEvent(new window.Event("loadingdone"));
        reads = 0;
        tf.inst._test.setView({ x: 90.5, y: 49, w: 2, h: 1 });
        ok(cached === 0 && reads > 0, "after a web font loads the labels are measured again (" + cached + " then " + reads + " reads)");
      } finally {
        if (!hadFonts) delete doc.fonts;
      }
    } finally {
      delete proto.getComputedTextLength;
    }
    tz.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 });
  }

  // When the shift is capped (a title with little room, near the canvas
  // edge), the y labels are re-ticked with fewer decimals -- a coarser step,
  // still exact and distinct -- until they fit or two ticks would not stay in
  // view. Here the title has 12 - 6 = 6 px of room; "24.5" (4 chars) needs
  // 2 * 7.2 = 14.4 px beyond the static "25", so the axis drops to whole numbers.
  {
    const ePanels = Object.assign({}, linPanels, { px0: 80 });
    const eSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)">' +
      '<g data-vellum-pan="panel-1-1">' +
      '<g role="grid"><path d="M0 0 L0 80" stroke="#ffffff" stroke-width="1"/></g>' +
      '<path data-key="a" d="M100 50h2v2z"/></g></g>' +
      '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 80 90)" fill="#333333" font-family="sans-serif" font-size="12">50</text></g>' +
      '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 80 50)" fill="#333333" font-family="sans-serif" font-size="12" text-anchor="end">25</text></g>' +
      '<g data-vellum-panel="axis-title-y"><text x="12" y="50" transform="rotate(-90 12 50)" font-size="12" text-anchor="middle" dominant-baseline="central">y</text></g></svg>';
    const ez = mountAZ({ axisZoom: true, maxZoom: 1e6 }, eSvg, ePanels);
    const yLabs = () => ez.inst._test.retickLabels().filter((l) => l.x < 80).map((l) => l.text);
    const wide = (labs) => Math.max.apply(null, labs.map((s) => s.length));
    // a view spanning ~2.5 y units: the plain re-tick would be 0.5 steps
    ez.inst._test.setView({ x: 90, y: 44, w: 10, h: 5 });
    const trimmed = yLabs();
    ok(trimmed.length >= 2 && trimmed.every((s) => /^\d+$/.test(s)),
      "a capped shift trims the y labels to whole numbers (" + trimmed.join(",") + ")");
    ok(new Set(trimmed).size === trimmed.length, "the trimmed labels stay distinct");
    // the same view with room for the title keeps the finer labels
    const roomy = mountAZ({ axisZoom: true, maxZoom: 1e6 }, eSvg.replace(/x="12" y="50" transform="rotate\(-90 12 50\)"/, 'x="60" y="50" transform="rotate(-90 60 50)"'), ePanels);
    roomy.inst._test.setView({ x: 90, y: 44, w: 10, h: 5 });
    const fine = roomy.inst._test.retickLabels().filter((l) => l.x < 80).map((l) => l.text);
    ok(fine.some((s) => s.indexOf(".") >= 0) && fine.length > trimmed.length,
      "with room to move the title, the finer labels stay (" + fine.join(",") + ")");
    // a deep zoom where no coarser step leaves two ticks keeps the exact labels
    ez.inst._test.setView({ x: 90, y: 49.99, w: 0.0002, h: 0.0001 });
    const deep = yLabs();
    ok(deep.length >= 2 && wide(deep) > 4 && new Set(deep).size === deep.length,
      "when trimming would leave under two ticks the labels keep their precision (" + deep.join(",") + ")");
    ez.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 });
    ok(yLabs().length >= 2, "back at the full view the axis re-ticks as before (" + yLabs().join(",") + ")");
  }

  // fallback: an axis the re-ticker can't follow declines axis_zoom.
  const symPanels = Object.assign({}, linPanels, {
    x: { type: "continuous", transform: "symlog", data_lo: -10, data_hi: 10, native_lo: -1, native_hi: 1 }
  });
  ok(mountAZ({ axisZoom: true }, linSvg, symPanels).inst._test.axisZoomActive() === false,
    "axis_zoom: a custom-transform axis without static breaks falls back to viewBox zoom");
  // A described panel with no pannable group is skipped; the others zoom
  const ghost = mountAZ({ axisZoom: true }, linSvg, [linPanels, Object.assign({}, linPanels, { name: "panel-1-2" })]);
  ok(ghost.inst._test.axisZoomActive() === true && ghost.inst._test.panTransforms().length === 1,
    "axis_zoom: a described panel with no pannable group is skipped");
  // In a partial zoom, an axis group whose labels all thinned away
  // (no text, only tick marks) is matched to its panel by geometry and hidden
  // with the zoomed panel's axes; the skipped panel's keeps its marks. The
  // skipped panel's rect comes from the payload, so a blank panel
  // background (no rect drawn) changes nothing.
  for (const bg of ['<path d="M220 10 L380 10 L380 90 L220 90 Z" fill="#ebebeb"/>', ""]) {
    const what = bg ? "" : " (blank panel background)";
    const thinSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100">' +
      '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)"><g data-vellum-pan="panel-1-1">' +
      '<path data-key="a" d="M100 50h2v2z"/></g></g>' +
      '<g data-vellum-panel="panel-1-2" clip-path="url(#c1)"><g data-vellum-pan="panel-1-2">' +
      bg + '<path d="M300 50h2v2z"/></g></g>' +
      '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" fill="#333333" font-family="sans-serif" font-size="12">50</text></g>' +
      '<g data-vellum-panel="axis-y-1"><path class="thin-y" d="M16 30 L20 30 M16 60 L20 60" stroke="#333333"/></g>' +
      '<g data-vellum-panel="axis-y-1-3"><path class="other-y" d="M216 30 L220 30 M216 60 L220 60" stroke="#333333"/></g>' +
      '<g data-vellum-panel="axis-title-x"><text>wt</text></g></svg>';
    const rects = { name: ["panel-1-1", "panel-1-2"], px0: [20, 220], py0: [10, 10], px1: [180, 380], py1: [90, 90] };
    const thin = mountAZ({ axisZoom: true }, thinSvg, [linPanels], rects);
    ok(thin.inst._test.axisZoomActive() === true && thin.inst._test.panTransforms().length === 1,
      "the described panel zooms, the undescribed one is skipped" + what);
    const ty = thin.el.querySelector(".thin-y").parentNode;
    const oy = thin.el.querySelector(".other-y").parentNode;
    ok(ty.style.display === "none",
      "a label-less axis group beside the zoomed panel is hidden with its axes" + what);
    ok(oy.style.display !== "none",
      "the skipped panel's label-less axis group stays" + what);
  }
  // a scene with no pan group (no viewport marked pannable, as in a hand-built
  // vellum scene) also declines.
  const noPanSvg = linSvg.replace('<g data-vellum-pan="panel-1-1">', "").replace("</g></g>", "</g>");
  ok(mountAZ({ axisZoom: true }, noPanSvg).inst._test.axisZoomActive() === false,
    "axis_zoom: a scene with no pannable group falls back to viewBox zoom");
  // a void panel (a graph's aspect-locked layout / theme_void: no static axes to
  // re-tick) declines, so plain viewBox zoom stands and no axes are invented.
  const voidSvg = linSvg.replace(/<g data-vellum-panel="axis-[xy][^"]*">.*?<\/g>/g, "");
  const voidAZ = mountAZ({ axisZoom: true }, voidSvg);
  ok(voidAZ.inst._test.axisZoomActive() === false,
    "axis_zoom: a void panel (no static axes, e.g. a graph) falls back to viewBox zoom");
  ok(voidAZ.inst._test.retickLabels().length === 0,
    "axis_zoom: a void panel invents no re-ticked axes");

  // Secondary ticks on the top and right edges, as long as the primary
  // ones, leave the primary re-ticks on the bottom and left edges; with no
  // secondary labels to map, they stay where drawn while unzoomed.
  {
    const secSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)">' +
      '<g data-vellum-pan="panel-1-1">' +
      '<path d="M20 10 L180 10 L180 90 L20 90 Z" fill="#ebebeb"/>' +
      '<g role="presentation"><path d="M52 90 L52 85.0001 M100 90 L100 85.0001" stroke="#333333" stroke-width="1"/></g>' +
      '<g role="presentation"><path d="M20 50 L25.0001 50" stroke="#333333" stroke-width="1"/></g>' +
      '<g role="presentation"><path d="M52 10 L52 15.0002 M100 10 L100 15.0002" stroke="#333333" stroke-width="1"/></g>' +
      '<g role="presentation"><path d="M180 50 L174.9998 50" stroke="#333333" stroke-width="1"/></g>' +
      '<g data-vellum-id="layer-1-point-g1" role="presentation"><path data-key="a" d="M100 50h2v2z"/></g></g></g>' +
      '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" fill="#333333" font-family="sans-serif" font-size="12">50</text></g>' +
      '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" fill="#333333" font-family="sans-serif" font-size="12">25</text></g></svg>';
    const sz = mountAZ({ axisZoom: true }, secSvg);
    const edges = function () {
      const c = { l: 0, r: 0, t: 0, b: 0 };
      sz.el.querySelectorAll("line.vellumwidget-retick-tick").forEach(function (l) {
        const x1 = +l.getAttribute("x1"), x2 = +l.getAttribute("x2"), y1 = +l.getAttribute("y1");
        if (x1 === x2) { if (y1 === 90) c.b++; else if (y1 === 10) c.t++; }
        else if (x1 === 20) c.l++; else if (x1 === 180) c.r++;
      });
      return c;
    };
    sz.inst._test.setView({ x: 0, y: 0, w: 200, h: 100 });
    let e = edges();
    ok(e.l > 0 && e.b > 0, "primary re-ticks stay on the left and bottom edges (got " + JSON.stringify(e) + ")");
    ok(e.r > 0 && e.t > 0, "unzoomed, the secondary ticks are drawn on the right and top (got " + JSON.stringify(e) + ")");
    sz.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 });
    e = edges();
    ok(e.l > 0 && e.b > 0 && e.r === 0 && e.t === 0,
      "zoomed, the primary ticks stay put and unmapped secondary ticks go (got " + JSON.stringify(e) + ")");
  }

  // vellumplot's panel furniture -- an opaque background rect first in the
  // pan group, gridlines, then inward tick marks -- and theme_classic's axis line
  // in the axis group. The background leaves the pan group (so it neither covers
  // the re-ticked grid nor scales with T), the static ticks are hidden and
  // re-drawn at the new breaks, and the axis line stays.
  {
    const furnSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
      '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)">' +
      '<g data-vellum-pan="panel-1-1">' +
      '<path class="bg" d="M20 10 L180 10 L180 90 L20 90 Z" fill="#ebebeb"/>' +
      '<g role="grid"><path d="M100 90 L100 10" stroke="#ffffff" stroke-width="1"/></g>' +
      '<g role="presentation"><path class="xt" d="M52 90 L52 85 M100 90 L100 85" stroke="#333333" stroke-width="1.5"/></g>' +
      '<g role="presentation"><path class="yt" d="M20 50 L25 50" stroke="#333333" stroke-width="1.5"/></g>' +
      '<g data-vellum-id="layer-1-point-g1" role="presentation"><path data-key="a" d="M100 50h2v2z"/></g></g></g>' +
      '<g data-vellum-panel="axis-x-3"><path class="xl" d="M20 90 L180 90" stroke="#000000"/>' +
      '<text x="20" y="4" transform="matrix(1 0 0 1 20 90)" fill="#333333" font-family="sans-serif" font-size="12">50</text></g>' +
      '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" fill="#333333" font-family="sans-serif" font-size="12">25</text></g>' +
      '<g data-vellum-panel="axis-title-x"><text>wt</text></g></svg>';
    const fz = mountAZ({ axisZoom: true }, furnSvg);
    ok(fz.inst._test.axisZoomActive() === true, "the furnished panel is axis-zoomable");
    const outer = fz.el.querySelector('[data-vellum-panel="panel-1-1"]');
    const order = Array.prototype.map.call(outer.children, (c) =>
      c.getAttribute("class") || (c.hasAttribute("data-vellum-pan") ? "pan" : c.tagName));
    ok(JSON.stringify(order) === JSON.stringify(["bg", "vellumwidget-retick-grid", "pan"]),
      "panel order is background, re-ticked grid, pan group (got " + order.join(",") + ")");
    const xt = fz.el.querySelector(".xt").parentNode, yt = fz.el.querySelector(".yt").parentNode;
    ok(xt.style.display === "none" && yt.style.display === "none",
      "the static tick marks are hidden with the static labels");
    ok(fz.el.querySelector('[data-vellum-id="layer-1-point-g1"]').style.display !== "none",
      "the first mark layer is left alone");
    const xl = fz.el.querySelector(".xl");
    ok(xl.style.display !== "none" && xl.parentNode.style.display !== "none" &&
      xl.parentNode.querySelector("text").style.display === "none",
      "an axis line stays visible while its labels hide");
    ok(fz.inst._test.staticAxesHidden() === true, "staticAxesHidden counts a kept axis line as hidden axes");
    fz.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 });
    const grid = outer.querySelector(".vellumwidget-retick-grid");
    const ticks = grid.querySelectorAll("line.vellumwidget-retick-tick");
    ok(ticks.length > 0 && fz.inst._test.retickGridCount() > 0,
      "re-ticked tick marks are drawn beside the re-ticked gridlines");
    const xTicks = Array.prototype.filter.call(ticks, (l) => l.getAttribute("x1") === l.getAttribute("x2"));
    ok(xTicks.length > 0 && xTicks.every((l) => +l.getAttribute("y1") === 90 && +l.getAttribute("y2") === 85 &&
      l.getAttribute("stroke") === "#333333" && l.getAttribute("stroke-width") === "1.5"),
      "x ticks grow 5px up from the bottom edge in the static stroke");
    const kids = Array.prototype.slice.call(grid.children);
    ok(kids.findIndex((l) => l.classList.contains("vellumwidget-retick-tick")) >
      kids.length - 1 - ticks.length, "tick marks sit on top of every gridline");
    ok(!fz.el.querySelector(".bg").closest("[data-vellum-pan]"),
      "the background is outside the pan group, so a zoom does not scale it");
  }

  // A vellumplot that draws its ticks outward, as ggplot2 does, puts them in
  // the axis groups beside the labels. The re-ticks keep that direction and
  // go on the unclipped overlay (the panel clip would cut them off); a tick
  // with a negative length, pointing into the panel, stays inward.
  {
    const outSvg = function (xd, yd) {
      return '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
        '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)">' +
        '<g data-vellum-pan="panel-1-1">' +
        '<path d="M20 10 L180 10 L180 90 L20 90 Z" fill="#ebebeb"/>' +
        '<g role="grid"><path d="M100 90 L100 10" stroke="#ffffff" stroke-width="1"/></g>' +
        '<g data-vellum-id="layer-1-point-g1" role="presentation"><path data-key="a" d="M100 50h2v2z"/></g></g></g>' +
        '<g data-vellum-panel="axis-x-3"><g role="presentation"><path class="xt" d="M52 90 L52 ' + (90 + xd) +
        ' M100 90 L100 ' + (90 + xd) + '" stroke="#222222" stroke-width="1.25"/></g>' +
        '<text x="20" y="8" transform="matrix(1 0 0 1 20 90)" fill="#333333" font-family="sans-serif" font-size="12">50</text></g>' +
        '<g data-vellum-panel="axis-y-1"><g role="presentation"><path class="yt" d="M20 50 L' + (20 - yd) + ' 50" stroke="#222222" stroke-width="1.25"/></g>' +
        '<text x="-8" y="0" transform="matrix(1 0 0 1 20 90)" fill="#333333" font-family="sans-serif" font-size="12">25</text></g></svg>';
    };
    const oz = mountAZ({ axisZoom: true }, outSvg(5.67, 5.67));
    ok(oz.inst._test.axisZoomActive() === true, "outward ticks: the panel is axis-zoomable");
    ok(oz.el.querySelector(".xt").closest('[data-vellum-panel="axis-x-3"]').style.display === "none",
      "outward ticks: the static ticks hide with their axis group");
    oz.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 });
    const layerTicks = oz.el.querySelectorAll(".vellumwidget-retick-layer line.vellumwidget-retick-tick");
    const gridTicks = oz.el.querySelectorAll(".vellumwidget-retick-grid line.vellumwidget-retick-tick");
    ok(layerTicks.length > 0 && gridTicks.length === 0,
      "outward ticks: the re-ticks are drawn on the unclipped overlay (" + layerTicks.length + " / " + gridTicks.length + ")");
    const xs = Array.prototype.filter.call(layerTicks, (l) => l.getAttribute("x1") === l.getAttribute("x2"));
    const ys = Array.prototype.filter.call(layerTicks, (l) => l.getAttribute("y1") === l.getAttribute("y2"));
    ok(xs.length > 0 && xs.every((l) => +l.getAttribute("y1") === 90 && Math.abs(+l.getAttribute("y2") - 95.67) < 1e-9 &&
      l.getAttribute("stroke") === "#222222" && l.getAttribute("stroke-width") === "1.25"),
      "outward ticks: x ticks grow down out of the bottom edge, at their static length and stroke");
    ok(ys.length > 0 && ys.every((l) => +l.getAttribute("x1") === 20 && Math.abs(+l.getAttribute("x2") - 14.33) < 1e-9),
      "outward ticks: y ticks grow left out of the left edge");
    // a negative tick length: drawn into the panel from the axis group
    const iz = mountAZ({ axisZoom: true }, outSvg(-4, -4));
    iz.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 });
    const inTicks = iz.el.querySelectorAll(".vellumwidget-retick-grid line.vellumwidget-retick-tick");
    ok(inTicks.length > 0 && !iz.el.querySelector(".vellumwidget-retick-layer line.vellumwidget-retick-tick"),
      "inward ticks from the axis group are re-drawn inside the panel");
    ok(Array.prototype.every.call(inTicks, (l) => l.getAttribute("x1") !== l.getAttribute("x2") ?
      +l.getAttribute("x2") === 24 : +l.getAttribute("y2") === 86),
      "inward ticks from the axis group keep their length, pointing into the panel");
  }

  // A composition cell themed panel.grid = element_blank() keeps no
  // gridlines in the widget, the cells show the static breaks at the unzoomed
  // view (no extra 400 on a 0-418 axis whose static breaks stop at 300), and a
  // panel's minor / major gridlines keep their own static strokes.
  {
    const cmpSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">' +
      '<g data-vellum-panel="cell-1-panel-1-1" clip-path="url(#c0)"><g data-vellum-pan="cell-1-panel-1-1">' +
      '<g role="grid"><path d="M40 90 L40 10 M120 90 L120 10" stroke="#eeeeee" stroke-width="0.5"/></g>' +
      '<g role="grid"><path d="M20 70 L180 70 M20 30 L180 30" stroke="#eeeeee" stroke-width="0.5"/></g>' +
      '<g role="grid"><path d="M80 90 L80 10 M160 90 L160 10" stroke="#dddddd" stroke-width="1"/></g>' +
      '<g role="grid"><path d="M20 90 L180 90 M20 50 L180 50" stroke="#dddddd" stroke-width="1"/></g>' +
      '<path data-key="a" d="M100 50h2v2z"/></g></g>' +
      '<g data-vellum-panel="cell-2-panel-1-1" clip-path="url(#c1)"><g data-vellum-pan="cell-2-panel-1-1">' +
      '<path data-key="b" d="M100 150h2v2z"/></g></g>' +
      '<g data-vellum-panel="axis-x-3"><text x="0" y="4" transform="matrix(1 0 0 1 80 90)" fill="#333333" font-family="sans-serif" font-size="12">100</text></g>' +
      '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 50)" fill="#333333" font-family="sans-serif" font-size="12">200</text></g>' +
      '<g data-vellum-panel="axis-x-4"><text x="0" y="4" transform="matrix(1 0 0 1 80 190)" fill="#333333" font-family="sans-serif" font-size="12">100</text></g></svg>';
    const yAx = { type: "continuous", transform: "identity", data_lo: 0, data_hi: 398, native_lo: 0, native_hi: 400,
      breaks: [0, 200], labels: ["0", "200"], grid: { major: true, minor: true } };
    const xAx = { type: "continuous", transform: "identity", data_lo: 0, data_hi: 200, native_lo: 0, native_hi: 200,
      breaks: [100, 200], labels: ["100", "200"], grid: { major: true, minor: true } };
    const blank = { major: false, minor: false };
    const cmpPanels = [
      { name: "cell-1-panel-1-1", cell: "cell-1", px0: 20, py0: 10, px1: 180, py1: 90, x: xAx, y: yAx },
      { name: "cell-2-panel-1-1", cell: "cell-2", px0: 20, py0: 110, px1: 180, py1: 190,
        x: Object.assign({}, xAx, { grid: blank }), y: Object.assign({}, yAx, { grid: blank }) }
    ];
    const cz = mountAZ({ axisZoom: true, maxZoom: 1e6 }, cmpSvg, cmpPanels);
    ok(cz.inst._test.axisZoomActive() === true, "the composition fixture is axis-zoomable");
    const gridOf = (nm) => Array.prototype.slice.call(
      cz.el.querySelectorAll('[data-vellum-panel="' + nm + '"] .vellumwidget-retick-grid line'));
    ok(gridOf("cell-2-panel-1-1").length === 0,
      "a cell with panel.grid = element_blank() gets no re-ticked gridlines");
    const g1 = gridOf("cell-1-panel-1-1");
    ok(g1.length > 0, "the gridded cell keeps its gridlines");
    const yLabs0 = cz.inst._test.retickLabels().filter((l) => l.x < 20).map((l) => l.text);
    ok(JSON.stringify(yLabs0.slice().sort()) === JSON.stringify(["0", "200"]),
      "the unzoomed view shows the static y breaks (got " + yLabs0.join(",") + ")");
    const strokes = g1.map((l) => l.getAttribute("stroke") + "/" + l.getAttribute("stroke-width"));
    ok(strokes.indexOf("#dddddd/1") >= 0 && strokes.indexOf("#eeeeee/0.5") >= 0,
      "major and minor gridlines keep their own static strokes");
    const firstMajor = g1.findIndex((l) => l.getAttribute("stroke") === "#dddddd");
    ok(g1.slice(firstMajor).every((l) => l.getAttribute("stroke") === "#dddddd"),
      "minor gridlines are drawn under the major ones");
    cz.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 });
    ok(gridOf("cell-2-panel-1-1").length === 0, "the blank cell stays gridless after a zoom");
    const yLabsZ = cz.inst._test.retickLabels().filter((l) => l.x < 20).map((l) => l.text);
    ok(JSON.stringify(yLabsZ) !== JSON.stringify(yLabs0), "a zoom re-ticks the axes");
    cz.inst._test.setView({ x: 0, y: 0, w: 200, h: 200 });
    const yLabsR = cz.inst._test.retickLabels().filter((l) => l.x < 20).map((l) => l.text);
    ok(JSON.stringify(yLabsR.slice().sort()) === JSON.stringify(["0", "200"]),
      "resetting the zoom brings the static breaks back");
  }

  // navigator + axis_zoom cooperate: the navigator's x-only zoom is rendered THROUGH
  // axis_zoom (fixed frame, re-ticked x-axis) rather than the stretch fallback.
  const nz = mountAZ({ axisZoom: true, navigator: true });
  ok(nz.inst._test.axisZoomActive() === true, "nav+axis_zoom: axis_zoom drives the navigator");
  ok(nz.el.querySelector("svg").getAttribute("preserveAspectRatio") === "xMidYMid meet",
    "nav+axis_zoom: frame is fixed (no stretch) — aspect stays 'meet'");
  // scrub to a narrow x-range, full y kept (y=0,h=100): the pan transform is x-only
  // (sy == 1) and the frame viewBox stays put.
  nz.inst._test.setView({ x: 50, y: 0, w: 100, h: 100 });
  const tp = /matrix\(([-\d.eE]+) 0 0 ([-\d.eE]+)/.exec(nz.inst._test.panTransform());
  ok(tp && Math.abs(parseFloat(tp[1]) - 2) < 1e-6 && Math.abs(parseFloat(tp[2]) - 1) < 1e-6,
    "nav+axis_zoom: pan transform is x-only (sx=2, sy=1) — full y kept, x-range zoomed");
  ok(nz.el.querySelector("svg").getAttribute("viewBox") === "0 0 200 100",
    "nav+axis_zoom: base viewBox stays fixed (frame doesn't move)");
}

// ===================== constant-size markers on zoom =====================
{
  // normalizeElements decodes the mark kind (columnar + scalar).
  ok(T.normalizeElements({ key: ["a", "b"], mark: ["point", "rect"], x0: [1, 2], y0: [1, 2], x1: [2, 3], y1: [2, 3] })[0].mark === "point",
    "constant-marks: normalizeElements decodes the mark kind");
  ok(T.normalizeElements({ key: "a", mark: "circle", x0: 1, y0: 1, x1: 2, y1: 2 })[0].mark === "circle",
    "constant-marks: mark kind survives the single-element (scalar) payload");

  const panel = {
    name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
  };
  // A glyph (point) and a positional mark (rect), both keyed, inside the pan group.
  // Plus a legend swatch (also a `point` glyph) OUTSIDE the pan group, positioned by
  // a `transform` attribute — it must NOT be counter-scaled (that would override the
  // attribute and fling it to a corner; see the legend-swatch check below).
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1" clip-path="url(#c0)"><g data-vellum-pan="panel-1-1">' +
    '<path data-key="p" d="M98 48h4v4z"/><rect data-key="r" x="40" y="20" width="30" height="10"/>' +
    '</g></g>' +
    '<g data-vellum-panel="legend"><path data-key="legend:color:s" d="M2 2h5v5z" transform="matrix(1 0 0 1 185 40)"/></g>' +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">50</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">25</text></g></svg>';
  function mountCM(zoomMarks) {
    const { el: e, inst: i } = mount({
      svg: svg,
      elements: {
        key: ["p", "r", "legend:color:s"], mark: ["point", "rect", "point"],
        x0: [98, 40, 185], y0: [48, 20, 40], x1: [102, 70, 190], y1: [52, 30, 45],
        legend_for: [null, null, "color:s"]
      },
      panels: panel,
      options: { axisZoom: true, zoomMarks: zoomMarks, hover: true, select: true, zoom: true, selectMode: "multiple" }
    }, 200, 100);
    return {
      el: e, inst: i, pt: e.querySelector('[data-key="p"]'), rect: e.querySelector('[data-key="r"]'),
      swatch: e.querySelector('[data-key="legend:color:s"]')
    };
  }

  // In a large SVG scene hover dims the plot and clones the hovered
  // marks into the overlay, outside the pan group whose --vw-ix/--vw-iy a
  // constant-size glyph counter-scales by: the clone carries its own.
  {
    let fill = "";
    const keys = ["p"], marks = ["point"], x0 = [98], y0 = [48], x1 = [102], y1 = [52];
    for (let i = 0; i < 2100; i++) {
      const x = 20 + (i % 150), y = 60 + Math.floor(i / 150);
      fill += '<rect data-key="f' + i + '" x="' + x + '" y="' + y + '" width="0.5" height="0.5"/>';
      keys.push("f" + i); marks.push("rect"); x0.push(x); y0.push(y); x1.push(x + 0.5); y1.push(y + 0.5);
    }
    const big = svg.replace('<rect data-key="r" x="40" y="20" width="30" height="10"/>', fill);
    const { el: e, inst: i } = mount({
      svg: big, elements: { key: keys, mark: marks, x0: x0, y0: y0, x1: x1, y1: y1 }, panels: panel,
      options: { axisZoom: true, hover: true, select: true, zoom: true }
    }, 200, 100);
    i._test.setView({ x: 50, y: 25, w: 100, h: 50 });
    fireOn(e.querySelector("svg"), "pointermove", e.querySelector('[data-key="p"]'));
    const any = Array.from(e.querySelectorAll(".vellumwidget-hl")).filter((n) => !n.closest("[data-vellum-pan]"));
    ok(i._test.largeDim() && any.length === 1 && any[0].style.getPropertyValue("--vw-ix") === "0.5" && any[0].style.getPropertyValue("--vw-iy") === "0.5",
      "a hover clone in the large-scene overlay carries its panel's counter-scale [" + (any[0] && any[0].getAttribute("style")) + "]");
    // Zooming while the hover shows (no pointer move) re-clones it at
    // the new counter-scale instead of leaving the old one.
    i._test.setView({ x: 75, y: 37.5, w: 50, h: 25 });
    const any2 = Array.from(e.querySelectorAll(".vellumwidget-hl")).filter((n) => !n.closest("[data-vellum-pan]"));
    ok(any2.length === 1 && any2[0].style.getPropertyValue("--vw-ix") === "0.25" && any2[0].style.getPropertyValue("--vw-iy") === "0.25",
      "a zoom during a hover refreshes the overlay clone's counter-scale [" + (any2[0] && any2[0].getAttribute("style")) + "]");
  }

  // "fixed" (default): the glyph is counter-scaled from the shared vars; the
  // positional mark keeps a non-scaling stroke; neither the frame nor the data move yet.
  const fx = mountCM("fixed");
  ok(fx.inst._test.axisZoomActive() === true, "constant-marks: axis_zoom active for the test scene");
  ok(/scale\(var\(--vw-ix/.test(fx.pt.style.transform || fx.pt.getAttribute("style") || ""),
    "constant-marks: a point glyph counter-scales from the shared vars");
  ok((fx.pt.style.getPropertyValue("transform-box") || "") === "fill-box",
    "constant-marks: the glyph scales about its own bbox centre (transform-box: fill-box)");
  ok(fx.rect.getAttribute("vector-effect") === "non-scaling-stroke",
    "constant-marks: a positional mark (rect) gets a non-scaling stroke, not a counter-scale");
  ok(!/scale\(var/.test(fx.rect.style.transform || ""),
    "constant-marks: the positional mark is NOT counter-scaled (its geometry scales with the data)");
  // A legend swatch is a `point` glyph too, but it lives outside the pan group and is
  // positioned by a `transform` attribute. Counter-scaling it would set an inline
  // `transform` that overrides that attribute and drop its translate.
  ok(!/scale\(var/.test(fx.swatch.style.transform || ""),
    "constant-marks: a legend swatch (glyph outside the pan group) is NOT counter-scaled");
  ok(fx.swatch.getAttribute("transform") === "matrix(1 0 0 1 185 40)",
    "constant-marks: the legend swatch keeps its positioning transform attribute");
  const v0 = fx.inst._test.panScaleVars();
  ok(v0 && parseFloat(v0.ix) === 1 && parseFloat(v0.iy) === 1, "constant-marks: inverse-scale vars are 1 at the full view");
  // zoom in 2x in x: the inverse var tracks 1/sx so the glyph stays its pixel size.
  fx.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 });
  const v1 = fx.inst._test.panScaleVars();
  ok(v1 && Math.abs(parseFloat(v1.ix) - 0.5) < 1e-6 && Math.abs(parseFloat(v1.iy) - 0.5) < 1e-6,
    "constant-marks: inverse-scale vars track 1/scale on zoom (0.5 at 2x)");

  // "scale": opt out — glyphs are left to scale with the pan group (no counter-scale
  // style, no shared vars applied to the glyph).
  const sc = mountCM("scale");
  ok(!/scale\(var/.test(sc.pt.style.transform || ""), "constant-marks: zoom_marks='scale' leaves glyphs scaling (no counter-scale)");
  ok(sc.rect.getAttribute("vector-effect") !== "non-scaling-stroke",
    "constant-marks: zoom_marks='scale' leaves strokes scaling too (older behaviour)");
}

// --- axis_zoom re-ticks a secondary axis through its transform ----
{
  const pl = T.parseSecLabels(["$1,000", "$2,500", "$4,000"]);
  ok(pl && pl.prefix === "$" && pl.comma && pl.vals.join() === "1000,2500,4000", "sec axis: decorated labels parse (prefix, commas)");
  ok(T.parseSecLabels(["low", "high"]) === null && T.parseSecLabels(["1 a", "2 b"]) === null,
    "sec axis: non-numeric or inconsistently decorated labels decline");
  const lm = T.secAxisMap([0, 10, 20], ["32", "50", "68"]);
  ok(lm && lm.linear, "sec axis: collinear pairs give an exact linear map");
  const lt = T.secTicks(lm, 0, 100, 5).map((t) => t.label + "@" + Math.round(t.n * 1000) / 1000);
  ok(lt[0] === "50@10" && lt.indexOf("200@93.333") >= 0, "sec axis: linear ticks extrapolate past the static breaks");
  const ct = T.secTicks(T.secAxisMap([0, 1], ["$0", "$1,000"]), 0, 10, 4).map((t) => t.label);
  ok(ct.indexOf("$4,000") >= 0 && ct.indexOf("$10,000") >= 0, "sec axis: labels keep the prefix and thousands commas");
  const nm = T.secAxisMap([0, 1, 2], ["1", "10", "100"]);
  ok(nm && !nm.linear && Math.abs(T.secTicks(nm, 0, 2, 4).filter((t) => t.label === "60")[0].n - (1 + 50 / 90)) < 1e-9,
    "sec axis: a non-linear transform interpolates between the static pairs");
  ok(T.secAxisMap([0, 1, 2], ["1", "3", "2"]) === null, "sec axis: non-monotone labels decline");

  const secSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1"><path data-key="a" d="M99 49h2v2z"/></g></g>' +
    '<g data-vellum-panel="axis-x-1"><text x="20" y="4" transform="matrix(1 0 0 1 0 90)" text-anchor="middle" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="16" y="90" text-anchor="end" font-size="12">0</text></g>' +
    // right axis, sec = 2 * y with a unit suffix: native 10..40 sit at y = 74, 58, 42, 26
    '<g data-vellum-panel="axis-y2-1">' +
    '<text x="184" y="74" text-anchor="start" dominant-baseline="central" font-size="12">20 km</text>' +
    '<text x="184" y="58" text-anchor="start" dominant-baseline="central" font-size="12">40 km</text>' +
    '<text x="184" y="42" text-anchor="start" dominant-baseline="central" font-size="12">60 km</text>' +
    '<text x="184" y="26" text-anchor="start" dominant-baseline="central" font-size="12">80 km</text></g>' +
    // top axis, sec = x / 10: native 25, 50, 75 at x = 60, 100, 140
    '<g data-vellum-panel="axis-x2-1">' +
    '<text x="60" y="6" text-anchor="middle" font-size="12">2.5</text>' +
    '<text x="100" y="6" text-anchor="middle" font-size="12">5.0</text>' +
    '<text x="140" y="6" text-anchor="middle" font-size="12">7.5</text></g></svg>';
  const iS = mount({
    svg: secSvg,
    elements: { key: ["a"], mark: ["point"], x0: [99], y0: [49], x1: [101], y1: [51] },
    panels: [{
      name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90,
      x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
      y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
    }],
    options: { axisZoom: true, hover: true, zoom: true }
  }, 200, 100).inst;
  ok(iS._test.axisZoomActive() === true, "sec axis: the fixture is axis-zoomable");
  const labsAt = (pred) => iS._test.retickLabels().filter(pred);
  ok(labsAt((l) => / km$/.test(l.text)).length > 0 && labsAt((l) => l.x === 184).every((l) => / km$/.test(l.text)),
    "sec axis: unzoomed, the right axis is re-drawn with its unit");
  ok(labsAt((l) => l.text === "0").length >= 1 && labsAt((l) => / km$/.test(l.text) && l.x !== 184).length === 0,
    "sec axis: secondary labels never replace the primary ones");
  iS._test.setView({ x: 50, y: 25, w: 100, h: 50 }); // 2x about the centre: y native 12.5..37.5, x 25..75
  const km = labsAt((l) => / km$/.test(l.text)).map((l) => l.text + "@" + l.y);
  ok(km.indexOf("50 km@50") >= 0 && km.indexOf("30 km@82") >= 0 && km.indexOf("70 km@18") >= 0 && km.indexOf("20 km@98") < 0,
    "sec axis: zoomed, the right axis re-ticks in its own units at the right height");
  const top = labsAt((l) => l.y === 6).map((l) => l.text + "@" + l.x);
  ok(top.indexOf("5@100") >= 0 && top.indexOf("3@36") >= 0 && top.indexOf("7@164") >= 0,
    "sec axis: zoomed, the top axis re-ticks through x / 10");
}

// ============ unkeyed panel furniture keeps its size under axis zoom ============
{
  const panel = {
    name: "panel-1-1", px0: 20, py0: 10, px1: 180, py1: 90,
    x: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 100, native_lo: 0, native_hi: 100 },
    y: { type: "continuous", transform: "identity", data_lo: 0, data_hi: 50, native_lo: 0, native_hi: 50 }
  };
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">' +
    '<g data-vellum-panel="panel-1-1"><g data-vellum-pan="panel-1-1">' +
    '<path d="M20 10 L180 10 L180 90 L20 90 Z" fill="#ebebeb"/>' +
    '<g role="grid"><path class="grid" d="M20 50 L180 50" stroke="#fff"/></g>' +
    '<g data-vellum-id="layer-1-point-g1" role="presentation"><circle data-key="a" cx="60" cy="50" r="3"/></g>' +
    '<g data-vellum-id="layer-2-rule-g2" role="presentation"><path class="rule" d="M20 30 L180 30" stroke="#f00" stroke-width="2"/></g>' +
    '<g data-vellum-id="layer-3-text-g3" role="presentation"><text class="note" x="40" y="20" transform="matrix(1 0 0 1 20 10)" font-size="10">note</text>' +
    '<text class="rot" x="0" y="0" transform="rotate(-90 50 50)">r</text>' +
    '<text class="mrot" x="40" y="20" transform="matrix(1 0 0 1 20 10) rotate(-40 40 20)" font-size="10">tilted</text>' +
    '<text class="odd" x="0" y="0" transform="perspective(3)">p</text></g>' +
    '<g data-vellum-id="layer-4-point-g4" role="presentation"><circle class="up" cx="100" cy="60" r="5"/></g>' +
    '</g></g>' +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">50</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">25</text></g></svg>';
  function mountFurn(opts) {
    const { el: e, inst } = mount({
      svg: svg,
      elements: { key: ["a"], mark: ["point"], x0: [57], y0: [47], x1: [63], y1: [53] },
      panels: [panel],
      options: Object.assign({ hover: true, select: true, zoom: true }, opts || {})
    }, 200, 100);
    return { el: e, inst: inst, q: (sel) => e.querySelector(sel) };
  }
  const f = mountFurn();
  ok(f.inst._test.axisZoomActive(), "furniture: axis zoom is active");
  ok(f.q("path.rule").getAttribute("vector-effect") === "non-scaling-stroke", "furniture: an unkeyed rule keeps its stroke width (non-scaling)");
  const note = f.q("text.note");
  ok(note.style.transformBox === "view-box" && /^translate\(60px, ?30px\) scale\(var\(--vw-ix/.test(note.style.transform) &&
     /translate\(-60px, ?-30px\) matrix\(1, ?0, ?0, ?1, ?20, ?10\)$/.test(note.style.transform),
    "furniture: annotation text counter-scales about its anchor and keeps its placement");
  // A rotated label (vellum's `matrix(...) rotate(a x y)`) counter-scales
  // about its anchor and keeps its rotation: the whole list is composed.
  const rotT = f.q("text.rot").style.transform;
  ok(/^translate\(0px, ?100px\) scale\(var\(--vw-ix/.test(rotT) && /translate\(-?0px, ?-100px\) matrix\(/.test(rotT),
    "furniture: a bare rotate() text counter-scales about its rotated anchor [" + rotT + "]");
  const mrot = f.q("text.mrot").style.transform;
  const mm = /matrix\(([^)]*)\)$/.exec(mrot);
  const mv = mm ? mm[1].split(",").map(Number) : [];
  const c40 = Math.cos(40 * Math.PI / 180), s40 = Math.sin(40 * Math.PI / 180);
  ok(/^translate\(60px, ?30px\) scale\(var\(--vw-ix/.test(mrot) && mv.length === 6 &&
     Math.abs(mv[0] - c40) < 1e-9 && Math.abs(mv[1] + s40) < 1e-9 && Math.abs(mv[2] - s40) < 1e-9 && Math.abs(mv[3] - c40) < 1e-9,
    "furniture: matrix(...) rotate(...) text keeps its rotation under the counter-scale");
  ok(!f.q("text.odd").style.transform, "furniture: text with a transform it can't read is left alone");
  const up = f.q("circle.up");
  ok(/scale\(var\(--vw-ix/.test(up.style.transform) && up.style.transformBox === "fill-box" && !up.hasAttribute("vector-effect"),
    "furniture: an unkeyed glyph layer keeps its pixel size");
  ok(/scale\(var\(--vw-ix/.test(f.q('[data-key="a"]').style.transform), "furniture: keyed glyphs keep their own counter-scale");
  ok(!f.q("path.grid").hasAttribute("vector-effect"), "furniture: the hidden static gridlines are not touched");
  const bg = f.q("[data-vw-panel-bg]");
  ok(bg && !bg.closest("[data-vellum-pan]") && !bg.hasAttribute("vector-effect"), "furniture: the panel background still leaves the pan group untouched");
  f.inst._test.setView({ x: 50, y: 25, w: 100, h: 50 });
  ok(f.q(".vellumwidget-retick-grid line") && f.q(".vellumwidget-retick-layer text"), "furniture: the re-tick still draws gridlines and labels");
  const sc = mountFurn({ zoomMarks: "scale" });
  ok(!sc.q("path.rule").hasAttribute("vector-effect") && !sc.q("text.note").style.transform, "furniture: zoom_marks = \"scale\" keeps the old scaling");
  // PNG export at scale 2: a non-scaling stroke is widened to match (else it
  // would be rasterised at half its on-screen width)
  {
    const k2 = mountFurn({ export: { scale: 2 } });
    let captured = null;
    const saved = { Blob: global.Blob, XS: global.XMLSerializer, Image: global.Image, cou: URL.createObjectURL, rou: URL.revokeObjectURL };
    global.Blob = function (parts) { captured = parts.join(""); };
    global.XMLSerializer = window.XMLSerializer;
    global.Image = function () {}; // never loads: only the serialised SVG is checked
    URL.createObjectURL = function () { return "blob:x"; };
    URL.revokeObjectURL = function () {};
    k2.el.querySelector('[data-act="png"]').click();
    global.Blob = saved.Blob; global.XMLSerializer = saved.XS; global.Image = saved.Image;
    URL.createObjectURL = saved.cou; URL.revokeObjectURL = saved.rou;
    ok(captured && /class="rule"[^>]*stroke-width="4"/.test(captured), "furniture: a PNG export at scale 2 doubles the non-scaling rule's width");
    ok(k2.q("path.rule").getAttribute("stroke-width") === "2", "furniture: the live rule keeps its width");
  }
  const noaz = mountFurn({ axisZoom: false });
  ok(!noaz.q("path.rule").hasAttribute("vector-effect") && !noaz.q("text.note").style.transform, "furniture: no axis zoom, nothing changes");
}

// ===================== overlapping panels: an inset over its base =====================
// panelAt() and azNearest() pick the topmost panel where panels overlap: the
// last drawn (panels come in drawing order). Before, the base under an inset
// won, so a brush in the inset drove the base's selections and the inset could
// never be zoomed under binds.
{
  const lin = (hi) => ({ type: "continuous", transform: "identity", data_lo: 0, data_hi: hi, native_lo: 0, native_hi: hi });
  const base = { name: "cell-1-panel-1-1", cell: "cell-1", px0: 20, py0: 10, px1: 380, py1: 90, x: lin(100), y: lin(50) };
  const ins = { name: "cell-1-inset-1-panel-1-1", cell: "cell-1:inset-1", px0: 220, py0: 15, px1: 370, py1: 60, x: lin(10), y: lin(5) };
  const svgOf = (order) =>
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100" viewBox="0 0 400 100">' +
    order.map((p) => '<g data-vellum-panel="' + p.name + '"><g data-vellum-pan="' + p.name + '"><path data-key="' + p.name + ':k" d="M' + (p.px0 + 5) + ' ' + (p.py0 + 5) + 'h2v2z"/></g></g>').join("") +
    '<g data-vellum-panel="axis-x-3"><text x="20" y="4" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g>' +
    '<g data-vellum-panel="axis-y-1"><text x="-4" y="0" transform="matrix(1 0 0 1 20 90)" font-size="12">0</text></g></svg>';
  const mountOv = (id, order) => mount({
    svg: svgOf(order),
    elements: {
      key: order.map((p) => p.name + ":k"), mark: order.map(() => "point"),
      x0: order.map((p) => p.px0 + 5), y0: order.map((p) => p.py0 + 5), x1: order.map((p) => p.px0 + 7), y1: order.map((p) => p.py0 + 7)
    },
    panels: order,
    options: { axisZoom: true, hover: true, zoom: true, brush: true }
  }, 400, 100, id).inst;
  const iT = mountOv("ovtop", [base, ins]); // an inset drawn over its base
  ok(iT._test.panelAt(300, 30).name === ins.name, "overlap: panelAt inside an inset is the inset (" + iT._test.panelAt(300, 30).name + ")");
  ok(iT._test.panelAt(100, 50).name === base.name, "overlap: panelAt outside the inset is the base");
  ok(iT._test.axisZoomActive() === true, "overlap: the inset fixture is axis-zoomable");
  ok(iT._test.azNearest(300, 30) === ins.name, "overlap: azNearest inside an inset is the inset (" + iT._test.azNearest(300, 30) + ")");
  ok(iT._test.azNearest(100, 50) === base.name && iT._test.azNearest(395, 95) === base.name,
    "overlap: azNearest elsewhere is the base (containing, then nearest)");
  // an inset behind its base (on_top = FALSE) is drawn first and loses to it
  const iB = mountOv("ovbehind", [ins, base]);
  ok(iB._test.panelAt(300, 30).name === base.name && iB._test.azNearest(300, 30) === base.name,
    "overlap: an inset drawn behind its base loses to it");
}

// ===================== date_minor_breaks on a zoomed axis =====================
// A date or time axis whose minor gridlines vellumplot stepped by an interval
// (`date_minor_breaks`) re-ticks them by that interval from a static minor
// break, rather than midway between the zoomed ticks.
{
  const iv = T.parseInterval;
  ok(iv("1 week").ms === 7 * 86400000 && iv("2 weeks").ms === 14 * 86400000,
    "parseInterval: weeks as a fixed stride");
  ok(iv("6 hours").ms === 6 * 3600000 && iv("30 secs").ms === 30000 && iv("15 mins").ms === 900000,
    "parseInterval: hours, seconds and minutes");
  ok(iv("1 month").mo === 1 && iv("3 months").mo === 3 && iv("2 years").mo === 24 && iv("quarter").mo === 3,
    "parseInterval: months, years and quarters as calendar months");
  ok(iv("1 fortnight") === null && iv("") === null, "parseInterval: anything else is null");

  // epoch days: 2020-01-01 is 18262, Monday 2020-01-06 is 18267
  const dateAx = { type: "date", transform: "identity", time_unit: "day",
    data_lo: 18262, data_hi: 18293, native_lo: 18260, native_hi: 18295,
    breaks: [18262, 18276, 18293], labels: ["Jan 01", "Jan 15", "Feb 01"],
    minor_breaks: [18267, 18274, 18281, 18288], minor_interval: "1 week" };
  const majors = [18262, 18276, 18293];
  ok(JSON.stringify(T.minorTimeBreaks(dateAx, 18260, 18300, majors)) ===
    JSON.stringify([18260, 18267, 18274, 18281, 18288, 18295]),
    "minorTimeBreaks: weekly minor gridlines on Mondays over the view");
  ok(JSON.stringify(T.minorTimeBreaks(dateAx, 18270, 18285, [18276])) === JSON.stringify([18274, 18281]),
    "minorTimeBreaks: a zoomed view keeps the static minor gridlines' weekdays");
  ok(JSON.stringify(T.minorTimeBreaks(dateAx, 18270, 18285, [18274])) === JSON.stringify([18281]),
    "minorTimeBreaks: a minor gridline on a major tick is left out");
  const monthly = Object.assign({}, dateAx, { minor_breaks: [18262], minor_interval: "1 month" });
  ok(JSON.stringify(T.minorTimeBreaks(monthly, 18250, 18330, [])) === JSON.stringify([18262, 18293, 18322]),
    "minorTimeBreaks: monthly minor gridlines on the first of each month");
  const plain = Object.assign({}, dateAx, { minor_breaks: undefined, minor_interval: undefined });
  ok(T.minorTimeBreaks(plain, 18260, 18300, majors) === null,
    "minorTimeBreaks: no interval, no stepped gridlines (they sit midway)");
  ok(T.minorTimeBreaks(dateAx, 0, 1e6, majors) === null,
    "minorTimeBreaks: too many for the view falls back to midway gridlines");
  // epoch seconds, labelled in UTC
  const timeAx = { type: "datetime", transform: "identity", time_unit: "second",
    data_lo: 0, data_hi: 43200, native_lo: 0, native_hi: 43200,
    breaks: [0, 21600, 43200], labels: ["00:00", "06:00", "12:00"],
    minor_breaks: [10800, 32400], minor_interval: "3 hours" };
  ok(JSON.stringify(T.minorTimeBreaks(timeAx, 0, 43200, [0, 21600, 43200])) === JSON.stringify([10800, 32400]),
    "minorTimeBreaks: three-hourly minor gridlines on a date-time axis");
  ok(JSON.stringify(T.minorTimeBreaks(timeAx, 0, 21600, [0, 7200, 14400, 21600])) === JSON.stringify([10800]),
    "minorTimeBreaks: zoomed in, the interval stays three hours");
}

// Across a DST change (Europe/Berlin, 29 March 2020), R's seq() steps hours
// and days as elapsed time: the minors vellumplot drew (from R) come back.
{
  const base = { type: "datetime", transform: "identity", time_unit: "second",
    data_lo: 1585263600, data_hi: 1585522800, native_lo: 1585250640, native_hi: 1585535760,
    breaks: [1585263600, 1585350000, 1585436400, 1585519200], labels: ["Mar 27", "Mar 28", "Mar 29", "Mar 30"] };
  const sixH = Object.assign({}, base, { minor_interval: "6 hours", minor_breaks: [1585270800, 1585292400,
    1585314000, 1585335600, 1585357200, 1585378800, 1585400400, 1585422000, 1585443600, 1585465200,
    1585486800, 1585508400, 1585530000] });
  const oneD = Object.assign({}, base, { minor_interval: "1 day", minor_breaks: [1585522800] });
  for (const ax of [sixH, oneD]) {
    const got = T.minorTimeBreaks(ax, ax.native_lo, ax.native_hi, ax.breaks);
    ok(JSON.stringify(got) === JSON.stringify(ax.minor_breaks),
      "minorTimeBreaks: '" + ax.minor_interval + "' across a DST change steps elapsed time, as R does (got " +
      JSON.stringify(got) + ")");
  }
  ok(T.parseInterval("2 DSTdays").wall === true && T.parseInterval("1 day").wall === undefined,
    "parseInterval: a DSTday steps the wall clock, a day elapsed time");
}

finish();
