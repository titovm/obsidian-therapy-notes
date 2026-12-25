import { setLanguage, t } from "./i18n";
import { Plugin } from "obsidian";
import { Store, defaults, type Config } from "./storage/store";
import { Book, VIEW } from "./views/book";
import { Settings } from "./settings/tab";
import { safePath } from "./domain/model";
import { report } from "./components/ui";

export default class TherapyNotes extends Plugin {
  store!: Store;
  private timer = 0;
  async onload() {
    const data = await this.loadData();
    const cfg = { ...defaults };
    for (const k of Object.keys(defaults) as (keyof Config)[]) {
      if (typeof data?.[k] === typeof defaults[k])
        Object.assign(cfg, { [k]: data[k] });
    }
    if (!safePath(cfg.root)) cfg.root = "";
    setLanguage(cfg.language);
    this.store = new Store(this.app, cfg);
    this.registerView(VIEW, (leaf) => new Book(leaf, this));
    const show = () => this.show().catch(report);
    this.addRibbonIcon("book-open", t("Open therapy notes"), show);
    this.addCommand({
      id: "open",
      name: t("Open client directory"),
      callback: show,
    });
    this.addCommand({
      id: "tags",
      name: t("Browse tags"),
      callback: () => this.show(true).catch(report),
    });
    this.addSettingTab(new Settings(this.app, this));
    const queue = () => {
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.refresh(), 170);
    };
    this.register(() => window.clearTimeout(this.timer));
    const { metadataCache, vault, workspace } = this.app;
    this.registerEvent(metadataCache.on("resolved", queue));
    this.registerEvent(
      vault.on("modify", (f) => {
        if (this.store.root && f.path.startsWith(this.store.root + "/"))
          queue();
      }),
    );
    this.registerEvent(
      metadataCache.on("changed", (f) => {
        if (f.path.startsWith(this.store.root + "/")) queue();
      }),
    );
    for (const event of ["create", "delete", "rename"] as const) {
      const listen = (f: { path: string }, old?: string) => {
        const root = this.store.root;
        if (
          root &&
          [f.path, old].some(
            (p) =>
              p &&
              (p === root ||
                p.startsWith(root + "/") ||
                root.startsWith(p + "/")),
          )
        )
          queue();
      };
      if (event === "rename") this.registerEvent(vault.on("rename", listen));
      else if (event === "create")
        this.registerEvent(vault.on("create", listen));
      else this.registerEvent(vault.on("delete", listen));
    }
    workspace.onLayoutReady(() => this.refresh());
  }
  async configure(cfg: Config) {
    await this.saveData(cfg);
    setLanguage(cfg.language);
    this.store = new Store(this.app, cfg);
    this.refresh(true);
  }
  refresh(reset = false) {
    this.store.refresh();
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) {
      if (leaf.view instanceof Book) leaf.view.draw(reset);
    }
  }
  async show(tags = false) {
    const w = this.app.workspace;
    const leaf = w.getLeavesOfType(VIEW)[0] ?? w.getLeaf("tab");
    await leaf.setViewState({ type: VIEW, active: true });
    await w.revealLeaf(leaf);
    if (tags && leaf.view instanceof Book) {
      this.store.refresh();
      leaf.view.browse();
    } else this.refresh(true);
  }
}
