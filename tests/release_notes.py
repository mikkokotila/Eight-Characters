"""A version's release notes: its section of CHANGELOG.md, without the heading. The
release workflow (.github/workflows/release-tag.yml) tags each version that reaches
main and gives its release these notes.

    python -m tests.release_notes VERSION

A version without a section, or with an empty one, stops with the reason: a release
is never made without its notes."""

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHANGELOG = ROOT / 'CHANGELOG.md'


def release_notes(version: str, changelog: str) -> str:
    """The section `## VERSION` of `changelog`, up to the next `## ` heading."""
    found = re.search(
        rf'^## {re.escape(version)}\n(.*?)(?=^## |\Z)',
        changelog,
        re.MULTILINE | re.DOTALL,
    )
    if found is None:
        raise SystemExit(f'CHANGELOG.md has no section for {version}.')
    notes = found.group(1).strip()
    if notes == '':
        raise SystemExit(f'CHANGELOG.md has an empty section for {version}.')
    return notes


def main() -> None:
    parser = argparse.ArgumentParser(
        description="A version's release notes: its section of CHANGELOG.md."
    )
    parser.add_argument('version')
    version = parser.parse_args().version
    sys.stdout.write(
        release_notes(version, CHANGELOG.read_text(encoding='utf-8')) + '\n'
    )


if __name__ == '__main__':
    main()
