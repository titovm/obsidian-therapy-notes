# Obsidian Therapy Notes — Living Requirements

Status: development build 0.1.0 deployed to the fictional vault. Desktop acceptance is pending. No clinical release.

## 1. Purpose

Build a local-first Obsidian plugin for a practising adult psychotherapist and EMDR therapist who is transitioning from OneNote. The plugin should make it easy to find a client, resume work from the previous session, write a new session note and track EMDR targets across sessions.

The plugin is a clinical record-management tool, not a diagnostic tool or a clinical decision-making system. Prefer a simple daily workflow to a large feature set. Obsidian remains the editor and file manager; the plugin adds the clinical workflow.

## 2. Project and environment

- Project root: the `obsidian-therapy-notes` repository folder.
- Working plugin name: Therapy Notes; plugin ID: `therapy-notes` (branding can change later).
- Start with the [official Obsidian sample plugin](https://github.com/obsidianmd/obsidian-sample-plugin): TypeScript, npm, esbuild, Obsidian plugin API.
- Target macOS desktop for the first release; avoid desktop-only APIs where feasible so mobile can be considered later.
- Prefer native Obsidian controls and editor. Use React only if a complex dashboard warrants it.
- Keep code and tests in the project repository, not inside a clinical vault. Use a local Git repository; do not publish or push without the owner's instruction.
- Use a separate development vault containing **synthetic clients only** (suggested location: `~/Obsidian/Therapy-Dev`); do not assume it exists yet.
- The eventual clinical vault is a separate local folder selected by the owner. Do not create, open, scan, import, or modify real client records during development.
- A development build/deploy command should copy only the plugin artifacts (`main.js`, `manifest.json`, optional `styles.css`) into the explicitly configured test vault's `.obsidian/plugins/therapy-notes/`. Refuse deployment if the destination is missing or not explicitly confirmed as a development vault. No automatic production deployment.

## 3. Design principles

1. **Local-first.** All clinical functionality must work offline.
2. **Portable records.** Clinical data is ordinary Markdown and YAML frontmatter, using standard Obsidian links. Notes must remain useful if the plugin is disabled or removed.
3. **Markdown editing.** Allow editing the body directly on the right page. Keep Open note for the full native Obsidian editor. Both work with the same Markdown file.
4. **Low friction.** Aim for two clicks from the dashboard to a client note or a new session, with previous history available while writing.
5. **Flexible clinical practice.** Templates and clinical fields must be editable; do not force every session to follow an EMDR protocol or require scores to be entered.
6. **Safety and integrity.** Never silently overwrite, delete, rename or migrate existing clinical notes. Preserve unknown properties and user-written content.

## 4. Proposed vault structure

The plugin creates its folders only in a vault explicitly selected for use. Base folder is configurable; do not assume the entire vault belongs to the plugin.

```text
Clients/
  C001/
    Profile.md
    Sessions/
      2026-12-22.md
      2027-01-09.md
    Targets/
      T001.md
      T002.md
    Attachments/
Templates/
  Client.md
  Session.md
  Target.md
```

Example IDs and dates are fictional. Use generated stable IDs internally and avoid real names in file/folder names. Handle later sessions on the same date with a deterministic, unique suffix; never overwrite an existing note.

### 4.1 Data model

Markdown files are the source of truth. No external database or duplicate JSON record store in v1. Introduce a versioned, documented frontmatter schema; keep IDs stable when notes are renamed or moved. Build derived indexes from the notes and Obsidian metadata cache. Keep any in-memory index rebuildable.

Initial proposed types:

| Entity | Required metadata | Optional metadata / content |
| --- | --- | --- |
| Client profile | `type: therapy-client`, `client_id`, `status`, `created_at`, `birth_date` (new profiles), `schema_version` | Display label (default to the client code), presenting concerns, history, formulation, goals, treatment plan, clinician notes |
| Session | `type: therapy-session`, `session_id`, `client_id`, `date`, `schema_version` | Session number, linked targets, focus, interventions, client response, outcome, next steps |
| EMDR target | `type: therapy-target`, `target_id`, `client_id`, `status`, `schema_version` | Age at event (`age_at_event`), description, image, NC, PC, relevant history, current status, linked session history |
| Target observation (initially part of session note) | Link to target, link/association to session | SUD (0–10), VoC (1–7), NC/PC when applicable, body sensations, notes |

- IDs must be unique and independent of names, titles and note dates. Human-readable client codes such as C001 can serve as display labels; avoid reusing codes.
- Client status: active / archived. Working target statuses: identified / in progress / completed / deferred. These can be changed manually. Confirm terminology during desktop review.
- A client can have many sessions and many targets. A session can involve zero, one or multiple targets; a target can recur across multiple sessions.
- Prefer Obsidian links for navigation and immutable IDs for reliable identity. Derive reverse links and history instead of manually maintaining redundant lists.
- Store session-specific observations with the session so historical NC, PC, SUD and VoC are retained. A later session must not overwrite an earlier score. A target detail view can derive a timeline of observations.
- Unknown values remain unset, not zero. Validate a numeric score only when entered. Dates use ISO format.
- Keep note bodies human-readable. Do not invent or infer clinical details, diagnoses, consent or scores.
- Use a versioned, tested schema for future migrations; backups and explicit approval required before any migration of existing records.

### 4.2 Initial editable note templates

Client profile: presenting concerns; relevant history; formulation; treatment goals and plan; additional notes.

Session: date; session focus; interventions/work done; client response; optional linked targets and observations; next steps. Template should also support sessions which do not use EMDR.

Target: target description; optional image/negative cognition/positive cognition; status; linked session history.

Allow the owner to modify templates and add arbitrary headings. Metadata parsing must not depend on clinical prose headings or on English-only strings. Support Unicode and Cyrillic throughout. Start with English UI and keep user-facing strings easy to translate later.

## 5. MVP functional requirements

### 5.1 Client dashboard

- Ribbon icon and command palette command to open the therapy dashboard.
- List active clients by default, with search by client code/display label.
- Filter active/archived clients and sort by most recent session or label.
- Show last session date and quick actions: open client, create session.
- Add a client via a compact form; create the profile and folders without overwriting any existing files.
- Empty-state guidance and helpful error messages.

### 5.2 Client workspace

- Edit sessions, profiles and targets directly on the right page via Edit or a double-click on the preview text. The editor shows Markdown source without frontmatter. Open note retains access to the native editor.
- Autosave after a 600 ms pause, on Cmd/Ctrl+S, on Done or Escape, and before navigating away. Keep an unsaved draft visible if the write fails. Allow retry or confirmed discard of unsaved edits. A normal view close attempts to save and offers a copyable recovery field on failure. An unexpected application exit can lose unsaved text.

- Require a valid date of birth for new clients. Store `birth_date` as YYYY-MM-DD in profile frontmatter. Keep pre-existing profiles accessible without this property and offer Add birth date or Edit birth date on the Profile page. No automatic migration.
- Show current age in the directory, book header and birth date form. Derive completed years from the local calendar date on render. For February 29 birthdays use March 1 in non-leap years. Reject future dates. Keep target age at event independent.

- Show client profile, chronological session timeline and EMDR target list.
- Open any profile, session or target in the native editor.
- Provide a clear next-session action, ideally opening the new note and previous note in adjacent panes.
- Allow archiving a client without removing notes from the vault. No permanent-delete feature in v1.

### 5.3 Session workflow

- Select client and create today's dated note, with a date override for retrospective notes.
- Apply the configured session template; give the user a choice if a note for that date already exists.
- Let the clinician link one or more existing targets or create a new one.
- Optional target observations with score boundaries and editable text.
- Save inline edits to the original Markdown file through Vault.process. Preserve YAML, compare the current body with the last loaded or saved body, and stop if the note identity or text changes elsewhere. Keep drafts in memory only.
- Reflect added, edited, renamed and removed notes in the dashboard. Respect direct edits made outside the plugin.

### 5.4 EMDR target tracking

- Record the client’s age when the event occurred. Show it in the target list and observation picker. Allow entry during target creation and editing or clearing from the target detail view.
- Owner-confirmed order in both lists: unresolved targets (identified, in progress and deferred together) first, completed targets last. Within each group sort youngest to oldest, with unknown ages last. Break ties by label and then ID.
- Schema v1 optional target field `age_at_event` stores non-negative years, including fractional years. Zero is a known age. Missing or blank means unknown. Existing notes need no migration.

- Create/open target, change status, and link target to sessions.
- Display related session dates and recorded observations, including optional SUD/VoC history.
- A score chart and advanced filtering are optional later improvements, not MVP blockers.
- Do not include clinical recommendations, automated conclusions or protocol enforcement.

### 5.5 Plugin settings

- Select the root client folder and template files.
- Set preferred display/sorting defaults and note naming scheme.
- Validate paths, avoid unsafe traversal, and show clear messages if expected folders or templates are missing.
- Do not store client information in plugin settings; store only configuration.
- No telemetry, sync, account registration, server URL or API-key fields in v1.

## 6. Technical architecture

Organize code by responsibility rather than one large plugin class. Suggested modules:

```text
src/
  main.ts            # plugin lifecycle, commands and view registration
  domain/            # entity types, schema, validation, identity
  storage/           # Vault API, frontmatter access, path utilities
  services/          # client/session/target workflows and derived index
  views/             # dashboard and client workspace
  components/        # reusable controls and dialogs
  settings/          # configuration and settings UI
tests/
  fixtures/          # synthetic Markdown only
```

- Use supported Obsidian APIs (`Vault`, `FileManager`, `MetadataCache`, `Workspace`, commands, settings and views) rather than undocumented internals.
- Normalize and constrain paths to the configured plugin-managed area. Never scan unrelated vaults or arbitrary filesystem locations. Filter indexing by managed roots and entity types.
- Build on metadata cache readiness and use registered event handlers for updates; clean up on unload.
- Preserve unrelated YAML fields, Markdown bodies, attachments and links. Use appropriate supported atomic read-modify-write operations for updates. Revalidate file existence prior to writes.
- Avoid rendering note content via unsafe raw HTML. Treat paths, text, frontmatter and imported content as untrusted data.
- Isolate pure schema/validation and business rules from Obsidian I/O so they can be unit-tested. Keep dependencies minimal and locked.

## 7. Confidentiality — release-blocking requirements

Therapy records contain highly sensitive personal information. A local vault is not automatically encrypted, and Obsidian plugins inherit the application's filesystem/network permissions.

- No plugin network calls, analytics, telemetry, remote fonts, crash-report uploads, AI processing or external clinical-data services.
- No client data in source code, Git history, build artifacts, screenshots, tests, logs, issue reports or prompts sent to coding assistants. Use synthetic cases only. A client code is pseudonymous, not anonymous.
- Keep the real vault and its imports outside the repository and any cloud-synced folders. Exclude local exports, secrets, test deployment configuration and build outputs from Git.
- No plain-text copies or temporary exports outside the protected vault unless explicitly requested and handled securely. Do not log clinical content, client labels or sensitive paths. Error messages should be useful without exposing note contents.
- Use FileVault and encrypted backups; consider a dedicated encrypted volume and a separate macOS user account for stronger isolation. Test backup restoration. These are workstation safeguards, not features of the plugin; do not claim that plugin UI locks encrypt Markdown or protect it from other software.
- Review trust in other installed Obsidian plugins and Obsidian local caches/file-recovery settings before clinical use. Disable unneeded plugins in the clinical vault.
- Perform a source and dependency security review before installing any release in the real vault.
- The plugin is not a claim of compliance with any particular medical-record or data-protection law. The owner must assess applicable retention, access and confidentiality obligations before real-world use.

## 8. OneNote migration (separate, later workstream)

Use the [official Obsidian OneNote Importer](https://obsidian.md/help/import/onenote), not a bespoke converter initially. It supports Microsoft-account import of eligible OneDrive notebooks or local `.one` / `.onepkg` file imports (exporting those formats requires Windows OneNote). For confidential material, prefer offline export/import when viable.

1. Test with an entirely fictional notebook in a separate synthetic vault.
2. Before real migration, owner makes and verifies a protected backup of the original notes; keep OneNote unchanged.
3. The owner explicitly selects and controls a separate protected staging vault for the actual import, independent of the coding project and test vault.
4. Verify page counts, dates, formatting, attachments, links and protected sections; check handwritten or non-text content manually. Do not assume conversion is lossless.
5. Determine the actual OneNote organization before designing a transformation into client folders. Develop transformations against synthetic equivalents only. Any later real-data migration must support dry run, conflict detection, non-destructive copy, clear error reporting and explicit review.
6. Verify completeness and usability of the clinical vault before switching away from OneNote or deleting any originals. No deletion is authorized by this specification.

## 9. Out of scope for MVP

Google Calendar/Tappsy integration (later, opt-in and privacy-preserving), multi-user collaboration, cloud sync, clinical AI, billing and invoicing, CRM, video calls, automatic clinical assessments, mobile support guarantees, public plugin release, custom encryption implementation and a full OneNote migration tool. Avoid turning the plugin into a complete practice-management system.

## 10. Acceptance tests for MVP

Use fictional records only.

- Build and load the plugin successfully in the explicit development vault.
- Create two clients, each with isolated profile/session/target data.
- Create two sessions on the same date without loss or unintended overwrite; verify chronological ordering.
- Create two targets and link both in one session; link a target in a later session and confirm its earlier observations are preserved.
- Create a non-EMDR session without entering any target fields.
- Edit note text or properties directly in Obsidian, rename a file, and reload; verify the dashboard and links remain consistent.
- Archive and restore a client without deleting records.
- Handle missing or malformed frontmatter, Unicode filenames, missing folders, duplicate IDs and user-created files gracefully. Avoid modifying files outside managed roots.
- Disable the plugin and confirm all notes, headings, properties and links remain accessible as normal Markdown.
- Run offline and inspect that plugin behavior does not require any external endpoint; review code and dependencies for unwanted network usage.
- Unit tests for identity, date/naming collisions, schema validation, folder/path safety and metadata preservation. Verify build and core UI workflows manually in Obsidian.

## 11. Implementation sequence and Codex handoff

1. Read this specification, identify ambiguities and agree on MVP scope with the owner. Confirm test vault location and the preferred layout before writing clinical workflow code.
2. Scaffold the sample plugin, dev build/deploy workflow, Git ignore rules and README. Create fictional fixtures and a dedicated dev vault only with the owner's approval.
3. Implement the Markdown schema, validation, storage abstraction and tests.
4. Implement dashboard, client profile navigation and new-session flow.
5. Implement target tracking and session observations.
6. Polish keyboard navigation, layout, empty/error states and template settings; test in the actual Obsidian desktop app.
7. Security review and backup/restore rehearsal. Ask the owner before installation in the real vault or migration of anything from OneNote.

Maintain this file as a living project specification: record confirmed decisions, schema changes, known limitations and next steps. Before moving to the next phase, report what was verified and what remains untested. Never read or manipulate actual therapy records as part of coding or debugging.

## 12. Official references

- [Obsidian sample plugin](https://github.com/obsidianmd/obsidian-sample-plugin)
- [Build a plugin](https://docs.obsidian.md/plugins/build)
- [Development workflow](https://docs.obsidian.md/plugins/workflow)
- [Vault API](https://docs.obsidian.md/plugins/vault)
- [OneNote Importer](https://obsidian.md/help/import/onenote)
- [Obsidian data storage](https://obsidian.md/help/data-storage)
- [Plugin security](https://obsidian.md/help/Extending%2BObsidian/Plugin%2Bsecurity)

## 13. Implementation log · 2026-12-22

- Owner supplied a visual reference. Use a warm ivory paper surface, restrained tan controls, dark ink, serif headings and a rust accent. Scope styling to plugin views. Keep native Markdown editing.
- Scaffold adapted from official sample ee71d2a. TypeScript and production bundle passed on Node 26. Git initialization was denied by workspace permissions. No publication or clinical vault access.
- Deployment guard tested in a disposable directory with placeholder artifacts. Missing directory, missing marker, absent confirmation and redirected destination were refused. Only the three expected artifacts were copied in the positive case. npm audit reported zero known vulnerabilities. Obsidian loading remains unverified.
- The owner resolved the development vault, page layout and observation questions below.

### Confirmed by owner

- Use the Git-ignored `.dev/Therapy-Dev` vault inside this project. Only fictional clients and fixtures are authorized.
- A separate client directory leads to the open book. List sessions on the left and preview the selected note on the right. Keep native editing and let the clinician open a previous session alongside a new one. 
- Owner chose multiple observations per target per session. Each has its own optional SUD and VoC pair. Preserve entry order, including entries with no scores.

### Schema v1 implementation choices

- UUIDs identify records. Paths use sequential client and target codes, with UUIDs independent of filenames. The client code defaults to the profile's folder name. Optional `label` overrides the displayed title. Keep the profile in a unique client folder below the managed root.
- Sessions use a date and optional numeric collision suffix starting at -2. Store an optional ordered YAML `observations` list of mappings containing `target_id`, a `target` wikilink and optional `sud`, `voc`, `nc`, `pc`, `body`, `notes`. A link alone is valid. Nested properties are intended for the plugin or Markdown source mode. Resolve history using IDs, even when link text is stale.
- Templates supply Markdown body text only. Leave paths empty for built-in templates. A blank configured root disables indexing and writes until the owner opts in.
- Storage phase: production build and five checks passed. Created 30 synthetic notes (four profiles, eight targets, eighteen sessions) in the approved vault. Live Vault API round trips remain to be tested.
- Directory and session phase: implemented active/archive search and sorting, profile view, date choice and adjacent editors. Date override uses the closest prior or same-day session. The preview displays text and headings without loading embeds. Build and model checks passed. Runtime navigation and split panes still need desktop verification.
- Target phase: added repeated optional entries, inline target creation, status editing and reciprocal history links. Production type-check and bundling passed. Native frontmatter persistence, interaction and layout need runtime checks.

### Development verification and remaining work

- The approved development vault has the three built artifacts, plugin activation list and a client folder setting. Compared each artifact with the final build byte for byte. The directory, scoped warm-paper layout, compact stacked view, keyboard controls, optional templates, settings and native editor workflow are implemented.
- Seven automated tests passed on Node 26. The bundled plugin was exercised with a simulated Obsidian API, YAML files in memory and a DOM. This covered search, archival and restoration, split opening, same-day collisions, repeated entries, cross-client isolation, target history, custom properties, direct edits, renames, templates and stale identity checks. A same-day ordering defect was corrected. Numeric suffixes sort newest first.
- Source and bundle review found no network calls, remote assets, logging or raw HTML insertion in plugin code. The bundle imports only Obsidian. No production npm dependencies. npm audit reported zero known vulnerabilities. A disposable copy/restore rehearsal recovered all 30 fictional Markdown files byte for byte. This does not test workstation encryption or a real backup system.
- Desktop acceptance remains open. Direct isolated Obsidian launch exited with status 134. macOS Launch Services returned -10827. No ordinary vault was opened. Check actual appearance, live metadata changes, nested YAML preservation in source mode, new-session focus, reload, disabling the plugin and offline behavior using only Therapy-Dev. See README.md for the walkthrough.
- Git initialization was blocked by write restrictions on .git. The .gitignore rules exclude .dev/, build artifacts, exports and dependencies. No commit or remote was created.
- Current limits: the preview shows plain text and headings. Existing observations are corrected in Markdown source mode. Codes are based on currently present folders. Keep archived folders. Review status terms, confidentiality safeguards, trusted plugins, encrypted backups and restore procedures before considering any clinical installation. No OneNote migration or use of real records is authorized.

- Age-at-event update: eight automated tests passed, including target creation, editing, clearing, stale edit protection and resolution-first age ordering in the simulated vault. Live desktop checks remain pending.

- Birth date update: ten automated tests passed, including birthday boundaries, date validation, age display, legacy profile editing, metadata preservation and stale edit checks. Desktop confirmation remains pending.

- 2026-12-23: inline body editing implemented. Eleven automated tests passed, including navigation, autosave, concurrent changes and YAML preservation in a simulated vault. Native desktop interaction remains unverified.

## 14. Tags and parked bookmark graphic · 2026-12-25

- Owner requested tags on sessions and in the text, mainly to collect every use of a technique for a lecture. Use native Obsidian tags: the optional `tags` property on a session and `#tag` inline in any client note body. No schema version change or migration. No separate index is stored.
- The Tags page lists all tags with counts, then every tagged session and passage across active and archived clients. A passage is a block of text between blank lines. Matching ignores case and a parent tag includes nested tags. Tags in code and links are ignored.
- Tagging a passage from the preview appends the tag to that paragraph through the same guarded save as inline editing. It is not offered on headings, tables or fenced code.

### Parked: bookmark graphic on the book

Removed at the owner's request on 2026-12-25 and kept here for possible reuse. It was a decorative rust-red ribbon hanging from the top edge of the right page, 8% in from the right side, 17 by 52 px, with a notched lower end. It appeared whenever a note was open and had no function.

To restore it, add this as the first line inside `if (note) {` in `Book.draw()` in `src/views/book.ts`, before the right page's `tn-kicker`:

```ts
right.createDiv("tn-ribbon");
```

Then add this to `styles.css` after `.tn-right`:

```css
.tn-ribbon {
  background: #be5031;
  position: absolute;
  top: 0;
  right: 8%;
  width: 17px;
  height: 52px;
  clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%);
}
```

The `.tn-page .tn-kicker` width limit of 87% keeps the heading clear of it and is still in place.

Verification: 15 automated tests passed in the simulated vault, and the pages were rendered in Chrome with fictional notes. Tagging inside the Obsidian desktop app remains unverified.

- Layout update, 2026-12-25: at the owner's request, reduced outer margins and page padding, raised the book width limit to 1560 px, made pages taller and split the spread 5:7 so the note page is wider than the list. Visual style unchanged.

- Russian interface, 2026-12-25: owner requested a Russian translation. Russian is the default and English remains available through the `language` setting. Text lives in `src/i18n.ts`. Property names, stored status values, folder names and existing note text are unchanged. Owner-confirmed abbreviations: SUD is ШСБ and VoC is ДПК; the stored property names stay `sud` and `voc`. Other clinical wording (ДПДГ, мишень, негативное и позитивное убеждение) awaits owner review.

## 15. Observation protocol · owner specification, 2026-12-25

- Initial observation, in this order: image (text area), negative cognition, positive cognition, VoC (slider), emotions, SUD (slider), body sensations. In-between observations: SUD, VoC, notes. Final observation: final SUD, VoC and notes for that session.
- Schema v1 gains optional observation fields `stage` (`initial`, `interim`, `final`), `image` and `emotions`. Earlier entries have no stage, remain valid and are shown as plain observations. No migration.
- At most one initial and one final observation per target in a session. In-between entries are unlimited. Display order is initial, in between, final; stored order is the order of entry.
- Implementation choices: all fields optional, sliders record nothing until touched, whole-number steps, unsaved forms kept in memory until saved or cancelled.
- Entries can be edited and deleted. Both refuse if the entry changed elsewhere, and editing preserves custom properties.

## 16. New sessions open in the book (2026-12-25)

- At the owner's request, a new session opens on the right page of the book, ready to write, instead of the native Obsidian editor. This replaces the split native panes described earlier.
- The previous session is shown read-only on the left page while the new one is written. The existing setting turns this off.
- An existing session chosen in the date dialog also opens in the book. Only Open note uses the native editor.
- Add observation stays available while a session is being edited. The text is saved first, and the cursor returns to it when the form closes.
