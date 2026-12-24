const { buildSync } = require("esbuild");
const { chromium } = require("playwright-core");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const dir = process.argv[2];
const code = `
const x=require('@osadho/date-time')
const reject=f=>{try{f()}catch{return true}return false}
const sample=(d,t,z)=>x.preview(x.plainDate(d),x.localTime(t),z)
const cold = ['us/eastern','US/Eastern','us/eastern','aMeRiCa/nEW_yORK','asia/katmandu','utc'].map(x.zone)
globalThis.result=[
...['2026-02-30','2026-02-29','2026-2-01'].map(v=>reject(()=>x.plainDate(v))),
x.plainDate('2028-02-29'),
...['2026-12-18','2026-12-18T12:00:00','2026-12-18T12:00:00+25:00','2026-12-18T12:00:00.1234567Z'].map(v=>reject(()=>x.instant(v))),
...['','.1','.10','.123','.1234','.12345','.123456'].map(f=>x.instant('2026-12-20T18:00:00'+f+'+05:30')),
...['UTC','Asia/Kathmandu','US/Eastern','America/New_York'].map(x.zone),
...['Invalid/Zone','+05:30'].map(v=>reject(()=>x.zone(v))),
sample('2027-03-14','02:30','America/New_York'), sample('2027-11-07','01:30','America/New_York'),
sample('2027-04-04','01:45','Australia/Lord_Howe'),sample('2027-10-03','02:15','Australia/Lord_Howe'),
x.deadline('2026-12-20T12:30:00Z','en-US','UTC',24),x.displayDate('2028-02-29','en-US'),
...cold,...[12,24].map(c=>x.deadline('2026-12-20T12:30:00Z','en-US','Asia/Kathmandu',c))]
`;
async function run() {
  const node = JSON.parse(
    execFileSync(
      process.execPath,
      ["-e", code + ";console.log(JSON.stringify(result))"],
      { cwd: dir },
    ),
  );
  const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    headless: true,
  });
  try {
    for (const target of ["browser", "react-native"]) {
      const bundle = (contents) =>
        buildSync({
          stdin: { contents, resolveDir: dir },
          platform: "browser",
          conditions: [target],
          bundle: true,
          minify: true,
          metafile: true,
          write: false,
          target: "es2020",
          logLevel: "silent",
        });
      require("node:assert").throws(
        () => bundle('module.exports=require("@osadho/date-time/server")'),
        /Could not resolve/,
      );
      const output = bundle(code);
      const files = Object.keys(output.metafile.inputs);
      if (files.some((f) => f.endsWith("/server.js")))
        throw Error("Server leaked");
      const js = output.outputFiles[0];
      console.log(
        target,
        js.contents.length,
        "bytes",
        files.map((f) => f.split("/").pop()).join(","),
      );
      if (target === "browser") {
        const page = await browser.newPage({
          timezoneId: "America/Los_Angeles",
        });
        await page.context().setOffline(true);
        await page.addScriptTag({ content: js.text });
        require("node:assert/strict").deepEqual(
          await page.evaluate(() => globalThis.result),
          node,
        );
        console.log(
          "Chromium",
          browser.version(),
          "matches Node",
          node.length,
          "values",
        );
      } else if (process.env.HERMESC) {
        const file = dir + "/native.js";
        fs.writeFileSync(file, js.contents);
        execFileSync(
          process.env.HERMESC,
          ["-emit-binary", "-out", file + ".hbc", file],
          { stdio: "pipe" },
        );
        console.log("Hermes bytecode compiled only");
      }
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e.message.slice(0, 1200));
  process.exitCode = 1;
});
