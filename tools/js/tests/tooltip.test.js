// Tooltip HTML sanitising and tooltip behaviour: delay, sticky, follow
// (srcts/tooltip.ts).
"use strict";
const { ok, T, window, HTMLWidgets, untype, mount, fireOn, slowChecks, finish } = require("./harness");

// ===================== tooltip sanitizer (safe HTML) =====================
ok(T.sanitizeTip("line1<br>line2") === "line1<br>line2", "sanitizeTip: <br> is allowed");
ok(T.sanitizeTip("<b>x</b>") === "<b>x</b>", "sanitizeTip: <b></b> is allowed");
ok(T.sanitizeTip("a & b < c") === "a &amp; b &lt; c", "sanitizeTip: bare &, < are escaped");
ok(
  T.sanitizeTip("<script>alert(1)</script>").indexOf("<script") === -1,
  "sanitizeTip: <script> is neutralised"
);
ok(
  T.sanitizeTip('<span onclick="x()">y</span>').indexOf("<span") === -1,
  "sanitizeTip: a tag carrying attributes stays escaped (no injection)"
);
ok(
  T.sanitizeTip('<img src=x onerror="alert(1)">').indexOf("<img") === -1,
  "sanitizeTip: disallowed tag (img) stays escaped"
);

// ===================== links in tooltips =====================
{
  const REL = 'target="_blank" rel="noopener noreferrer"';
  ok(
    T.sanitizeTip('<a href="https://example.org/a?b=1&c=2">x</a>') ===
      '<a href="https://example.org/a?b=1&amp;c=2" ' + REL + '>x</a>',
    "sanitizeTip: an https link is kept, opening in a new tab with no opener"
  );
  ok(
    T.sanitizeTip("<a href='http://example.org'>x</a>") === '<a href="http://example.org" ' + REL + ">x</a>",
    "sanitizeTip: a single-quoted http link is kept"
  );
  ok(
    T.sanitizeTip('<a href="/docs/page.html#s">x</a>') === '<a href="/docs/page.html#s" ' + REL + ">x</a>",
    "sanitizeTip: a relative link is kept"
  );
  ok(
    T.sanitizeTip('<A HREF="HTTPS://example.org">x</A>').indexOf('<a href="HTTPS://example.org"') === 0,
    "sanitizeTip: tag, attribute and scheme are case-insensitive"
  );
  const refused = [
    '<a href="javascript:alert(1)">x</a>',
    '<a href="JaVaScRiPt:alert(1)">x</a>',
    '<a href=" javascript:alert(1)">x</a>',
    '<a href="java\tscript:alert(1)">x</a>',
    '<a href="java\nscript:alert(1)">x</a>',
    '<a href="&#106;avascript:alert(1)">x</a>',
    '<a href="&#x6A;avascript:alert(1)">x</a>',
    '<a href="javascript&colon;alert(1)">x</a>',
    '<a href="&amp;#106;avascript:alert(1)">x</a>',
    '<a href="java&#9;script:alert(1)">x</a>',
    '<a href="data:text/html,<script>alert(1)</script>">x</a>',
    '<a href="vbscript:msgbox(1)">x</a>',
    '<a href="\u0001javascript:alert(1)">x</a>',
    '<a href="mailto:a@b.c">x</a>'
  ];
  for (const r of refused) {
    const out = T.sanitizeTip(r);
    ok(out.indexOf("<a") === -1 && out.indexOf("</a>") === -1, "sanitizeTip: refuses the link " + JSON.stringify(r));
  }
  ok(
    T.sanitizeTip('<a href="https://x.org" onclick="evil()">x</a>').indexOf("<a") === -1,
    "sanitizeTip: a link with any other attribute stays escaped"
  );
  ok(
    T.sanitizeTip('<a href="https://x.org" target="_self">x</a>').indexOf("<a") === -1,
    "sanitizeTip: an author's own target stays escaped"
  );
  ok(T.sanitizeTip("<a>x</a>").indexOf("<a") === -1, "sanitizeTip: an href-less <a> stays escaped");
  ok(
    T.sanitizeTip('<a href="https://x.org/"><b>x</b></a>').indexOf('" rel="noopener noreferrer"><b>x</b></a>') !== -1,
    "sanitizeTip: allowed tags nest inside a link"
  );
  ok(
    T.sanitizeTip('<a href="https://x.org/&quot;onmouseover=&quot;evil()">x</a>').indexOf("onmouseover=\"") === -1,
    "sanitizeTip: an encoded quote cannot break out of the href"
  );
  ok(T.sanitizeTip("<button>go</button>").indexOf("<button") === -1, "sanitizeTip: <button> stays escaped");
  ok(T.sanitizeTip("a </a> b") === "a &lt;/a&gt; b", "sanitizeTip: a closing </a> with no link stays escaped");

  ok(T.safeUrl("https://example.org") === "https://example.org", "safeUrl: https");
  ok(T.safeUrl("  http://example.org\n") === "http://example.org", "safeUrl: trims surrounding whitespace");
  ok(T.safeUrl("page.html?q=a:b") === "page.html?q=a:b", "safeUrl: a colon after the path start is relative");
  ok(T.safeUrl("//cdn.example.org/x") === "//cdn.example.org/x", "safeUrl: protocol-relative");
  ok(T.safeUrl("javascript:alert(1)") === null, "safeUrl: refuses javascript:");
  ok(T.safeUrl("data:text/plain,x") === null, "safeUrl: refuses data:");
  ok(T.safeUrl("") === null && T.safeUrl(null) === null, "safeUrl: refuses empty or missing");
}

// a sticky tooltip's link is a real, clickable anchor in the DOM
{
  const elL = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><path data-key="h" d="M10 10h5v5h-5z"/></svg>',
    elements: [{ key: "h", tooltip: 'See <a href="https://example.org/h">details</a>' }],
    options: { tooltip: true, hover: true, tooltipSticky: true }
  }, 200, 100).el;
  fireOn(elL.querySelector("svg"), "pointermove", elL.querySelector('[data-key="h"]'));
  const a = elL.querySelector(".vellumwidget-tip a");
  ok(a !== null && a.getAttribute("href") === "https://example.org/h", "sticky tooltip: renders the link as an anchor");
  ok(a !== null && a.getAttribute("target") === "_blank" && a.getAttribute("rel") === "noopener noreferrer",
    "sticky tooltip: the link opens in a new tab with no opener or referrer");
  ok(elL.querySelector(".vellumwidget-tip").classList.contains("vellumwidget-tip-sticky"),
    "sticky tooltip: takes pointer events, so the link can be clicked");
}

// tooltip renders as HTML in the DOM (bold + line break)
{
  const elH = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><path data-key="h" d="M10 10h5v5h-5z"/></svg>',
    elements: [{ key: "h", tooltip: "Name: <b>Bob</b><br>Age: 30" }],
    options: { tooltip: true, hover: true }
  }, 200, 100).el;
  fireOn(elH.querySelector("svg"), "pointermove", elH.querySelector('[data-key="h"]'));
  const tipH = elH.querySelector(".vellumwidget-tip");
  ok(tipH.querySelector("b") !== null, "tooltip renders <b> as a real element");
  ok(tipH.innerHTML.indexOf("<br>") !== -1, "tooltip renders <br> as a line break");
}
// ===================== tooltip polish: delay / sticky / follow (#14) =====================
{
  function mountTip(opts) {
    const { el, svg } = mount({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30"><path data-key="a" d="M10 10h5v5z"/></svg>',
      elements: [{ key: "a", tooltip: "A", x0: 10, y0: 10, x1: 15, y1: 15 }],
      options: Object.assign({ tooltip: true, hover: true, select: true, selectMode: "multiple" }, opts)
    });
    return { el: el, svg: svg, tip: el.querySelector(".vellumwidget-tip") };
  }
  function hover(m) { fireOn(m.svg, "pointermove", m.el.querySelector('[data-key="a"]')); }

  // default (no delay): tip shows synchronously on hover
  const d0 = mountTip({});
  hover(d0);
  ok(d0.tip.classList.contains("vellumwidget-show"), "tooltip: shows immediately with no delay (default)");

  // delay: the reveal is deferred (not shown synchronously)
  const dd = mountTip({ tooltipDelay: 50 });
  hover(dd);
  ok(!dd.tip.classList.contains("vellumwidget-show"), "tooltip delay: reveal is deferred, not shown on the same tick");

  // sticky: the tip carries the sticky class, and on hover-out it lingers
  const ds = mountTip({ tooltipSticky: true });
  ok(ds.tip.classList.contains("vellumwidget-tip-sticky"), "tooltip sticky: tip opts into pointer events");
  hover(ds);
  ok(ds.tip.classList.contains("vellumwidget-show"), "tooltip sticky: shows on hover");
  fireOn(ds.svg, "pointerleave", ds.svg);
  ok(ds.tip.classList.contains("vellumwidget-show"), "tooltip sticky: lingers on hover-out (grace to reach it)");
  slowChecks.push(new Promise((resolve) => setTimeout(() => {
    ok(!ds.tip.classList.contains("vellumwidget-show"), "tooltip sticky: hides once the grace period is over");
    resolve();
  }, 400)));

  // non-sticky: hover-out hides immediately
  const dns = mountTip({});
  hover(dns);
  fireOn(dns.svg, "pointerleave", dns.svg);
  ok(!dns.tip.classList.contains("vellumwidget-show"), "tooltip (non-sticky): hides immediately on hover-out");
  ok(!dns.tip.classList.contains("vellumwidget-tip-sticky"), "tooltip (non-sticky): no sticky class");
}

// ===================== mark links (vellumplot's `href =`) =====================
{
  const opened = [];
  const realOpen = window.open;
  window.open = (url, target, features) => { opened.push({ url: url, target: target, features: features }); return null; };
  const calls = [];
  window.Shiny = { setInputValue: (nm, v, o, iid = untype(nm)) => calls.push({ id: iid, v: v, o: o }) };
  HTMLWidgets.shinyMode = true;
  const el = mount({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30" viewBox="0 0 60 30">' +
      '<path data-key="a" d="M1 1h9v9z"/><path data-key="b" d="M20 1h9v9z"/><path data-key="c" d="M40 1h9v9z"/></svg>',
    elements: [
      { key: "a", tooltip: "A", href: "https://example.org/a", x0: 1, y0: 1, x1: 10, y1: 10 },
      { key: "b", tooltip: "B", href: "javascript:alert(1)", x0: 20, y0: 1, x1: 29, y1: 10 },
      { key: "c", tooltip: "C", x0: 40, y0: 1, x1: 49, y1: 10 }
    ],
    options: { tooltip: true, hover: true, select: true, a11y: true, selectMode: "multiple" }
  }, 60, 30, "linkplot").el;
  const svg = el.querySelector("svg");
  const aNode = el.querySelector('[data-key="a"]');
  ok(aNode.classList.contains("vellumwidget-link"), "mark href: a mark with a link takes the link cursor class");
  ok(!el.querySelector('[data-key="c"]').classList.contains("vellumwidget-link"), "mark href: a mark without one does not");

  fireOn(svg, "click", aNode);
  ok(opened.length === 1 && opened[0].url === "https://example.org/a", "mark href: clicking the mark opens its link");
  ok(opened[0].target === "_blank" && opened[0].features === "noopener,noreferrer",
    "mark href: the link opens in a new tab with no opener or referrer");
  const click = calls.filter((c) => c.id === "linkplot_click").pop();
  ok(click && click.v.key === "a", "mark href: the click still reaches Shiny");
  ok(aNode.classList.contains("vellumwidget-selected"), "mark href: the click still selects the mark");

  opened.length = 0;
  fireOn(svg, "click", aNode, { detail: 2 });
  ok(opened.length === 0, "mark href: the second click of a double-click opens nothing more");
  for (const mod of ["shiftKey", "ctrlKey", "metaKey"]) {
    const before = !!aNode.classList.contains("vellumwidget-selected");
    fireOn(svg, "click", aNode, { [mod]: true });
    ok(opened.length === 0, "mark href: a click with " + mod.replace("Key", "") + " held opens nothing");
    ok(aNode.classList.contains("vellumwidget-selected") !== before,
      "mark href: a click with " + mod.replace("Key", "") + " held still toggles the selection");
  }
  fireOn(svg, "click", el.querySelector('[data-key="b"]'));
  ok(opened.length === 0, "mark href: a javascript: link is never opened");
  fireOn(svg, "click", el.querySelector('[data-key="c"]'));
  ok(opened.length === 0, "mark href: a mark without a link opens nothing");

  aNode.dispatchEvent(new window.FocusEvent("focusin", { bubbles: true }));
  svg.dispatchEvent(new window.KeyboardEvent("keydown", { key: " ", bubbles: true }));
  ok(opened.length === 0, "mark href: Space on a focused mark selects without opening its link");
  svg.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true }));
  ok(opened.length === 0, "mark href: Shift+Enter on a focused mark does not open its link");
  svg.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  ok(opened.length === 1 && opened[0].url === "https://example.org/a", "mark href: Enter on a focused mark opens its link");

  window.open = realOpen;
  HTMLWidgets.shinyMode = false;
  delete window.Shiny;
}

finish();
