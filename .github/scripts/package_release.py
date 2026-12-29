# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///

"""Build and sign Chrome/Edge .crx and Firefox .xpi release assets."""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import http.client
import json
import os
import secrets
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path
from typing import Any, Callable
from xml.sax.saxutils import quoteattr

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import release  # noqa: E402
from release import ReleaseError  # noqa: E402

AMO_API_BASE = "https://addons.mozilla.org/api/v5"
AMO_HOST = "addons.mozilla.org"
UPLOAD_POLL_INTERVAL = 3
UPLOAD_POLL_TIMEOUT = 120
_START_TIME = time.monotonic()


def _log(message: str) -> None:
    elapsed = int(time.monotonic() - _START_TIME)
    minutes, seconds = divmod(elapsed, 60)
    print(f"[{minutes:02d}:{seconds:02d}] {message}", flush=True)


def _normalize_pem(raw_pem: str) -> str:
    """Normalize PEM line endings and whitespace."""
    normalized = raw_pem.replace("\r\n", "\n").strip()
    if not normalized:
        raise ReleaseError("CRX private key is empty.")
    return f"{normalized}\n"


def _encode_varint(value: int) -> bytes:
    """Encode a non-negative integer as a Protobuf base-128 varint."""
    if value < 0:
        raise ValueError("Varint value must be non-negative.")
    chunks = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        if value:
            chunks.append(byte | 0x80)
        else:
            chunks.append(byte)
            break
    return bytes(chunks)


def _encode_bytes_field(field_number: int, data: bytes) -> bytes:
    """Encode a length-delimited Protobuf field (wire type 2)."""
    tag = (field_number << 3) | 2
    return _encode_varint(tag) + _encode_varint(len(data)) + data


def _crx_id_to_extension_id(crx_id: bytes) -> str:
    """Convert 16-byte crx_id into a 32-char Chrome/Edge extension ID (a-p)."""
    return "".join(chr(ord("a") + int(ch, 16)) for ch in crx_id.hex())


def _run_openssl(args: list[str]) -> bytes:
    """Run openssl and return stdout, raising ReleaseError on failure."""
    try:
        proc = subprocess.run(
            ["openssl", *args],
            check=True,
            capture_output=True,
        )
        return proc.stdout
    except FileNotFoundError as error:
        raise ReleaseError("openssl is required to pack CRX3 files.") from error
    except subprocess.CalledProcessError as error:
        stderr = error.stderr.decode("utf-8", errors="replace").strip()
        raise ReleaseError(f"openssl {' '.join(args[:2])} failed: {stderr}") from error


def pack_crx3(
    zip_path: Path,
    key_pem: str,
    output_path: Path,
    workspace: Path,
) -> str:
    """Pack a ZIP archive into a signed CRX3 file and self-verify it."""
    _log(f"Packing and verifying {output_path.name}...")
    work = workspace / f"crx_{output_path.stem}"
    work.mkdir(parents=True, exist_ok=True)

    key_path = work / "private.pem"
    key_path.write_text(_normalize_pem(key_pem), encoding="utf-8", newline="\n")
    try:
        os.chmod(key_path, 0o600)
    except OSError:
        pass

    pub_der_path = work / "public.der"
    pub_pem_path = work / "public.pem"
    _run_openssl(["pkey", "-in", str(key_path), "-pubout", "-outform", "DER", "-out", str(pub_der_path)])
    _run_openssl(["pkey", "-in", str(key_path), "-pubout", "-outform", "PEM", "-out", str(pub_pem_path)])

    pub_key_der = pub_der_path.read_bytes()
    crx_id = hashlib.sha256(pub_key_der).digest()[:16]
    extension_id = _crx_id_to_extension_id(crx_id)

    signed_header_data = _encode_bytes_field(1, crx_id)
    zip_bytes = zip_path.read_bytes()
    signed_payload = (
        b"CRX3 SignedData\x00"
        + struct.pack("<I", len(signed_header_data))
        + signed_header_data
        + zip_bytes
    )

    payload_path = work / "signed_payload.bin"
    sig_path = work / "signature.bin"
    payload_path.write_bytes(signed_payload)
    _run_openssl(["dgst", "-sha256", "-sign", str(key_path), "-out", str(sig_path), str(payload_path)])
    signature = sig_path.read_bytes()

    proof = _encode_bytes_field(1, pub_key_der) + _encode_bytes_field(2, signature)
    header = _encode_bytes_field(2, proof) + _encode_bytes_field(10000, signed_header_data)

    crx_bytes = b"Cr24" + struct.pack("<II", 3, len(header)) + header + zip_bytes
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_bytes(crx_bytes)

    # Self-verify CRX3 header, signature, and trailing ZIP archive.
    raw = output_path.read_bytes()
    if len(raw) < 12 or raw[:4] != b"Cr24":
        raise ReleaseError(f"{output_path.name}: invalid CRX magic bytes.")
    version, header_len = struct.unpack("<II", raw[4:12])
    if version != 3 or header_len != len(header):
        raise ReleaseError(f"{output_path.name}: invalid CRX3 header metadata.")

    _run_openssl([
        "dgst", "-sha256",
        "-verify", str(pub_pem_path),
        "-signature", str(sig_path),
        str(payload_path),
    ])

    with zipfile.ZipFile(output_path, "r") as zf:
        if "manifest.json" not in zf.namelist():
            raise ReleaseError(f"{output_path.name}: missing manifest.json in CRX payload.")

    _log(
        f"Verified {output_path.name} ({_format_size(output_path.stat().st_size)}, CRX3 ID: {extension_id})."
    )
    return extension_id


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def generate_amo_jwt(issuer: str, secret: str) -> str:
    """Mint a short-lived HS256 JWT for Mozilla AMO API v5."""
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "iss": issuer,
        "jti": secrets.token_hex(16),
        "iat": now - 30,
        "exp": now + 120,
    }
    signing_input = (
        f"{_b64url(json.dumps(header, separators=(',', ':')).encode('utf-8'))}."
        f"{_b64url(json.dumps(payload, separators=(',', ':')).encode('utf-8'))}"
    )
    sig = hmac.new(
        secret.encode("utf-8"),
        signing_input.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return f"{signing_input}.{_b64url(sig)}"


class SameHostAuthRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Forward Authorization header only on redirects to addons.mozilla.org."""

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
        target_host = urllib.parse.urlparse(newurl).hostname or ""
        if target_host != AMO_HOST:
            new_req.remove_header("Authorization")
            new_req.unredirected_hdrs.pop("Authorization", None)
        return new_req


def _amo_request(
    method: str,
    url: str,
    issuer: str,
    secret: str,
    *,
    data: bytes | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, bytes]:
    """Perform an authenticated HTTP request to AMO API v5."""
    req_headers = {"Authorization": f"JWT {generate_amo_jwt(issuer, secret)}"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    opener = urllib.request.build_opener(SameHostAuthRedirectHandler())
    try:
        with opener.open(req, timeout=60) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()
    except urllib.error.URLError as error:
        raise ReleaseError(f"AMO request failed ({url}): {error.reason}") from error
    except (http.client.HTTPException, TimeoutError, OSError) as error:
        raise ReleaseError(f"AMO request failed ({url}): {error}") from error


def _amo_json(
    method: str,
    path: str,
    issuer: str,
    secret: str,
    *,
    json_body: dict[str, Any] | None = None,
) -> tuple[int, Any]:
    url = f"{AMO_API_BASE}{path}"
    data = None
    headers: dict[str, str] = {"Accept": "application/json"}
    if json_body is not None:
        data = json.dumps(json_body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    status, body = _amo_request(method, url, issuer, secret, data=data, headers=headers)
    if not body:
        return status, {}
    try:
        return status, json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return status, {"raw": body.decode("utf-8", errors="replace")}


def _build_multipart(file_field: str, file_path: Path, fields: dict[str, str]) -> tuple[bytes, str]:
    boundary = f"----HoverZoomBoundary{secrets.token_hex(12)}"
    parts: list[bytes] = []
    for key, value in fields.items():
        parts.append(
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="{key}"\r\n\r\n'
            f"{value}\r\n".encode("utf-8")
        )
    parts.append(
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="{file_field}"; filename="{file_path.name}"\r\n'
        f"Content-Type: application/zip\r\n\r\n".encode("utf-8")
        + file_path.read_bytes()
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def log_amo_validation_warnings(
    validation: Any,
    log_fn: Callable[[str], None] = _log,
) -> None:
    """Log a compact grouped summary of AMO validator warnings."""
    if not isinstance(validation, dict):
        return
    messages = validation.get("messages")
    if not isinstance(messages, list):
        return

    groups: dict[tuple[str, str], dict[str, Any]] = {}
    for msg in messages:
        if not isinstance(msg, dict) or msg.get("type") != "warning":
            continue
        raw_id = msg.get("id")
        if isinstance(raw_id, list):
            code = ".".join(str(part) for part in raw_id)
        elif raw_id:
            code = str(raw_id)
        else:
            code = "WARNING"
        text = " ".join(str(msg.get("message") or "").split())
        key = (code, text)
        entry = groups.setdefault(key, {"count": 0, "files": set()})
        entry["count"] += 1
        file_name = msg.get("file")
        if file_name:
            entry["files"].add(str(file_name))

    for (code, text), entry in groups.items():
        files = sorted(entry["files"])
        if files:
            shown = ", ".join(files[:3])
            if len(files) > 3:
                shown += f" +{len(files) - 3} more"
            log_fn(f"AMO warning {code} (x{entry['count']}): {text} [{shown}]")
        else:
            log_fn(f"AMO warning {code} (x{entry['count']}): {text}")


def _extract_file_info(version_data: dict[str, Any]) -> tuple[str | None, str | None]:
    file_obj = version_data.get("file")
    if isinstance(file_obj, dict):
        return file_obj.get("status"), file_obj.get("url")
    files_list = version_data.get("files")
    if isinstance(files_list, list) and files_list and isinstance(files_list[0], dict):
        return files_list[0].get("status"), files_list[0].get("url")
    return None, None


def _download_and_verify_xpi(
    file_url: str,
    issuer: str,
    secret: str,
    output_path: Path,
) -> None:
    _log("Downloading signed XPI from AMO...")
    status, content = _amo_request("GET", file_url, issuer, secret)
    if status != 200:
        raise ReleaseError(f"Failed to download signed XPI (HTTP {status}).")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_bytes(content)

    try:
        with zipfile.ZipFile(output_path, "r") as zf:
            names = set(zf.namelist())
    except zipfile.BadZipFile as error:
        raise ReleaseError(f"Downloaded XPI is not a valid ZIP archive: {error}") from error

    if "manifest.json" not in names:
        raise ReleaseError("Downloaded XPI is missing manifest.json.")
    if "META-INF/mozilla.rsa" not in names:
        raise ReleaseError("Downloaded XPI is missing META-INF/mozilla.rsa signature.")
    _log(
        f"Verified {output_path.name} ({_format_size(output_path.stat().st_size)}, META-INF/mozilla.rsa present)."
    )


def _find_existing_version(
    encoded_id: str,
    version: str,
    issuer: str,
    secret: str,
) -> dict[str, Any] | None:
    """Look up an existing add-on version (including unlisted) on AMO."""
    status, data = _amo_json(
        "GET",
        f"/addons/addon/{encoded_id}/versions/?filter=all_with_unlisted&page_size=50",
        issuer,
        secret,
    )
    if status == 404:
        return None
    if status != 200 or not isinstance(data, dict):
        raise ReleaseError(f"AMO version lookup failed (HTTP {status}): {data}")
    for entry in data.get("results", []):
        if isinstance(entry, dict) and entry.get("version") == version:
            return entry
    return None


def sign_firefox_xpi(
    zip_path: Path,
    gecko_id: str,
    version: str,
    issuer: str,
    secret: str,
    channel: str,
    approval_timeout: int,
    output_path: Path,
) -> str:
    """Sign a Firefox extension via Mozilla AMO API v5 and download the .xpi."""
    encoded_id = urllib.parse.quote(gecko_id, safe="")

    # 1. Idempotent pre-check for an existing version on AMO.
    _log(f"Checking AMO for existing {gecko_id} v{version}...")
    existing = _find_existing_version(encoded_id, version, issuer, secret)
    version_id: Any = None
    outcome = f"newly signed ({channel})"

    if existing is not None:
        file_status, file_url = _extract_file_info(existing)
        if file_status == "public" and file_url:
            _log("Found signed version on AMO; downloading XPI...")
            _download_and_verify_xpi(file_url, issuer, secret, output_path)
            return "downloaded existing signed version"
        if file_status in ("disabled", "rejected"):
            raise ReleaseError(
                f"AMO version {version} for {gecko_id} is {file_status}."
            )
        version_id = existing.get("id")
        _log(
            f"Found existing version on AMO (id={version_id}, status={file_status}); resuming approval poll..."
        )
        outcome = f"awaited existing version ({channel})"

    # 2. Upload & validate if not already submitted.
    if version_id is None:
        _log(
            f"Uploading {zip_path.name} ({_format_size(zip_path.stat().st_size)}) to AMO (channel={channel})..."
        )
        multipart_body, content_type = _build_multipart(
            "upload",
            zip_path,
            {"channel": channel},
        )
        up_status, up_raw = _amo_request(
            "POST",
            f"{AMO_API_BASE}/addons/upload/",
            issuer,
            secret,
            data=multipart_body,
            headers={"Content-Type": content_type, "Accept": "application/json"},
        )
        if up_status not in (200, 201):
            raise ReleaseError(
                f"AMO upload failed (HTTP {up_status}): {up_raw.decode('utf-8', errors='replace')}"
            )
        upload_data = json.loads(up_raw.decode("utf-8"))
        upload_uuid = upload_data.get("uuid")
        if not upload_uuid:
            raise ReleaseError(f"AMO upload response missing uuid: {upload_data}")
        _log(f"Upload accepted (uuid={upload_uuid}); polling AMO validation...")

        val_start = time.monotonic()
        deadline = val_start + UPLOAD_POLL_TIMEOUT
        while True:
            chk_status, chk_data = _amo_json(
                "GET", f"/addons/upload/{upload_uuid}/", issuer, secret
            )
            if chk_status != 200:
                raise ReleaseError(
                    f"AMO upload poll failed (HTTP {chk_status}): {chk_data}"
                )
            if chk_data.get("processed"):
                if not chk_data.get("valid"):
                    raise ReleaseError(
                        f"AMO validation failed: {json.dumps(chk_data.get('validation', chk_data))}"
                    )
                _log("AMO validation passed.")
                log_amo_validation_warnings(chk_data.get("validation"))
                break
            if time.monotonic() >= deadline:
                raise ReleaseError("Timed out waiting for AMO upload validation.")
            elapsed_val = int(time.monotonic() - val_start)
            _log(f"AMO validation still in progress ({elapsed_val}s/{UPLOAD_POLL_TIMEOUT}s)...")
            time.sleep(UPLOAD_POLL_INTERVAL)

        # 3. Attach upload to existing add-on, or create if brand-new Gecko ID.
        _log(f"Submitting version {version} for {gecko_id}...")
        ver_status, ver_data = _amo_json(
            "POST",
            f"/addons/addon/{encoded_id}/versions/",
            issuer,
            secret,
            json_body={"upload": upload_uuid},
        )
        if ver_status == 404:
            _log(f"Add-on {gecko_id} not yet registered on AMO; creating new add-on entry...")
            create_status, create_data = _amo_json(
                "POST",
                "/addons/addon/",
                issuer,
                secret,
                json_body={"version": {"upload": upload_uuid}},
            )
            if create_status not in (200, 201):
                raise ReleaseError(
                    f"AMO add-on creation failed (HTTP {create_status}): {create_data}"
                )
            ver_data = _find_existing_version(encoded_id, version, issuer, secret)
            if ver_data is None:
                raise ReleaseError(
                    f"AMO add-on created, but version {version} was not found."
                )
            ver_status = 201

        if ver_status not in (200, 201) or not isinstance(ver_data, dict):
            raise ReleaseError(
                f"AMO version creation failed (HTTP {ver_status}): {ver_data}"
            )
        version_id = ver_data.get("id")
        file_status, file_url = _extract_file_info(ver_data)
        _log(f"AMO version created (id={version_id}, status={file_status}).")
        if file_status == "public" and file_url:
            _download_and_verify_xpi(file_url, issuer, secret, output_path)
            return outcome

    # 4. Poll until AMO signs the version.
    if version_id is None:
        raise ReleaseError(f"AMO version ID is missing for {gecko_id} {version}.")
    poll_target = f"/addons/addon/{encoded_id}/versions/{version_id}/"
    poll_start = time.monotonic()
    deadline = poll_start + approval_timeout
    delay = 5
    last_status = "pending"
    while True:
        if time.monotonic() >= deadline:
            raise ReleaseError(
                f"Timed out after {approval_timeout}s waiting for AMO signing approval."
            )
        elapsed_poll = int(time.monotonic() - poll_start)
        sleep_for = min(delay, max(1, int(deadline - time.monotonic())))
        _log(
            f"Waiting for AMO signing approval (status={last_status}, {elapsed_poll}s/{approval_timeout}s, next check in {sleep_for}s)..."
        )
        time.sleep(sleep_for)
        if elapsed_poll + sleep_for < 120:
            delay = min(15, delay + 5)
        else:
            delay = 30

        poll_status, poll_data = _amo_json("GET", poll_target, issuer, secret)
        if poll_status != 200 or not isinstance(poll_data, dict):
            raise ReleaseError(
                f"AMO approval poll failed (HTTP {poll_status}): {poll_data}"
            )
        file_status, file_url = _extract_file_info(poll_data)
        last_status = file_status or "unknown"
        if file_status == "public" and file_url:
            _download_and_verify_xpi(file_url, issuer, secret, output_path)
            return outcome
        if file_status in ("disabled", "rejected"):
            raise ReleaseError(
                f"AMO signing failed: version status is {file_status}."
            )


def _format_size(num_bytes: int) -> str:
    if num_bytes < 1024:
        return f"{num_bytes} B"
    if num_bytes < 1024 * 1024:
        return f"{num_bytes / 1024:.1f} KiB"
    return f"{num_bytes / (1024 * 1024):.2f} MiB"


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_chromium_update_xml(
    output_path: Path,
    app_id: str,
    version: str,
    codebase_url: str,
) -> None:
    """Write a Google Update Protocol 2.0 XML manifest for Chrome/Edge .crx."""
    xml_text = (
        "<?xml version='1.0' encoding='UTF-8'?>\n"
        "<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>\n"
        f"  <app appid={quoteattr(app_id)}>\n"
        f"    <updatecheck codebase={quoteattr(codebase_url)} version={quoteattr(version)} />\n"
        "  </app>\n"
        "</gupdate>\n"
    )
    output_path.write_text(xml_text, encoding="utf-8", newline="\n")


def write_firefox_update_json(
    output_path: Path,
    gecko_id: str,
    version: str,
    update_link: str,
    update_hash: str,
    strict_min_version: str | None,
) -> None:
    """Write a Mozilla Firefox updates.json manifest for unlisted .xpi."""
    entry: dict[str, Any] = {
        "version": version,
        "update_link": update_link,
        "update_hash": f"sha256:{update_hash}",
    }
    if strict_min_version:
        entry["applications"] = {
            "gecko": {"strict_min_version": strict_min_version}
        }
    payload = {"addons": {gecko_id: {"updates": [entry]}}}
    output_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Build and sign Hover Zoom+ Chrome/Edge .crx and Firefox .xpi assets."
    )
    parser.add_argument(
        "--source-dir",
        type=Path,
        default=ROOT,
        help="Repository directory containing extension sources to package (default: script repo root).",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("dist"),
        help="Directory to write release assets into (default: dist).",
    )
    parser.add_argument(
        "--summary-file",
        type=Path,
        default=None,
        help="Optional Markdown summary file path (e.g. $GITHUB_STEP_SUMMARY).",
    )
    parser.add_argument(
        "--repo",
        default=os.environ.get("GITHUB_REPOSITORY", "extesy/hoverzoom"),
        help="GitHub owner/repo used for auto-update URLs (default: $GITHUB_REPOSITORY or extesy/hoverzoom).",
    )
    parser.add_argument(
        "--skip-crx",
        action="store_true",
        help="Skip building/signing Chrome and Edge .crx files.",
    )
    parser.add_argument(
        "--skip-firefox",
        action="store_true",
        help="Skip building/signing Firefox .xpi file.",
    )
    args = parser.parse_args(argv)

    if shutil.which("jq") is None:
        raise ReleaseError("jq is required to build release archives.")

    source_root = args.source_dir.resolve()
    manifest = release.load_json(source_root / "manifest.json")
    version = manifest.get("version")
    if not isinstance(version, str) or not version:
        raise ReleaseError("manifest.json is missing a valid version.")

    release_tag = os.environ.get("RELEASE_TAG", "").strip()
    if release_tag:
        normalized_tag = release_tag.lstrip("v")
        if normalized_tag != version:
            print(
                f"Warning: RELEASE_TAG ({release_tag}) differs from manifest.json version ({version}).",
                file=sys.stderr,
            )

    crx_key = os.environ.get("CRX_PRIVATE_KEY", "")
    edge_key = os.environ.get("EDGE_CRX_PRIVATE_KEY", "").strip() or crx_key
    if not args.skip_crx and not crx_key.strip():
        raise ReleaseError("CRX_PRIVATE_KEY environment variable is required.")

    amo_issuer = os.environ.get("AMO_JWT_ISSUER", "").strip()
    amo_secret = os.environ.get("AMO_JWT_SECRET", "").strip()
    amo_gecko_id = os.environ.get("AMO_GECKO_ID", "").strip() or None
    amo_channel = os.environ.get("AMO_CHANNEL", "unlisted").strip() or "unlisted"
    if amo_channel not in ("unlisted", "listed"):
        raise ReleaseError(f"AMO_CHANNEL must be 'unlisted' or 'listed', got {amo_channel!r}.")
    try:
        amo_timeout = int(os.environ.get("AMO_APPROVAL_TIMEOUT", "900").strip() or "900")
    except ValueError as error:
        raise ReleaseError("AMO_APPROVAL_TIMEOUT must be an integer.") from error

    if not args.skip_firefox and (not amo_issuer or not amo_secret):
        raise ReleaseError("AMO_JWT_ISSUER and AMO_JWT_SECRET are required for Firefox signing.")

    output_dir: Path = args.output_dir
    output_dir.mkdir(parents=True, exist_ok=True)
    repo = args.repo.strip() or "extesy/hoverzoom"
    tag_for_url = release_tag or version
    encoded_tag = urllib.parse.quote(tag_for_url, safe="")
    latest_base = f"https://github.com/{repo}/releases/latest/download"
    tag_base = f"https://github.com/{repo}/releases/download/{encoded_tag}"
    _log(f"Packaging Hover Zoom+ v{version} (source={source_root}, output={output_dir})")
    summary_rows: list[tuple[str, str, str, str]] = []

    with tempfile.TemporaryDirectory(prefix=".hoverzoom-ci-") as tmp:
        workspace = Path(tmp)

        if not args.skip_crx:
            chrome_zip = release.build_variant(
                "chrome",
                workspace,
                source_root=source_root,
                update_url=f"{latest_base}/chrome-updates.xml",
            )
            chrome_crx = output_dir / "hoverzoom_chrome.crx"
            chrome_id = pack_crx3(chrome_zip, crx_key, chrome_crx, workspace)
            summary_rows.append((
                chrome_crx.name,
                _format_size(chrome_crx.stat().st_size),
                _sha256_file(chrome_crx),
                f"CRX3 ID `{chrome_id}`",
            ))
            chrome_xml = output_dir / "chrome-updates.xml"
            write_chromium_update_xml(
                chrome_xml,
                chrome_id,
                version,
                f"{tag_base}/hoverzoom_chrome.crx",
            )
            _log(f"Generated {chrome_xml.name}.")
            summary_rows.append((
                chrome_xml.name,
                _format_size(chrome_xml.stat().st_size),
                _sha256_file(chrome_xml),
                f"Auto-update manifest for `{chrome_id}`",
            ))

            edge_zip = release.build_variant(
                "edge",
                workspace,
                source_root=source_root,
                update_url=f"{latest_base}/edge-updates.xml",
            )
            edge_crx = output_dir / "hoverzoom_edge.crx"
            edge_id = pack_crx3(edge_zip, edge_key, edge_crx, workspace)
            summary_rows.append((
                edge_crx.name,
                _format_size(edge_crx.stat().st_size),
                _sha256_file(edge_crx),
                f"CRX3 ID `{edge_id}`",
            ))
            edge_xml = output_dir / "edge-updates.xml"
            write_chromium_update_xml(
                edge_xml,
                edge_id,
                version,
                f"{tag_base}/hoverzoom_edge.crx",
            )
            _log(f"Generated {edge_xml.name}.")
            summary_rows.append((
                edge_xml.name,
                _format_size(edge_xml.stat().st_size),
                _sha256_file(edge_xml),
                f"Auto-update manifest for `{edge_id}`",
            ))

        if not args.skip_firefox:
            firefox_update_url = (
                f"{latest_base}/firefox-updates.json"
                if amo_channel == "unlisted"
                else None
            )
            firefox_zip = release.build_variant(
                "firefox",
                workspace,
                gecko_id=amo_gecko_id,
                source_root=source_root,
                update_url=firefox_update_url,
                strip_firefox_headers=False,
            )
            gecko_cfg = manifest.get("browser_specific_settings", {}).get("gecko", {})
            effective_gecko_id = amo_gecko_id or gecko_cfg.get("id")
            if not isinstance(effective_gecko_id, str) or not effective_gecko_id:
                raise ReleaseError("Firefox Gecko ID could not be determined.")
            firefox_xpi = output_dir / "hoverzoom_firefox.xpi"
            amo_status = sign_firefox_xpi(
                firefox_zip,
                effective_gecko_id,
                version,
                amo_issuer,
                amo_secret,
                amo_channel,
                amo_timeout,
                firefox_xpi,
            )
            firefox_sha256 = _sha256_file(firefox_xpi)
            summary_rows.append((
                firefox_xpi.name,
                _format_size(firefox_xpi.stat().st_size),
                firefox_sha256,
                f"`{effective_gecko_id}` ({amo_status})",
            ))
            if amo_channel == "unlisted":
                firefox_json = output_dir / "firefox-updates.json"
                write_firefox_update_json(
                    firefox_json,
                    effective_gecko_id,
                    version,
                    f"{tag_base}/hoverzoom_firefox.xpi",
                    firefox_sha256,
                    gecko_cfg.get("strict_min_version"),
                )
                _log(f"Generated {firefox_json.name}.")
                summary_rows.append((
                    firefox_json.name,
                    _format_size(firefox_json.stat().st_size),
                    _sha256_file(firefox_json),
                    f"Auto-update manifest for `{effective_gecko_id}`",
                ))

    print(f"\nRelease assets built for v{version}:", flush=True)
    for name, size, sha256, details in summary_rows:
        print(f"  - {name} ({size}) sha256:{sha256} [{details}]", flush=True)

    if args.summary_file is not None:
        lines = [
            f"### Hover Zoom+ v{version} Release Assets",
            "",
            "| Asset | Size | SHA-256 | Details |",
            "| --- | --- | --- | --- |",
        ]
        for name, size, sha256, details in summary_rows:
            lines.append(f"| `{name}` | {size} | `{sha256}` | {details} |")
        args.summary_file.parent.mkdir(parents=True, exist_ok=True)
        args.summary_file.write_text("\n".join(lines) + "\n", encoding="utf-8")

    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except ReleaseError as error:
        print(f"package_release: {error}", file=sys.stderr)
        raise SystemExit(1) from error
