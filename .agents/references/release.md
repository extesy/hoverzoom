# Release Pipeline, Store APIs & Recovery

Reference for Hover Zoom+ release automation (`release.py`, `.github/workflows/ship-release.yml`, `.github/scripts/publish_stores.py`, `.github/workflows/release-assets.yml`, `.github/scripts/package_release.py`, `.github/scripts/update_changelog.py`).

## Two distinct build flavors (never mix them)

- **Web-store ZIP bundles** (`release.py` / `publish_stores.py`): built with `release.build_variant()` defaults. NO custom `update_url` (neither top-level nor `gecko.update_url`), listed Firefox Gecko ID `{92e6fe1c-6e1d-44e1-8bc6-d309e59406af}` from `manifest.json`, and `strip_firefox_headers=True` (17 rules instead of 25, removing `Access-Control-Allow-Origin` and `Cross-Origin-Resource-Policy`). Enforced strictly by `verify_store_zip()`.
- **GitHub self-hosted assets** (`package_release.py` / `release-assets.yml` / `ship-release.yml` `github-assets` job): signed `hoverzoom_chrome.crx`, `hoverzoom_edge.crx`, `hoverzoom_firefox.xpi`, plus `chrome-updates.xml`, `edge-updates.xml`, and `firefox-updates.json`. Includes `update_url` pointing to `releases/latest/download/...`, uses the separate unlisted Firefox Gecko ID (`vars.AMO_GECKO_ID = hoverzoom-github@extesy.github.io`, `channel=unlisted`), and sets `strip_firefox_headers=False`.
- `release.py` copies from an explicit allowlist (`PACKAGE_DIRECTORIES`, `PACKAGE_FILES`), so CI checkout/output dirs (`_packager`, `_publisher`, `dist`, `store-zips`) are never bundled.

## Workflows (`ship-release.yml` vs `release-assets.yml`)

- **`ship-release.yml`** (`workflow_dispatch`, `concurrency: group: ship-release`, `cancel-in-progress: false`):
  - `prepare` (`ubuntu-slim`): bumps `manifest.json` (preserving CRLF via `newline=""`), runs `.github/scripts/update_changelog.py` to prepend the new `## [$VERSION]` section to `CHANGELOG.md` and write `$RUNNER_TEMP/release-notes.md`, commits, creates annotated tag, pushes `master` and tag atomically (`git push --atomic origin master "refs/tags/$VERSION"`), and creates the GitHub Release via `gh release create --notes-file "$RUNNER_TEMP/release-notes.md"` (falls back to `--generate-notes` if empty; checks `gh release view` first and retries create up to 3 times with 5s delay).
  - Fans out to `github-assets` (`timeout-minutes: 20`, default `AMO_APPROVAL_TIMEOUT=900` with 30s backoff after 2m), `publish-chrome`, `publish-firefox`, and isolated `publish-edge` on `ubuntu-slim` (preinstalls `jq`, `openssl`, `gh`, `python3`).
- **No double-trigger**: because `prepare` creates the GitHub Release using `GITHUB_TOKEN`, `release-assets.yml`'s `on: release: types: [published]` does not fire a duplicate build. `release-assets.yml` remains active for manual GitHub UI releases and tag backfills.
- **Modes (`store_publish_mode`)**:
  - `check`: read-only auth/status check. With blank `existing_tag`, skips `prepare` and checks against `master` (no commit, tag, release, or artifact upload).
  - `draft`: uploads/validates store bundles without submitting for review. Requires `existing_tag` (fails fast if blank so draft tests cannot accidentally bump `master` or publish a GitHub Release; to cut a release first without submitting to stores, run with `stores=none`, then re-run with `existing_tag=<tag>` and `store_publish_mode=draft`).
  - `publish`: full release plus store submissions.
- **Permissions**: `prepare` must declare `contents: write`, `issues: read`, and `pull-requests: read`. On GitHub Actions, specifying only `contents: write` drops omitted scopes (`issues`, `pull-requests`) to `none` on `github.token`.
- **Re-running failed jobs**: all `actions/upload-artifact@v7` steps require `overwrite: true` (and skip when `store_publish_mode == 'check'`). Because upload steps use `if: always()`, attempt 1 uploads the ZIP even on failure; without `overwrite: true`, attempt 2 hits HTTP `409 Conflict` (`Artifact already exists`) after succeeding at publishing.
- **Sparse script checkout**: downstream jobs check out the release tag into `.` and sparse-check out `release.py` plus `.github/scripts/*` from `${{ github.sha }}` into `_packager/` or `_publisher/`, ensuring `existing_tag` re-runs always execute current scripts against the older tag's extension source.
- **Version rules**: 3- or 4-part dot versions with each segment in `0..65535`. Chrome and Edge treat trailing `.0` as equal (`1.1.21.0 == 1.1.21`), so `ship-release.yml` pads version tuples to 4 components before comparing.

## Changelog generation (`.github/scripts/update_changelog.py`)

- Stdlib-only Python script (runs via `python3` in CI or `uv run` locally) that fetches closed issues and merged PRs since the previous tag and prepends the new `## [$VERSION]` section to `CHANGELOG.md` without rewriting older history.
- Excludes issues with `state_reason` in `not_planned`/`duplicate` and issues/PRs carrying any excluded label (`duplicate`, `question`, `invalid`, `wontfix`, `cannot reproduce`, `stale`).
- Appends unlinked direct commits on `master` that touch user-facing paths (`plugins/`, `js/`, `html/`, `css/`, `_locales/`, `images/`, `manifest.json`, `ruleset.json`) under `**Other changes:**`. Skips `Release X.Y.Z` commits, commits containing `[skip changelog]`/`[changelog skip]`, and commits referencing an issue/PR already listed in the section.
- Writes the section body to `--notes-out` so GitHub Releases, `CHANGELOG.md`, and AMO release notes stay in sync.
- Uses `GH_TOKEN` / `GITHUB_TOKEN` (falling back to `gh auth token` locally).

## GitHub Secrets & Variables

- **Chrome Web Store**: Secret `CWS_SERVICE_ACCOUNT_JSON`; Variables `CWS_PUBLISHER_ID` (Developer Console publisher UUID), `CWS_EXTENSION_ID` (`pccckmaobkjjboncdfnnofkonhgpceea`). The service account must be added under Chrome Web Store Developer Dashboard -> Account, with Chrome Web Store API enabled in Google Cloud Console.
- **Firefox AMO**: Secrets `AMO_JWT_ISSUER`, `AMO_JWT_SECRET` (shared by listed store publishing and unlisted GitHub XPI signing); Variable `AMO_GECKO_ID` (`hoverzoom-github@extesy.github.io`, GitHub self-hosted XPI only).
- **Microsoft Edge**: Secrets `EDGE_CLIENT_ID`, `EDGE_API_KEY`; Variable `EDGE_PRODUCT_ID` (Partner Center Product GUID, NOT the public store/CRX ID).
- **GitHub CRX signing**: Secrets `CRX_PRIVATE_KEY`, `EDGE_CRX_PRIVATE_KEY`.

## Store API quirks & gotchas

### Chrome Web Store API v2 (`chromewebstore.googleapis.com`)
- **Two base URLs**: package uploads go to `https://chromewebstore.googleapis.com/upload/v2/...:upload`, while RPC calls (`:fetchStatus`, `:publish`) go to `https://chromewebstore.googleapis.com/v2/...`. Do not collapse them into one base URL.
- Uses RS256 service-account JWT exchange via `openssl` (avoids expiring user OAuth refresh tokens). Verify `CWS_SERVICE_ACCOUNT_JSON` parses to a `dict`, `.strip()` `client_email` and `private_key` before truthiness checks, normalize `private_key` via `package_release._normalize_pem(private_key.replace("\\n", "\n"))`, and validate `token_uri` is a non-null `https://` URL before POSTing the assertion.
- `:fetchStatus` reports version under `distributionChannels[0].crxVersion` (fallback `version`).
- Skip upload only if `published` matches or `submitted` matches in an active state (`PENDING_REVIEW`, `PUBLISHED`, `PUBLISHED_TO_TESTERS`, `STAGED`); allow replacement upload if the prior submission is `REJECTED` or `CANCELLED`.
- If `:upload` returns `uploadState == "IN_PROGRESS"`, poll `:fetchStatus` until `lastAsyncUploadState` reaches `SUCCEEDED` (fail fast on `FAILED`, `NOT_FOUND`, or `UPLOAD_STATE_UNSPECIFIED`).
- Verify `:publish` returns an active `state` (`PENDING_REVIEW`, `PUBLISHED`, `PUBLISHED_TO_TESTERS`, `STAGED`).

### Firefox AMO API v5 (`addons.mozilla.org/api/v5`)
- Mints a short-lived HS256 JWT per request and strips `Authorization` on cross-host redirects.
- `GET /addons/addon/{id}/versions/` returns **only `public` versions** by default. Always pass `filter=all_without_unlisted` for listed store checks so `unreviewed`, `disabled`, and `rejected` versions are visible and developer/author auth is enforced in `check` mode. (`package_release.py` uses `filter=all_with_unlisted` for unlisted XPI signing.)
- Flow: `POST /addons/upload/` (`multipart/form-data`, `channel=listed`) -> poll `GET /addons/upload/{uuid}/` -> `POST /addons/addon/{id}/versions/` (`application/json` with `upload` UUID and plain-text `release_notes`, since AMO does not render Markdown).

### Microsoft Edge Add-ons Publish API v1.1 (`api.addons.microsoftedge.microsoft.com`)
- **Path quirk**: the REST URL prefix is still **`/v1/products/{productID}/...`**, NOT `/v1.1/...`. `v1.1` refers only to the auth scheme (`Authorization: ApiKey <key>` + `X-ClientID: <clientId>`), which replaced the retired v1 OAuth Bearer token flow.
- **72-day key expiration**: `EDGE_API_KEY` expires every 72 days. Recovery: generate a new key in Partner Center (`https://partner.microsoft.com/en-us/dashboard/microsoftedge/publishapi`), run `gh secret set EDGE_API_KEY`, then click **Re-run failed jobs** (or dispatch `ship-release.yml` with `existing_tag=<tag>` and `stores=edge`).
- **Read-only auth check**: Edge has no status endpoint, so `check` mode probes `GET /v1/products/{productID}/submissions/operations/00000000-0000-0000-0000-000000000000`. HTTP `401`/`403` means expired/bad credentials; HTTP `200`/`400`/`404` confirms auth was accepted.
- `POST .../submissions/draft/package` (`application/zip`) and `POST .../submissions` (`application/json` `{"notes": "..."}`) typically return HTTP `202` with `Location` or `Operation-Location`. Poll until `status` (compared case-insensitively) reaches `succeeded` (or fails fast on `failed`, `canceled`, or `cancelled`).
- `Location` / `Operation-Location` may be a bare operation UUID, a leading-slash path (`/v1/...`), a relative path without a leading slash (`v1/...`), or a full HTTPS URL; `_normalize_edge_op_url()` must handle all four while pinning strictly to `https://api.addons.microsoftedge.microsoft.com` and stripping `Authorization`/`X-ClientID` on cross-host redirects.

## Resilience & safe verification

- Wrap `URLError`, `TimeoutError`, `http.client.HTTPException`, and `OSError` as `ReleaseError` in both `_http_request()` and `package_release._amo_request()` so polling retries survive dropped connections (`RemoteDisconnected`, `ConnectionResetError`) and errors are logged to `$GITHUB_STEP_SUMMARY`.
- Retry transient HTTP `429` and `5xx` responses during async polling (up to `MAX_TRANSIENT_POLL_RETRIES` consecutive errors), and keep `_decode_json()` returning a `dict` (wrapping non-object JSON as `{"raw": ...}`) so `.get()` never crashes on unexpected proxy/CDN error payloads.
- Keep early setup checks (`shutil.which("jq")`, `release.load_json(manifest.json)`) **inside** `try:` in `publish_stores.main()`, alongside the fallback `except Exception`, so early failures still write to `$GITHUB_STEP_SUMMARY`.
- Safe rollout order: run `ship-release.yml` with `store_publish_mode=check` first; to verify uploads without submitting for review, pass `existing_tag=<tag>` and `store_publish_mode=draft`.

## Verification checklist when editing release code

- Verify exact external API URL paths, query filters, and response schemas against primary vendor docs (never infer URL path segments from auth version names).
- Trace the failure -> **Re-run failed jobs** path end-to-end: store idempotency for pending/unreviewed versions, artifact `overwrite: true`, atomic git push, and idempotent `gh release create`.
- Audit every `permissions:` block (omitted scopes default to `none`; keep `github-assets` least-privilege vs `prepare`) and every `if:` across `publish`/`draft`/`check` x `existing_tag` combinations.
- Run `py_compile`, YAML + em/en dash validation, helper unit tests, and `--build-only` across all 3 stores (confirming no `update_url` and `rules=24/17/24`).

## Issue templates
- **Issue templates & Options sync**: Keep `js/options.js` (`#lnkReportIssue` -> `?template=bug-report.yml&version=...&browser=...`), cross-template `?template=` links in `.github/ISSUE_TEMPLATE/*.yml`, and exact label names in `.github/workflows/needs-info.yml` + `.github/scripts/update_changelog.py` in sync. Keep `version` and `browser` as `input` fields (GitHub ignores URL prefill on `dropdown`).
