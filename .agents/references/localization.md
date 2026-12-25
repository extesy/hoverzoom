# Localization, Store Copy & Crowdin Workflow

## Keeping copy truthful to actual behavior

Whenever options, popup controls, shortcuts, FAQ steps, or permissions change, update `_locales/en/messages.json` (both `message` and `description`), `promo/description.txt`, and `README.md` in the same change. Delete unused keys when removing UI/options (verify zero references across `html/`, `js/`, and `manifest.json`), and verify UI paths match the real DOM (e.g., whitelist mode lives in Options → Sites, not the toolbar popup).

## Key naming, placeholders, and store limits

Match exact casing for dynamically constructed keys (e.g., `opt<ActionKey>Title`/`Description` in `js/options.js` and `js/popup.js`, such as `optRotateImageKeyTitle`). Preserve Chrome i18n placeholders (`$1`, `$2`, …), keep `extDescription` strictly ≤ 132 characters in every locale (Chrome Web Store hard limit), never list third-party website/brand names in `promo/description.txt` (triggers Chrome Web Store *Yellow Argon* / Keyword Spam rejections), leave brand names (`Hover Zoom+` / `HoverZoom`) untranslated, and avoid LLM prose markers (em-dashes `—`, en-dashes `–`) in UI and store copy.

## Translator context (`description`) & semantic direction

Every key's English `description` in `_locales/en/messages.json` is shown to Crowdin translators and exported into all 51 locale files. State exact UI context, matching-label / antonym constraints, and polarity—especially for negated options (`disable*`) and CSS opacity controls (`optPicturesOpacity`, `optCaptionOpacity`, `optDetailsOpacity`, `optAmbilightBackgroundOpacity`, where `100%` = opaque and `0%` = invisible: must translate as *opacity*, never *transparency*). Avoid over-strict grammar rules (such as forcing lowercase on German nouns) that conflict with target languages.

## Vertical & horizontal consistency

Keep terminology consistent *vertically* within each locale (identical `opt*UnitName` units, FAQ UI paths matching translated `optPage*`/`optWhitelistMode`/option labels, one opacity term across all four opacity keys) and *horizontally* across all 51 target locales (do not add or remove languages unless asked).

## Crowdin sync (`crowdin.yml`, project `143326`, branch `master`)

- Always pass `-b master` (`preserve_hierarchy: true` in `crowdin.yml` prevents duplicate root files). On Windows, run `crowdin` CLI and Crowdin REST API scripts with `BypassSandbox: true` (reads `~/.crowdin.yml`).
- **Avoid `crowdin upload translations` for `promo/description.txt`**: Crowdin splits `promo/description.txt` into 12 sentence segments (`fileId=4`), and CLI `.txt` uploads fail on CJK/Thai/RTL sentence boundaries, producing duplicated or mixed-English output. Upload promo translations per segment via Crowdin REST API v2, querying `GET /projects/143326/strings?fileId=4` dynamically (source edits can change string IDs; never hardcode them).
- **Approvals & cleanup**: Query per-language translations via `GET /projects/143326/languages/{code}/translations?fileId={fid}` (the project-wide `/translations` endpoint omits `stringId`). Approve every validated translation and delete superseded/unapproved suggestions so zero unapproved leftovers remain, then verify `crowdin status -b master` reports `100, 100` across all 51 locales (allow a few seconds for Crowdin's progress cache to refresh).
- **Resolving `l10n_master` PR conflicts**: Crowdin exports updated English `description` fields into all 51 `_locales/*/messages.json` files. Before resolving conflicts with `master`, semantically diff `message` values, keys, and `promo/_locales/*/description.txt` across all 51 locales so stale translations never overwrite newer ones, while keeping Crowdin's propagated `description` metadata in sync.
