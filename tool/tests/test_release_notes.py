from contextlib import contextmanager
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from tool.release.generate_release_notes import render_notes


@contextmanager
def changelog_source(text):
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        if text is not None:
            (root / "CHANGELOG.md").write_text(text, encoding="utf-8")
        with patch("tool.release.generate_release_notes.ROOT", root):
            yield


class ReleaseNotesTests(unittest.TestCase):
    def test_initial_release_uses_authored_entry_and_commit_link(self):
        with changelog_source("## [1.0.0]\n### Added\n- Initial Android release.\n"):
            notes = render_notes("v1.0.0", prior_tag="")
        self.assertIn("# Muan v1.0.0", notes)
        self.assertIn("- Initial Android release.", notes)
        self.assertIn("/commits/v1.0.0", notes)
        self.assertNotIn("${", notes)

    def test_historical_release_includes_only_its_changes(self):
        expected = {
            "v1.2.0": "Spotify in the website catalog",
            "v1.2.1": "Local website usage statistics",
            "v1.2.2": "Keep valid saved pages available",
            "v1.2.3": "Detect and control compatible media players inside iframes",
        }
        for tag, text in expected.items():
            with self.subTest(tag=tag):
                notes = render_notes(tag, prior_tag="v1.1.10")
                self.assertIn(f"# Muan {tag}", notes)
                self.assertIn(text, notes)
                self.assertIn(f"/compare/v1.1.10...{tag}", notes)
                self.assertNotIn("Show release changes in the in-app update dialog", notes)
                for other_tag, other_text in expected.items():
                    if tag != other_tag:
                        self.assertNotIn(other_text, notes)
                self.assertNotIn("Movie.exe", notes)
                self.assertNotIn("${", notes)

    def test_downloads_images_and_collapsed_installation_use_requested_tag(self):
        notes = render_notes("v1.2.3", prior_tag="v1.2.2")
        for filename in ("Muan-v1.2.3.apk", "Muan-TV-v1.2.3.apk", "Muan-v1.2.3.zip"):
            self.assertIn(f"releases/download/v1.2.3/{filename}", notes)
            self.assertNotIn(f"`{filename}`", notes)
        self.assertIn("/v1.2.3/docs/branding/hero.svg", notes)
        self.assertIn("/blob/v1.2.3/README.md", notes)
        self.assertEqual(notes.count('/download.svg"'), 3)
        self.assertEqual(notes.count('<details>'), 3)
        self.assertEqual(notes.count('</details>'), 3)

    def test_section_boundaries_dates_and_app_markers(self):
        with changelog_source(
            "# Changelog\n## [Unreleased]\n- Future work.\n"
            "## [1.2.4] - 2026-12-11\n### Fixed\n- Selected fix.\n"
            "## [1.2.3]\n- Older work.\n"
        ):
            notes = render_notes("v1.2.4", prior_tag="v1.2.3")
        self.assertIn(
            "<!-- muan:changes:start -->\n### Fixed\n- Selected fix.\n<!-- muan:changes:end -->",
            notes,
        )
        self.assertNotIn("Future work", notes)
        self.assertNotIn("Older work", notes)
        self.assertNotIn("## [1.2.4]", notes)

    def test_missing_changelog_or_version_fails_without_fallback(self):
        for source, message in [(None, "missing"), ("## [Unreleased]\n- Future work.\n", "no entry")]:
            with self.subTest(source=source), changelog_source(source):
                with self.assertRaisesRegex(ValueError, message):
                    render_notes("v1.2.4", prior_tag="v1.2.3")

    def test_empty_entry_fails_even_with_unreleased_or_neighbor_details(self):
        for content in ("", " \n", "### Fixed\n", "<!-- Write notes later -->\n### Added\n"):
            with self.subTest(content=content), changelog_source(
                f"## [Unreleased]\n- Future work.\n## [1.2.4]\n{content}\n## [1.2.3]\n- Old fix.\n"
            ):
                with self.assertRaisesRegex(ValueError, "empty"):
                    render_notes("v1.2.4", prior_tag="v1.2.3")

    def test_duplicate_version_fails_including_dated_heading(self):
        with changelog_source(
            "## [1.2.4]\n- First fix.\n## [1.2.4] - 2026-12-11\n- Second fix.\n"
        ):
            with self.assertRaisesRegex(ValueError, "duplicate"):
                render_notes("v1.2.4", prior_tag="v1.2.3")

    def test_invalid_or_non_prior_tags_are_rejected(self):
        for tag in ("1.0.0", "v1.2", "v1.0.0-beta"):
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                render_notes(tag, prior_tag="")
        with self.assertRaisesRegex(ValueError, "lower version"):
            render_notes("v1.2.3", prior_tag="v1.2.3")


if __name__ == "__main__":
    unittest.main()
