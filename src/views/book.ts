import { ageLabel, count, pretty, t, translate } from "../i18n";
import { ItemView, Notice, WorkspaceLeaf } from "obsidian";
import type TherapyNotes from "../main";
import { body, folderOf } from "../storage/store";
import { ageInYears, blocks } from "../domain/model";
import type { Block, Entry, Kind } from "../domain/model";
import {
  button,
  clientDialog,
  targetDialog,
  editBirthDate,
  newSession,
  openNote,
  report,
  tagChip,
  tagDialog,
} from "../components/ui";
import { PageEditor } from "../components/page-editor";
import { tagPage } from "./tags";
import { history, observationDialog } from "./observations";
import { targetTools, ageText } from "./targets";

export const VIEW = "therapy-notes-book";
const code = (c: Entry) => folderOf(c).split("/").pop()!;
const number = (n: number) => String(n).padStart(2, "0");
export class Book extends ItemView {
  client = "";
  selected = "";
  section: Kind = "session";
  archived = false;
  search = "";
  order = "";
  /** Tag browser state, kept so t("Tags") returns to the same results. */
  browsing = false;
  tag = "";
  tagSearch = "";
  tagScroll = 0;
  showObservations = true;
  /** Start offset of the passage opened from the tag browser. */
  private passage?: number;
  private editor?: PageEditor;
  private pendingClient = "";
  /** Path of a session just created, until it is indexed and open to write. */
  private pendingSession = "";
  get store() {
    return this.owner.store;
  }
  constructor(
    leaf: WorkspaceLeaf,
    private owner: TherapyNotes,
  ) {
    super(leaf);
  }
  getViewType() {
    return VIEW;
  }
  getDisplayText() {
    return t("Therapy Notes");
  }
  getIcon() {
    return "book-open";
  }
  async onOpen() {
    this.contentEl.addClass("tn");
    this.draw();
  }
  async onClose() {
    await this.editor?.close();
    this.editor = undefined;
    this.contentEl.empty();
  }
  name(c: Entry) {
    return this.store.config.display === "code" ? code(c) : c.label;
  }
  private leave(next: () => void) {
    const current = this.editor;
    if (!current) return next();
    void current.flush().then((saved) => {
      if (saved && current === this.editor) {
        this.editor = undefined;
        next();
      }
    });
  }
  visit(
    id = "",
    section: Kind = "session",
    selected = "",
    passage?: number,
  ): void {
    this.leave(() => {
      this.browsing = false;
      this.pendingSession = "";
      this.client = id;
      this.selected = selected;
      this.section = section;
      this.passage = passage;
      this.draw();
    });
  }
  browse(tag = this.tag) {
    this.leave(() => {
      if (tag !== this.tag) {
        this.tagScroll = 0;
        this.tagSearch = "";
      }
      this.tag = tag;
      this.browsing = true;
      this.pendingSession = "";
      this.client = this.selected = "";
      this.draw();
    });
  }
  draw(reset = false) {
    if (this.editor) {
      if (reset) this.visit();
      return;
    }
    const el = this.contentEl;
    const active = el.querySelector("input:focus") as HTMLInputElement | null;
    const position = active?.selectionStart;
    const scroll = el.querySelector(".tn-preview")?.scrollTop;
    const previous = el.querySelector(".tn-preview")?.getAttribute("data-note");
    if (reset) {
      this.pendingClient = this.pendingSession = "";
      this.client = this.search = this.order = this.selected = "";
      this.tag = this.tagSearch = "";
      this.tagScroll = 0;
      this.archived = this.browsing = false;
    }
    el.empty();
    const wrap = el.createDiv("tn-wrap");
    const store = this.store;
    const top = wrap.createDiv("tn-top");
    if (
      this.pendingClient &&
      store.records.some(
        (r) => r.kind === "client" && r.id === this.pendingClient,
      )
    ) {
      this.client = this.pendingClient;
      this.pendingClient = "";
    }
    const created =
      this.pendingSession &&
      store.records.find((r) => r.path === this.pendingSession);
    if (created) {
      this.client = created.client;
      this.section = "session";
      this.selected = created.id;
    }
    const c = store.records.find(
      (r) => r.kind === "client" && this.client === r.id,
    );
    if (this.client && !c) this.client = "";
    if (c || this.browsing)
      button(top, t("Clients"), "chevron-left", () => this.visit());
    top.createEl("h2", {
      text: c ? this.name(c) : this.browsing ? t("Tags") : t("Therapy Notes"),
    });
    if (store.root && !this.browsing)
      button(top, t("Tags"), "tags", () => this.browse(), "tn-browse");
    button(
      top,
      t("Refresh"),
      "refresh-cw",
      () => this.owner.refresh(),
      "tn-icon",
    );
    if (!store.root) {
      const start = wrap.createDiv("tn-start");
      start.createEl("h1", { text: t("Your client directory") });
      start.createEl("p", {
        text: t(
          "Use the Clients folder in this vault, or choose a dedicated folder in Therapy Notes settings. New notes are ordinary Markdown files.",
        ),
      });
      button(
        start,
        t("Use Clients in this vault"),
        "folder-open",
        () => this.owner.configure({ ...store.config, root: "Clients" }),
        "tn-primary",
      );
      return;
    }
    if (store.issues)
      wrap.createDiv({
        cls: "tn-warning",
        text: t(
          "Records needing review: {n}. Check for missing properties, duplicate IDs or unresolved targets.",
          { n: store.issues },
        ),
      });
    if (store.missing)
      wrap.createDiv({
        cls: "tn-warning",
        text: t(
          "The client folder is missing. Adding a client will create it. Check settings if you expected existing notes.",
        ),
      });
    if (!c) {
      if (this.browsing) tagPage(this, wrap);
      else this.directory(wrap);
      if (active) {
        const input = wrap.querySelector("input")!;
        input.focus();
        input.setSelectionRange(position ?? 0, position ?? 0);
      }
      return;
    }
    const stage = wrap.createDiv("tn-stage");
    const rail = stage.createDiv("tn-rail");
    for (const [kind, title, icon] of [
      ["session", t("Sessions"), "book-open"],
      ["target", t("Targets"), "crosshair"],
      ["client", t("Profile"), "user-round"],
    ] as const)
      button(
        rail,
        title,
        icon,
        () => this.visit(c.id, kind),
        kind === this.section ? "is-current" : "",
      );
    const book = stage.createDiv("tn-book");
    const left = book.createDiv("tn-page tn-left");
    const right = book.createDiv("tn-page tn-right");
    const list = store.list(c.id, this.section);
    const note = list.find((r) => r.id === this.selected) ?? list[0];
    if (!this.selected) this.selected = note?.id ?? "";
    left.createDiv({
      cls: "tn-kicker",
      text: [
        code(c),
        c.birthDate ? ageLabel(ageInYears(c.birthDate)) : "",
        translate(c.status),
      ]
        .filter(Boolean)
        .join("   /   "),
    });
    left.createEl("h1", {
      text:
        this.section === "session"
          ? t("Sessions")
          : this.section === "target"
            ? t("EMDR targets")
            : t("Client profile"),
    });
    const rows = left.createDiv("tn-rows");
    for (const [i, r] of list.entries()) {
      const b = button(
        rows,
        r.kind === "client" ? this.name(c) : r.label,
        "",
        () => {
          this.visit(c.id, r.kind, r.id);
          this.contentEl
            .querySelector<HTMLButtonElement>(".tn-row.is-current")
            ?.focus();
        },
        "tn-row" + (note === r ? " is-current" : ""),
      );
      if (r.kind === "target") {
        b.prepend(b.createSpan({ text: ageText(r), cls: "tn-age" }));
        b.setAttribute(
          "aria-label",
          [r.label, ageText(r), translate(r.status)].join(", "),
        );
      } else
        b.prepend(
          b.createSpan({ text: number(list.length - i), cls: "tn-no" }),
        );
      b.createSpan({ cls: "tn-dots" });
      b.createSpan({
        cls: "tn-date",
        text: r.kind === "session" ? pretty(r.date) : translate(r.status),
      });
    }
    if (!list.length)
      left.createEl("p", {
        text:
          this.section === "session"
            ? t("No sessions recorded yet.")
            : t("No targets recorded yet."),
      });
    rows.onkeydown = (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const buttons = Array.from(rows.querySelectorAll("button"));
      const i = buttons.indexOf(e.target as HTMLButtonElement);
      if (i < 0) return;
      e.preventDefault();
      buttons[i + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
    };
    if (c.status === "active") {
      if (this.section === "target")
        button(left, t("New target"), "plus", () => this.newTarget(c));
      else button(left, t("New session"), "plus", () => this.newSession(c));
    }
    if (this.section === "client")
      button(
        left,
        c.status === "active" ? t("Archive client") : t("Restore client"),
        "archive",
        async () => {
          await store.setStatus(
            c,
            c.status === "active" ? "archived" : "active",
          );
          this.archived = c.status === "active";
          this.visit();
        },
      );
    if (note) {
      right.createDiv({
        cls: "tn-kicker",
        text:
          note.kind === "session"
            ? t("Session {n}", {
                n: number(list.length - list.indexOf(note)),
              }) +
              "   /   " +
              pretty(note.date)
            : note.kind === "client"
              ? t("Profile")
              : t("EMDR target"),
      });
      right.createEl("h1", {
        text: note.kind === "client" ? this.name(c) : note.label,
      });
      const actions = right.createDiv("tn-actions");
      const edit = async () => {
        const raw = await store.readBody(note);
        if (this.editor || !this.contentEl.contains(pane)) return;
        left
          .querySelectorAll<HTMLButtonElement>(":scope > button")
          .forEach((b) => (b.disabled = true));
        top
          .querySelector<HTMLButtonElement>(".tn-icon")
          ?.setAttribute("disabled", "");
        tags?.remove();
        this.editor = new PageEditor(
          store,
          note,
          raw,
          pane,
          actions,
          () => this.visit(c.id, note.kind, note.id),
          () => {
            this.editor = undefined;
            this.visit(c.id, note.kind, note.id);
          },
          note.kind === "session" && c.status === "active"
            ? (closed) =>
                observationDialog(this, c, note, {
                  closed,
                  // The list is hidden while writing, so confirm in words.
                  saved: () => new Notice(t("Observation saved.")),
                })
            : undefined,
        );
        if (note === created) {
          this.pendingSession = "";
          const prior = list[list.indexOf(note) + 1];
          if (prior && store.config.split) await this.priorSession(prior, left);
        }
      };
      const editButton = button(
        actions,
        t("Edit"),
        "square-pen",
        edit,
        "tn-primary",
      );
      button(actions, t("Open note"), "external-link", () =>
        openNote(store, note),
      );
      if (note.kind === "client") {
        button(
          actions,
          c.birthDate ? t("Edit birth date") : t("Add birth date"),
          "calendar",
          () => editBirthDate(store, c),
        );
      }
      targetTools(this, c, note, actions);
      const tags =
        note.kind === "session" ? this.sessionTags(note, right) : undefined;
      const pane = right.createDiv({
        cls: "tn-preview",
        attr: { "data-note": note.id },
      });
      history(this, c, note, pane);
      pane.ondblclick = (e) => {
        if (!(e.target as HTMLElement).closest("details,textarea,button"))
          editButton.click();
      };
      this.preview(note, pane, previous === note.id ? scroll : undefined).catch(
        () => {
          pane.createEl("p", {
            text: t("Preview unavailable. Refresh the directory."),
          });
        },
      );
      if (note === created)
        edit().catch((e) => {
          this.pendingSession = "";
          report(e);
        });
    } else right.createEl("p", { text: t("Select a note to see it here.") });
    const footer = wrap.createDiv("tn-foot");
    footer.createSpan({
      text: count(store.list(c.id, "session").length, "session"),
    });
    footer.createSpan({
      text: count(store.list(c.id, "target").length, "target"),
    });
    footer.createSpan({
      text: t("Last session · {date}", {
        date: pretty(store.list(c.id, "session")[0]?.date ?? ""),
      }),
    });
  }
  private sessionTags(note: Entry, page: HTMLElement) {
    const row = page.createDiv("tn-tags");
    for (const tag of note.tags) {
      const item = row.createSpan("tn-tag-item");
      tagChip(item, tag, () => this.browse(tag));
      button(
        item,
        t("Remove tag {tag}", { tag }),
        "x",
        () => this.store.removeTag(note, tag),
        "tn-icon tn-untag",
      );
    }
    button(
      row,
      t("Tag session"),
      "tag",
      () =>
        tagDialog(this.store, t("Tag whole session"), (tag) =>
          this.store.addTag(note, tag),
        ),
      "tn-add-tag",
    );
    return row;
  }
  /** Writes a passage as plain text with its tags as links to the browser. */
  passageText(el: HTMLElement, block: Block) {
    let at = block.heading ? block.text.search(/\s/) + 1 : 0;
    for (const { name, from, to } of block.tags) {
      el.append(block.text.slice(at, from));
      tagChip(el, name, () => this.browse(name));
      at = to;
    }
    el.append(block.text.slice(at));
  }
  async preview(note: Entry, pane: HTMLElement, scroll?: number) {
    const text = body(await this.store.vault.cachedRead(this.store.file(note)));
    if (!this.contentEl.contains(pane) || this.editor) return;
    let found: HTMLElement | undefined;
    for (const block of blocks(text)) {
      const row = block.heading ? pane : pane.createDiv("tn-passage");
      const el = row.createEl(block.heading ? "h3" : "p");
      this.passageText(el, block);
      if (block.taggable)
        button(
          row,
          t("Tag this passage"),
          "tag",
          () =>
            tagDialog(this.store, t("Tag passage"), (tag) =>
              this.store.tagPassage(note, block, tag),
            ),
          "tn-icon tn-mark",
        );
      if (block.start === this.passage) {
        found = block.heading ? el : row;
        found.addClass("is-found");
      }
    }
    pane.scrollTop = scroll ?? 0;
    if (scroll === undefined) found?.scrollIntoView({ block: "nearest" });
  }
  private newSession(c: Entry) {
    newSession(
      this.store,
      c,
      (path) => {
        this.visit(c.id);
        this.pendingSession = path;
        this.owner.refresh();
      },
      (session) => this.visit(c.id, "session", session.id),
    );
  }
  /** Shows the previous session, read-only, while a new one is written. */
  private async priorSession(prior: Entry, page: HTMLElement) {
    const text = body(
      await this.store.vault.cachedRead(this.store.file(prior)),
    );
    if (!this.editor || !this.contentEl.contains(page)) return;
    const box = page.createDiv("tn-prior");
    box.createDiv({
      cls: "tn-kicker",
      text: t("Previous session") + "   /   " + pretty(prior.date),
    });
    const pane = box.createDiv("tn-preview");
    for (const block of blocks(text))
      this.passageText(pane.createEl(block.heading ? "h3" : "p"), block);
  }
  newTarget(c: Entry, after?: (id: string) => void) {
    targetDialog(this.app, async (label, age) => {
      const id = await this.store.addTarget(c, label, age);
      if (after) after(id);
      else {
        this.section = "target";
        this.selected = id;
        this.owner.refresh();
      }
    });
  }
  directory(wrap: HTMLElement) {
    const page = wrap.createDiv("tn-directory");
    page.createDiv({ cls: "tn-kicker", text: t("Practice notebook") });
    const title = page.createDiv("tn-top");
    title.createEl("h1", { text: t("Clients") });
    button(
      title,
      t("New client"),
      "plus",
      () =>
        clientDialog(this.app, async (label, birthDate) => {
          const id = await this.store.addClient(label, birthDate);
          this.search = "";
          this.archived = false;
          this.pendingClient = id;
          this.section = "session";
          this.selected = "";
          this.owner.refresh();
        }),
      "tn-primary",
    );
    const filters = page.createDiv("tn-filters");
    const search = filters.createEl("input", {
      type: "search",
      placeholder: t("Find by code or label"),
      attr: { "aria-label": t("Find a client") },
    });
    search.value = this.search;
    const status = filters.createEl("select", {
      attr: { "aria-label": t("Client status") },
    });
    for (const text of [t("Active"), t("Archived")])
      status.createEl("option", { text });
    status.selectedIndex = Number(this.archived);
    const order = filters.createEl("select", {
      attr: { "aria-label": t("Sort clients") },
    });
    order.createEl("option", { text: t("Last session"), value: "recent" });
    order.createEl("option", { text: t("Label"), value: "label" });
    order.value = this.order || this.store.config.sort;
    const rows = page.createDiv("tn-directory-rows");
    const render = () => {
      rows.empty();
      this.search = search.value;
      this.archived = !!status.selectedIndex;
      this.order = order.value;
      const clients = this.store.records.filter(
        (r) =>
          r.kind === "client" &&
          r.status === (this.archived ? "archived" : "active") &&
          (code(r) + " " + r.label)
            .toLocaleLowerCase()
            .includes(this.search.trim().toLocaleLowerCase()),
      );
      const dates = new Map<string, string>();
      for (const s of this.store.records)
        if (s.kind === "session" && !dates.has(s.client))
          dates.set(s.client, s.date);
      const last = (c: Entry) => dates.get(c.id) ?? "";
      clients.sort(
        (a, b) =>
          (this.order === "recent" ? last(b).localeCompare(last(a)) : 0) ||
          this.name(a).localeCompare(this.name(b)),
      );
      if (!clients.length)
        rows.createEl("p", {
          text: this.search
            ? t("No matching clients.")
            : this.archived
              ? t("No archived clients.")
              : t("Add your first client to start a session book."),
        });
      for (const c of clients) {
        const row = rows.createDiv("tn-client");
        const b = button(
          row,
          this.name(c),
          "",
          () => this.visit(c.id),
          "tn-row",
        );
        if (this.name(c) !== code(c))
          b.prepend(b.createSpan({ cls: "tn-no", text: code(c) }));
        if (c.birthDate) {
          const age = ageLabel(ageInYears(c.birthDate));
          b.createSpan({ cls: "tn-date", text: age });
          b.setAttribute("aria-label", this.name(c) + ", " + age);
        }
        b.createSpan({ cls: "tn-dots" });
        b.createSpan({ cls: "tn-date", text: pretty(last(c)) });
        if (!this.archived)
          button(row, t("New session"), "plus", () => this.newSession(c));
      }
    };
    search.oninput = status.onchange = order.onchange = render;
    search.onkeydown = (e) => {
      if (e.key === "Enter") rows.querySelector("button")?.click();
    };
    render();
  }
}
