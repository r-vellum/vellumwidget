// Build the test bundle (esbuild.js --test: srcts/ with the test seams),
// then run every headless JS suite (tests/js/*.test.js), each in its own Node
// process (several at once), so no suite sees another's widgets or globals. Prints
// each suite's output and "ALL PASS" when every suite passes; exits non-zero otherwise.
// Run with: node tests/js/run.js [suite.test.js ...]
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync, spawn } = require("child_process");

const dir = __dirname;
const args = process.argv.slice(2);
const suites = args.length
  ? args.map((f) => path.basename(f))
  : fs.readdirSync(dir).filter((f) => /\.test\.js$/.test(f)).sort();

// A suite that has not finished after this long fails as a timeout.
const TIMEOUT_MS = Number(process.env.VW_JS_TIMEOUT_MS) || 120000;

function runSuite(f) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(dir, f)]);
    let out = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, TIMEOUT_MS);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (status) => {
      clearTimeout(timer);
      if (timedOut) out += "\ntimed out after " + TIMEOUT_MS / 1000 + " s\n";
      resolve({ f, out, timedOut, pass: !timedOut && status === 0 && /ALL PASS/.test(out) });
    });
  });
}

// Run the suites a few at a time, then report them in name order.
async function main() {
  const results = [];
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(os.cpus().length, 8)) }, async () => {
    while (next < suites.length) {
      const i = next++;
      results[i] = await runSuite(suites[i]);
    }
  });
  await Promise.all(workers);
  const failed = [];
  let checks = 0;
  for (const r of results) {
    checks += (r.out.match(/^ {2}ok {2}- /gm) || []).length;
    console.log("# " + r.f + (r.pass ? "" : r.timedOut ? " -- FAILED (timeout)" : " -- FAILED"));
    process.stdout.write(r.out.replace(/\n?ALL PASS\n?$/, "\n"));
    if (!r.pass) failed.push(r.f + (r.timedOut ? " (timeout)" : ""));
  }
  console.log("\n" + suites.length + " suites, " + checks + " checks passed");
  // exit once the output is flushed (a pipe is written asynchronously)
  const msg = failed.length === 0 ? "ALL PASS\n" : "FAILED: " + failed.join(", ") + "\n";
  process.stdout.write(msg, () => process.exit(failed.length === 0 ? 0 : 1));
}
execFileSync(process.execPath, [path.join(__dirname, "..", "..", "esbuild.js"), "--test"], { stdio: "inherit" });
main();
