import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(file, "utf8");
const manifest = JSON.parse(read("package.json"));

test("preview is private and has no publishing configuration", () => {
  assert.equal(manifest.private, true);
  assert.equal(manifest.license, "UNLICENSED");
  assert.match(manifest.version, /^\d+\.\d+\.\d+-preview\.\d+$/);
  assert.equal(manifest.publishConfig, undefined);
  assert.equal(
    manifest.scripts.prepublishOnly,
    "node -e \"throw Error('Local evaluation only')\"",
  );
});

test("preview documentation and lock agree with the manifest", () => {
  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(lock.packages[""].version, manifest.version);
  for (const file of ["CHANGELOG.md", "MIGRATION.md"]) {
    assert.ok(read(file).startsWith("# " + manifest.version + " "));
  }
  assert.match(read("MIGRATION.md"), /rollback/i);
});
