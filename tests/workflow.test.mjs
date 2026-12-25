import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { parse, stringify } from "yaml";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const { window } = new JSDOM("<body></body>");
const { document, HTMLElement } = window;
const proto = HTMLElement.prototype;
proto.createEl = function (tag, opts = {}) {
  const el = document.createElement(tag);
  if (typeof opts === "string") el.className = opts;
  else {
    if (opts.cls) el.className = opts.cls;
    if (opts.text) el.textContent = opts.text;
    for (const k of ["type", "value", "placeholder"])
      if (opts[k]) el[k] = opts[k];
    for (const [k, v] of Object.entries(opts.attr ?? {})) el.setAttribute(k, v);
  }
  this.append(el);
  return el;
};
proto.createDiv = function (o) {
  return this.createEl("div", o);
};
proto.createSpan = function (o) {
  return this.createEl("span", o);
};
proto.addClass = function (c) {
  this.classList.add(c);
};
proto.empty = function () {
  this.replaceChildren();
};
proto.scrollIntoView = () => {};
class TFolder {
  children = [];
  constructor(path) {
    this.path = path;
    this.name = path.split("/").pop();
  }
}
class TFile {
  extension = "md";
  constructor(path, text) {
    this.path = path;
    this.name = path.split("/").pop();
    this.text = text;
  }
}
function getFrontMatterInfo(text) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  return {
    frontmatter: match?.[1] ?? "",
    contentStart: match?.[0].length ?? 0,
  };
}
const fm = (f) => parse(getFrontMatterInfo(f.text).frontmatter);
const files = new Map();
const add = (f) => {
  assert(!files.has(f.path), "Unexpected overwrite");
  files.set(f.path, f);
  files.get(f.path.split("/").slice(0, -1).join("/"))?.children.push(f);
  return f;
};
const opened = [];
const leaf = { openFile: async (f) => opened.push(f.path) };
const app = {
  vault: {
    getAbstractFileByPath: (p) => files.get(p),
    getFolderByPath: (p) =>
      files.get(p) instanceof TFolder && !(files.get(p) instanceof TFile)
        ? files.get(p)
        : null,
    getFileByPath: (p) => (files.get(p) instanceof TFile ? files.get(p) : null),
    createFolder: async (p) => add(new TFolder(p)),
    create: async (p, text) => add(new TFile(p, text)),
    read: async (f) => f.text,
    cachedRead: async (f) => f.text,
    process: async (f, fn) => {
      f.text = fn(f.text);
      return f.text;
    },
    on: () => {},
  },
  metadataCache: {
    getFileCache: (f) => ({
      frontmatter: fm(f),
      tags: (
        f.text
          .slice(getFrontMatterInfo(f.text).contentStart)
          .match(/(?<!\S)#[\p{L}\p{N}_/-]+/gu) ?? []
      ).map((tag) => ({ tag })),
    }),
    on: () => {},
  },
  workspace: {
    getLeavesOfType: () => [],
    onLayoutReady: (fn) => fn(),
    getLeaf: () => leaf,
    createLeafBySplit: () => leaf,
  },
  fileManager: {
    processFrontMatter: async (f, fn) => {
      const data = fm(f);
      fn(data);
      f.text =
        "---\n" +
        stringify(data) +
        "---\n" +
        f.text.slice(getFrontMatterInfo(f.text).contentStart);
    },
  },
};
let viewFactory;
let settings = { language: "en" };
class Plugin {
  app = app;
  async loadData() {
    return { root: "Clients", ...settings };
  }
  registerView(_, factory) {
    viewFactory = factory;
  }
  register() {}
  registerEvent() {}
  addSettingTab() {}
  addRibbonIcon() {}
  addCommand() {}
}
class ItemView {
  app = app;
  contentEl = document.body.createDiv();
}
class Modal {
  modalEl = document.body.createDiv();
  contentEl = this.modalEl.createDiv();
  setTitle() {}
  open() {}
  close() {
    this.modalEl.remove();
    this.onClose?.();
  }
}
const errors = [];
const api = {
  Plugin,
  ItemView,
  Modal,
  PluginSettingTab: class {},
  TFile,
  TFolder,
  getFrontMatterInfo,
  stringifyYaml: stringify,
  parseYaml: parse,
  setIcon() {},
  Notice: class {
    constructor(text) {
      errors.push(text);
    }
  },
};
const mod = { exports: {} };
const source = readFileSync("main.js", "utf8");
runInNewContext(source, {
  module: mod,
  require: (name) => {
    assert.equal(name, "obsidian");
    return api;
  },
  window,
  Event: window.Event,
  crypto,
});
const tick = () => new Promise((resolve) => setImmediate(resolve));
test("production bundle runs a synthetic client workflow with simulated Obsidian APIs", async () => {
  const plugin = new mod.exports.default();
  await plugin.onload();
  const s = plugin.store;
  const a = await s.addClient("Саша", "1985-10-07"),
    b = await s.addClient("", "1985-10-07");
  s.refresh();
  const ca = s.list(a, "client")[0],
    cb = s.list(b, "client")[0];
  assert.equal(cb.label, "C002");
  const one = await s.addSession(ca, "2026-12-01");
  const original = one.text;
  s.refresh();
  await assert.rejects(s.addSession(ca, "2026-12-01"));
  const two = await s.addSession(ca, "2026-12-01", true);
  assert.equal(two.name, "2026-12-01-2.md");
  assert.equal(one.text, original);
  const later = await s.addSession(ca, "2026-12-08");
  const id = await s.addTarget(ca, "First");
  await s.addTarget(ca, "Second");
  await s.addTarget(cb, "Unrelated");
  s.refresh();
  const [last, second, first] = s.list(a, "session");
  assert.equal(last.path, later.path);
  const target = s.list(a, "target").find((t) => t.id === id);
  const other = s.list(a, "target").find((t) => t.id !== id);
  one.text =
    one.text.replace(
      "schema_version: 1",
      "schema_version: 1\ncustom: preserved",
    ) + "\n# Ручная правка\n";
  await s.saveObservation(first, target, { sud: 0, voc: 7 });
  await s.saveObservation(first, other, {});
  await s.saveObservation(first, target, { sud: 5, notes: "text" });
  await s.saveObservation(last, target, { voc: 3 });
  await assert.rejects(async () =>
    s.saveObservation(first, s.list(b, "target")[0], {}),
  );
  assert.equal(fm(one).custom, "preserved");
  assert(one.text.endsWith("# Ручная правка\n"));
  assert.deepEqual(
    fm(one).observations.map((o) => o.sud),
    [0, undefined, 5],
  );
  assert.equal(fm(later).observations[0].voc, 3);
  assert.equal(fm(two).observations, undefined);
  await s.setStatus(target, "completed");
  await s.setStatus(cb, "archived");
  s.refresh();
  assert.equal(s.list(b, "client")[0].status, "archived");
  await s.setStatus(s.list(b, "client")[0], "active");
  files.delete(one.path);
  one.path = "Clients/C001/Sessions/Сессия.md";
  files.set(one.path, one);
  s.refresh();
  assert.equal(
    s.list(a, "session").find((n) => n.id === first.id).path,
    one.path,
  );
  const book = viewFactory({});
  await book.onOpen();
  const el = book.contentEl;
  const input = el.querySelector("input");
  input.value = "саш";
  input.dispatchEvent(new window.Event("input"));
  assert.equal(el.querySelectorAll(".tn-client").length, 1);
  el.querySelector(".tn-row").click();
  await tick();
  assert.equal(el.querySelectorAll(".tn-rows button").length, 3);
  assert(el.querySelector(".tn-preview").textContent.includes("Session focus"));
  book.visit(a, "session", first.id);
  await tick();
  assert(el.querySelector(".tn-preview").textContent.includes("Ручная правка"));
  assert.equal(el.querySelectorAll(".tn-observation").length, 3);
  el.querySelector('button[aria-label="Add observation"]').click();
  const form = document.querySelector("form");
  const picker = form.querySelector("select");
  picker.value = target.id;
  picker.dispatchEvent(new window.Event("change"));
  form.requestSubmit();
  await tick();
  assert.equal(fm(one).observations.length, 4);
  s.refresh();
  book.visit(a, "target", target.id);
  assert.equal(el.querySelectorAll(".tn-observation").length, 4);
  book.visit(a);
  el.querySelector('button[aria-label="New session"]').click();
  const date = document.querySelector("input[type=date]");
  date.value = "2026-12-08";
  date.dispatchEvent(new window.Event("input"));
  assert.equal(
    document.querySelector("button[type=submit]").textContent,
    "Create separate session",
  );
  document.querySelector("form").requestSubmit();
  await tick();
  // The new session opens in the book, ready to write, never natively.
  s.refresh();
  book.draw();
  await tick();
  assert.deepEqual(opened, []);
  const fresh = files.get("Clients/C001/Sessions/2026-12-08-2.md");
  assert.equal(book.selected, fm(fresh).session_id);
  const editor = el.querySelector("textarea.tn-editor");
  assert.equal(document.activeElement, editor);
  assert(
    el.querySelector(".tn-left .tn-prior").textContent.includes("8 Dec 2026"),
  );
  editor.value = "Written in the book";
  editor.dispatchEvent(new window.Event("input"));
  el.querySelector('button[aria-label="Done"]').click();
  await tick();
  assert(fresh.text.includes("Written in the book"));
  assert(!el.querySelector(".tn-editor, .tn-prior"));
  // Picking an existing session in the date dialog also stays in the book.
  el.querySelector('button[aria-label="New session"]').click();
  const again = document.querySelector("form input[type=date]");
  again.value = fm(one).date;
  again.dispatchEvent(new window.Event("input"));
  document.querySelector("form .tn-conflict button").click();
  await tick();
  assert.equal(
    fm(files.get(s.records.find((r) => r.id === book.selected).path)).date,
    fm(one).date,
  );
  assert(!document.querySelector("form"));
  assert.deepEqual(opened, []);
  assert.deepEqual(errors, []);
  assert.equal(s.issues, 0);
});

test("invalid templates, missing files and stale identities fail closed", async () => {
  const plugin = new mod.exports.default();
  await plugin.onload();
  const s = plugin.store;
  s.config.session = "../private.md";
  const cid = await s.addClient("Test", "1985-10-07");
  s.refresh();
  const c = s.list(cid, "client")[0];
  await assert.rejects(s.addSession(c, "2025-01-01"));
  s.config.session = "Templates/Missing.md";
  await assert.rejects(s.addSession(c, "2025-01-01"));
  const template = add(new TFile("Templates/Сессия.md", "## Что изменилось?"));
  s.config.session = template.path;
  s.config.naming = "coded";
  const note = await s.addSession(c, "2025-01-01");
  assert(note.text.includes("## Что изменилось?"));
  assert.equal(note.name, "Session-2025-01-01.md");
  s.refresh();
  const r = s.records.find((n) => n.path === note.path);
  const prior = note.text;
  note.text = note.text.replace(r.id, "another");
  await assert.rejects(s.verify(r));
  note.text = prior;
  files.delete(note.path);
  await assert.rejects(s.verify(r));
});

test("target ages sort within resolution groups, can be changed and cleared", async () => {
  const plugin = new mod.exports.default();
  await plugin.onload();
  const s = plugin.store;
  const id = await s.addClient("Age test", "1985-10-07");
  s.refresh();
  const client = s.list(id, "client")[0];
  for (const [label, age, status] of [
    ["A", 6, "completed"],
    ["B", 12, "deferred"],
    ["C", undefined, "identified"],
    ["D", undefined, "completed"],
    ["E", 0, "in progress"],
    ["F", 3, "identified"],
  ]) {
    const tid = await s.addTarget(client, label, age);
    s.refresh();
    const r = s.list(id, "target").find((t) => t.id === tid);
    if (status !== r.status) await s.setStatus(r, status);
  }
  s.refresh();
  const order = () => Array.from(s.list(id, "target"), (r) => r.label).join("");
  assert.equal(order(), "EFBCAD");
  const book = viewFactory({});
  await book.onOpen();
  book.visit(id, "target");
  const el = book.contentEl;
  assert.equal(el.querySelector(".tn-age").textContent, "Age 0");
  const target = s.list(id, "target")[0];
  const file = s.file(target);
  const edit = async (title, value) => {
    el.querySelector('button[aria-label="' + title + '"]').click();
    const form = document.querySelector("form");
    form.querySelector("input").value = value;
    form.requestSubmit();
    await tick();
    s.refresh();
    book.draw();
  };
  await edit("Age 0", "15");
  assert.equal(fm(file).age_at_event, 15);
  assert.equal(order(), "FBECAD");
  await assert.rejects(s.setAge(target, 9));
  await edit("Age 15", "");
  assert.equal(fm(file).age_at_event, null);
  assert.equal(order(), "FBCEAD");
  await assert.rejects(s.addTarget(client, "Invalid", -1));
  el.querySelector('button[aria-label="New target"]').click();
  const form = document.querySelector("form");
  form.querySelector("input").value = "G";
  form.querySelector('input[type="number"]').value = "1.5";
  form.requestSubmit();
  await tick();
  s.refresh();
  assert.equal(order(), "GFBCEAD");
  assert.equal(s.list(id, "target")[0].age, 1.5);
});

test("client birth date is required on creation, editable on legacy profiles and displayed as age", async () => {
  const plugin = new mod.exports.default();
  await plugin.onload();
  const s = plugin.store;
  const before = files.size;
  await assert.rejects(s.addClient("Future", "9999-02-02"));
  await assert.rejects(s.addClient("Unknown", ""));
  assert.equal(files.size, before);
  const book = viewFactory({});
  await book.onOpen();
  const el = book.contentEl;
  el.querySelector('button[aria-label="New client"]').click();
  const form = document.querySelector("form");
  form.querySelector("input[type=text]").value = "Test birthday";
  const date = form.querySelector("input[type=date]");
  assert(date.required);
  // Any attribute write here makes Chromium restart a half-typed year.
  const writes = new window.MutationObserver(() => {});
  writes.observe(date, { attributes: true });
  date.value = "1980-01-01";
  date.dispatchEvent(new window.Event("input"));
  assert.equal(writes.takeRecords().length, 0);
  writes.disconnect();
  const age = "Age " + (new Date().getFullYear() - 1980);
  assert.equal(form.querySelector("output").textContent, age);
  form.requestSubmit();
  await tick();
  s.refresh();
  const client = s.records.find((r) => r.label === "Test birthday");
  const file = s.file(client);
  assert.equal(fm(file).birth_date, "1980-01-01");
  assert(!("age" in fm(file)));
  book.draw(true);
  assert(el.textContent.includes(age));
  book.visit(client.id, "client");
  assert(el.querySelector(".tn-kicker").textContent.includes(age));
  assert(el.querySelector('button[aria-label="Edit birth date"]'));
  file.text =
    file.text.replace(/^birth_date:.*$/m, "custom: kept") + "\nOriginal text";
  s.refresh();
  book.draw();
  el.querySelector('button[aria-label="Add birth date"]').click();
  const edit = document.querySelector("form");
  edit.querySelector("input").value = "1988-02-29";
  edit.requestSubmit();
  await tick();
  assert.equal(fm(file).birth_date, "1988-02-29");
  assert.equal(fm(file).custom, "kept");
  assert(file.text.endsWith("Original text"));
  await assert.rejects(s.setBirthDate(client, "1999-01-02"));
});

test("observations can be added while writing without losing text", async () => {
  const plugin = new mod.exports.default();
  await plugin.onload();
  const store = plugin.store;
  const id = await store.addClient("Writing observer", "1980-01-01");
  store.refresh();
  const c = store.list(id, "client")[0];
  await store.addSession(c, "2026-12-01");
  const target = await store.addTarget(c, "Target", 5);
  store.refresh();
  const book = viewFactory({});
  await book.onOpen();
  const el = book.contentEl;
  const click = (label) =>
    el.querySelector('button[aria-label="' + label + '"]').click();
  book.visit(id, "client");
  click("Edit");
  await tick();
  assert(!el.querySelector('button[aria-label="Add observation"]'));
  book.visit(id, "session");
  await tick();
  click("Edit");
  await tick();
  const file = store.file(store.list(id, "session")[0]);
  const input = el.querySelector("textarea.tn-editor");
  for (const [n, stage] of ["initial", "interim"].entries()) {
    input.value += "\nLine " + n;
    input.dispatchEvent(new window.Event("input"));
    click("Add observation");
    await tick();
    assert(file.text.endsWith("Line " + n), "text is saved before the form");
    const form = document.querySelector("form");
    const picker = form.querySelector("select");
    picker.value = target;
    picker.dispatchEvent(new window.Event("change"));
    form.requestSubmit();
    await tick();
    assert.equal(errors.pop(), "Observation saved.");
    assert.equal(fm(file).observations[n].stage, stage);
    store.refresh();
    book.draw();
    assert.equal(el.querySelector("textarea.tn-editor"), input);
    assert.equal(document.activeElement, input);
  }
  input.value += "\nAfterwards";
  input.dispatchEvent(new window.Event("input"));
  click("Done");
  await tick();
  assert(file.text.endsWith("Line 0\nLine 1\nAfterwards"));
  assert.equal(fm(file).observations.length, 2);
  assert.equal(el.querySelectorAll(".tn-observation").length, 2);
  assert.deepEqual(errors, []);
});

test("in-page editing preserves YAML, flushes navigation and protects drafts from external edits", async () => {
  const plugin = new mod.exports.default();
  await plugin.onload();
  const store = plugin.store;
  const id = await store.addClient("Writer", "1980-01-01");
  store.refresh();
  const c = store.list(id, "client")[0];
  await store.addSession(c, "2026-12-01");
  await store.addTarget(c, "Target", 5);
  store.refresh();
  const book = viewFactory({});
  await book.onOpen();
  const el = book.contentEl;
  const click = (label) =>
    el.querySelector('button[aria-label="' + label + '"]').click();
  const edit = async () => {
    click("Edit");
    await tick();
    return el.querySelector("textarea");
  };
  for (const kind of ["session", "client", "target"]) {
    book.visit(id, kind);
    const file = store.file(store.list(id, kind)[0]);
    const header = file.text.slice(
      0,
      getFrontMatterInfo(file.text).contentStart,
    );
    const input = await edit();
    assert(!input.value.includes("schema_version"));
    input.value = "## Мысли\n\nДетали " + kind;
    input.dispatchEvent(new window.Event("input"));
    book.draw();
    assert.equal(el.querySelector("textarea"), input);
    if (kind === "client") click("Sessions");
    else click("Done");
    await tick();
    assert.equal(file.text, header + input.value);
    assert(!el.querySelector("textarea"));
  }
  book.visit(id, "session");
  const session = store.list(id, "session")[0];
  const file = store.file(session);
  const input = await edit();
  file.text = file.text.replace(
    "schema_version: 1",
    "schema_version: 1\ncustom: preserved",
  );
  input.value += "\nAdditional text";
  input.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "s", metaKey: true }),
  );
  await tick();
  assert.equal(fm(file).custom, "preserved");
  assert(file.text.endsWith("Additional text"));
  file.text += "\nExternal change";
  input.value += "\nLocal change";
  click("Targets");
  await tick();
  assert.equal(el.querySelector("textarea"), input);
  assert.equal(book.section, "session");
  assert(file.text.endsWith("External change"));
  assert(input.value.endsWith("Local change"));
  assert.match(el.querySelector(".tn-save").textContent, /changed elsewhere/);
  input.value = file.text.slice(getFrontMatterInfo(file.text).contentStart);
  file.text = file.text.replace("\nExternal change", "");
  click("Retry save");
  await tick();
  assert.equal(el.querySelector(".tn-save").textContent, "Saved");
  input.value += "\nAutosave";
  input.dispatchEvent(new window.Event("input"));
  await new Promise((resolve) => setTimeout(resolve, 750));
  assert(file.text.endsWith("Autosave"));
  await book.onClose();
});

test("sessions and passages are tagged, collected across clients and opened from the tag browser", async () => {
  const plugin = new mod.exports.default();
  await plugin.onload();
  const store = plugin.store;
  const start = errors.length;
  const notes = [];
  for (const name of ["Tag one", "Tag two"]) {
    const id = await store.addClient(name, "1980-01-01");
    store.refresh();
    await store.addSession(store.list(id, "client")[0], "2026-12-01");
    store.refresh();
    const note = store.list(id, "session")[0];
    const file = store.file(note);
    file.text = file.text.replace(
      "schema_version: 1",
      "schema_version: 1\ncustom: preserved",
    );
    file.text += "\nFirst passage.\n\nSecond passage.\n";
    notes.push({ id, note, file });
  }
  const [a, b] = notes;
  const book = viewFactory({});
  await book.onOpen();
  const el = book.contentEl;
  const refresh = async () => {
    store.refresh();
    book.draw();
    await tick();
  };
  const submit = async (value) => {
    const form = document.querySelector("form");
    form.querySelector("input").value = value;
    form.requestSubmit();
    await tick();
    await refresh();
  };
  const button = (label) =>
    el.querySelector('button[aria-label="' + label + '"]');

  book.visit(a.id);
  await tick();
  assert.equal(el.querySelector(".tn-ribbon"), null);
  button("Tag session").click();
  await submit("Safe place");
  assert.deepEqual(fm(a.file).tags, ["Safe-place"]);
  assert.equal(fm(a.file).custom, "preserved");

  book.visit(b.id);
  await tick();
  const passage = [...el.querySelectorAll(".tn-passage")].find((p) =>
    p.textContent.includes("First passage."),
  );
  passage.querySelector(".tn-mark").click();
  await submit("safe place");
  assert(b.file.text.includes("\nFirst passage. #Safe-place\n\nSecond"));
  assert.equal(fm(b.file).custom, "preserved");

  button("Edit").click();
  await tick();
  const input = el.querySelector("textarea");
  const at = input.value.indexOf("Second");
  input.setSelectionRange(at, at + "Second passage.".length);
  button("Tag text").click();
  const form = document.querySelector("form");
  form.querySelector("input").value = "technique/grounding";
  form.requestSubmit();
  await tick();
  button("Done").click();
  await tick();
  assert(b.file.text.endsWith("Second passage. #technique/grounding\n"));

  await refresh();
  button("Tags").click();
  await tick();
  const labels = [...el.querySelectorAll(".tn-rows button")].map((r) =>
    r.getAttribute("aria-label"),
  );
  assert.deepEqual(labels, [
    "#Safe-place, 2 places",
    "#technique/grounding, 1 place",
  ]);
  button("#Safe-place, 2 places").click();
  await tick();
  const places = [...el.querySelectorAll(".tn-place")];
  assert.equal(places.length, 2);
  const texts = places.map((p) => p.textContent).join("\n");
  assert(texts.includes("Tag one") && texts.includes("Whole session"));
  assert(texts.includes("Tag two") && texts.includes("First passage."));
  assert(!texts.includes("Second passage."));
  places
    .find((p) => p.textContent.includes("First passage."))
    .querySelector(".tn-row")
    .click();
  await tick();
  assert.equal(book.client, b.id);
  assert(el.querySelector(".is-found").textContent.includes("First passage."));
  button("Tags").click();
  await tick();
  assert.equal(el.querySelectorAll(".tn-place").length, 2);

  book.visit(a.id);
  await tick();
  button("Remove tag Safe-place").click();
  await tick();
  assert.deepEqual(fm(a.file).tags, []);
  await assert.rejects(
    store.tagPassage(a.note, { text: "Gone", start: 0 }, "x"),
  );
  assert.deepEqual(errors.slice(start), []);
  await book.onClose();
});

test("Russian is the default and leaves no English on screen or in stored values", async () => {
  settings = {};
  try {
    const plugin = new mod.exports.default();
    await plugin.onload();
    const store = plugin.store;
    const start = errors.length;
    const id = await store.addClient("Анна", "1985-10-07");
    store.refresh();
    const client = store.list(id, "client")[0];
    await store.addSession(client, "2026-12-01");
    await store.addTarget(client, "Репетиция", 1.5);
    await store.addTarget(client, "Сцена");
    store.refresh();
    const session = store.list(id, "session")[0];
    const target = store.list(id, "target")[0];
    assert(store.file(session).text.includes("## Фокус сессии"));
    assert.equal(fm(store.file(target)).status, "identified");
    await store.saveObservation(session, target, {
      sud: 4,
      nc: "Я не справлюсь",
    });
    await store.addTag(session, "безопасное место".replace(" ", "-"));
    store.refresh();
    const book = viewFactory({});
    await book.onOpen();
    const el = book.contentEl;
    const english = (root) => {
      const texts = [];
      const walk = document.createTreeWalker(root, 4);
      while (walk.nextNode()) texts.push(walk.currentNode.data);
      for (const node of root.querySelectorAll("[aria-label]"))
        texts.push(node.getAttribute("aria-label"));
      for (const node of root.querySelectorAll("[placeholder]"))
        texts.push(node.placeholder);
      return texts.filter((text) =>
        /[a-z]{2}/i.test(text.replace(/Markdown/g, "")),
      );
    };
    const click = async (label) => {
      const found = el.querySelector('button[aria-label="' + label + '"]');
      assert(found, label);
      found.click();
      await tick();
    };
    const dialog = async (label) => {
      await click(label);
      const form = document.querySelector("form");
      assert.deepEqual(english(form), [], label);
      form.querySelector(".tn-actions:last-child button").click();
      await tick();
    };
    // Other tests share this vault, so limit the directory to this client.
    const search = el.querySelector("input");
    search.value = "Анна";
    search.dispatchEvent(new window.Event("input"));
    assert.deepEqual(english(el), []);
    await dialog("Новый клиент");
    for (const kind of ["session", "target", "client"]) {
      book.visit(id, kind);
      await tick();
      assert.deepEqual(english(el), [], kind);
      if (kind === "session") {
        await dialog("Добавить наблюдение");
        await click("Править");
        assert.deepEqual(english(el), []);
        await click("Готово");
      }
      if (kind === "target") {
        assert(el.textContent.includes("1,5 года"));
        assert.equal(
          el.querySelector(".tn-actions select").value,
          "identified",
        );
        await dialog("1,5 года");
        await dialog("Новая мишень");
      }
      if (kind === "client") await dialog("Изменить дату рождения");
    }
    book.browse("безопасное-место");
    await tick();
    assert(el.querySelector(".tn-right").textContent.includes("1 место"));
    assert.deepEqual(english(el.querySelector(".tn-right")), []);
    assert.deepEqual(errors.slice(start), []);
    await book.onClose();
  } finally {
    settings = { language: "en" };
  }
});

test("observations follow the initial, in-between and final protocol and can be corrected", async () => {
  const plugin = new mod.exports.default();
  await plugin.onload();
  const store = plugin.store;
  const start = errors.length;
  const id = await store.addClient("Protocol", "1980-01-01");
  store.refresh();
  const client = store.list(id, "client")[0];
  await store.addSession(client, "2026-12-01");
  const tid = await store.addTarget(client, "Stage");
  store.refresh();
  const file = store.file(store.list(id, "session")[0]);
  const saved = () => fm(file).observations;
  const book = viewFactory({});
  await book.onOpen();
  const el = book.contentEl;
  const form = () => document.querySelector("form");
  const refresh = async () => {
    store.refresh();
    book.draw();
    await tick();
  };
  const labels = () =>
    [...form().querySelectorAll("textarea, .tn-field input")].map(
      (x) =>
        x.getAttribute("aria-label") ?? x.parentElement.firstChild.textContent,
    );
  const input = (name) =>
    [...form().querySelectorAll("textarea, .tn-field input")][
      labels().indexOf(name)
    ];
  const type = (name, value) => {
    const box = input(name);
    box.value = value;
    box.dispatchEvent(new window.Event("input"));
  };
  const save = async () => {
    form().requestSubmit();
    await tick();
    assert.equal(form(), null);
    await refresh();
  };
  const click = (label, at = 0) =>
    el.querySelectorAll('button[aria-label="' + label + '"]')[at].click();
  const select = (at, value) => {
    const box = form().querySelectorAll("select")[at];
    box.value = value;
    box.dispatchEvent(new window.Event("change"));
  };

  book.visit(id);
  await tick();
  click("Add observation");
  select(0, tid);
  assert.equal(form().querySelectorAll("select")[1].value, "initial");
  assert.deepEqual(labels(), [
    "Image",
    "Negative cognition",
    "Positive cognition",
    "VoC (1–7)",
    "Emotions",
    "SUD (0–10)",
    "Body sensations",
  ]);
  type("Image", "Walking on\nthe stage");
  type("Negative cognition", "I will fail");
  type("Emotions", "Fear");
  // Clicking an untouched slider at its lowest value records that value.
  input("SUD (0–10)").click();
  const enter = new window.KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    cancelable: true,
  });
  input("Negative cognition").dispatchEvent(enter);
  assert(enter.defaultPrevented);
  assert.equal(document.activeElement, input("Positive cognition"));
  await save();
  // VoC was never touched, so it is not recorded.
  assert.deepEqual(Object.keys(saved()[0]), [
    "target_id",
    "target",
    "stage",
    "image",
    "nc",
    "emotions",
    "sud",
  ]);
  assert.equal(saved()[0].sud, 0);

  click("Final");
  assert.deepEqual(labels(), ["SUD (0–10)", "VoC (1–7)", "Notes"]);
  type("VoC (1–7)", "6");
  await save();
  assert.equal(el.querySelector('.tn-group button[aria-label="Final"]'), null);
  click("Add observation");
  select(0, tid);
  const stage = form().querySelectorAll("select")[1];
  assert.equal(stage.value, "interim");
  assert.deepEqual(
    [...stage.options].map((o) => o.disabled),
    [true, false, true],
  );
  type("Notes", "Image is further away");
  // Text survives closing the window by accident.
  form().parentElement.parentElement.remove();
  await tick();
  click("Add observation");
  assert.equal(input("Notes").value, "Image is further away");
  await save();
  const target = store.list(id, "target")[0];
  await assert.rejects(
    store.saveObservation(store.list(id, "session")[0], target, {
      stage: "initial",
    }),
  );
  const names = () =>
    [...el.querySelectorAll(".tn-stage-name")].map((x) => x.textContent);
  assert.deepEqual(names(), ["Initial", "In between", "Final"]);
  assert.deepEqual(
    saved().map((o) => o.stage),
    ["initial", "final", "interim"],
  );

  file.text = file.text.replace("emotions: Fear", "emotions: Fear\n    own: 1");
  await refresh();
  const old = store.list(id, "session")[0].observations[0];
  click("Edit observation");
  assert.equal(input("Image").value, "Walking on\nthe stage");
  type("Emotions", "Shame");
  type("Negative cognition", "");
  await save();
  assert.equal(saved()[0].emotions, "Shame");
  assert.equal(saved()[0].own, 1);
  assert(!("nc" in saved()[0]));
  await assert.rejects(
    store.removeObservation(store.list(id, "session")[0], { o: old, i: 0 }),
  );
  click("Delete observation", 1);
  await save();
  assert.deepEqual(
    saved().map((o) => o.stage),
    ["initial", "final"],
  );
  assert.deepEqual(errors.slice(start), []);
  await book.onClose();
});
