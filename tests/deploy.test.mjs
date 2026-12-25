import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  symlinkSync,
  rmSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";

test("deployment requires confirmation, marker and a contained destination", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "therapy-deploy-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const deploy = (...args) =>
    spawnSync(process.execPath, [resolve("scripts/deploy.mjs"), ...args], {
      cwd,
    }).status;
  const confirm = "--confirm-development";
  const vault = join(cwd, ".dev/Therapy-Dev");
  const files = ["main.js", "manifest.json", "styles.css"];
  for (const file of files) writeFileSync(join(cwd, file), "test");
  assert.equal(deploy(confirm), 1);
  mkdirSync(vault, { recursive: true });
  assert.equal(deploy(confirm), 1);
  writeFileSync(join(vault, ".therapy-dev"), "synthetic-only\n");
  assert.equal(deploy(), 1);
  const config = join(vault, ".obsidian");
  symlinkSync(cwd, config);
  assert.equal(deploy(confirm), 1);
  rmSync(config);
  assert.equal(deploy(confirm), 0);
  assert.deepEqual(
    readdirSync(join(config, "plugins/therapy-notes")).sort(),
    files,
  );
});
