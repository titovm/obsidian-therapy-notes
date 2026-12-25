export type Kind = "client" | "session" | "target";
export type Fields = Record<string, unknown>;
export const stages = ["initial", "interim", "final"] as const;
export type Stage = (typeof stages)[number];
/** In the order they are asked and written down. */
export const observationFields = [
  "image",
  "nc",
  "pc",
  "voc",
  "emotions",
  "sud",
  "body",
  "notes",
] as const;
export type ObservationField = (typeof observationFields)[number];
export const stageFields = {
  initial: ["image", "nc", "pc", "voc", "emotions", "sud", "body"],
  interim: ["sud", "voc", "notes"],
  final: ["sud", "voc", "notes"],
} as const;
export type Observation = Fields & {
  /** Missing on entries made before stages existed. */
  stage?: Stage;
  target_id: string;
  target: string;
  sud?: number;
  voc?: number;
};
export type Entry = {
  kind: Kind;
  id: string;
  client: string;
  path: string;
  label: string;
  status: string;
  age?: number;
  birthDate?: string;
  date: string;
  observations: Observation[];
  tags: string[];
};
export const statuses = ["identified", "in progress", "completed", "deferred"];
export function check(
  condition: unknown,
  message = "Invalid or changed record. Check its properties.",
): asserts condition {
  if (!condition) throw new Problem(message);
}
export class Problem extends Error {}
export function safePath(path: string) {
  return (
    !!path &&
    path.length < 1000 &&
    path
      .split("/")
      .every(
        (s) =>
          !!s &&
          s.trim() === s &&
          !s.startsWith(".") &&
          !s.endsWith(".") &&
          !/[\\:*?"<>|#^[\]\u0000-\u001f]/u.test(s),
      )
  );
}
export function within(path: string, root: string) {
  return safePath(root) && safePath(path) && path.startsWith(root + "/");
}
export function iso(date: unknown): date is string {
  return (
    typeof date === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}
export function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function ageInYears(birthDate: unknown, asOf = today()) {
  check(
    iso(birthDate) &&
      !birthDate.startsWith("0000") &&
      iso(asOf) &&
      birthDate <= asOf,
    "Enter a valid birth date on or before today.",
  );
  return (
    Number(asOf.slice(0, 4)) -
    Number(birthDate.slice(0, 4)) -
    Number(asOf.slice(5) < birthDate.slice(5))
  );
}
function eventAge(value: unknown) {
  if (value == null || value === "") return undefined;
  check(
    typeof value === "number" && Number.isFinite(value) && value >= 0,
    "Enter a non-negative age in years or leave it blank.",
  );
  return value;
}
export function compareTargets(a: Entry, b: Entry) {
  return (
    Number(a.status === "completed") - Number(b.status === "completed") ||
    (a.age ?? Infinity) - (b.age ?? Infinity) ||
    a.label.localeCompare(b.label, undefined, { numeric: true }) ||
    a.id.localeCompare(b.id)
  );
}
export function score(key: "sud" | "voc", value: unknown) {
  if (value === undefined || value === null || value === "") return undefined;
  const [min, max] = key === "sud" ? ([0, 10] as const) : ([1, 7] as const);
  check(
    typeof value === "number" && value >= min && value <= max,
    key.toUpperCase() + " must be between " + min + " and " + max + ".",
  );
  return value;
}
function validId(x: unknown): x is string {
  return typeof x === "string" && /^[\w-]{1,128}$/.test(x);
}
function object(x: unknown): x is Fields {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
export function observation(x: unknown): Observation {
  check(
    object(x) &&
      validId(x.target_id) &&
      typeof x.target === "string" &&
      /^\[\[[^\n\]]+\]\]$/.test(x.target),
  );
  const stage = stages.find((s) => s === x.stage);
  check(x.stage == null || stage);
  for (const key of ["image", "nc", "pc", "emotions", "body", "notes"])
    check(x[key] == null || typeof x[key] === "string");
  return {
    ...x,
    target_id: x.target_id,
    target: x.target,
    stage,
    sud: score("sud", x.sud),
    voc: score("voc", x.voc),
  };
}
export function parse(path: string, f: unknown): Entry {
  check(
    object(f) &&
      f.schema_version === 1 &&
      validId(f.client_id) &&
      safePath(path),
  );
  const kind =
    f.type === "therapy-client"
      ? "client"
      : f.type === "therapy-session"
        ? "session"
        : f.type === "therapy-target"
          ? "target"
          : null;
  check(kind);
  const id = f[kind + "_id"];
  check(validId(id) && (f.label == null || typeof f.label === "string"));
  const status = typeof f.status === "string" ? f.status : "";
  if (kind === "client")
    check(["active", "archived"].includes(status) && iso(f.created_at));
  let birthDate: string | undefined;
  if (kind === "client" && f.birth_date != null && f.birth_date !== "") {
    ageInYears(f.birth_date);
    birthDate = String(f.birth_date);
  }
  if (kind === "target") check(statuses.includes(status));
  if (kind === "session")
    check(
      iso(f.date) && (f.observations == null || Array.isArray(f.observations)),
    );
  const label =
    String(f.label || "").trim() ||
    (kind === "client"
      ? path.split("/").at(-2)
      : path.split("/").pop()?.slice(0, -3)) ||
    id;
  return {
    kind,
    id,
    client: f.client_id,
    path,
    label,
    status,
    birthDate,
    age: kind === "target" ? eventAge(f.age_at_event) : undefined,
    date: kind === "session" ? String(f.date) : "",
    observations:
      kind === "session" && Array.isArray(f.observations)
        ? f.observations.map(observation)
        : [],
    tags: propertyTags(f.tags),
  };
}
const TAG = "[\\p{L}\\p{M}\\p{N}\\p{Extended_Pictographic}\\u200d\\ufe0f_/-]+";
const wholeTag = new RegExp("^" + TAG + "$", "u");
const validTag = (name: string) =>
  wholeTag.test(name) && !/^[\p{N}/]+$/u.test(name);
const cleanTag = (text: string) =>
  text.trim().replace(/^#/, "").replace(/\/+$/, "");
export function tagName(input: string) {
  const name = cleanTag(input).replace(/\s+/g, "-");
  check(
    validTag(name),
    "Use letters, numbers, spaces, hyphens or / in a tag, with at least one letter.",
  );
  return name;
}
export function sameTag(a: string, b: string) {
  return a.toLocaleLowerCase() === b.toLocaleLowerCase();
}
/** As in Obsidian, a parent tag also covers its nested tags. */
export function tagMatches(tag: string, wanted: string) {
  return (
    sameTag(tag, wanted) ||
    tag.toLocaleLowerCase().startsWith(wanted.toLocaleLowerCase() + "/")
  );
}
export function uniqueTags(tags: string[]) {
  const seen = new Map<string, string>();
  for (const tag of tags) {
    const key = tag.toLocaleLowerCase();
    if (!seen.has(key)) seen.set(key, tag);
  }
  return [...seen.values()];
}
/** Obsidian accepts a list or a comma or space separated string. */
function rawTags(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return typeof value === "string" ? value.split(/[,\s]+/).filter(Boolean) : [];
}
function propertyTags(value: unknown) {
  return uniqueTags(
    rawTags(value)
      .filter((x): x is string => typeof x === "string")
      .map(cleanTag)
      .filter(validTag),
  );
}
export function withTag(value: unknown, tag: string) {
  const raw = rawTags(value);
  return propertyTags(value).some((t) => sameTag(t, tag)) ? raw : [...raw, tag];
}
export function withoutTag(value: unknown, tag: string) {
  return rawTags(value).filter(
    (x) => typeof x !== "string" || !sameTag(cleanTag(x), tag),
  );
}
export type Block = {
  text: string;
  start: number;
  heading: boolean;
  /** False where an appended tag would break the Markdown. */
  taggable: boolean;
  tags: { name: string; from: number; to: number }[];
};
/** Splits a note body into passages and finds the inline tags in each. */
export function blocks(body: string): Block[] {
  // Same-length mask, so offsets still match. Code and links hold no tags.
  const masked = body.replace(
    /^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?(?:^[ \t]*\1|(?![\s\S]))|`[^`\n]+`|\[\[[^\]\n]*\]\]/gm,
    (m, fence?: string) => m.replace(/[^\n]/g, fence ? "\u0000" : "\u0001"),
  );
  const result: Block[] = [];
  const limit = body.trimEnd().length;
  const gap = /\n\s*\n/g;
  let start = body.search(/\S/);
  while (start >= 0 && start < limit) {
    gap.lastIndex = start;
    const end = Math.min(gap.exec(body)?.index ?? limit, limit);
    const text = body.slice(start, end).trimEnd();
    const mask = masked.slice(start, start + text.length);
    const heading = /^#{1,6}\s+[^\n]+$/.test(text);
    result.push({
      text,
      start,
      heading,
      taggable:
        !heading &&
        !mask.includes("\u0000") &&
        !/(^|\n)[ \t]*\|[^\n]*$/.test(text) &&
        /[\p{L}\p{N}]/u.test(text),
      tags: [...mask.matchAll(new RegExp("(?<!\\S)#(" + TAG + ")", "gu"))]
        .map((m) => {
          const name = cleanTag(m[1]!);
          return { name, from: m.index, to: m.index + 1 + name.length };
        })
        .filter((t) => validTag(t.name)),
    });
    if (end === limit) break;
    start = gap.lastIndex;
  }
  return result;
}
/** Adds a tag after the word at `to`, so words are never split. */
export function insertTag(text: string, from: number, to: number, tag: string) {
  let at = to;
  while (at > from && /\s/.test(text[at - 1]!)) at--;
  while (at < text.length && !/\s/.test(text[at]!)) at++;
  const added = (at > 0 && !/\s/.test(text[at - 1]!) ? " " : "") + "#" + tag;
  return { at, added };
}
export function tagBlock(body: string, block: Block, tag: string) {
  // Keep an Obsidian block reference (^id) last on its line.
  const reference = /\s+\^[\w-]+$/.exec(block.text);
  const at = block.start + (reference?.index ?? block.text.length);
  return body.slice(0, at) + " #" + tag + body.slice(at);
}
function sequence(r: Entry) {
  if (r.kind !== "session") return 0;
  const stem = r.path
    .split("/")
    .pop()
    ?.slice(0, -3)
    .replace(/^Session-/, "");
  return stem?.startsWith(r.date + "-") ? Number(stem.slice(11)) || 1 : 1;
}
export function index(entries: Entry[]) {
  const seen = new Set<string>(),
    duplicates = new Set<string>();
  for (const r of entries) {
    if (seen.has(r.id)) duplicates.add(r.id);
    seen.add(r.id);
  }
  const valid = entries.filter((r) => !duplicates.has(r.id));
  const clients = new Set(
    valid.filter((r) => r.kind === "client").map((r) => r.id),
  );
  const records = valid
    .filter((r) => clients.has(r.client))
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        sequence(b) - sequence(a) ||
        b.path.localeCompare(a.path, undefined, { numeric: true }),
    );
  const targets = new Map(
    records.filter((r) => r.kind === "target").map((r) => [r.id, r.client]),
  );
  const unresolved = records.filter((r) =>
    r.observations.some((o) => targets.get(o.target_id) !== r.client),
  );
  return {
    records,
    issues: entries.length - records.length + unresolved.length,
  };
}
export function sessionPath(
  folder: string,
  date: string,
  exists: (p: string) => boolean,
  prefix = "",
) {
  check(iso(date), "Choose a valid date.");
  let p = folder + "/" + prefix + date + ".md";
  for (let n = 2; exists(p); n++)
    p = folder + "/" + prefix + date + "-" + n + ".md";
  return p;
}
export function nextCode(names: string[], prefix: string) {
  let max = 0;
  for (const name of names) {
    const match = new RegExp("^" + prefix + "(\\d+)(?:\\.md)?$", "i").exec(
      name,
    );
    if (match) max = Math.max(max, Number(match[1]));
  }
  check(Number.isSafeInteger(max + 1), "Invalid folder numbering.");
  return prefix + String(max + 1).padStart(3, "0");
}
export function update(f: Fields, r: Entry, patch: Fields) {
  const current = parse(r.path, f);
  check(
    current.id === r.id &&
      current.client === r.client &&
      current.kind === r.kind &&
      current.status === r.status &&
      current.birthDate === r.birthDate &&
      current.age === r.age &&
      current.date === r.date,
    "Record changed. Refresh and try again.",
  );
  const merged = { ...f, ...patch };
  parse(r.path, merged);
  Object.assign(f, patch);
}
