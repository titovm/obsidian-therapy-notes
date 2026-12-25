import { ageLabel, pretty, t, translate } from "../i18n";
import { Dialog, button, field, slider } from "../components/ui";
import {
  check,
  observationFields,
  stageFields,
  stages,
  type Entry,
  type Fields,
  type Observation,
  type ObservationField,
  type Stage,
} from "../domain/model";
import type { Book } from "./book";

type Placed = { o: Observation; i: number };
type Draft = { target: string; stage: Stage; values: Fields };
/** Closed but unsaved forms. Kept in memory only, never written to disk. */
const drafts = new Map<string, Draft>();
const names = {
  image: "Image",
  nc: "Negative cognition",
  pc: "Positive cognition",
  voc: "VoC",
  emotions: "Emotions",
  sud: "SUD",
  body: "Body sensations",
  notes: "Notes",
} as const;
const stageNames = {
  initial: "Initial",
  interim: "In between",
  final: "Final",
} as const;
const filled = (value: unknown) =>
  typeof value === "string" ? !!value.trim() : value != null;
/** The stage's own fields first, then any others that hold a value. */
function shownFields(stage: Stage | undefined, values: Fields) {
  const own: readonly ObservationField[] = stage
    ? stageFields[stage]
    : observationFields;
  return [
    ...own,
    ...observationFields.filter((k) => !own.includes(k) && filled(values[k])),
  ];
}

export function observationDialog(
  view: Book,
  c: Entry,
  session: Entry,
  options: {
    target?: string;
    stage?: Stage;
    previous?: Placed;
    saved?: () => void;
    closed?: () => void;
  } = {},
) {
  const { previous } = options;
  const store = view.store;
  const key = [
    session.id,
    previous
      ? previous.i + JSON.stringify(previous.o)
      : [options.target, options.stage],
  ].join(":");
  const saved = drafts.get(key);
  const draft: Draft = saved ?? {
    target: previous?.o.target_id ?? options.target ?? "",
    stage: previous ? (previous.o.stage ?? "interim") : "initial",
    values: { ...previous?.o },
  };
  if (!saved && options.stage) draft.stage = options.stage;
  let chosen = !!(saved || previous || options.stage);

  const dialog = new Dialog(
    view.app,
    t(previous ? "Edit observation · {date}" : "New observation · {date}", {
      date: pretty(session.date),
    }),
  );
  dialog.onClose = () => options.closed?.();
  const form = dialog.form;
  const pickers = form.createDiv("tn-pickers");
  const picker = (name: string) =>
    pickers
      .createEl("label", { text: name, cls: "tn-field" })
      .createEl("select");
  const target = picker(t("Target"));
  target.required = true;
  target.createEl("option", { text: t("Choose a target"), value: "" });
  for (const r of store.list(c.id, "target"))
    target.createEl("option", {
      text: [
        r.label,
        r.age === undefined ? t("Age unknown") : ageLabel(r.age),
        translate(r.status),
      ].join(" · "),
      value: r.id,
    });
  target.value = draft.target;
  target.disabled = !!previous;
  const stage = picker(t("Stage"));
  for (const value of stages)
    stage.createEl("option", { text: t(stageNames[value]), value });
  if (!previous)
    button(form, t("New target"), "plus", () =>
      view.newTarget(c, (id) => {
        target.createEl("option", {
          text: t("Newly created target"),
          value: id,
        });
        target.value = id;
        pickTarget();
      }),
    );
  const fields = form.createDiv();

  const drawFields = () => {
    fields.empty();
    const { values } = draft;
    for (const k of shownFields(draft.stage, values)) {
      const change = (value: unknown) => {
        values[k] = value;
        drafts.set(key, draft);
      };
      if (k === "sud" || k === "voc") {
        const [min, max] = k === "sud" ? [0, 10] : [1, 7];
        slider(
          fields,
          t(k === "sud" ? "SUD (0–10)" : "VoC (1–7)"),
          min!,
          max!,
          values[k] as number | undefined,
          change,
        );
        continue;
      }
      const text = String(values[k] ?? "");
      if (k === "image" || k === "notes") {
        const area = fields
          .createEl("label", { text: t(names[k]), cls: "tn-field" })
          .createEl("textarea");
        area.value = text;
        area.oninput = () => change(area.value);
      } else {
        const input = field(fields, t(names[k]), "text", text);
        input.oninput = () => change(input.value);
      }
    }
  };
  const pickStage = (value: Stage) => {
    draft.stage = stage.value = value;
    drawFields();
  };
  /** A session has one initial and one final observation per target. */
  const pickTarget = () => {
    draft.target = target.value;
    const now = store.records.find((r) => r.id === session.id) ?? session;
    const taken = new Set(
      now.observations
        .filter((o, i) => o.target_id === draft.target && i !== previous?.i)
        .map((o) => o.stage),
    );
    for (const option of Array.from(stage.options))
      option.disabled =
        option.value !== "interim" && taken.has(option.value as Stage);
    if (!chosen) pickStage(taken.has("initial") ? "interim" : "initial");
    else if (draft.stage !== "interim" && taken.has(draft.stage))
      pickStage("interim");
    else pickStage(draft.stage);
  };
  target.onchange = pickTarget;
  stage.onchange = () => {
    chosen = true;
    pickStage(stage.value as Stage);
  };
  // Enter goes to the next field, so a half-filled form is not saved by accident.
  form.onkeydown = (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    if (e.metaKey || e.ctrlKey) {
      e.preventDefault();
      form.requestSubmit();
      return;
    }
    const from = e.target as HTMLElement;
    if (from.tagName !== "INPUT") return;
    e.preventDefault();
    const all = Array.from(
      form.querySelectorAll<HTMLElement>("input, textarea, [type=submit]"),
    );
    all[all.indexOf(from) + 1]?.focus();
  };
  pickTarget();
  dialog.submit(
    t(previous ? "Save changes" : "Add entry"),
    async () => {
      store.refresh();
      const found = store
        .list(c.id, "target")
        .find((r) => r.id === draft.target);
      check(
        found,
        "Select a target. If you just created it, allow indexing to finish and retry.",
      );
      const values: Fields = { stage: draft.stage };
      for (const k of observationFields)
        if (filled(draft.values[k])) values[k] = draft.values[k];
      await store.saveObservation(session, found, values, previous);
      drafts.delete(key);
      options.saved?.();
    },
    () => drafts.delete(key),
  );
  if (draft.target)
    fields.querySelector<HTMLElement>("textarea, input")?.focus();
}

function removeDialog(view: Book, session: Entry, entry: Placed) {
  const dialog = new Dialog(view.app, t("Delete this observation?"));
  dialog.form.createEl("p", {
    text: t("It will be removed from the session note. This cannot be undone."),
  });
  dialog.submit(t("Delete"), () =>
    view.store.removeObservation(session, entry),
  );
}

export function history(view: Book, c: Entry, n: Entry, pane: HTMLElement) {
  if (n.kind === "client") return;
  const targets = view.store.list(c.id, "target");
  const sessions =
    n.kind === "session" ? [n] : view.store.list(c.id, "session");
  const groups = new Map<
    string,
    { session: Entry; target?: Entry; entries: Placed[] }
  >();
  let total = 0;
  for (const session of sessions)
    session.observations.forEach((o, i) => {
      if (n.kind === "target" && o.target_id !== n.id) return;
      const id = session.id + ":" + o.target_id;
      const group = groups.get(id) ?? {
        session,
        target: targets.find((r) => r.id === o.target_id),
        entries: [],
      };
      group.entries.push({ o, i });
      groups.set(id, group);
      total++;
    });
  if (!total) {
    if (n.kind === "target")
      pane.createEl("p", {
        text: t("No linked sessions yet. Add an observation from a session."),
      });
    return;
  }
  const details = pane.createEl("details", { cls: "tn-history" });
  details.open = n.kind === "target" || view.showObservations;
  if (n.kind === "session")
    details.ontoggle = () => {
      if (details.isConnected) view.showObservations = details.open;
    };
  details.createEl("summary", {
    text:
      (n.kind === "session" ? t("Observations") : t("Session history")) +
      " · " +
      total,
  });
  const editable = c.status === "active";
  const rank = (o: Observation) => stages.indexOf(o.stage ?? "interim");
  for (const { session, target, entries } of groups.values()) {
    const group = details.createDiv("tn-group");
    const other = n.kind === "session" ? target : session;
    if (other)
      button(
        group,
        other.kind === "session" ? pretty(other.date) : other.label,
        "",
        () => view.visit(c.id, other.kind, other.id),
        "tn-group-title",
      );
    else group.createSpan({ text: t("Unresolved target") });
    for (const entry of [...entries].sort((a, b) => rank(a.o) - rank(b.o))) {
      const { o } = entry;
      const row = group.createDiv("tn-observation");
      const head = row.createDiv("tn-observation-head");
      head.createSpan({
        cls: "tn-stage-name",
        text: t(o.stage ? stageNames[o.stage] : "Observation"),
      });
      if (editable) {
        if (target)
          button(
            head,
            t("Edit observation"),
            "pencil",
            () => observationDialog(view, c, session, { previous: entry }),
            "tn-icon tn-small",
          );
        button(
          head,
          t("Delete observation"),
          "trash-2",
          () => removeDialog(view, session, entry),
          "tn-icon tn-small",
        );
      }
      const list = row.createDiv("tn-values");
      for (const k of shownFields(o.stage, o)) {
        if (!filled(o[k])) continue;
        const item = list.createSpan(
          k === "sud" || k === "voc" ? "tn-score" : "tn-text",
        );
        item.createSpan({ cls: "tn-value-name", text: t(names[k]) });
        item.createSpan({ text: String(o[k]) });
      }
    }
    if (editable && target && n.kind === "session") {
      const add = group.createDiv("tn-actions");
      const has = (s: Stage) => entries.some((e) => e.o.stage === s);
      for (const s of stages)
        if (s === "interim" || !has(s))
          button(
            add,
            t(stageNames[s]),
            "plus",
            () =>
              observationDialog(view, c, session, {
                target: target.id,
                stage: s,
              }),
            "tn-add-tag",
          );
    }
  }
}
