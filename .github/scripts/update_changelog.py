# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///

"""Generate and prepend a release section in CHANGELOG.md from GitHub issues, PRs, and direct commits."""

from __future__ import annotations

import argparse
import http.client
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

EXCLUDE_LABELS = {
    "duplicate",
    "question",
    "invalid",
    "wontfix",
    "cannot reproduce",
    "stale",
}
EXCLUDE_STATE_REASONS = {"not_planned", "duplicate"}
ENHANCEMENT_LABELS = {"enhancement", "type: enhancement"}
BUG_LABELS = {"bug", "update existing plugin"}
USER_FACING_PREFIXES = ("plugins/", "js/", "html/", "css/", "_locales/", "images/")
USER_FACING_FILES = {"manifest.json", "ruleset.json"}

GITHUB_API_BASE = "https://api.github.com"
HTTP_TIMEOUT = 30
MAX_RETRIES = 3

_ISSUE_REF_RE = re.compile(r"#(\d+)")
_RELEASE_SUBJECT_RE = re.compile(r"^Release\s+\d+\.\d+", re.IGNORECASE)
_SKIP_CHANGELOG_RE = re.compile(r"\[(?:skip changelog|changelog skip)\]", re.IGNORECASE)


def _run_git(args: list[str], cwd: Path) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=cwd,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    return proc.stdout.strip()


def _parse_iso(ts: str) -> datetime:
    return datetime.fromisoformat(ts.strip()).astimezone(timezone.utc)


def _escape_title(text: str) -> str:
    return text.replace("[", r"\[").replace("]", r"\]").strip()


def _resolve_token() -> str | None:
    for var in ("GH_TOKEN", "GITHUB_TOKEN"):
        value = os.environ.get(var, "").strip()
        if value:
            return value
    if shutil.which("gh"):
        try:
            proc = subprocess.run(
                ["gh", "auth", "token"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                timeout=10,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                return proc.stdout.strip()
        except (OSError, subprocess.TimeoutExpired):
            pass
    return None


def _github_get_json(url: str, token: str | None) -> Any:
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "hoverzoom-update-changelog",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"

    last_err: Exception | None = None
    for attempt in range(1, MAX_RETRIES + 1):
        req = urllib.request.Request(url, headers=headers, method="GET")
        try:
            with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            body = err.read().decode("utf-8", errors="replace")[:500]
            if err.code == 429 or 500 <= err.code < 600:
                last_err = RuntimeError(f"GitHub API HTTP {err.code} for {url}: {body}")
                if attempt < MAX_RETRIES:
                    time.sleep(2 * attempt)
                    continue
            raise RuntimeError(f"GitHub API HTTP {err.code} for {url}: {body}") from err
        except (urllib.error.URLError, TimeoutError, http.client.HTTPException, OSError) as err:
            last_err = RuntimeError(f"GitHub API request failed for {url}: {err}")
            if attempt < MAX_RETRIES:
                time.sleep(2 * attempt)
                continue
    raise last_err or RuntimeError(f"GitHub API request failed for {url}")


def _label_names(item: dict[str, Any]) -> set[str]:
    names: set[str] = set()
    for lbl in item.get("labels") or []:
        if isinstance(lbl, dict) and isinstance(lbl.get("name"), str):
            names.add(lbl["name"].strip().lower())
    return names


def fetch_closed_issues(
    repo: str,
    since_dt: datetime,
    until_dt: datetime | None,
    token: str | None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    since_param = urllib.parse.quote(since_dt.isoformat().replace("+00:00", "Z"), safe="")
    enhancements: list[dict[str, Any]] = []
    bugs: list[dict[str, Any]] = []
    closed_issues: list[dict[str, Any]] = []

    page = 1
    while True:
        url = (
            f"{GITHUB_API_BASE}/repos/{repo}/issues"
            f"?state=closed&since={since_param}&sort=updated&direction=desc&per_page=100&page={page}"
        )
        items = _github_get_json(url, token)
        if not isinstance(items, list) or not items:
            break

        for issue in items:
            if not isinstance(issue, dict) or "pull_request" in issue:
                continue
            closed_at_raw = issue.get("closed_at")
            if not closed_at_raw:
                continue
            closed_at = _parse_iso(closed_at_raw)
            if closed_at <= since_dt:
                continue
            if until_dt is not None and closed_at > until_dt:
                continue
            state_reason = (issue.get("state_reason") or "").strip().lower()
            if state_reason in EXCLUDE_STATE_REASONS:
                continue
            labels = _label_names(issue)
            if labels & EXCLUDE_LABELS:
                continue

            if labels & ENHANCEMENT_LABELS:
                enhancements.append(issue)
            elif labels & BUG_LABELS:
                bugs.append(issue)
            else:
                closed_issues.append(issue)

        if len(items) < 100:
            break
        page += 1

    enhancements.sort(key=lambda x: x["number"], reverse=True)
    bugs.sort(key=lambda x: x["number"], reverse=True)
    closed_issues.sort(key=lambda x: x["number"], reverse=True)
    return enhancements, bugs, closed_issues


def fetch_merged_prs(
    repo: str,
    since_dt: datetime,
    until_dt: datetime | None,
    token: str | None,
    base_branch: str = "master",
) -> list[dict[str, Any]]:
    merged: list[dict[str, Any]] = []
    page = 1
    while True:
        url = (
            f"{GITHUB_API_BASE}/repos/{repo}/pulls"
            f"?state=closed&sort=updated&direction=desc&per_page=100&page={page}"
        )
        items = _github_get_json(url, token)
        if not isinstance(items, list) or not items:
            break

        oldest_updated: datetime | None = None
        for pr in items:
            if not isinstance(pr, dict):
                continue
            updated_raw = pr.get("updated_at")
            if updated_raw:
                updated_dt = _parse_iso(updated_raw)
                if oldest_updated is None or updated_dt < oldest_updated:
                    oldest_updated = updated_dt

            merged_at_raw = pr.get("merged_at")
            if not merged_at_raw:
                continue
            merged_at = _parse_iso(merged_at_raw)
            if merged_at <= since_dt:
                continue
            if until_dt is not None and merged_at > until_dt:
                continue
            base_ref = (pr.get("base") or {}).get("ref")
            if base_ref != base_branch:
                continue
            if _label_names(pr) & EXCLUDE_LABELS:
                continue
            merged.append(pr)

        if len(items) < 100 or (oldest_updated is not None and oldest_updated < since_dt):
            break
        page += 1

    merged.sort(key=lambda x: x["number"], reverse=True)
    return merged


def collect_direct_commits(
    repo_root: Path,
    prev_tag: str,
    head_ref: str,
    included_numbers: set[int],
) -> list[tuple[str, str]]:
    raw = _run_git(
        ["log", f"{prev_tag}..{head_ref}", "--first-parent", "--no-merges", "--name-only", "--format=%x1e%H%x1f%s%x1f%b%x1f"],
        repo_root,
    )
    if not raw:
        return []

    direct: list[tuple[str, str]] = []
    for record in raw.split("\x1e"):
        record = record.strip()
        if not record:
            continue
        parts = record.split("\x1f", 3)
        sha = parts[0].strip()
        subject = parts[1].strip() if len(parts) > 1 else ""
        body = parts[2].strip() if len(parts) > 2 else ""
        files_out = parts[3] if len(parts) > 3 else ""
        if not sha or not subject:
            continue
        if _RELEASE_SUBJECT_RE.match(subject):
            continue
        if _SKIP_CHANGELOG_RE.search(subject) or _SKIP_CHANGELOG_RE.search(body):
            continue

        refs = {int(m) for m in _ISSUE_REF_RE.findall(f"{subject}\n{body}")}
        if refs & included_numbers:
            continue

        changed_files = [line.strip().replace("\\", "/") for line in files_out.splitlines() if line.strip()]
        if not any(
            f in USER_FACING_FILES or f.startswith(USER_FACING_PREFIXES)
            for f in changed_files
        ):
            continue

        direct.append((sha, subject))

    return direct


def render_section(
    repo: str,
    version: str,
    prev_tag: str,
    release_date: str,
    enhancements: list[dict[str, Any]],
    bugs: list[dict[str, Any]],
    closed_issues: list[dict[str, Any]],
    merged_prs: list[dict[str, Any]],
    direct_commits: list[tuple[str, str]],
) -> tuple[str, str]:
    header = f"## [{version}](https://github.com/{repo}/tree/{version}) ({release_date})"
    body_lines: list[str] = [
        f"[Full Changelog](https://github.com/{repo}/compare/{prev_tag}...{version})"
    ]

    def add_issue_group(heading: str, items: list[dict[str, Any]]) -> None:
        if not items:
            return
        body_lines.extend(["", f"**{heading}**", ""])
        for item in items:
            title = _escape_title(item["title"])
            num = item["number"]
            url = item["html_url"]
            body_lines.append(f"- {title} [\\#{num}]({url})")

    add_issue_group("Implemented enhancements:", enhancements)
    add_issue_group("Fixed bugs:", bugs)
    add_issue_group("Closed issues:", closed_issues)

    if merged_prs:
        body_lines.extend(["", "**Merged pull requests:**", ""])
        for pr in merged_prs:
            title = _escape_title(pr["title"])
            num = pr["number"]
            url = pr["html_url"]
            user = pr.get("user") or {}
            author = user.get("login") or "unknown"
            author_url = user.get("html_url") or f"https://github.com/{author}"
            body_lines.append(f"- {title} [\\#{num}]({url}) ([{author}]({author_url}))")

    if direct_commits:
        body_lines.extend(["", "**Other changes:**", ""])
        for sha, subject in direct_commits:
            title = _escape_title(subject)
            body_lines.append(f"- {title} ([{sha[:7]}](https://github.com/{repo}/commit/{sha}))")

    body = "\n".join(body_lines)
    section = f"{header}\n\n{body}"
    return section, body


def update_changelog_file(changelog_path: Path, version: str, section: str) -> bool:
    if not changelog_path.is_file():
        newline = "\n"
        updated = f"# Changelog\n\n{section}\n"
        with changelog_path.open("w", encoding="utf-8", newline=newline) as handle:
            handle.write(updated)
        return True

    with changelog_path.open("r", encoding="utf-8", newline="") as handle:
        raw = handle.read()

    newline = "\r\n" if "\r\n" in raw else "\n"
    content = raw.replace("\r\n", "\n")

    existing_re = re.compile(
        rf"^## \[{re.escape(version)}\].*?(?=^## \[|\Z)",
        re.MULTILINE | re.DOTALL,
    )
    if existing_re.search(content):
        new_content = existing_re.sub(lambda _m: f"{section}\n\n", content, count=1)
        new_content = new_content.rstrip("\n") + "\n"
    else:
        heading_match = re.match(r"^(# Changelog\n+)", content)
        if heading_match:
            pos = heading_match.end()
            new_content = content[:pos] + f"{section}\n\n" + content[pos:]
        else:
            new_content = f"# Changelog\n\n{section}\n\n{content.lstrip()}"

    if new_content == content:
        return False

    with changelog_path.open("w", encoding="utf-8", newline=newline) as handle:
        handle.write(new_content)
    return True


def _resolve_prev_tag(repo_root: Path, head_ref: str, version: str) -> str:
    tag = _run_git(["describe", "--tags", "--abbrev=0", head_ref], repo_root)
    if tag == version:
        tag = _run_git(["describe", "--tags", "--abbrev=0", f"{head_ref}^"], repo_root)
    return tag


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Update CHANGELOG.md with closed issues, merged PRs, and user-facing direct commits."
    )
    parser.add_argument("--version", default="", help="Target release version (default: manifest.json version).")
    parser.add_argument(
        "--repo",
        default=os.environ.get("GITHUB_REPOSITORY", "extesy/hoverzoom"),
        help="GitHub owner/repo (default: $GITHUB_REPOSITORY or extesy/hoverzoom).",
    )
    parser.add_argument("--prev-tag", default="", help="Previous release tag (default: auto-detected via git describe).")
    parser.add_argument("--head-ref", default="HEAD", help="Head git ref for commits (default: HEAD).")
    parser.add_argument("--date", default="", help="Release date YYYY-MM-DD (default: head commit date or today UTC).")
    parser.add_argument("--changelog", type=Path, default=None, help="Path to CHANGELOG.md (default: <repo-root>/CHANGELOG.md).")
    parser.add_argument("--notes-out", type=Path, default=None, help="Optional output file for GitHub Release body.")
    parser.add_argument("--dry-run", action="store_true", help="Print generated section without modifying CHANGELOG.md.")
    args = parser.parse_args(argv)

    repo_root = Path(_run_git(["rev-parse", "--show-toplevel"], Path.cwd()))
    version = args.version.strip().lstrip("vV")
    if not version:
        manifest = json.loads((repo_root / "manifest.json").read_text(encoding="utf-8"))
        version = manifest["version"]

    prev_tag = args.prev_tag.strip() or _resolve_prev_tag(repo_root, args.head_ref, version)
    since_dt = _parse_iso(_run_git(["log", "-1", "--format=%cI", prev_tag], repo_root))
    until_dt = (
        _parse_iso(_run_git(["log", "-1", "--format=%cI", args.head_ref], repo_root))
        if args.head_ref != "HEAD"
        else None
    )
    release_date = args.date.strip() or (
        _run_git(["log", "-1", "--format=%cs", args.head_ref], repo_root)
        if args.head_ref != "HEAD"
        else datetime.now(timezone.utc).strftime("%Y-%m-%d")
    )

    token = _resolve_token()
    enhancements, bugs, closed_issues = fetch_closed_issues(args.repo, since_dt, until_dt, token)
    merged_prs = fetch_merged_prs(args.repo, since_dt, until_dt, token)

    included_numbers = {item["number"] for item in (*enhancements, *bugs, *closed_issues, *merged_prs)}
    direct_commits = collect_direct_commits(repo_root, prev_tag, args.head_ref, included_numbers)

    section, body = render_section(
        repo=args.repo,
        version=version,
        prev_tag=prev_tag,
        release_date=release_date,
        enhancements=enhancements,
        bugs=bugs,
        closed_issues=closed_issues,
        merged_prs=merged_prs,
        direct_commits=direct_commits,
    )

    print(
        f"Changelog {prev_tag}...{version}: "
        f"enhancements={len(enhancements)}, bugs={len(bugs)}, "
        f"closed_issues={len(closed_issues)}, merged_prs={len(merged_prs)}, "
        f"other_commits={len(direct_commits)}",
        flush=True,
    )

    if args.notes_out is not None:
        args.notes_out.parent.mkdir(parents=True, exist_ok=True)
        args.notes_out.write_text(body + "\n", encoding="utf-8", newline="\n")

    if args.dry_run:
        print()
        print(section)
        return 0

    changelog_path = args.changelog or (repo_root / "CHANGELOG.md")
    changed = update_changelog_file(changelog_path, version, section)
    status = "Updated" if changed else "No changes needed in"
    print(f"{status} {changelog_path}.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
