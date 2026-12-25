import { mkdir, readFile, realpath, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";

const root = resolve(".dev/Therapy-Dev");
const refuse = () => {
  throw Error(
    "Deployment requires an explicitly marked, local synthetic development vault.",
  );
};
if (
  process.argv[2] !== "--confirm-development" ||
  (await realpath(root).catch(() => "")) !== root ||
  (await readFile(join(root, ".therapy-dev"), "utf8").catch(() => "")) !==
    "synthetic-only\n"
)
  refuse();
let dir = root;
for (const part of [".obsidian", "plugins", "therapy-notes"]) {
  dir = join(dir, part);
  await mkdir(dir).catch((error) => {
    if (error.code !== "EEXIST") throw error;
  });
  if ((await realpath(dir)) !== dir) refuse();
}
for (const name of ["manifest.json", "styles.css", "main.js"]) {
  const tmp = join(dir, randomUUID());
  await writeFile(tmp, await readFile(name), { flag: "wx" });
  await rename(tmp, join(dir, name));
}
