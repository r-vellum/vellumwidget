// Tooltip text handling: a safe-HTML allow-list sanitiser and a plain-text form.

// Render a tooltip string as *safe* HTML: escape everything, then re-enable a
// fixed allow-list of inert, attribute-free tags. Data values can't inject
// scripts, event handlers, or attributes (an opening tag carrying attributes
// stays escaped), so an author can build multi-line / bold tooltips (e.g. via
// vellumplot's `tooltip =`) with `<br>` / `<b>` without any XSS surface.
// The one tag with an attribute is a link, `<a href="...">` (the href alone,
// quoted), whose URL must pass `safeUrl()`; it always opens in a new tab with
// no opener or referrer. A sticky tooltip lets the pointer reach it.
export const TIP_TAGS = ["b", "i", "em", "strong", "br", "span"];
export const LINK_TARGET = "_blank";
export const LINK_REL = "noopener noreferrer";
export function sanitizeTip(s: string): string {
  let out = String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  for (const t of TIP_TAGS) {
    out = out
      .replace(new RegExp("&lt;" + t + "&gt;", "gi"), "<" + t + ">")
      .replace(new RegExp("&lt;/" + t + "&gt;", "gi"), "</" + t + ">")
      .replace(new RegExp("&lt;" + t + "\\s*/&gt;", "gi"), "<" + t + ">");
  }
  // The escaping above leaves quotes alone, so a quoted href never contains
  // `"` (or `'`) and the attribute value is everything between the quotes.
  let opened = 0;
  out = out.replace(
    /&lt;a\s+href\s*=\s*(?:"([^"]*)"|'([^']*)')\s*&gt;/gi,
    (m: string, dq: string | undefined, sq: string | undefined) => {
      const url = safeUrl(unescapeAttr(dq !== undefined ? dq : (sq || "")));
      if (url === null) return m;
      opened++;
      return '<a href="' + escapeAttr(url) + '" target="' + LINK_TARGET +
        '" rel="' + LINK_REL + '">';
    }
  );
  if (opened > 0) out = out.replace(/&lt;\/a\s*&gt;/gi, "</a>");
  return out;
}

// The text of an attribute value as a browser reads it: the escaping
// `sanitizeTip()` added undone, then character references decoded, so
// `&#106;avascript:` is checked as the `javascript:` it spells.
const NAMED_REFS: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", colon: ":", tab: "\t",
  newline: "\n", sol: "/", nbsp: "\u00a0", period: ".", lpar: "(", rpar: ")"
};
function unescapeAttr(v: string): string {
  let s = v.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  // Decode until stable, so a doubly-encoded reference can't slip a scheme
  // past the check (the browser decodes once; checking the fully decoded text
  // is the stricter reading).
  for (let i = 0; i < 4; i++) {
    const next = s.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);?/g, (m, ref: string) => {
      if (ref[0] === "#") {
        const code = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      }
      const named = NAMED_REFS[ref.toLowerCase()];
      return named !== undefined ? named : m;
    });
    if (next === s) break;
    s = next;
  }
  return s;
}

function escapeAttr(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;")
    .replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// A link URL a tooltip or a mark's `href` may open: http(s) or a relative URL,
// else null. The URL is read as a browser's URL parser reads it: leading and
// trailing control characters and spaces trimmed, tabs and newlines removed
// anywhere (`java\tscript:` is `javascript:`), and the result is what the
// link gets, so the URL checked is the URL followed. Any other control
// character is refused rather than guessed at.
export function safeUrl(u: unknown): string | null {
  if (typeof u !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const s = u.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "").replace(/[\t\n\r]/g, "");
  // eslint-disable-next-line no-control-regex
  if (s === "" || /[\u0000-\u001f\u007f]/.test(s)) return null;
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(s);
  if (scheme) {
    const name = scheme[1].toLowerCase();
    return name === "http" || name === "https" ? s : null;
  }
  // No scheme: relative. A colon before the first `/`, `?` or `#` could still
  // name one to a lenient reader, so refuse it.
  const head = s.split(/[/?#]/)[0];
  return head.indexOf(":") === -1 ? s : null;
}

// Open a mark's `href` in a new tab, with no opener or referrer, when it
// passes `safeUrl()`. Returns whether it opened anything.
export function openLink(url: unknown): boolean {
  const safe = safeUrl(url);
  if (safe === null || typeof window === "undefined" || typeof window.open !== "function") return false;
  window.open(safe, LINK_TARGET, "noopener,noreferrer");
  return true;
}

// Plain-text form of a (possibly HTML) tooltip, for an aria-label, a spoken
// announcement or a `textContent` cell: drop complete tags, collapse whitespace.
// NOT an HTML sanitiser -- an unterminated tag such as `<img src=x onerror=...`
// survives it -- so its result must only ever reach the DOM as text
// (`textContent` / `setAttribute`), never through `innerHTML`.
export function stripTags(s: string): string {
  return String(s).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
