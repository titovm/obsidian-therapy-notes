import { ageLabel, t, translate } from "../i18n";
import { Dialog, button, ageField } from "../components/ui";
import { statuses, type Entry } from "../domain/model";
import type { Book } from "./book";
import { observationDialog } from "./observations";

export function ageText(target: Entry) {
  return target.age === undefined ? t("Age unknown") : ageLabel(target.age);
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
      observationDialog(view, c, n),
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
