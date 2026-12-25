import { t, translate } from "../i18n";
import { Modal } from "obsidian";
import { insertTag, Problem, type Entry } from "../domain/model";
import type { Store } from "../storage/store";
import { button, tagDialog } from "./ui";

export class PageEditor {
  private input: HTMLTextAreaElement;
  private status: HTMLElement;
  private retry: HTMLButtonElement;
  private discard: HTMLButtonElement;
  private timer = 0;
  private pending?: Promise<boolean>;
  private composing = false;
  constructor(
    private store: Store,
    private note: Entry,
    private original: string,
    pane: HTMLElement,
    actions: HTMLElement,
    finish: () => void,
    discard: () => void,
    observe?: (closed: () => void) => void,
  ) {
    pane.empty();
    actions.empty();
    button(actions, t("Done"), "check", finish, "tn-primary");
    button(actions, t("Tag text"), "tag", () => this.tag());
    // Saves the text first, so autosave never runs beside the observation.
    if (observe)
      button(actions, t("Add observation"), "plus", async () => {
        if (await this.flush()) observe(() => this.input.focus());
      });
    this.retry = button(actions, t("Retry save"), "refresh-cw", () =>
      this.flush(),
    );
    this.discard = button(actions, t("Discard unsaved edits"), "", () => {
      const modal = new Modal(store.app);
      modal.setTitle(t("Discard unsaved edits?"));
      modal.contentEl.createEl("p", {
        text: t(
          "This reloads the note from the vault. Changes already saved will remain.",
        ),
      });
      button(modal.contentEl, t("Keep editing"), "", () => modal.close());
      button(modal.contentEl, t("Discard edits"), "", () => {
        modal.close();
        discard();
      });
      modal.open();
    });
    this.retry.hidden = this.discard.hidden = true;
    this.status = actions.createSpan({
      cls: "tn-save",
      attr: { role: "status" },
    });
    this.status.textContent = t("Markdown · Autosave");
    pane.addClass("tn-writing");
    this.input = pane.createEl("textarea", {
      cls: "tn-editor",
      attr: {
        "aria-label": t("Edit note body"),
        placeholder: t("Write here…"),
      },
    });
    this.input.value = original;
    this.input.addEventListener("compositionstart", () => {
      this.composing = true;
      window.clearTimeout(this.timer);
    });
    this.input.addEventListener("compositionend", () => {
      this.composing = false;
      this.schedule();
    });
    this.input.oninput = () => this.schedule();
    this.input.onkeydown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        e.stopPropagation();
        void this.flush();
      }
      if (e.key === "Escape" && !e.isComposing) {
        e.preventDefault();
        finish();
      }
    };
    this.input.focus();
    this.input.setSelectionRange(0, 0);
  }
  private tag() {
    const { selectionStart, selectionEnd } = this.input;
    tagDialog(this.store, t("Tag text"), (tag) => {
      const { at, added } = insertTag(
        this.input.value,
        selectionStart,
        selectionEnd,
        tag,
      );
      this.input.setRangeText(added, at, at, "end");
      this.input.focus();
      this.schedule();
    });
  }
  private schedule() {
    window.clearTimeout(this.timer);
    if (this.composing || !this.retry.hidden) return;
    this.status.textContent = t("Unsaved changes");
    this.timer = window.setTimeout(() => void this.flush(), 600);
  }
  flush(): Promise<boolean> {
    window.clearTimeout(this.timer);
    if (this.composing) return Promise.resolve(false);
    if (!this.pending)
      this.pending = this.save().finally(() => {
        this.pending = undefined;
      });
    return this.pending;
  }
  private async save() {
    this.retry.hidden = this.discard.hidden = true;
    this.status.classList.remove("tn-warning");
    try {
      while (this.original.replace(/\r\n/g, "\n") !== this.input.value) {
        if (this.composing) return false;
        this.status.textContent = t("Saving…");
        this.original = await this.store.saveBody(
          this.note,
          this.original,
          this.input.value,
        );
      }
      this.status.textContent = t("Saved");
      return true;
    } catch (error) {
      this.status.textContent =
        error instanceof Problem
          ? translate(error.message)
          : t(
              "Save failed. Your draft is still here. Retry or copy it before leaving.",
            );
      this.status.addClass("tn-warning");
      this.retry.hidden = this.discard.hidden = false;
      return false;
    }
  }
  async close() {
    if (await this.flush()) return;
    const modal = new Modal(this.store.app);
    modal.setTitle(t("Unsaved note"));
    modal.contentEl.createEl("p", {
      text: t(
        "The note could not be saved. Copy your draft before closing this window.",
      ),
    });
    const draft = modal.contentEl.createEl("textarea", { cls: "tn-recovery" });
    draft.value = this.input.value;
    draft.readOnly = true;
    modal.open();
    draft.select();
  }
}
