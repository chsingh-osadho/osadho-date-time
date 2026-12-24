// Run against an installed, disposable consumer of the packed candidate.
const { chromium } = require("playwright-core");
const { buildSync } = require("esbuild");
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const path = require("node:path");
const fixture = path.resolve(process.argv[2]);

function values(deadline) {
  const rows = [];
  for (const locale of [
    "en-US",
    "en",
    "es-ES",
    "es",
    "hi-IN",
    "hi",
    "de-DE",
    "de",
  ])
    for (const cycle of [12, 24])
      for (const h of ["00", "06", "12", "18"])
        rows.push(
          deadline("2027-01-01T" + h + ":01:00Z", locale, "UTC", cycle),
        );
  return rows;
}

async function check(browser, project, expected) {
  const modules = path.resolve(__dirname, "..", "node_modules");
  const React = require(path.join(modules, "react"));
  const { renderToString } = require(path.join(modules, "react-dom/server"));
  const html = renderToString(
    React.createElement("pre", null, JSON.stringify(expected)),
  );
  const { outputFiles, metafile } = buildSync({
    stdin: {
      resolveDir: fixture,
      contents: `
      const React = require('react')
      const {hydrateRoot} = require('react-dom/client')
      const original = document.querySelector('pre')
      const rows = (${values.toString()})(require('@osadho/date-time').deadline)
      const errors = []
      function App() {
        React.useEffect(() => {
          globalThis.report = { rows, errors, reused: original === document.querySelector('pre') }
        }, [])
        return React.createElement('pre', null, JSON.stringify(rows))
      }
      hydrateRoot(document.querySelector('#app'), React.createElement(App),
        {onRecoverableError: error => errors.push(String(error))})
    `,
    },
    bundle: true,
    minify: true,
    platform: "browser",
    nodePaths: [modules],
    write: false,
    metafile: true,
  });
  assert(
    !Object.keys(metafile.inputs).some((f) => f.endsWith("/dist/server.js")),
  );
  const page = await browser.newPage({ timezoneId: "America/Los_Angeles" });
  try {
    await page.context().setOffline(true);
    await page.setContent('<div id="app">' + html + "</div>");
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.waitForFunction(() => !!globalThis.report, null, {
      timeout: 5000,
    });
    const result = await page.evaluate(() => globalThis.report);
    assert.deepEqual(result.rows, expected);
    assert.deepEqual(result.errors, []);
    assert.equal(result.reused, true);
    console.log(
      project,
      React.version,
      "offline hydration PASS",
      expected.length,
    );
  } finally {
    await page.close();
  }
}

async function run() {
  const load = createRequire(path.join(fixture, "package.json"));
  const expected = values(load("@osadho/date-time").deadline);
  assert.equal(expected.length, 64);
  assert(!expected.includes("—"));
  const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ["--disable-background-networking"],
  });
  try {
    await check(browser, "synthetic", expected);
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
