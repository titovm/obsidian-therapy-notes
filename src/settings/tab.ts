import { t } from "../i18n";
import { App, PluginSettingTab, Setting } from "obsidian";
import type TherapyNotes from "../main";
import { check, safePath } from "../domain/model";
import { button } from "../components/ui";

export class Settings extends PluginSettingTab {
  constructor(
    app: App,
    private owner: TherapyNotes,
  ) {
    super(app, owner);
  }
  display() {
    const el = this.containerEl;
    el.empty();
    const cfg = { ...this.owner.store.config };
    el.createEl("h2", { text: t("Therapy Notes") });
    el.createEl("p", {
      text: t(
        "Choose a dedicated client folder in this vault. Leave it blank to stop indexing. Changing this setting never moves notes.",
      ),
    });
    new Setting(el).setName(t("Language")).addDropdown((d) =>
      d
        .addOptions({ ru: "Русский", en: "English" })
        .setValue(cfg.language === "en" ? "en" : "ru")
        .onChange((v) => {
          cfg.language = v;
        }),
    );
    new Setting(el).setName(t("Client folder")).addText((t) =>
      t
        .setPlaceholder("Clients")
        .setValue(cfg.root)
        .onChange((v) => {
          cfg.root = v.trim();
        }),
    );
    for (const [key, name] of [
      ["client", t("Client template")],
      ["session", t("Session template")],
      ["target", t("Target template")],
    ] as const)
      new Setting(el)
        .setName(name)
        .setDesc(t("Optional Markdown body without frontmatter."))
        .addText((t) =>
          t
            .setValue(cfg[key])
            .setPlaceholder("Templates/" + key + ".md")
            .onChange((v) => {
              cfg[key] = v.trim();
            }),
        );
    new Setting(el).setName(t("Directory order")).addDropdown((d) =>
      d
        .addOptions({ recent: t("Last session"), label: t("Label") })
        .setValue(cfg.sort)
        .onChange((v) => {
          cfg.sort = v;
        }),
    );
    new Setting(el).setName(t("Client titles")).addDropdown((d) =>
      d
        .addOptions({ label: t("Display labels"), code: t("Folder codes") })
        .setValue(cfg.display)
        .onChange((v) => {
          cfg.display = v;
        }),
    );
    new Setting(el).setName(t("Session filenames")).addDropdown((d) =>
      d
        .addOptions({ date: "YYYY-MM-DD", coded: "Session-YYYY-MM-DD" })
        .setValue(cfg.naming)
        .onChange((v) => {
          cfg.naming = v;
        }),
    );
    new Setting(el)
      .setName(t("Show previous session while writing a new one"))
      .addToggle((t) =>
        t.setValue(cfg.split).onChange((v) => {
          cfg.split = v;
        }),
      );
    button(
      el,
      t("Apply settings"),
      "check",
      async () => {
        check(
          !cfg.root || safePath(cfg.root),
          t(
            "Use a relative folder path without hidden folders or special characters.",
          ),
        );
        check(
          !cfg.root || !this.app.vault.getFileByPath(cfg.root),
          t("The client folder points to a file."),
        );
        for (const key of ["client", "session", "target"] as const) {
          const p = cfg[key];
          check(
            !p ||
              (safePath(p) &&
                p.endsWith(".md") &&
                this.app.vault.getFileByPath(p)),
            t("Choose an existing Markdown template or leave the field blank."),
          );
        }
        await this.owner.configure(cfg);
        this.display();
        this.containerEl.createEl("p", { text: t("Settings saved.") });
      },
      "mod-cta",
    );
  }
}
