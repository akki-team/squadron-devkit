---
name: design
description: Squadron design guidelines, for the app and for extension panels and settings. Load before any mockup, artifact, html block, extension panel page or style change in a Squadron repo.
---

# Squadron design

Design has two contracts. First find out which one applies:

- `src/app.css` and `DESIGN.md` at the root: **the Squadron app**.
- `extension.json` at the root: **an extension**.

## In the app

1. Read `DESIGN.md` in full, at least "Rules", "Mockups and artifacts" and the section of the component being touched, then the `:root` of `src/app.css`. `app.css` is authoritative for values, `DESIGN.md` says what they are for.
2. Start from the CSS of the closest existing component (file cited in "Components"). Reuse `StatusIcon`, `ModeIcon`, `Icon`, `Avatar`, `SidePanel`, `Dialog`, `Confirm`, `Select` and the `.btn*`, `.field`, `.option-*`, `.effect-*` classes without redefining them.
3. A token, hard-coded color, size or visible component added or changed: `DESIGN.md` is updated in the same commit. `scripts/design.test.ts` fails otherwise.

Mistakes already made, not to repeat:

- 8px radius on a card: it is 6px. 8px = dialogs and conversation cards with a tone bar, 4px = buttons and fields.
- `--background` taken for a background: it is the blue of background tasks. Ink on copper is `--accent-ink`.
- Copper on an ordinary action: copper signals what is waiting for the user. The main button is light (`.btn-primary`, `--text` on `--ink`, 700).
- Status ring redrawn by hand instead of `StatusIcon`.
- Outline as a `border`: it is `box-shadow: inset 0 0 0 1px …`, except zone separators.
- Action drawn as a link: bare text (no background, outline or icon) or a row of links at the foot of a block reads as a link. An action is a real button (`.btn-primary`, `.btn-secondary`, `.btn-ghost`, `.btn-icon`, or a filled or outlined 4px-radius button, with an icon when there is room) and sits on the object it acts on. Links are only for navigation to a URL or a file.

## In an extension

- **Squadron zones** (items of `contributes.items`, declared settings): no freedom. The extension gives an `en` + `fr` label, an icon from the guide's `icon` list and an action; Squadron draws. No CSS, no color.
- **Its pages** (panels, settings page): free HTML/CSS/JS in an isolated iframe, but only these variables are guaranteed by the API: `--bg-main`, `--surface-1`, `--surface-2`, `--surface-3`, `--border`, `--border-focus`, `--text`, `--text-strong`, `--text-muted`, `--text-dim`, `--ink`, `--accent`, `--accent-link`, `--ok-text`, `--err-text`, `--sans`, `--mono`. The app's other tokens (`--wait-*`, `--option*`, `--surface-4`, `--menu`…) and its classes do not exist there.
- Start from `<link rel="stylesheet" href="/_squadron/kit.css" />` (background, text, links, headings, `button`, `button.primary`, fields, `.muted`) and style only what is missing, with the guaranteed variables.
- Still follow the spirit of the "Rules" of Squadron's `DESIGN.md`: copper (`--accent`) reserved for what is waiting for the user, light main button, 6/8/4px radii, outlines as `inset box-shadow`. Read Squadron's `DESIGN.md` at https://raw.githubusercontent.com/akki-team/squadron/main/DESIGN.md (WebFetch).
- No network, `localStorage` or popup (`alert`, `confirm`) in the page: state lives in the WASM.
- `contributes.theme` recolors Squadron's own variables: reserved for a theme extension, never for an extension's color.

## Mockups

- **```html block in the conversation**: gets the app's tokens and fonts, not its classes; no network or script. Copy the class rules from `app.css`. Keep it static; as soon as it needs a control, make an artifact.
- **Artifact** (`$SQUADRON_ARTIFACTS`): `<link rel="stylesheet" href="/__squadron/theme.css">` gives all of `app.css`. Do not copy the tokens. For an extension panel, use only the guaranteed variables above.
- Pitfall: app CSS copied into the page (a copy of `app.css` rules, a dump of the dev app's stylesheets) brings back `#app { height: 100% }`, `100vh` wrappers or `!important` overrides with `overflow: hidden`, and the page no longer scrolls. Copy nothing of the app's CSS: theme.css has it all.
- At real size (conversation at 740px, widths from "Layout" in `DESIGN.md`). The panel opens at 680px: the mockup must hold there too.
- Variants stacked one under the other on the same page, the current state first, each titled, same data, each at real width, each in an element with `data-variant="A — Current"` (the check crops one screenshot per variant).
- Interactive: every control of every variant works (segments, switches, menus, fields, buttons that move or reveal things), the current state included, with a small inline script. Never `pointer-events: none` on part of the mockup.
- Animated or time-based part (draw-on, loop, progress, toast entrance, a state that plays out): its own Replay button right next to it, on its label row or on the mockup, replaying only that part. A page-wide control (replay all, theme or build switch) sits in a sticky bar at the top.
- Mockup text in English.
- Show, wait for the choice, redo. Integrate or commit nothing before an explicit order.

### Content

- Draw only what exists in the app: its components, its classes, its tokens, icons copied from `src/lib/Icon.svelte`. Never an invented illustration, a mini drawing of another zone, a placeholder rectangle. Something the app lacks is built from existing pieces.
- Never a fixed `width` or `height` on a box that holds text: it sizes to its content (`min-width: 0`, padding). Truncate (`text-overflow: ellipsis`) only where the real component does.
- A box with a fill or an outline gives its text horizontal padding, never text against its edge.
- The rows of a list share one structure: same columns, same kind of element in each column. Never one row with text, the next with an icon, the next with an empty block.
- Content plausible for each object: labels, options and values fit that row's object. Never copy one object's options onto another (a "Default project" option on an extension that has no project).
- An action is a button on the object it acts on, never a link.
- Scripts in `<script type="module">`, handlers attached with `addEventListener` (an `onclick="…"` attribute does not see module names). In a classic `<script>`, a top-level `const top`, `location`, `document` or `window` collides with a `window` global: the whole script never runs and the page stays blank.
- Script: build the DOM once, then update it in place (`classList`, `textContent`, `hidden`, `value`). Never rebuild with `innerHTML` on a click: the page blinks, scroll, focus and transitions reset.
- The panel is a sandboxed iframe: `localStorage`, `sessionStorage`, cookies and the clipboard throw, network and popups are blocked. State lives in script variables.
- Draft outside `$SQUADRON_ARTIFACTS` (`/tmp/mockups/<name>/`): the panel reloads on every file saved there. Copy the folder in once it passes the check.

### Check before showing (mandatory)

Every artifact, first version and every revision, before saying anything to the user:

1. Run the check, shipped next to this skill (the "Base directory" printed when the skill loads):
   ```bash
   timeout 300 node <base directory>/check-artifact.mjs /tmp/mockups/<name>
   ```
   It serves the artifact as the panel does (theme.css built from `src/app.css` of the git toplevel, or of `--repo <squadron checkout>` / `$SQUADRON_REPO` outside the app repo), in a sandboxed headless Chrome at 680px and 1280px (`--widths` to change). It clicks every control and reports JS errors, dead or covered controls, DOM rebuilt by a click, clipped or overflowing text, text touching its box, a page that does not scroll, theme.css not applied, links used as actions, empty filled blocks, rows not alike.
2. Fix every `✗` and run it again until it exits 0. Fix every `!` too, unless it is intended and you can say why.
3. Open every screenshot it lists with Read (one per variant and width, at 2x, cut in 700px parts). Never judge from a downscaled full page. On each one check what the script cannot: nothing invented, rows alike, content plausible for each object, nothing cut off at 680px, every animated part with its own Replay next to it (the check scrolls to it and clicks it there: a Replay that does nothing fails).
4. Copy it in one go, `cp -r /tmp/mockups/<name> "$SQUADRON_ARTIFACTS/"` (a revision overwrites the same folder), then show it. Never show an artifact that has not passed, never hand the user a defect you can fix.
