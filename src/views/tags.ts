import { count, pretty, t } from "../i18n";
import { folderOf, type Place } from "../storage/store";
import { sameTag, tagMatches, uniqueTags } from "../domain/model";
import { button } from "../components/ui";
import type { Book } from "./book";

export function tagPage(view: Book, wrap: HTMLElement) {
  const store = view.store;
  const book = wrap.createDiv("tn-stage").createDiv("tn-book");
  const left = book.createDiv("tn-page tn-left");
  const right = book.createDiv("tn-page tn-right");
  left.createDiv({ cls: "tn-kicker", text: t("All clients") });
  left.createEl("h1", { text: t("Tags") });
  const search = left.createEl("input", {
    type: "search",
    cls: "tn-tag-search",
    placeholder: t("Find a tag"),
    attr: { "aria-label": t("Find a tag") },
  });
  search.value = view.tagSearch;
  const rows = left.createDiv("tn-rows");
  let places: Place[] = [];
  const tagged = (tag: string) =>
    places.filter((p) => p.tags.some((t) => tagMatches(t, tag)));

  const list = () => {
    rows.empty();
    const query = search.value.trim().replace(/^#/, "").replace(/\s+/g, "-");
    const all = uniqueTags(places.flatMap((p) => p.tags)).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
    const shown = all.filter((t) =>
      t.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
    );
    for (const tag of shown) {
      const row = button(
        rows,
        "#" + tag,
        "",
        () => {
          view.tag = tag;
          view.tagScroll = 0;
          list();
          results();
          rows.querySelector<HTMLElement>(".is-current")?.focus();
        },
        "tn-row" + (sameTag(tag, view.tag) ? " is-current" : ""),
      );
      const total = count(tagged(tag).length, "place");
      row.createSpan({ cls: "tn-dots" });
      row.createSpan({ cls: "tn-date", text: total });
      row.setAttribute("aria-label", "#" + tag + ", " + total);
    }
    if (!shown.length)
      rows.createEl("p", {
        text: all.length
          ? t("No matching tags.")
          : t(
              "No tags yet. Open a session and choose Tag session, or point at a paragraph and use its tag button. You can also type #tag in the text.",
            ),
      });
  };

  const results = () => {
    right.empty();
    if (!view.tag) {
      right.createEl("p", {
        text: t("Choose a tag to see every place it was used."),
      });
      return;
    }
    const found = tagged(view.tag);
    right.createDiv({ cls: "tn-kicker", text: count(found.length, "place") });
    right.createEl("h1", { text: "#" + view.tag });
    const pane = right.createDiv("tn-preview");
    for (const { note, block } of found) {
      const client = store.records.find(
        (r) => r.kind === "client" && r.id === note.client,
      );
      const item = pane.createDiv("tn-place");
      button(
        item,
        [
          client ? view.name(client) : folderOf(note),
          note.kind === "session" ? pretty(note.date) : "",
          note.kind === "client"
            ? t("Profile")
            : note.label === note.date
              ? ""
              : note.label,
          client?.status === "archived" ? t("archived") : "",
        ]
          .filter(Boolean)
          .join(" · "),
        "",
        () => view.visit(note.client, note.kind, note.id, block?.start),
        "tn-row",
      );
      if (block) view.passageText(item.createEl("p"), block);
      else
        item.createEl("p", {
          cls: "tn-whole",
          text: note.kind === "session" ? t("Whole session") : t("Whole note"),
        });
    }
    pane.scrollTop = view.tagScroll;
    pane.onscroll = () => {
      view.tagScroll = pane.scrollTop;
    };
  };

  search.oninput = () => {
    view.tagSearch = search.value;
    list();
  };
  store.places().then(
    (loaded) => {
      if (!wrap.contains(rows) || !view.contentEl.contains(wrap)) return;
      places = loaded;
      list();
      results();
    },
    () =>
      rows.createEl("p", {
        text: t("Could not read the tagged notes. Refresh and try again."),
      }),
  );
}
