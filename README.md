# Therapy Notes

An [Obsidian](https://obsidian.md) plugin for psychotherapists who want to keep session notes as local Markdown files. It presents each client as an open book, with sessions on the left and the selected note on the right, and tracks EMDR targets across sessions.

The interface is available in Russian (default) and English.

**Client list:** find a client, see their last session or start a new one.

![Client list with a search field, each client's age and last session date, and New session buttons](docs/screenshots/clients.png)

**Client view:** sessions on the left, with the selected note, its tags and its EMDR observations on the right.

![A client's page shown as an open book, with six sessions on the left and the latest session's observations on the right](docs/screenshots/client.png)

_All clients and notes shown are fictional._

> [!WARNING]
> This is an early development version, tested mainly with automated tests and fictional data. Try it in a separate vault with made-up clients, and read [Privacy and safety](#privacy-and-safety) before considering it for real records.

## Features

- **Client directory.** Search, sort and archive clients, and see the date of each client's last session.
- **Session book.** Read and edit notes on the page with autosave. A new session opens on the page ready to write, with the previous one alongside.
- **EMDR targets.** Record status, age at the event, and initial, in-between and final observations for each session, then see a target's history in one place.
- **Tags.** Tag a whole session or a single paragraph, then list every place a technique was used across all clients. Useful for preparing lectures or supervision.
- **Templates.** Use your own Markdown templates for client profiles, sessions and targets.
- **Plain files.** Everything is stored as Markdown with YAML properties and standard Obsidian links and tags. Your notes stay readable without the plugin.

## Privacy and safety

- The plugin makes no network requests and has no telemetry, accounts or cloud service.
- **Notes are not encrypted.** Anyone or anything with access to your vault can read them, including other Obsidian plugins and any sync service you use. Consider full-disk encryption and encrypted backups.
- Showing client codes instead of names does not anonymize the text of a note.
- The Tags page shows passages from several clients together. Anonymize them before presenting or sharing.
- This is a note-keeping tool. It does not diagnose, recommend treatment, or claim compliance with any medical-record or data-protection law. You are responsible for the rules that apply to your practice.

Please never include real client information in issues, screenshots or pull requests.

## Installation

The plugin is not in the Obsidian community directory and has no packaged release yet, so you need to build it. You need Obsidian 1.8 or later on desktop, Node.js 22.18 or later, and npm.

```bash
git clone https://github.com/titovm/obsidian-therapy-notes.git
cd obsidian-therapy-notes
npm ci
npm run build
```

Then:

1. In your vault, create the folder `.obsidian/plugins/therapy-notes`.
2. Copy `main.js`, `manifest.json` and `styles.css` into it.
3. Restart Obsidian and enable **Therapy Notes** under **Settings → Community plugins**.

To use English, open the plugin settings, change **Язык** to **English** and click **Применить настройки**. Reload the plugin to update the command names too.

## Getting started

1. Click the open-book icon in the left ribbon, or run **Open client directory** from the command palette.
2. Choose **Use Clients in this vault**, or set another folder in the plugin settings. The plugin only reads and writes client records inside that folder.
3. Add a client, then choose **New session**.
4. Click **Edit** or double-click the text to write. Changes save after a short pause, or immediately with Cmd/Ctrl+S.
5. Add targets under **Targets**, then use **Add observation** in a session, also while you are writing.

### Observations

Each observation belongs to one session and one target:

1. **Initial:** image, negative cognition, positive cognition, VoC, emotions, SUD and body sensations, in that order.
2. **In between:** SUD, VoC and notes, as many times as needed.
3. **Final:** closing SUD, VoC and notes for that session.

Every field is optional, and a slider you have not touched records nothing. Enter moves to the next field and Cmd/Ctrl+Enter saves. Entries can be edited or deleted from the session or target page.

### Tags

- **Tag session** tags the whole session.
- To tag one paragraph, point at it and click its tag icon. While editing, select text and choose **Tag text**, or type `#tag` yourself.
- **Tags** lists every tag. Choose one to see all the places it was used, including those of archived clients.

Spaces become hyphens, so "safe place" becomes `#safe-place`. Capitalization is ignored, and a parent tag such as `#technique` also covers `#technique/grounding`. A passage is all the text up to the next blank line.

## How notes are stored

```text
Clients/
  C001/
    Profile.md
    Sessions/
      2026-12-18.md
    Targets/
      T001.md
    Attachments/
```

Records are identified by IDs in their properties, so files can be renamed. Keep these IDs when editing properties by hand. If a note changes elsewhere while you are editing it, the plugin keeps your draft and does not overwrite the other version.

### Current limitations

- The book view shows plain text and headings. Use **Open note** for full Markdown rendering.
- Records with missing properties or duplicate IDs are left out, with a warning. They are not repaired automatically.
- Client codes are assigned from the folders present, so keep archived folders to avoid reusing a code.
- Mobile is not supported.

## Development

```bash
npm run dev     # rebuild on change
npm run build   # type-check and create a production build
npm test        # build, then run all tests
```

The tests use a simulated vault and do not launch Obsidian. Interface text is in [`src/i18n.ts`](src/i18n.ts), and design decisions are recorded in [`requirements.md`](requirements.md).

To try changes in Obsidian, create a vault with fictional clients:

```bash
mkdir -p .dev/Therapy-Dev
echo "synthetic-only" > .dev/Therapy-Dev/.therapy-dev
node scripts/fixtures.mjs
npm run deploy -- --confirm-development
```

Open `.dev/Therapy-Dev` as a vault, enable the plugin and choose the `Clients` folder. After later changes, run only the last command and reload the plugin.

The deploy script writes only to this vault, and only if the marker file is present. Never add the marker to a vault that contains real notes.

## Credits

The build setup is adapted from the [Obsidian sample plugin](https://github.com/obsidianmd/obsidian-sample-plugin). This project is not affiliated with Obsidian.
