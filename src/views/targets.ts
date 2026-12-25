import { ageLabel, t, translate } from "../i18n";
import { Dialog, button, field, ageField } from "../components/ui";
import {
  check,
  score,
  statuses,
  type Entry,
  type Fields,
  type Observation,
} from "../domain/model";
import type { Book } from "./book";

export function ageText(target: Entry) {
  return target.age === undefined ? t("Age unknown") : ageLabel(target.age);
}
function addObservation(view: Book, c: Entry, session: Entry) {
  const dialog = new Dialog(
    view.app,
    t("Link target · {date}", { date: session.date }),
  );
  const store = view.store;
  const label = dialog.form.createEl("label", {
    text: t("Target"),
    cls: "tn-field",
  });
  const select = label.createEl("select");
  select.required = true;
  select.createEl("option", { text: t("Choose a target"), value: "" });
  for (const target of store.list(c.id, "target"))
    select.createEl("option", {
      text:
        target.label +
        " · " +
        ageText(target) +
        " · " +
        translate(target.status),
      value: target.id,
    });
  button(dialog.form, t("New target"), "plus", () =>
    view.newTarget(c, (id) => {
      select.createEl("option", { text: t("Newly created target"), value: id });
      select.value = id;
    }),
  );
  dialog.form.createEl("p", {
    text: t("All fields below are optional. Each save adds a separate entry."),
  });
  const ratings = dialog.form.createDiv("tn-actions");
  const sud = field(ratings, t("SUD (0–10)"), "number");
  const voc = field(ratings, t("VoC (1–7)"), "number");
  for (const input of [sud, voc]) {
    input.min = input === sud ? "0" : "1";
    input.max = input === sud ? "10" : "7";
    input.step = "any";
  }
  const nc = field(dialog.form, t("Negative cognition"));
  const pc = field(dialog.form, t("Positive cognition"));
  const body = field(dialog.form, t("Body sensations"));
  const notes = dialog.form
    .createEl("label", { text: t("Notes"), cls: "tn-field" })
    .createEl("textarea");
  dialog.submit(t("Add entry"), async () => {
    store.refresh();
    const target = store
      .list(c.id, "target")
      .find((t) => t.id === select.value);
    check(
      target,
      "Select a target. If you just created it, allow indexing to finish and retry.",
    );
    const values: Fields = {};
    for (const [key, input] of Object.entries({ nc, pc, body, notes }))
      if (input.value.trim()) values[key] = input.value;
    if (sud.value) values.sud = score("sud", sud.valueAsNumber);
    if (voc.value) values.voc = score("voc", voc.valueAsNumber);
    await store.append(session, target, values);
  });
}
export function targetTools(
  view: Book,
  c: Entry,
  n: Entry,
  actions: HTMLElement,
) {
  if (c.status === "archived") return;
  if (n.kind === "session")
    button(actions, t("Add observation"), "plus", () =>
      addObservation(view, c, n),
    );
  if (n.kind === "target") {
    button(actions, ageText(n), "pencil", () => {
      const dialog = new Dialog(
        view.app,
        t("Age at event · {name}", { name: n.label }),
      );
      const readAge = ageField(dialog.form, n.age);
      dialog.submit(t("Save age"), () => view.store.setAge(n, readAge()));
    });
    const status = actions.createEl("select", {
      attr: { "aria-label": t("Target status") },
    });
    for (const value of statuses)
      status.createEl("option", { text: translate(value), value });
    status.value = n.status;
    status.onchange = async () => {
      try {
        await view.store.setStatus(n, status.value);
      } catch {
        status.value = n.status;
        status.setCustomValidity(t("Could not update. Refresh and try again."));
        status.reportValidity();
        status.setCustomValidity("");
      }
    };
  }
}
export function history(view: Book, c: Entry, n: Entry, pane: HTMLElement) {
  if (n.kind === "client") return;
  const targets = view.store.list(c.id, "target");
  const sessions =
    n.kind === "session" ? [n] : view.store.list(c.id, "session");
  const entries: { session: Entry; o: Observation; i: number }[] = [];
  for (const s of sessions)
    s.observations.forEach((o, i) => {
      if (n.kind === "session" || o.target_id === n.id)
        entries.push({ session: s, o, i });
    });
  if (!entries.length) {
    if (n.kind === "target")
      pane.createEl("p", {
        text: t("No linked sessions yet. Add an observation from a session."),
      });
    return;
  }
  const details = pane.createEl("details", { cls: "tn-history" });
  details.open = n.kind === "target";
  details.createEl("summary", {
    text:
      (n.kind === "session" ? t("Observations") : t("Session history")) +
      " · " +
      entries.length,
  });
  for (const { session, o, i } of entries) {
    const row = details.createDiv();
    const other =
      n.kind === "session"
        ? targets.find((t) => t.id === o.target_id)
        : session;
    if (other)
      button(
        row,
        (other.kind === "session" ? other.date : other.label) +
          " · #" +
          (i + 1),
        "",
        () => view.visit(c.id, other.kind, other.id),
      );
    else row.createSpan({ text: t("Unresolved target") });
    for (const [k, label] of Object.entries({
      sud: t("SUD"),
      voc: t("VoC"),
      nc: t("NC"),
      pc: t("PC"),
      body: t("Body"),
      notes: t("Notes"),
    })) {
      if (o[k] != null) row.createSpan({ text: label + " " + String(o[k]) });
    }
  }
}
