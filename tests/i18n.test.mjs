import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ageLabel,
  count,
  pretty,
  ru,
  setLanguage,
  t,
  translate,
} from "../src/i18n.ts";

test("every validation and storage message has a Russian translation", () => {
  for (const path of ["src/domain/model.ts", "src/storage/store.ts"]) {
    const source = readFileSync(path, "utf8");
    const messages = [...source.matchAll(/"([A-Z][^"\n]* [^"\n]*\.)"/g)];
    assert(messages.length > 4, path);
    for (const [, message] of messages) assert(message in ru, message);
  }
  assert("SUD must be between 0 and 10." in ru);
  assert("VOC must be between 1 and 7." in ru);
});

test("translations keep their placeholders", () => {
  const names = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [en, text] of Object.entries(ru)) {
    assert(text.trim(), en);
    assert.deepEqual(names(text), names(en), en);
  }
});

test("Russian plurals, ages and dates; English stays available", () => {
  setLanguage("ru");
  assert.deepEqual(
    [0, 1, 2, 5, 11, 21, 22, 112].map((n) => count(n, "session")),
    [
      "0 сессий",
      "1 сессия",
      "2 сессии",
      "5 сессий",
      "11 сессий",
      "21 сессия",
      "22 сессии",
      "112 сессий",
    ],
  );
  assert.deepEqual([1, 3, 12, 41, 1.5].map(ageLabel), [
    "1 год",
    "3 года",
    "12 лет",
    "41 год",
    "1,5 года",
  ]);
  assert.match(pretty("2026-12-18"), /^18 дек\.? 2026$/);
  assert.equal(t("Open {name}", { name: "$& {n}" }), "Открыть $& {n}");
  assert.equal(translate("constructor"), "constructor");
  setLanguage("en");
  assert.equal(count(1, "place"), "1 place");
  assert.equal(pretty(""), "No sessions");
});
