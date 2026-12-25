import test from "node:test";
import assert from "node:assert/strict";
import {
  parse,
  ageInYears,
  within,
  iso,
  index,
  nextCode,
  sessionPath,
  update,
  score,
  blocks,
  insertTag,
  tagBlock,
  tagMatches,
  tagName,
  withTag,
  withoutTag,
} from "../src/domain/model.ts";
const base = { schema_version: 1, client_id: "a" };
const profile = {
  ...base,
  type: "therapy-client",
  status: "active",
  created_at: "2026-12-01",
  custom: ["keep"],
};
const c = parse("Клиенты/C001/Profile.md", profile);
test("boundaries and unicode", () => {
  assert(within(c.path, "Клиенты"));
  for (const path of [
    "Clients2/X",
    "Clients/../X",
    "Clients/./X",
    "Clients//X",
    "Clients/\\X",
    "Clients/.obsidian/X",
    "Clients/foo#x",
  ])
    assert(!within(path, "Clients"));
});
test("dates, codes and collisions", () => {
  assert(!iso("2026-02-29"));
  assert(iso("2024-02-29"));
  assert.equal(nextCode(["C001", "C004"], "C"), "C005");
  assert.equal(
    sessionPath("S", "2026-01-01", (p) => !p.endsWith("-3.md")),
    "S/2026-01-01-3.md",
  );
});
test("identity survives rename, duplicates excluded and unknown properties preserved", () => {
  const renamed = parse("Клиенты/C001/Профиль.md", profile);
  assert.equal(c.id, renamed.id);
  assert.equal(index([c, renamed]).records.length, 0);
  const f = { ...profile };
  update(f, c, { status: "archived" });
  assert.deepEqual(f.custom, ["keep"]);
  assert.throws(() => update(f, c, { status: "active" }));
  assert.throws(() => parse(c.path, { ...profile, schema_version: 2 }));
});
test("independent entries and optional scores", () => {
  const obs = { target_id: "t", target: "[[T001]]" };
  const session = {
    ...base,
    type: "therapy-session",
    session_id: "s",
    date: "2026-10-02",
  };
  assert.deepEqual(parse("s.md", session).observations, []);
  const r = parse("s.md", {
    ...session,
    observations: [
      { ...obs, sud: 0, voc: 7 },
      obs,
      { ...obs, sud: 10, voc: 1 },
    ],
  });
  assert.deepEqual(
    r.observations.map((o) => o.sud),
    [0, undefined, 10],
  );
  for (const [key, n] of [
    ["sud", 11],
    ["voc", 0],
    ["sud", -1],
    ["voc", 8],
    ["voc", "2"],
  ])
    assert.throws(() => score(key, n));
  const staged = (stage) =>
    parse("s.md", { ...session, observations: [{ ...obs, stage }] });
  assert.equal(staged("final").observations[0].stage, "final");
  assert.equal(staged(undefined).observations[0].stage, undefined);
  assert.throws(() => staged("later"));
});

test("age uses completed calendar years and rejects invalid dates", () => {
  assert.equal(ageInYears("1980-12-23", "2026-12-22"), 45);
  assert.equal(ageInYears("1980-12-23", "2026-12-23"), 46);
  assert.equal(ageInYears("2000-02-29", "2025-02-28"), 24);
  assert.equal(ageInYears("2000-02-29", "2025-03-01"), 25);
  for (const date of ["", "2001-02-29", "2027-01-01", "0000-01-01"])
    assert.throws(() => ageInYears(date, "2026-12-22"));
});

test("tag names are normalized, validated and matched like Obsidian tags", () => {
  assert.equal(tagName(" #Safe place "), "Safe-place");
  assert.equal(tagName("безопасное место"), "безопасное-место");
  assert.equal(tagName("technique/grounding/"), "technique/grounding");
  for (const bad of ["", "#", "2026", "a,b", "a#b", "a.b"])
    assert.throws(() => tagName(bad));
  assert(tagMatches("Technique/Grounding", "technique"));
  assert(!tagMatches("techniques", "technique"));
  const session = {
    ...base,
    type: "therapy-session",
    session_id: "s",
    date: "2026-10-02",
  };
  const tags = (value) => parse("s.md", { ...session, tags: value }).tags;
  assert.deepEqual(tags(undefined), []);
  assert.deepEqual(tags("#one, two"), ["one", "two"]);
  assert.deepEqual(tags(["One", "one", 5, null, "2026"]), ["One"]);
  assert.deepEqual(withTag(["One", 5], "one"), ["One", 5]);
  assert.deepEqual(withTag("one two", "three"), ["one", "two", "three"]);
  assert.deepEqual(withoutTag(["#One", 5, "two"], "one"), [5, "two"]);
});

test("inline tags are found per passage and ignored in code, links and headings", () => {
  const body =
    "\n## Work\n\nUsed it #grounding, then `#no` [[Note #no]] x#no #12.\nLine two #Заземление\n\n```\n#no\n\n#no\n```\n\n| a | b |\n\nLast ^ref1\n";
  const found = blocks(body);
  assert.deepEqual(
    found.map((b) => b.tags.map((t) => t.name)),
    [[], ["grounding", "Заземление"], [], [], [], []],
  );
  assert.deepEqual(
    found.map((b) => b.taggable),
    [false, true, false, false, false, true],
  );
  for (const b of found) {
    assert.equal(body.slice(b.start, b.start + b.text.length), b.text);
    for (const t of b.tags)
      assert.equal(b.text.slice(t.from, t.to), "#" + t.name);
  }
  assert(tagBlock(body, found[5], "x").endsWith("Last #x ^ref1\n"));
  assert(tagBlock(body, found[1], "x").includes("#Заземление #x\n\n```"));
  assert.deepEqual(blocks(" \n\n"), []);
  assert.deepEqual(
    blocks("One\r\n\r\nTwo #a\r\n").map((b) => b.text),
    ["One", "Two #a"],
  );
});

test("editor tags never split a word", () => {
  const put = (text, from, to) => {
    const { at, added } = insertTag(text, from, to, "t");
    return text.slice(0, at) + added + text.slice(at);
  };
  assert.equal(put("breathing space", 3, 3), "breathing #t space");
  assert.equal(put("one two three", 0, 8), "one two #t three");
  assert.equal(put("one\n\ntwo", 4, 4), "one\n#t\ntwo");
  assert.equal(put("", 0, 0), "#t");
});
