"""Generate user-focused GitHub Release notes for Muan."""
from __future__ import annotations

import argparse
from pathlib import Path
import re
import subprocess
import sys

from tool.release.release_extension import release_version


ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / ".github" / "release-template.md"
REPOSITORY = "Gas-nontachai/muan"


def changes_for_version(version: str) -> str:
    path = ROOT / "CHANGELOG.md"
    if not path.is_file():
        raise ValueError("CHANGELOG.md is missing")
    changelog = path.read_text(encoding="utf-8")
    headings = list(re.finditer(r"^##[ \t]+(.+)$", changelog, re.MULTILINE))
    matching = [
        index for index, heading in enumerate(headings)
        if re.fullmatch(
            rf"\[{re.escape(version)}\](?:[ \t]+-[ \t]+\d{{4}}-\d{{2}}-\d{{2}})?[ \t]*",
            heading.group(1),
        )
    ]
    if not matching:
        raise ValueError(f"CHANGELOG.md has no entry for {version}")
    if len(matching) != 1:
        raise ValueError(f"CHANGELOG.md has duplicate entries for {version}")
    index = matching[0]
    end = headings[index + 1].start() if index + 1 < len(headings) else len(changelog)
    changes = changelog[headings[index].end():end].strip()
    # Empty category headings and editorial comments are not release details.
    content = re.sub(r"<!--[\s\S]*?-->", "", changes)
    content = re.sub(r"^#{3,6}[ \t]+.*$", "", content, flags=re.MULTILINE)
    if not content.strip():
        raise ValueError(f"CHANGELOG.md entry for {version} is empty")
    return changes


def previous_tag(tag: str) -> str | None:
    current_version = tuple(map(int, release_version(tag).split(".")))
    result = subprocess.run(
        ["git", "tag", "--list", "v*"],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    candidates = []
    for candidate in result.stdout.splitlines():
        try:
            version = tuple(map(int, release_version(candidate).split(".")))
        except ValueError:
            continue
        if version < current_version:
            candidates.append((version, candidate))
    return max(candidates, default=(None, None))[1]


def render_notes(tag: str, prior_tag: str | None = None) -> str:
    version = release_version(tag)
    if prior_tag is None:
        prior_tag = previous_tag(tag)
    elif prior_tag and tuple(map(int, release_version(prior_tag).split("."))) >= tuple(
        map(int, version.split("."))
    ):
        raise ValueError("Previous release tag must have a lower version")

    apk_filename = f"Muan-{tag}.apk"
    zip_filename = f"Muan-{tag}.zip"
    release_url = f"https://github.com/{REPOSITORY}/releases/download/{tag}"
    if prior_tag:
        changelog_url = (
            f"https://github.com/{REPOSITORY}/compare/{prior_tag}...{tag}"
        )
    else:
        changelog_url = f"https://github.com/{REPOSITORY}/commits/{tag}"
    changes = changes_for_version(version)

    template = TEMPLATE.read_text(encoding="utf-8")
    values = {
        "VERSION": version,
        "TAG": tag,
        "BRANDING_URL": f"https://raw.githubusercontent.com/{REPOSITORY}/{tag}/docs/branding",
        "README_URL": f"https://github.com/{REPOSITORY}/blob/{tag}/README.md",
        "APK_FILENAME": apk_filename,
        "ZIP_FILENAME": zip_filename,
        "APK_URL": f"{release_url}/{apk_filename}",
        "TV_APK_FILENAME": f"Muan-TV-{tag}.apk",
        "TV_APK_URL": f"{release_url}/Muan-TV-{tag}.apk",
        "ZIP_URL": f"{release_url}/{zip_filename}",
        "CHANGES": changes,
        "CHANGELOG_URL": changelog_url,
    }
    for key, value in values.items():
        template = template.replace(f"${{{key}}}", value)
    if "${" in template:
        raise ValueError("Release notes template contains an unresolved value")
    return template


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tag", help="Release tag in vX.Y.Z format")
    parser.add_argument(
        "--previous-tag",
        help="Previous release tag; inferred from repository tags when omitted",
    )
    parser.add_argument("--output", type=Path, help="Write notes to a file instead of stdout")
    args = parser.parse_args()
    try:
        notes = render_notes(args.tag, args.previous_tag)
    except (ValueError, OSError) as error:
        parser.error(str(error))
    if args.output:
        args.output.write_text(notes, encoding="utf-8")
    else:
        sys.stdout.write(notes)


if __name__ == "__main__":
    main()
