import { ageLabel, t, translate } from "../i18n";
import { App, Modal, Notice, setIcon } from "obsidian";
import {
  ageInYears,
  Problem,
  today,
  iso,
  check,
  sameTag,
  tagName,
} from "../domain/model";
import type { Entry } from "../domain/model";
import { Store, folderOf } from "../storage/store";

export function report(e: unknown) {
  new Notice(
    e instanceof Problem
      ? translate(e.message)
      : t(
          "Could not complete this action. Check the folder, note properties and permissions.",
        ),
  );
}
export type Action = () => unknown;
export function button(
  el: HTMLElement,
  title: string,
  icon: string,
  action: Action,
  cls = "",
) {
  const b = el.createEl("button", {
    cls: "tn-button " + cls,
    attr: { type: "button", "aria-label": title },
  });
  if (icon) setIcon(b.createSpan(), icon);
  b.createSpan({ text: title });
  b.onclick = async () => {
    b.disabled = true;
    try {
      await action();
    } catch (e) {
      report(e);
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
export function field(
  el: HTMLElement,
  name: string,
  type = "text",
  value = "",
) {
  const label = el.createEl("label", { cls: "tn-field", text: name });
  const input = label.createEl("input", { type, value });
  input.value = value;
  return input;
}
/** A slider that stays "not set" until touched, so no score is ever implied. */
export function slider(
  el: HTMLElement,
  name: string,
  min: number,
  max: number,
  value: number | undefined,
  change: (value?: number) => void,
) {
  const box = el.createDiv("tn-field tn-slider");
  const head = box.createDiv("tn-slider-head");
  head.createSpan({ text: name });
  const output = head.createEl("output");
  const clear = button(
    head,
    t("Clear"),
    "x",
    () => {
      set(undefined);
      input.focus();
    },
    "tn-icon tn-small",
  );
  const input = box.createEl("input", {
    type: "range",
    attr: {
      min: String(min),
      max: String(max),
      step: "1",
      "aria-label": name,
    },
  });
  const show = () => {
    const text = value === undefined ? t("Not set") : String(value);
    output.textContent = text;
    input.setAttribute("aria-valuetext", text);
    input.value = String(value ?? min);
    box.classList.toggle("is-unset", value === undefined);
    clear.hidden = value === undefined;
  };
  const set = (next?: number) => {
    value = next;
    show();
    change(next);
  };
  input.oninput = () => set(input.valueAsNumber);
  // Choosing the lowest value does not move the thumb, so no input event fires.
  input.onclick = () => {
    if (value === undefined) set(input.valueAsNumber);
  };
  input.onkeydown = (e) => {
    if (value === undefined && /^(Arrow|Home|End|Page)/.test(e.key))
      set(input.valueAsNumber);
  };
  show();
}
export class Dialog extends Modal {
  form: HTMLFormElement;
  constructor(app: App, title: string) {
    super(app);
    this.modalEl.addClass("tn-dialog");
    this.setTitle(title);
    this.form = this.contentEl.createEl("form");
  }
  submit(title: string, action: Action, cancel?: () => void) {
    const footer = this.form.createDiv("tn-actions");
    button(footer, t("Cancel"), "", () => {
      cancel?.();
      this.close();
    });
    const save = footer.createEl("button", {
      type: "submit",
      text: title,
      cls: "mod-cta",
    });
    this.form.onsubmit = async (e) => {
      e.preventDefault();
      if (save.disabled) return;
      save.disabled = true;
      try {
        await action();
        this.close();
      } catch (e) {
        report(e);
      } finally {
        save.disabled = false;
      }
    };
    this.open();
    this.form.querySelector<HTMLElement>("input, select")?.focus();
    return save;
  }
}
export function ageField(form: HTMLFormElement, age?: number) {
  const input = field(
    form,
    t("Client’s age at the event (years)"),
    "number",
    age?.toString() ?? "",
  );
  input.min = "0";
  input.step = "any";
  input.placeholder = t("Unknown");
  return () => (input.value === "" ? undefined : input.valueAsNumber);
}
function birthDateField(form: HTMLFormElement, value = "") {
  const input = field(form, t("Date of birth"), "date", value);
  input.required = true;
  input.max = today();
  input.min = "0001-01-01";
  const preview = form.createEl("output", { attr: { "aria-live": "polite" } });
  // Never change min or max while typing: Chromium then restarts the year.
  const showAge = () => {
    preview.textContent =
      input.validity.valid && iso(input.value)
        ? ageLabel(ageInYears(input.value))
        : "";
  };
  input.oninput = showAge;
  showAge();
  return input;
}
export function editBirthDate(store: Store, c: Entry) {
  const dialog = new Dialog(store.app, t("Date of birth"));
  const date = birthDateField(dialog.form, c.birthDate);
  dialog.submit(t("Save birth date"), () => store.setBirthDate(c, date.value));
}
export function clientDialog(
  app: App,
  save: (label: string, birthDate: string) => Promise<void>,
) {
  const dialog = new Dialog(app, t("New client"));
  const input = field(dialog.form, t("Display label (optional)"));
  input.placeholder = t("Leave blank to use the generated code");
  const date = birthDateField(dialog.form);
  dialog.submit(t("Create client"), () => save(input.value, date.value));
}
export function targetDialog(
  app: App,
  save: (label: string, age?: number) => Promise<void>,
) {
  const dialog = new Dialog(app, t("New target"));
  const input = field(dialog.form, t("Target name (optional)"));
  input.placeholder = t("Leave blank to use the generated code");
  const age = ageField(dialog.form);
  dialog.submit(t("Create target"), () => save(input.value, age()));
}
export function tagChip(el: HTMLElement, tag: string, action: Action) {
  return button(el, "#" + tag, "", action, "tn-tag");
}
export function tagDialog(
  store: Store,
  title: string,
  save: (tag: string) => unknown,
) {
  const dialog = new Dialog(store.app, title);
  const known = store.tagNames();
  const input = field(dialog.form, t("Tag"));
  input.placeholder = t("For example: safe place");
  input.required = true;
  const list = dialog.form.createDiv("tn-tags tn-tag-choices");
  input.oninput = () => {
    list.empty();
    const query = input.value.trim().replace(/^#/, "").replace(/\s+/g, "-");
    for (const tag of known)
      if (tag.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
        tagChip(list, tag, () => {
          input.value = tag;
          dialog.form.requestSubmit();
        });
  };
  input.dispatchEvent(new Event("input"));
  dialog.submit(t("Add tag"), () => {
    const name = tagName(input.value);
    // Reuse the existing spelling so one technique stays one tag.
    return save(known.find((t) => sameTag(t, name)) ?? name);
  });
}
export async function openNote(store: Store, note: Entry) {
  const file = await store.verify(note);
  await store.app.workspace.getLeaf("tab").openFile(file);
}
export function newSession(store: Store, c: Entry) {
  const title =
    store.config.display === "code" ? folderOf(c).split("/").pop() : c.label;
  const dialog = new Dialog(
    store.app,
    t("New session · {name}", { name: title ?? "" }),
  );
  const date = field(dialog.form, t("Session date"), "date", today());
  date.required = true;
  const info = dialog.form.createDiv("tn-conflict");
  const sessions = store.list(c.id, "session");
  let duplicate = false;
  const save = dialog.submit(t("Create session"), async () => {
    check(iso(date.value), "Choose a valid date.");
    const previous = sessions.find((s) => s.date <= date.value);
    const prior =
      store.config.split && previous ? await store.verify(previous) : null;
    const file = await store.addSession(c, date.value, duplicate);
    const workspace = store.app.workspace;
    const leaf = workspace.getLeaf("tab");
    if (prior) {
      await leaf.openFile(prior, { state: { mode: "preview" } });
      await workspace
        .createLeafBySplit(leaf, "vertical")
        .openFile(file, { active: true, state: { mode: "source" } });
    } else
      await leaf.openFile(file, { active: true, state: { mode: "source" } });
  });
  date.oninput = () => {
    info.empty();
    const matches = sessions.filter((s) => s.date === date.value);
    const prefix = store.config.naming === "coded" ? "Session-" : "";
    duplicate =
      matches.length > 0 ||
      (iso(date.value) &&
        !!store.vault.getAbstractFileByPath(
          folderOf(c) + "/Sessions/" + prefix + date.value + ".md",
        ));
    save.textContent = duplicate
      ? t("Create separate session")
      : t("Create session");
    if (duplicate)
      info.createEl("p", {
        text: t("This date already has a note. Existing files will be kept."),
      });
    for (const m of matches)
      button(
        info,
        t("Open {name}", { name: m.label }),
        "file-text",
        async () => {
          await openNote(store, m);
          dialog.close();
        },
      );
  };
  date.dispatchEvent(new Event("input"));
}
