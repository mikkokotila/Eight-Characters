import subprocess
import sys
import tomllib
import unittest

from tests.release_notes import CHANGELOG, ROOT, release_notes

CHANGES = """# Changelog

## 1.2.0

### Fixed
- A fix.

## 1.1.10

- An older change.

## 1.1.1
"""


class TestReleaseNotes(unittest.TestCase):
    def test_a_section_is_its_notes_without_its_heading(self) -> None:
        self.assertEqual(release_notes('1.2.0', CHANGES), '### Fixed\n- A fix.')
        self.assertEqual(release_notes('1.1.10', CHANGES), '- An older change.')

    def test_a_version_is_matched_whole(self) -> None:
        # 1.1.1 is not read as the start of 1.1.10, nor 1.2 as 1.2.0.
        with self.assertRaisesRegex(SystemExit, 'an empty section for 1.1.1'):
            release_notes('1.1.1', CHANGES)
        with self.assertRaisesRegex(SystemExit, 'no section for 1.2.'):
            release_notes('1.2', CHANGES)

    def test_the_current_version_has_its_notes(self) -> None:
        project = tomllib.loads((ROOT / 'pyproject.toml').read_text(encoding='utf-8'))
        version = project['project']['version']
        notes = subprocess.run(
            [sys.executable, '-m', 'tests.release_notes', version],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        ).stdout
        self.assertEqual(
            notes, release_notes(version, CHANGELOG.read_text(encoding='utf-8')) + '\n'
        )
        self.assertNotIn(f'## {version}', notes)


if __name__ == '__main__':
    unittest.main()
