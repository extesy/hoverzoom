# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///

"""Build, verify, and publish Hover Zoom+ web-store ZIP bundles (Chrome, Firefox, Edge)."""

from __future__ import annotations

import argparse
import http.client
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS_DIR = Path(__file__).resolve().parent
for candidate in (str(ROOT), str(SCRIPTS_DIR)):
    if candidate not in sys.path:
        sys.path.insert(0, candidate)

import package_release  # noqa: E402
import release  # noqa: E402
from release import ReleaseError  # noqa: E402

CWS_SCOPE = "https://www.googleapis.com/auth/chromewebstore"
CWS_UPLOAD_BASE = "https://chromewebstore.googleapis.com/upload/v2"
CWS_API_BASE = "https://chromewebstore.googleapis.com/v2"
EDGE_HOST = "api.addons.microsoftedge.microsoft.com"
EDGE_API_BASE = f"https://{EDGE_HOST}/v1"
AMO_API_BASE = package_release.AMO_API_BASE
AMO_VALIDATION_TIMEOUT = 180
HTTP_UPLOAD_TIMEOUT = 120
HTTP_TIMEOUT = 60
POLL_INTERVAL = 5
MAX_TRANSIENT_POLL_RETRIES = 3

_START_TIME = time.monotonic()


def _log(message: str) -> None:
    elapsed = int(time.monotonic() - _START_TIME)
    minutes, seconds = divmod(elapsed, 60)
    print(f"[{minutes:02d}:{seconds:02d}] {message}", flush=True)


def _write_summary(summary_file: Path | None, title: str, rows: list[tuple[str, str]]) -> None:
    if summary_file is None:
        return
    lines = [f"### {title}", "", "| Field | Value |", "| --- | --- |"]
    for key, val in rows:
        safe_val = str(val).replace("\n", " ").replace("|", "\\|")
        lines.append(f"| {key} | {safe_val} |")
    lines.append("")
    summary_file.parent.mkdir(parents=True, exist_ok=True)
    with summary_file.open("a", encoding="utf-8", newline="\n") as handle:
        handle.write("\n".join(lines) + "\n")


class _SameHostAuthRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Strip sensitive auth headers when following redirects to a different host."""

    def redirect_request(
        self,
        req: urllib.request.Request,
        fp: Any,
        code: int,
        msg: str,
        headers: Any,
        newurl: str,
    ) -> urllib.request.Request | None:
        new_req = super().redirect_request(req, fp, code, msg, headers, newurl)
        if new_req is None:
            return None
        orig_host = (urllib.parse.urlparse(req.full_url).hostname or "").lower()
        target_host = (urllib.parse.urlparse(newurl).hostname or "").lower()
        if orig_host != target_host:
            sensitive = {"authorization", "x-clientid"}
            for hdr_map in (new_req.headers, new_req.unredirected_hdrs):
                for key in [k for k in hdr_map if k.lower() in sensitive]:
                    hdr_map.pop(key, None)
        return new_req


def _http_request(
    method: str,
    url: str,
    *,
    data: bytes | None = None,
    headers: dict[str, str] | None = None,
    timeout: int = HTTP_TIMEOUT,
) -> tuple[int, dict[str, str], bytes]:
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    opener = urllib.request.build_opener(_SameHostAuthRedirectHandler())
    try:
        with opener.open(req, timeout=timeout) as resp:
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, resp_headers, resp.read()
    except urllib.error.HTTPError as error:
        resp_headers = {k.lower(): v for k, v in error.headers.items()} if error.headers else {}
        return error.code, resp_headers, error.read()
    except urllib.error.URLError as error:
        raise ReleaseError(f"HTTP {method} {url} failed: {error.reason}") from error
    except TimeoutError as error:
        raise ReleaseError(f"HTTP {method} {url} timed out after {timeout}s.") from error
    except (http.client.HTTPException, OSError) as error:
        raise ReleaseError(f"HTTP {method} {url} failed: {error}") from error


def _is_transient_status(code: int) -> bool:
    return code == 429 or 500 <= code < 600


def _decode_json(raw: bytes) -> dict[str, Any]:
    if not raw:
        return {}
    text = raw.decode("utf-8", errors="replace")
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        return {"raw": text[:2000]}
    return parsed if isinstance(parsed, dict) else {"raw": parsed}


def _extract_changelog_notes(source_root: Path, version: str) -> str:
    """Extract plain-text release notes for `version` from CHANGELOG.md (safe for AMO)."""
    changelog_path = source_root / "CHANGELOG.md"
    if not changelog_path.is_file():
        return ""
    text = changelog_path.read_text(encoding="utf-8", errors="replace")
    pattern = re.compile(rf"^## \[{re.escape(version)}\].*?$(.*?)(?=^## \[|\Z)", re.MULTILINE | re.DOTALL)
    match = pattern.search(text)
    if not match:
        return ""
    body = match.group(1)
    # Strip Full Changelog link line, convert Markdown links to plain labels, and unescape Markdown chars
    body = re.sub(r"^\[Full Changelog\]\([^)]+\)\s*$", "", body, flags=re.MULTILINE)
    body = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", body)
    body = body.replace("**", "")
    body = re.sub(r"\\([\[\]#()_*`])", r"\1", body)
    body = re.sub(r"\n{3,}", "\n\n", body).strip()
    return body[:2900].strip()


def verify_store_zip(store: str, zip_path: Path, source_manifest: dict[str, Any]) -> dict[str, Any]:
    """Strictly verify a built store ZIP is NOT a GitHub self-hosted bundle."""
    expected_version = source_manifest.get("version")
    expected_gecko_id = source_manifest.get("browser_specific_settings", {}).get("gecko", {}).get("id")

    with zipfile.ZipFile(zip_path, "r") as zf:
        names = set(zf.namelist())
        if "manifest.json" not in names or "ruleset.json" not in names:
            raise ReleaseError(f"{zip_path.name}: missing manifest.json or ruleset.json.")
        manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
        ruleset = json.loads(zf.read("ruleset.json").decode("utf-8"))

    version = manifest.get("version")
    if version != expected_version:
        raise ReleaseError(f"{zip_path.name}: manifest version {version!r} != source {expected_version!r}.")

    # Store packages must NEVER include custom update_url fields
    if "update_url" in manifest:
        raise ReleaseError(f"{zip_path.name}: top-level update_url found (must be omitted for web store bundles).")
    gecko_cfg = manifest.get("browser_specific_settings", {}).get("gecko", {})
    if "update_url" in gecko_cfg:
        raise ReleaseError(f"{zip_path.name}: gecko.update_url found (must be omitted for web store bundles).")

    background = manifest.get("background", {})
    if store in ("chrome", "edge"):
        if "service_worker" not in background or "scripts" in background:
            raise ReleaseError(f"{zip_path.name}: invalid {store} background config: {background}.")
    elif store == "firefox":
        if "scripts" not in background:
            raise ReleaseError(f"{zip_path.name}: Firefox manifest is missing background.scripts.")
        if gecko_cfg.get("id") != expected_gecko_id:
            raise ReleaseError(
                f"{zip_path.name}: Firefox gecko.id {gecko_cfg.get('id')!r} != listed source ID {expected_gecko_id!r}."
            )
        for rule in ruleset:
            action = rule.get("action") if isinstance(rule, dict) else None
            if not isinstance(action, dict):
                continue
            for field in ("requestHeaders", "responseHeaders"):
                for hdr in action.get(field, []):
                    if release.is_forbidden_firefox_header(hdr):
                        raise ReleaseError(
                            f"{zip_path.name}: ruleset.json still contains forbidden Firefox header {hdr!r}."
                        )

    size_bytes = zip_path.stat().st_size
    sha256 = package_release._sha256_file(zip_path)
    _log(
        f"Verified store bundle {zip_path.name}: v{version}, "
        f"{package_release._format_size(size_bytes)}, sha256:{sha256}, "
        f"no update_url, rules={len(ruleset)}."
    )
    return {
        "version": version,
        "size": package_release._format_size(size_bytes),
        "sha256": sha256,
        "gecko_id": gecko_cfg.get("id"),
        "rule_count": len(ruleset),
    }


def _mint_google_access_token(sa_json: str, workspace: Path) -> tuple[str, str]:
    """Sign an RS256 JWT from a GCP service account JSON and exchange it for a bearer token."""
    try:
        sa = json.loads(sa_json)
    except json.JSONDecodeError as error:
        raise ReleaseError(f"CWS_SERVICE_ACCOUNT_JSON is not valid JSON: {error}") from error
    if not isinstance(sa, dict):
        raise ReleaseError("CWS_SERVICE_ACCOUNT_JSON must be a JSON object.")

    client_email = (sa.get("client_email") or "").strip()
    private_key = (sa.get("private_key") or "").strip()
    token_uri = (sa.get("token_uri") or "https://oauth2.googleapis.com/token").strip()
    if not client_email or not private_key:
        raise ReleaseError("CWS_SERVICE_ACCOUNT_JSON must contain client_email and private_key.")
    parsed_token_uri = urllib.parse.urlparse(token_uri)
    if parsed_token_uri.scheme != "https" or not parsed_token_uri.hostname:
        raise ReleaseError(f"CWS_SERVICE_ACCOUNT_JSON token_uri must be a valid https URL, got {token_uri!r}.")

    _log(f"Requesting Google OAuth token for service account {client_email}...")
    now = int(time.time())
    header = {"alg": "RS256", "typ": "JWT"}
    claims = {
        "iss": client_email,
        "scope": CWS_SCOPE,
        "aud": token_uri,
        "iat": now,
        "exp": now + 3600,
    }
    signing_input = (
        f"{package_release._b64url(json.dumps(header, separators=(',', ':')).encode('utf-8'))}."
        f"{package_release._b64url(json.dumps(claims, separators=(',', ':')).encode('utf-8'))}"
    )

    key_path = workspace / "cws_sa.pem"
    payload_path = workspace / "cws_jwt_input.bin"
    sig_path = workspace / "cws_jwt_sig.bin"
    key_path.write_text(
        package_release._normalize_pem(private_key.replace("\\n", "\n")),
        encoding="utf-8",
        newline="\n",
    )
    try:
        os.chmod(key_path, 0o600)
    except OSError:
        pass
    payload_path.write_bytes(signing_input.encode("ascii"))

    try:
        proc = subprocess.run(
            ["openssl", "dgst", "-sha256", "-sign", str(key_path), "-out", str(sig_path), str(payload_path)],
            capture_output=True,
            check=True,
        )
        _ = proc
    except FileNotFoundError as error:
        raise ReleaseError("openssl is required to sign the Google service account JWT.") from error
    except subprocess.CalledProcessError as error:
        stderr = error.stderr.decode("utf-8", errors="replace").strip()
        raise ReleaseError(f"openssl failed signing CWS JWT: {stderr}") from error
    finally:
        key_path.unlink(missing_ok=True)

    jwt_assertion = f"{signing_input}.{package_release._b64url(sig_path.read_bytes())}"
    form_body = urllib.parse.urlencode(
        {
            "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
            "assertion": jwt_assertion,
        }
    ).encode("utf-8")
    status, _, raw = _http_request(
        "POST",
        token_uri,
        data=form_body,
        headers={"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
    )
    data = _decode_json(raw)
    if status != 200 or not data.get("access_token"):
        raise ReleaseError(
            f"Google OAuth token exchange failed (HTTP {status}): {json.dumps(data)}. "
            "Check that CWS_SERVICE_ACCOUNT_JSON is valid and unmodified."
        )
    _log(f"Obtained Google OAuth access token (expires_in={data.get('expires_in')}s).")
    return data["access_token"], client_email


def _cws_revision_version(rev: Any) -> str | None:
    if not isinstance(rev, dict):
        return None
    if rev.get("version"):
        return str(rev["version"])
    channels = rev.get("distributionChannels")
    if isinstance(channels, list) and channels and isinstance(channels[0], dict) and channels[0].get("crxVersion"):
        return str(channels[0]["crxVersion"])
    return None


def publish_chrome(
    zip_path: Path,
    mode: str,
    version: str,
    poll_timeout: int,
    workspace: Path,
) -> list[tuple[str, str]]:
    sa_json = os.environ.get("CWS_SERVICE_ACCOUNT_JSON", "").strip()
    publisher_id = os.environ.get("CWS_PUBLISHER_ID", "").strip()
    extension_id = os.environ.get("CWS_EXTENSION_ID", "").strip()
    missing = [name for name, val in [
        ("CWS_SERVICE_ACCOUNT_JSON", sa_json),
        ("CWS_PUBLISHER_ID", publisher_id),
        ("CWS_EXTENSION_ID", extension_id),
    ] if not val]
    if missing:
        raise ReleaseError(f"Missing required Chrome Web Store config: {', '.join(missing)}.")

    token, client_email = _mint_google_access_token(sa_json, workspace)
    auth_headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    item_resource = f"publishers/{urllib.parse.quote(publisher_id, safe='')}/items/{urllib.parse.quote(extension_id, safe='')}"
    status_url = f"{CWS_API_BASE}/{item_resource}:fetchStatus"

    _log(f"Checking current Chrome Web Store status ({item_resource})...")
    st_code, _, st_raw = _http_request("GET", status_url, headers=auth_headers)
    st_data = _decode_json(st_raw)
    if st_code in (401, 403):
        raise ReleaseError(
            f"Chrome Web Store fetchStatus unauthorized (HTTP {st_code}): {json.dumps(st_data)}. "
            f"Ensure service account {client_email} is added under Chrome Web Store Developer Dashboard -> Account "
            "and Chrome Web Store API is enabled in Google Cloud Console."
        )
    if st_code != 200:
        raise ReleaseError(f"Chrome fetchStatus failed (HTTP {st_code}): {json.dumps(st_data)}.")

    pub_rev = st_data.get("publishedItemRevisionStatus")
    sub_rev = st_data.get("submittedItemRevisionStatus")
    pub_ver = _cws_revision_version(pub_rev)
    sub_ver = _cws_revision_version(sub_rev)
    _log(
        f"Chrome current status: published={pub_ver} ({(pub_rev or {}).get('state')}), "
        f"submitted={sub_ver} ({(sub_rev or {}).get('state')}), "
        f"lastAsyncUploadState={st_data.get('lastAsyncUploadState')}"
    )

    if mode == "check":
        return [
            ("Chrome status", f"Check OK (live={pub_ver}, submitted={sub_ver})"),
            ("Service account", client_email),
        ]

    sub_state = (sub_rev or {}).get("state")
    active_sub_states = {"PENDING_REVIEW", "PUBLISHED", "PUBLISHED_TO_TESTERS", "STAGED"}
    if pub_ver == version or (sub_ver == version and sub_state in active_sub_states):
        _log(f"Chrome Web Store already has v{version} (published={pub_ver}, submitted={sub_ver}/{sub_state}); skipping upload.")
        return [
            ("Chrome status", f"Already present (live={pub_ver}, submitted={sub_ver}/{sub_state})"),
            ("Service account", client_email),
        ]
    if sub_ver == version and sub_state in {"REJECTED", "CANCELLED"}:
        _log(f"Chrome Web Store has prior v{version} submission in state={sub_state}; proceeding with replacement upload.")

    upload_url = f"{CWS_UPLOAD_BASE}/{item_resource}:upload"
    _log(f"Uploading {zip_path.name} to Chrome Web Store API v2 ({item_resource})...")
    up_status, _, up_raw = _http_request(
        "POST",
        upload_url,
        data=zip_path.read_bytes(),
        headers={**auth_headers, "Content-Type": "application/zip"},
        timeout=HTTP_UPLOAD_TIMEOUT,
    )
    up_data = _decode_json(up_raw)
    if up_status in (401, 403):
        raise ReleaseError(
            f"Chrome Web Store upload unauthorized (HTTP {up_status}): {json.dumps(up_data)}. "
            f"Ensure service account {client_email} is added under Chrome Web Store Developer Dashboard -> Account "
            "and Chrome Web Store API is enabled in Google Cloud Console."
        )
    if up_status not in (200, 201, 202):
        raise ReleaseError(f"Chrome Web Store upload failed (HTTP {up_status}): {json.dumps(up_data)}.")

    upload_state = up_data.get("uploadState", "UNKNOWN")
    _log(f"Chrome upload response (HTTP {up_status}): uploadState={upload_state}, crxVersion={up_data.get('crxVersion')}")

    if upload_state == "IN_PROGRESS":
        poll_start = time.monotonic()
        deadline = poll_start + poll_timeout
        attempt = 0
        consec_err = 0
        while True:
            if time.monotonic() >= deadline:
                raise ReleaseError(
                    f"Timed out after {poll_timeout}s waiting for Chrome Web Store async upload processing."
                )
            time.sleep(POLL_INTERVAL)
            attempt += 1
            try:
                st_code, _, st_raw = _http_request("GET", status_url, headers=auth_headers)
            except ReleaseError as exc:
                consec_err += 1
                _log(f"Chrome poll #{attempt} transient error ({consec_err}/{MAX_TRANSIENT_POLL_RETRIES}): {exc}")
                if consec_err >= MAX_TRANSIENT_POLL_RETRIES:
                    raise
                continue
            st_data = _decode_json(st_raw)
            if _is_transient_status(st_code):
                consec_err += 1
                _log(f"Chrome poll #{attempt} HTTP {st_code} ({consec_err}/{MAX_TRANSIENT_POLL_RETRIES}); retrying...")
                if consec_err >= MAX_TRANSIENT_POLL_RETRIES:
                    raise ReleaseError(f"Chrome fetchStatus failed after retries (HTTP {st_code}): {json.dumps(st_data)}.")
                continue
            if st_code != 200:
                raise ReleaseError(f"Chrome fetchStatus failed (HTTP {st_code}): {json.dumps(st_data)}.")
            consec_err = 0
            last_state = st_data.get("lastAsyncUploadState", "UNKNOWN")
            elapsed = int(time.monotonic() - poll_start)
            _log(f"Chrome upload poll #{attempt} ({elapsed}s/{poll_timeout}s): lastAsyncUploadState={last_state}")
            if last_state == "SUCCEEDED":
                upload_state = "SUCCEEDED"
                break
            if last_state in ("FAILED", "NOT_FOUND", "UPLOAD_STATE_UNSPECIFIED"):
                raise ReleaseError(
                    f"Chrome Web Store async upload failed (lastAsyncUploadState={last_state!r}): {json.dumps(st_data)}."
                )

    if upload_state != "SUCCEEDED":
        raise ReleaseError(
            f"Chrome Web Store upload did not succeed (uploadState={upload_state!r}): {json.dumps(up_data)}."
        )

    if mode == "draft":
        _log("Mode is 'draft'; stopping after verified Chrome Web Store upload (not submitted for review).")
        return [("Chrome status", "Uploaded as draft (not submitted)"), ("Service account", client_email)]

    publish_url = f"{CWS_API_BASE}/{item_resource}:publish"
    _log(f"Submitting Chrome Web Store item {extension_id} for review...")
    pub_status, _, pub_raw = _http_request(
        "POST",
        publish_url,
        data=b"{}",
        headers={**auth_headers, "Content-Type": "application/json"},
    )
    pub_data = _decode_json(pub_raw)
    if pub_status not in (200, 201, 202):
        raise ReleaseError(f"Chrome Web Store publish failed (HTTP {pub_status}): {json.dumps(pub_data)}.")
    pub_state = pub_data.get("state", "UNKNOWN")
    if pub_state not in {"PENDING_REVIEW", "PUBLISHED", "PUBLISHED_TO_TESTERS", "STAGED"}:
        raise ReleaseError(
            f"Chrome Web Store publish returned unexpected state {pub_state!r}: {json.dumps(pub_data)}."
        )
    _log(f"Chrome Web Store publish accepted (HTTP {pub_status}): state={pub_state}, response={json.dumps(pub_data)}")
    return [("Chrome status", f"Submitted ({pub_state})"), ("Service account", client_email)]


def publish_firefox(
    zip_path: Path,
    mode: str,
    version: str,
    gecko_id: str,
    source_root: Path,
    poll_timeout: int,
) -> list[tuple[str, str]]:
    issuer = os.environ.get("AMO_JWT_ISSUER", "").strip()
    secret = os.environ.get("AMO_JWT_SECRET", "").strip()
    if not issuer or not secret:
        raise ReleaseError("Missing required AMO_JWT_ISSUER or AMO_JWT_SECRET.")

    encoded_id = urllib.parse.quote(gecko_id, safe="")
    _log(f"Checking AMO listed versions for {gecko_id} v{version}...")
    page_size = 5 if mode == "check" else 50
    st_code, list_data = package_release._amo_json(
        "GET",
        f"/addons/addon/{encoded_id}/versions/?filter=all_without_unlisted&page_size={page_size}",
        issuer,
        secret,
    )
    if st_code == 200 and isinstance(list_data, dict):
        results = list_data.get("results", [])
        if mode == "check":
            latest = results[0] if results and isinstance(results[0], dict) else {}
            latest_ver = latest.get("version")
            latest_status, _ = package_release._extract_file_info(latest)
            _log(f"AMO check OK: latest listed version={latest_ver} (status={latest_status}).")
            return [("Firefox status", f"Check OK (latest={latest_ver}, {latest_status})"), ("Gecko ID", gecko_id)]
        for entry in results:
            if isinstance(entry, dict) and entry.get("version") == version:
                file_status, _ = package_release._extract_file_info(entry)
                if file_status in ("disabled", "rejected"):
                    raise ReleaseError(
                        f"AMO already has listed version {version} (id={entry.get('id')}) with status={file_status}."
                    )
                _log(f"AMO already has listed version {version} (id={entry.get('id')}, status={file_status}).")
                return [("Firefox status", f"Already submitted ({file_status})"), ("Gecko ID", gecko_id)]
    elif st_code != 404 or mode == "check":
        raise ReleaseError(f"AMO version lookup failed (HTTP {st_code}): {json.dumps(list_data)}.")

    _log(f"Uploading {zip_path.name} to AMO API v5 (channel=listed)...")
    multipart_body, content_type = package_release._build_multipart("upload", zip_path, {"channel": "listed"})
    up_status, up_raw = package_release._amo_request(
        "POST",
        f"{AMO_API_BASE}/addons/upload/",
        issuer,
        secret,
        data=multipart_body,
        headers={"Content-Type": content_type, "Accept": "application/json"},
    )
    up_data = _decode_json(up_raw)
    if up_status not in (200, 201):
        raise ReleaseError(f"AMO upload failed (HTTP {up_status}): {json.dumps(up_data)}.")
    upload_uuid = up_data.get("uuid")
    if not upload_uuid:
        raise ReleaseError(f"AMO upload response missing uuid: {json.dumps(up_data)}.")
    _log(f"AMO upload accepted (uuid={upload_uuid}); polling validation...")

    val_timeout = min(poll_timeout, AMO_VALIDATION_TIMEOUT)
    val_start = time.monotonic()
    deadline = val_start + val_timeout
    attempt = 0
    consec_err = 0
    while True:
        attempt += 1
        try:
            chk_status, chk_data = package_release._amo_json("GET", f"/addons/upload/{upload_uuid}/", issuer, secret)
        except ReleaseError as exc:
            consec_err += 1
            _log(f"AMO validation poll #{attempt} transient error ({consec_err}/{MAX_TRANSIENT_POLL_RETRIES}): {exc}")
            if consec_err >= MAX_TRANSIENT_POLL_RETRIES:
                raise
            time.sleep(3)
            continue
        if _is_transient_status(chk_status):
            consec_err += 1
            _log(f"AMO validation poll #{attempt} HTTP {chk_status} ({consec_err}/{MAX_TRANSIENT_POLL_RETRIES}); retrying...")
            if consec_err >= MAX_TRANSIENT_POLL_RETRIES:
                raise ReleaseError(f"AMO validation poll failed after retries (HTTP {chk_status}): {json.dumps(chk_data)}.")
            time.sleep(3)
            continue
        if chk_status != 200:
            raise ReleaseError(f"AMO validation poll failed (HTTP {chk_status}): {json.dumps(chk_data)}.")
        if not isinstance(chk_data, dict):
            raise ReleaseError(f"AMO validation poll returned unexpected payload: {json.dumps(chk_data)}.")
        consec_err = 0
        elapsed = int(time.monotonic() - val_start)
        if chk_data.get("processed"):
            raw_validation = chk_data.get("validation")
            validation = raw_validation if isinstance(raw_validation, dict) else {}
            if not chk_data.get("valid"):
                raise ReleaseError(f"AMO validation FAILED: {json.dumps(raw_validation, ensure_ascii=False)}")
            warnings = validation.get("warnings", 0)
            notices = validation.get("notices", 0)
            _log(f"AMO validation passed in {elapsed}s (warnings={warnings}, notices={notices}).")
            package_release.log_amo_validation_warnings(validation, log_fn=_log)
            break
        if time.monotonic() >= deadline:
            raise ReleaseError(f"Timed out after {val_timeout}s waiting for AMO upload validation.")
        _log(f"AMO validation poll #{attempt} ({elapsed}s/{val_timeout}s): still processing...")
        time.sleep(3)

    if mode == "draft":
        _log("Mode is 'draft'; stopping after AMO validation passed (no version submitted).")
        return [("Firefox status", "Validated only (not submitted)"), ("Gecko ID", gecko_id)]

    payload: dict[str, Any] = {"upload": upload_uuid}
    notes = _extract_changelog_notes(source_root, version)
    if notes:
        payload["release_notes"] = {"en-US": notes}
        _log(f"Attaching {len(notes)} chars of plain-text en-US release notes from CHANGELOG.md.")

    _log(f"Submitting listed Firefox version {version} for {gecko_id}...")
    ver_status, ver_data = package_release._amo_json(
        "POST",
        f"/addons/addon/{encoded_id}/versions/",
        issuer,
        secret,
        json_body=payload,
    )
    if ver_status not in (200, 201) or not isinstance(ver_data, dict):
        raise ReleaseError(f"AMO listed version submission failed (HTTP {ver_status}): {json.dumps(ver_data)}.")
    file_status, _ = package_release._extract_file_info(ver_data)
    _log(f"AMO listed version submitted: id={ver_data.get('id')}, status={file_status}")
    return [("Firefox status", f"Submitted for review ({file_status})"), ("AMO version ID", str(ver_data.get("id")))]


def _normalize_edge_op_url(location: str, default_prefix: str) -> str:
    loc = location.strip()
    if loc.startswith("https://") or loc.startswith("http://"):
        resolved = loc
    elif loc.startswith("/"):
        resolved = f"https://{EDGE_HOST}{loc}"
    elif "/" in loc:
        resolved = f"https://{EDGE_HOST}/{loc}"
    else:
        resolved = f"{default_prefix}/{urllib.parse.quote(loc, safe='')}"
    parsed = urllib.parse.urlparse(resolved)
    if parsed.scheme != "https" or (parsed.hostname or "").lower() != EDGE_HOST:
        raise ReleaseError(f"Refusing unexpected Edge operation URL host/scheme: {resolved!r}")
    return resolved


def _edge_auth_error(action: str, status: int, data: Any) -> ReleaseError:
    return ReleaseError(
        f"Microsoft Edge {action} failed with HTTP {status}: {json.dumps(data)}. "
        "EDGE_API_KEY expires every 72 days! Rotate it at "
        "https://partner.microsoft.com/en-us/dashboard/microsoftedge/publishapi , "
        "run `gh secret set EDGE_API_KEY`, then click 'Re-run failed jobs' "
        "(or run ship-release.yml with existing_tag=<tag> and stores=edge)."
    )


def _poll_edge_operation(
    label: str,
    op_url: str,
    headers: dict[str, str],
    poll_timeout: int,
) -> dict[str, Any]:
    _log(f"Polling Edge {label} operation: {op_url}")
    poll_start = time.monotonic()
    deadline = poll_start + poll_timeout
    attempt = 0
    consec_err = 0
    while True:
        if time.monotonic() >= deadline:
            raise ReleaseError(
                f"Timed out after {poll_timeout}s waiting for Edge {label} operation ({op_url})."
            )
        time.sleep(POLL_INTERVAL)
        attempt += 1
        try:
            st_code, _, st_raw = _http_request("GET", op_url, headers=headers)
        except ReleaseError as exc:
            consec_err += 1
            _log(f"Edge {label} poll #{attempt} transient error ({consec_err}/{MAX_TRANSIENT_POLL_RETRIES}): {exc}")
            if consec_err >= MAX_TRANSIENT_POLL_RETRIES:
                raise
            continue
        st_data = _decode_json(st_raw)
        if st_code in (401, 403):
            raise _edge_auth_error(f"{label} status poll", st_code, st_data)
        if _is_transient_status(st_code):
            consec_err += 1
            _log(f"Edge {label} poll #{attempt} HTTP {st_code} ({consec_err}/{MAX_TRANSIENT_POLL_RETRIES}); retrying...")
            if consec_err >= MAX_TRANSIENT_POLL_RETRIES:
                raise ReleaseError(f"Edge {label} poll failed after retries (HTTP {st_code}): {json.dumps(st_data)}.")
            continue
        if st_code not in (200, 202):
            raise ReleaseError(f"Edge {label} poll failed (HTTP {st_code}): {json.dumps(st_data)}.")
        consec_err = 0
        status = st_data.get("status", "UNKNOWN")
        elapsed = int(time.monotonic() - poll_start)
        _log(
            f"Edge {label} poll #{attempt} ({elapsed}s/{poll_timeout}s): "
            f"status={status}, message={st_data.get('message')!r}, errorCode={st_data.get('errorCode')!r}"
        )
        status_norm = str(status).strip().lower()
        if status_norm == "succeeded":
            return st_data
        if status_norm in ("failed", "canceled", "cancelled"):
            raise ReleaseError(
                f"Edge {label} FAILED (status={status!r}): message={st_data.get('message')!r}, "
                f"errorCode={st_data.get('errorCode')!r}, errors={json.dumps(st_data.get('errors'))}"
            )


def publish_edge(zip_path: Path, mode: str, version: str, poll_timeout: int) -> list[tuple[str, str]]:
    product_id = os.environ.get("EDGE_PRODUCT_ID", "").strip()
    client_id = os.environ.get("EDGE_CLIENT_ID", "").strip()
    api_key = os.environ.get("EDGE_API_KEY", "").strip()
    missing = [name for name, val in [
        ("EDGE_PRODUCT_ID", product_id),
        ("EDGE_CLIENT_ID", client_id),
        ("EDGE_API_KEY", api_key),
    ] if not val]
    if missing:
        raise ReleaseError(f"Missing required Microsoft Edge config: {', '.join(missing)}.")

    base_headers = {
        "Authorization": f"ApiKey {api_key}",
        "X-ClientID": client_id,
    }
    encoded_product = urllib.parse.quote(product_id, safe="")

    if mode == "check":
        probe_url = (
            f"{EDGE_API_BASE}/products/{encoded_product}/submissions/operations/"
            "00000000-0000-0000-0000-000000000000"
        )
        _log(f"Probing Edge Publish API credentials for product {product_id} (dummy operation check)...")
        chk_status, _, chk_raw = _http_request("GET", probe_url, headers=base_headers)
        chk_data = _decode_json(chk_raw)
        if chk_status in (401, 403):
            raise _edge_auth_error("credential check", chk_status, chk_data)
        if chk_status in (200, 400, 404):
            _log(
                f"Edge credential probe accepted (HTTP {chk_status} on dummy operation ID); "
                "EDGE_API_KEY and EDGE_CLIENT_ID are valid."
            )
            return [("Edge status", f"Auth & bundle OK (probe HTTP {chk_status})")]
        raise ReleaseError(f"Edge credential check failed (HTTP {chk_status}): {json.dumps(chk_data)}.")

    upload_url = f"{EDGE_API_BASE}/products/{encoded_product}/submissions/draft/package"

    _log(f"Uploading {zip_path.name} to Microsoft Edge Add-ons API v1.1 (product={product_id})...")
    up_status, up_headers, up_raw = _http_request(
        "POST",
        upload_url,
        data=zip_path.read_bytes(),
        headers={**base_headers, "Content-Type": "application/zip"},
        timeout=HTTP_UPLOAD_TIMEOUT,
    )
    up_data = _decode_json(up_raw)
    if up_status in (401, 403):
        raise _edge_auth_error("draft package upload", up_status, up_data)
    if up_status not in (200, 201, 202):
        raise ReleaseError(f"Edge draft package upload failed (HTTP {up_status}): {json.dumps(up_data)}.")

    location = up_headers.get("location") or up_headers.get("operation-location")
    if up_status == 202 and not location:
        raise ReleaseError(
            f"Edge upload returned HTTP 202 without Location/Operation-Location header: headers={up_headers}, body={up_data}"
        )
    if location:
        op_url = _normalize_edge_op_url(location, f"{upload_url}/operations")
        _poll_edge_operation("package upload", op_url, base_headers, poll_timeout)
    _log("Edge draft package upload succeeded.")

    if mode == "draft":
        _log("Mode is 'draft'; stopping after Edge draft package upload (not submitted for certification).")
        return [("Edge status", "Uploaded as draft (not submitted)")]

    submit_url = f"{EDGE_API_BASE}/products/{encoded_product}/submissions"
    _log(f"Submitting Microsoft Edge product {product_id} (v{version}) for certification...")
    sub_body = json.dumps({"notes": f"Release {version}"}).encode("utf-8")
    sub_status, sub_headers, sub_raw = _http_request(
        "POST",
        submit_url,
        data=sub_body,
        headers={**base_headers, "Content-Type": "application/json"},
    )
    sub_data = _decode_json(sub_raw)
    if sub_status in (401, 403):
        raise _edge_auth_error("submission", sub_status, sub_data)
    if sub_status not in (200, 201, 202):
        raise ReleaseError(f"Edge submission failed (HTTP {sub_status}): {json.dumps(sub_data)}.")

    sub_loc = sub_headers.get("location") or sub_headers.get("operation-location")
    if sub_status == 202 and not sub_loc:
        raise ReleaseError(
            f"Edge submission returned HTTP 202 without Location/Operation-Location header: headers={sub_headers}, body={sub_data}"
        )
    if sub_loc:
        sub_op_url = _normalize_edge_op_url(sub_loc, f"{submit_url}/operations")
        _poll_edge_operation("submission", sub_op_url, base_headers, poll_timeout)
    _log("Edge submission succeeded.")
    return [("Edge status", "Submitted for certification")]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build, verify, and publish a Hover Zoom+ store ZIP.")
    parser.add_argument("store", choices=("chrome", "firefox", "edge"))
    parser.add_argument("--mode", choices=("publish", "draft", "check"), default="publish")
    parser.add_argument("--source-dir", type=Path, default=ROOT)
    parser.add_argument("--artifact-dir", type=Path, default=Path("store-zips"))
    parser.add_argument("--summary-file", type=Path, default=None)
    parser.add_argument("--build-only", action="store_true")
    parser.add_argument("--poll-timeout", type=int, default=300)
    args = parser.parse_args(argv)

    summary_rows: list[tuple[str, str]] = [("Store", args.store), ("Mode", args.mode)]
    try:
        if shutil.which("jq") is None:
            raise ReleaseError("jq is required to build store ZIP bundles.")

        source_root = args.source_dir.resolve()
        source_manifest = release.load_json(source_root / "manifest.json")
        version = source_manifest.get("version", "")
        summary_rows.insert(1, ("Version", version))
        _log(f"Starting {args.store} store bundle pipeline (v{version}, mode={args.mode}, build_only={args.build_only})")

        with tempfile.TemporaryDirectory(prefix=f".hoverzoom-{args.store}-") as tmp:
            workspace = Path(tmp)
            # Always use default store arguments (NO custom update_url, listed Gecko ID, strip Firefox headers)
            built_zip = release.build_variant(args.store, workspace, source_root=source_root)
            meta = verify_store_zip(args.store, built_zip, source_manifest)

            args.artifact_dir.mkdir(parents=True, exist_ok=True)
            artifact_zip = args.artifact_dir / f"hoverzoom_{args.store}.zip"
            shutil.copy2(built_zip, artifact_zip)
            _log(f"Copied verified store bundle to {artifact_zip}.")

            summary_rows.extend([
                ("Bundle", artifact_zip.name),
                ("Size", meta["size"]),
                ("SHA-256", f"`{meta['sha256']}`"),
            ])

            if args.build_only:
                summary_rows.append(("Result", "Build-only verification passed"))
                _write_summary(args.summary_file, f"{args.store.title()} Store Bundle", summary_rows)
                return 0

            if args.store == "chrome":
                summary_rows.extend(publish_chrome(artifact_zip, args.mode, version, args.poll_timeout, workspace))
            elif args.store == "firefox":
                summary_rows.extend(
                    publish_firefox(artifact_zip, args.mode, version, meta["gecko_id"], source_root, args.poll_timeout)
                )
            elif args.store == "edge":
                summary_rows.extend(publish_edge(artifact_zip, args.mode, version, args.poll_timeout))

        _write_summary(args.summary_file, f"{args.store.title()} Store Publish", summary_rows)
        _log(f"Completed {args.store} store pipeline cleanly.")
        return 0
    except ReleaseError as error:
        summary_rows.append(("Error", str(error)))
        _write_summary(args.summary_file, f"{args.store.title()} Store Publish FAILED", summary_rows)
        print(f"publish_stores ({args.store}): {error}", file=sys.stderr, flush=True)
        return 1
    except Exception as error:
        summary_rows.append(("Error", f"{type(error).__name__}: {error}"))
        _write_summary(args.summary_file, f"{args.store.title()} Store Publish FAILED", summary_rows)
        print(f"publish_stores ({args.store}): unexpected {type(error).__name__}: {error}", file=sys.stderr, flush=True)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
