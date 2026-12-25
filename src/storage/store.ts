import { templateBody } from "../i18n";
import {
  App,
  TFile,
  TFolder,
  getFrontMatterInfo,
  stringifyYaml,
  parseYaml,
} from "obsidian";
import {
  ageInYears,
  blocks,
  check,
  compareTargets,
  index,
  nextCode,
  observation,
  observationFields,
  parse,
  safePath,
  sameTag,
  sessionPath,
  tagBlock,
  today,
  uniqueTags,
  update,
  withTag,
  within,
  withoutTag,
} from "../domain/model";
import type { Block, Entry, Fields, Kind, Observation } from "../domain/model";

export const defaults = {
  root: "",
  client: "",
  session: "",
  target: "",
  sort: "recent",
  display: "label",
  naming: "date",
  split: true,
  language: "ru",
};
export type Config = typeof defaults;
/** A tagged passage, or a whole note when there is no block. */
export type Place = { note: Entry; tags: string[]; block?: Block };
export function folderOf(r: Entry) {
  return r.path.slice(0, r.path.lastIndexOf("/"));
}
export function link(r: Entry) {
  return "[[" + r.path.slice(0, -3) + "]]";
}
export function body(text: string) {
  return text.slice(getFrontMatterInfo(text).contentStart);
}
export class Store {
  records: Entry[] = [];
  issues = 0;
  missing = false;
  private busy = false;
  constructor(
    readonly app: App,
    public config: Config,
  ) {}
  get vault() {
    return this.app.vault;
  }
  get root() {
    return this.config.root;
  }
  refresh() {
    const entries: Entry[] = [];
    let problems = 0;
    const walk = (folder: TFolder) => {
      for (const f of folder.children) {
        if (!within(f.path, this.root)) continue;
        if (f instanceof TFolder) {
          walk(f);
          continue;
        }
        if (!(f instanceof TFile) || f.extension !== "md") continue;
        const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
        if (typeof fm?.type !== "string" || !fm.type.startsWith("therapy-")) {
          if (
            !fm &&
            /\/(Profile\.md|Sessions\/[^/]+\.md|Targets\/[^/]+\.md)$/i.test(
              f.path,
            )
          )
            problems++;
          continue;
        }
        try {
          entries.push(parse(f.path, fm));
        } catch {
          problems++;
        }
      }
    };
    const folder = safePath(this.root)
      ? this.vault.getFolderByPath(this.root)
      : null;
    this.missing = !!this.root && !folder;
    if (folder) walk(folder);
    const result = index(entries);
    this.records = result.records;
    this.issues = result.issues + problems;
  }
  list(client: string, kind: Kind) {
    const rows = this.records.filter(
      (r) => r.client === client && r.kind === kind,
    );
    return kind === "target" ? rows.sort(compareTargets) : rows;
  }
  file(r: Entry) {
    const f = within(r.path, this.root) && this.vault.getFileByPath(r.path);
    check(f, "Note moved or unavailable. Refresh the directory.");
    return f;
  }
  async verify(r: Entry) {
    check(
      this.records.some((a) => a.path === r.path && a.id === r.id),
      "Record unavailable. Refresh the directory.",
    );
    const f = this.file(r);
    const fm = parseYaml(
      getFrontMatterInfo(await this.vault.read(f)).frontmatter,
    );
    update(fm, r, {});
    check(f === this.file(r));
    return f;
  }
  private checkBody(r: Entry, raw: string) {
    const info = getFrontMatterInfo(raw);
    check(
      info.contentStart > 0,
      "Missing note properties. Refresh before editing.",
    );
    const current = parse(r.path, parseYaml(info.frontmatter));
    check(
      current.id === r.id &&
        current.kind === r.kind &&
        current.client === r.client,
      "The note identity changed. Your edits have not been saved.",
    );
    return info.contentStart;
  }
  async readBody(r: Entry) {
    const file = await this.verify(r);
    const raw = await this.vault.read(file);
    return raw.slice(this.checkBody(r, raw));
  }
  async saveBody(r: Entry, expected: string, next: string) {
    const file = this.file(r);
    check(
      this.records.some((x) => x.id === r.id && x.path === r.path),
      "Note unavailable. Your edits have not been saved.",
    );
    const saved = await this.vault.process(file, (raw) => {
      check(this.file(r) === file);
      const start = this.checkBody(r, raw);
      const current = raw.slice(start);
      check(
        current === expected,
        "The note changed elsewhere. Your draft is still here. Copy your changes before reloading.",
      );
      for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
        const view = leaf.view;
        if (
          "file" in view &&
          view.file === file &&
          "getViewData" in view &&
          typeof view.getViewData === "function"
        ) {
          check(
            view.getViewData().replace(/\r\n/g, "\n") ===
              raw.replace(/\r\n/g, "\n"),
            "Another editor has pending changes. Save them before retrying.",
          );
        }
      }
      const header = raw.slice(0, start);
      const newline = header.includes("\r\n") ? "\r\n" : "\n";
      return (
        header +
        (/\n$/.test(header) ? "" : newline) +
        next.replace(/\r?\n/g, newline)
      );
    });
    return body(saved);
  }
  private inlineTags(r: Entry) {
    const file = this.vault.getFileByPath(r.path);
    const tags = file && this.app.metadataCache.getFileCache(file)?.tags;
    return (tags ?? []).map((t) => t.tag.replace(/^#/, ""));
  }
  tagNames() {
    return uniqueTags(
      this.records.flatMap((r) => [...r.tags, ...this.inlineTags(r)]),
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }
  /** Every tagged note and passage, in record order (newest session first). */
  async places(): Promise<Place[]> {
    const found = await Promise.all(
      this.records.map(async (note) => {
        const places: Place[] = note.tags.length
          ? [{ note, tags: note.tags }]
          : [];
        if (this.inlineTags(note).length) {
          const text = body(await this.vault.cachedRead(this.file(note)));
          for (const block of blocks(text))
            if (block.tags.length)
              places.push({ note, tags: block.tags.map((t) => t.name), block });
        }
        return places;
      }),
    );
    return found.flat();
  }
  addTag(r: Entry, tag: string) {
    return this.change(r, (fm) => ({ tags: withTag(fm.tags, tag) }));
  }
  removeTag(r: Entry, tag: string) {
    return this.change(r, (fm) => ({ tags: withoutTag(fm.tags, tag) }));
  }
  async tagPassage(r: Entry, block: Block, tag: string) {
    const text = await this.readBody(r);
    const current = blocks(text).find(
      (b) => b.start === block.start && b.text === block.text,
    );
    check(
      current?.taggable,
      "The note changed. Refresh and tag the passage again.",
    );
    if (current.tags.some((t) => sameTag(t.name, tag))) return;
    await this.saveBody(r, text, tagBlock(text, current, tag));
  }
  async write<T>(fn: () => Promise<T>) {
    check(!this.busy, "Another change is in progress. Try again shortly.");
    this.busy = true;
    try {
      return await fn();
    } finally {
      this.busy = false;
    }
  }
  async folder(path: string) {
    check(
      safePath(this.root) && (path === this.root || within(path, this.root)),
    );
    const existing = this.vault.getFolderByPath(path);
    if (existing) return existing;
    check(
      !this.vault.getAbstractFileByPath(path),
      "A file occupies a required folder.",
    );
    return this.vault.createFolder(path);
  }
  async template(kind: Kind) {
    const path = this.config[kind];
    if (!path) return templateBody(kind);
    const file =
      safePath(path) && path.endsWith(".md") && this.vault.getFileByPath(path);
    check(file, "Template missing. Check the Markdown path in settings.");
    const text = await this.vault.read(file);
    check(
      !/^---\s*$/m.test(text.split("\n")[0] ?? ""),
      "Templates should contain Markdown body text only.",
    );
    return text;
  }
  async create(path: string, fields: Fields, text: string) {
    check(
      within(path, this.root) && !this.vault.getAbstractFileByPath(path),
      "Destination already exists or is outside the configured folder.",
    );
    parse(path, fields);
    return this.vault.create(
      path,
      "---\n" + stringifyYaml(fields).trimEnd() + "\n---\n\n" + text + "\n",
    );
  }
  addClient(label: string, birthDate: string) {
    return this.write(async () => {
      ageInYears(birthDate);
      const template = await this.template("client");
      const folder = await this.folder(this.root);
      const code = nextCode(
        folder.children.map((f) => f.name),
        "C",
      );
      const path = this.root + "/" + code;
      check(!this.vault.getAbstractFileByPath(path));
      await this.vault.createFolder(path);
      for (const sub of ["Sessions", "Targets", "Attachments"])
        await this.folder(path + "/" + sub);
      const id = crypto.randomUUID();
      await this.create(
        path + "/Profile.md",
        {
          type: "therapy-client",
          schema_version: 1,
          client_id: id,
          status: "active",
          created_at: today(),
          birth_date: birthDate,
          ...(label.trim() ? { label: label.trim() } : {}),
        },
        template,
      );
      return id;
    });
  }
  async clientFolder(c: Entry) {
    check(
      c.kind === "client" && c.status === "active",
      "Restore this client before adding notes.",
    );
    await this.verify(c);
    const dir = folderOf(c);
    check(
      within(dir, this.root) &&
        !this.records.some(
          (r) => r.kind === "client" && r.id !== c.id && folderOf(r) === dir,
        ),
      "Place the profile in its own client folder.",
    );
    return dir;
  }
  addSession(c: Entry, date: string, allowDuplicate = false) {
    return this.write(async () => {
      const template = await this.template("session");
      const folder = await this.folder(
        (await this.clientFolder(c)) + "/Sessions",
      );
      const stem = this.config.naming === "coded" ? "Session-" : "";
      const path = sessionPath(
        folder.path,
        date,
        (p) => !!this.vault.getAbstractFileByPath(p),
        stem,
      );
      check(
        allowDuplicate ||
          (!this.list(c.id, "session").some((s) => s.date === date) &&
            path === folder.path + "/" + stem + date + ".md"),
        "A note already exists. Reopen the date dialog to choose a separate session.",
      );
      return this.create(
        path,
        {
          type: "therapy-session",
          schema_version: 1,
          session_id: crypto.randomUUID(),
          client_id: c.id,
          date,
          profile: link(c),
        },
        template,
      );
    });
  }
  addTarget(c: Entry, label: string, age?: number) {
    return this.write(async () => {
      const template = await this.template("target");
      const folder = await this.folder(
        (await this.clientFolder(c)) + "/Targets",
      );
      const code = nextCode(
        folder.children.map((f) => f.name),
        "T",
      );
      const id = crypto.randomUUID();
      await this.create(
        folder.path + "/" + code + ".md",
        {
          type: "therapy-target",
          schema_version: 1,
          target_id: id,
          client_id: c.id,
          status: "identified",
          ...(age === undefined ? {} : { age_at_event: age }),
          profile: link(c),
          ...(label.trim() ? { label: label.trim() } : {}),
        },
        template,
      );
      return id;
    });
  }
  change(r: Entry, patch: (fm: Fields) => Fields) {
    return this.write(async () => {
      const f = await this.verify(r);
      await this.app.fileManager.processFrontMatter(f, (fm) => {
        check(f === this.file(r));
        update(fm, r, patch(fm));
      });
    });
  }
  setBirthDate(r: Entry, date: string) {
    check(r.kind === "client");
    ageInYears(date);
    return this.change(r, () => ({ birth_date: date }));
  }
  setAge(r: Entry, age?: number) {
    check(r.kind === "target");
    return this.change(r, () => ({ age_at_event: age ?? null }));
  }
  setStatus(r: Entry, status: string) {
    check(r.kind !== "session");
    return this.change(r, () => ({ status }));
  }
  /** Finds the entry again, refusing if the list changed in the meantime. */
  private locate(list: unknown[], entry: { o: Observation; i: number }) {
    check(
      entry.i < list.length &&
        JSON.stringify(observation(list[entry.i])) === JSON.stringify(entry.o),
      "Record changed. Refresh and try again.",
    );
    return list[entry.i] as Fields;
  }
  saveObservation(
    session: Entry,
    target: Entry,
    values: Fields,
    previous?: { o: Observation; i: number },
  ) {
    check(
      session.kind === "session" &&
        target.kind === "target" &&
        session.client === target.client &&
        (!previous || previous.o.target_id === target.id),
    );
    return this.change(session, (fm) => {
      const current = parse(
        target.path,
        this.app.metadataCache.getFileCache(this.file(target))?.frontmatter,
      );
      check(
        current.id === target.id &&
          current.client === session.client &&
          current.kind === "target",
      );
      const list = [...((fm.observations as unknown[]) ?? [])];
      const custom = previous ? { ...this.locate(list, previous) } : {};
      for (const key of ["stage", ...observationFields]) delete custom[key];
      const { stage } = values;
      check(
        (stage !== "initial" && stage !== "final") ||
          !list.some((x, i) => {
            const o = observation(x);
            return (
              i !== previous?.i &&
              o.target_id === target.id &&
              o.stage === stage
            );
          }),
        "This session already has an observation of this stage for the target.",
      );
      const entry = {
        ...custom,
        target_id: target.id,
        target: link(target),
        ...values,
      };
      if (previous) list[previous.i] = entry;
      else list.push(entry);
      return { observations: list };
    });
  }
  removeObservation(session: Entry, entry: { o: Observation; i: number }) {
    check(session.kind === "session");
    return this.change(session, (fm) => {
      const list = [...((fm.observations as unknown[]) ?? [])];
      this.locate(list, entry);
      list.splice(entry.i, 1);
      return { observations: list };
    });
  }
}
