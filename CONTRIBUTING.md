# Contributing to Hover Zoom+

Hover Zoom+ has over 300,000 active users across Chrome, Firefox, and Edge. There is no automated test suite, and every pull request is reviewed and verified manually. Because regressions directly affect hundreds of thousands of users, pull requests must be **small, focused, manually tested by you, and practical to review by hand**.

> **PRs that ignore these guidelines — especially large, unfocused, untested, or unreviewed AI-generated PRs — will be closed without a line-by-line review.**

## Pull Request Rules

- **Keep PRs small and focused (one logical change per PR):**
  - One bug fix per PR.
  - One new site plugin per PR (do not bundle multiple unrelated site plugins into one PR).
  - One existing site plugin fix per PR (do not submit bulk sweeps touching dozens of plugins at once).
  - Do not mix unrelated refactoring, reformatting, or cleanup into bug fixes or plugin changes.
- **Discuss big changes first:**
  - Before working on new features, UI/Options/popup redesigns, or core (`js/hoverzoom.js`, `js/background.js`) refactors, open an issue or comment on an existing one to confirm the approach is wanted. Unsolicited large rewrites will be closed.
- **Do not flood the PR queue:**
  - Open one PR at a time and wait for review or feedback before submitting additional PRs, especially for core changes.
- **No speculative or automated scanner PRs:**
  - Do not submit drive-by static-analysis or security-scanner fixes (such as theoretical CWE patches) without a real, reproducible bug in the extension.
- **Respond to every PR review comment:**
  - Answer **all** review comments on your PR — whether from humans or automated review bots (e.g., CodeRabbit, Copilot), and irrespective of whether a comment is valid or a false positive. Fix valid issues and confirm, or briefly explain why a comment is a false positive or does not apply.

## AI / LLM-Assisted Contributions

Using AI tools (Claude, Codex, Gemini, Copilot, etc.) is not prohibited, **but submitting unreviewed "vibe-coded" output is**.

- **Maintainers will not spend more time reviewing a PR than you spent writing and testing it.**
- You are personally responsible for every line in your diff. Before opening a PR, you must read and understand every change, manually test it in a real browser, and be able to answer questions about why each change is necessary.
- Honestly disclose any AI assistance in the pull request template.

## Manual Testing & Verification

Every PR must be manually tested by loading the unpacked extension in a browser before submission:

- **Chrome / Edge:** Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**, click **Load unpacked**, and select the repository root.
- **Firefox:** Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and select `manifest.json`.

Additional verification requirements:

- Test **both** Chromium and Firefox if your change touches `manifest.json`, `ruleset.json`, `js/background.js`, or browser-specific APIs.
- Syntax-check every modified JavaScript file with `node --check <path>` and verify any edited JSON files (`manifest.json`, `ruleset.json`, `_locales/en/messages.json`) parse cleanly.
- Include concrete, public **test URLs** and **exact verification steps** in your PR description so the maintainer can reproduce the problem before your change and verify the fix afterward.

## Technical Guidelines

- **Plain classic-script JavaScript only:** No build step, no `npm`/`node_modules`, no ES modules (`import`/`export`), and no new third-party libraries. Content scripts share classic global scope.
- **Cross-browser MV3 compatibility (Chrome, Firefox, Edge):** Keep both `background.service_worker` and `background.scripts` in `manifest.json`. Do not rely unconditionally on Chrome-only APIs (guard with `isChromiumBased` from `js/tools.js`).
- **Match existing style:** Follow the conventions of the file you are editing; do not reformat untouched lines.
- **Do not hand-edit generated or vendored files:** Never edit `CHANGELOG.md` (auto-generated on release) or vendored libraries (`js/hls.js`, `js/jszip.js`, `js/jquery-4.1.0.js`, `js/gumby.js`, `js/spectrum.js`, `js/plugins.js`).
- **Localization:** Translations are managed via [Crowdin](https://crowdin.com/project/hoverzoom). Only edit `_locales/en/messages.json` when adding or changing English UI strings needed by your PR; do not edit other locale files in PRs.

## How to Submit

1. Fork the repository and create a branch from `master`.
2. Make a small, focused change.
3. Load the unpacked extension in your browser, test it thoroughly, and run `node --check` on every modified `.js` file.
4. Open a pull request against `master` and fill out every section of the pull request template completely.
5. Monitor your PR and respond to **all** review comments (from both humans and review bots), confirming fixes or briefly explaining false positives.

To report a bug or request support for a new website without submitting code, please use the [GitHub issue templates](https://github.com/extesy/hoverzoom/issues/new/choose).
