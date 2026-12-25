# Therapy Notes

Private desktop Obsidian plugin. Use Node 24+ and npm. Run `npm ci`, `npm run build` and `npm test`. Use `npm run dev` for watch mode. The sample plugin build and TypeScript configuration are adapted from obsidianmd/obsidian-sample-plugin (ee71d2a).

## Development only

Deployment is limited to a separate synthetic vault at `.dev/Therapy-Dev` with a `.therapy-dev` marker containing exactly `synthetic-only` followed by a newline. Run `npm run deploy -- --confirm-development` to rebuild and copy the three plugin artifacts. Reload the plugin after deploying. Never mark an existing personal or clinical vault for development.

Keep real records and exports outside this project. No clinical installation or OneNote import is part of development. Vault files are plaintext. See requirements.md for safeguards and the acceptance checklist.

## Try the fictional vault

1. In Obsidian use **Open folder as vault** and select `.dev/Therapy-Dev` inside this project folder. On macOS press **Cmd+Shift+G** in the folder picker to paste the hidden path.
2. Check that the vault name is **Therapy-Dev** before allowing community plugins. Enable **Therapy Notes** if prompted. Use the open-book ribbon icon or **Therapy Notes: Open client directory** in the command palette.
3. Open **Rowan Vale**. Select a session on the left and expand **Observations** on the right. Click **Edit** or double-click the page text to write directly on the right page. Changes autosave after a brief pause. **Cmd+S** saves immediately and **Done** returns to the preview. If the note changes elsewhere, copy your draft before discarding unsaved changes. Use **Open note** for the full Obsidian editor. The preview shows plain text and headings, keeping embeds inactive.
4. Use **Add observation** to link a target. You can leave scores blank or enter zero for SUD. Repeat for another entry. Open **Targets** and choose a target to see its history. To correct an existing entry use Markdown source mode and preserve the IDs.
5. Choose **New session** and try 2026-12-18. The existing note is available to open, and **Create separate session** uses a new filename. New notes use native editing, with the previous note alongside by default.
6. Use **Profile** to archive a client. Switch the directory filter to **Archived** to restore. Disable the plugin and confirm the notes still open normally.

7. To mark where you used a technique, open a session and choose **Tag session** for the whole session. For one passage, point at a paragraph and click its tag icon, or select text while editing and choose **Tag text**. You can also type `#tag` directly. Open **Tags** (or **Therapy Notes: Browse tags** in the command palette) and choose a tag to list every place it was used, across all clients including archived ones. Click a result to open that passage.

## Tags

Tags are ordinary Obsidian tags: session tags are stored in the `tags` property, passage tags as `#tag` in the text. They keep working in Obsidian search if the plugin is removed. Spaces become hyphens, so "safe place" is saved as `#safe-place`. Capitalization does not matter. Nested tags such as `#technique/grounding` are also listed under `#technique` when that tag exists. A passage is a paragraph, meaning text up to the next blank line. To remove a passage tag, delete it from the text. The Tags page shows note text from several clients, so do not project it or copy from it without anonymizing first.

## Language

The interface is Russian by default. To switch to English, open the plugin settings, change **Язык**, and click **Применить настройки**. Command palette names change after the plugin is reloaded. This README uses the English names. All interface text is in `src/i18n.ts`. New notes get section headings in the selected language unless a custom template is set. Existing notes are never translated, and status values are stored in English in both languages.

## Configuration and limits

The test vault is preconfigured for `Clients`. Elsewhere the plugin waits for a folder choice. Use settings to choose body-only templates, directory order, code or label display, date filename style and split panes. No settings file contains client records. The code display option does not conceal note text. Maintain one profile per client folder. Moving a profile changes the destination of future sessions and targets. Keep links updated in Obsidian when renaming files. Observation identity uses target IDs even when a wikilink is stale.

The directory uses the Obsidian metadata cache. Unsupported schema versions and ambiguous records are omitted with a warning. No migration or automatic repair occurs. Client codes are allocated from folders currently present, so retain archived folders to prevent reuse. Template files are read only on creation. Existing notes keep their text. Obsidian may normalize YAML formatting when a property changes.

## Tests

`npm test` builds the production plugin, checks the deployment guard and model, and exercises the bundle with a simulated Obsidian vault and DOM. It does not launch Obsidian. To seed a **fresh** marked synthetic vault only, run `node scripts/fixtures.mjs`. This refuses an existing Clients folder. Never run the fixture generator against real files.
