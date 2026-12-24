import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(file, "utf8");
const manifest = JSON.parse(read("package.json"));

test("preview is private and has no publishing configuration", () => {
  assert.equal(manifest.private, true);
  assert.equal(manifest.license, "MIT");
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

test("MIT notice and engineering attribution ship with the preview", () => {
  const license = read("LICENSE");
  assert.ok(license.startsWith("MIT License\n\nCopyright (c) 2026 OSADHO\n"));
  assert.ok(license.includes("Permission is hereby granted"));
  assert.ok(license.includes('THE SOFTWARE IS PROVIDED "AS IS"'));
  assert.equal(manifest.author, "OSADHO Engineering");
  assert.equal(JSON.parse(read("package-lock.json")).packages[""].license, "MIT");
  assert.ok(manifest.files.includes("NOTICE.md"));
  assert.match(read("NOTICE.md"), /IANA/);
});

test("repository metadata points to the approved public destination", () => {
  assert.deepEqual(manifest.repository, {
    type: "git",
    url: "git+https://github.com/chsingh-osadho/osadho-date-time.git",
  });
});

test("review archive includes the private reporting policy", () => {
  const policy = read("SECURITY.md");
  assert.ok(manifest.files.includes("SECURITY.md"));
  assert.ok(read("README.md").includes("](SECURITY.md)"));
  for (const term of [
    "GitHub Private Vulnerability Reporting",
    "chsingh-osadho/osadho-date-time/security/advisories/new",
    "OSADHO Engineering",
    "3 business days",
    "7 business days",
    "latest stable release",
    "current candidate",
    "no bug bounty",
  ]) {
    assert.ok(policy.includes(term), term);
  }
});
