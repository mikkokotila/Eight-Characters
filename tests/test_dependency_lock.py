"""requirements.lock pins every package the app runs with; the Dockerfile and every gate
install exactly it. These tests keep it whole and in step with pyproject.toml, and make
sure the tests themselves run against it."""

import re
import tomllib
import unittest
from importlib import metadata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOCK = ROOT / 'requirements.lock'
PIN = re.compile(r'^([A-Za-z0-9][A-Za-z0-9._-]*)==(\d+(?:\.\d+)*)$')
REQUIREMENT = re.compile(r'^([A-Za-z0-9][A-Za-z0-9._-]*)(==|>=)(\d+(?:\.\d+)*)$')


def normalized(name: str) -> str:
    """A distribution's name as PEP 503 compares it."""
    return re.sub(r'[-_.]+', '-', name).lower()


def release(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in version.split('.'))


def pinned() -> dict[str, str]:
    """Each locked package by its normalized name, with its version. A line that is not a
    comment, a blank or an exact pin is an error."""
    pins: dict[str, str] = {}
    for number, line in enumerate(LOCK.read_text(encoding='utf-8').splitlines(), 1):
        if line == '' or line.startswith('#'):
            continue
        match = PIN.fullmatch(line)
        if match is None:
            raise AssertionError(
                f'requirements.lock:{number} is not an exact pin: {line!r}'
            )
        name = normalized(match[1])
        if name in pins:
            raise AssertionError(f'requirements.lock:{number} pins {name} twice')
        pins[name] = match[2]
    return pins


class TestDependencyLock(unittest.TestCase):
    def test_every_dependency_is_locked_at_a_version_it_allows(self) -> None:
        pins = pinned()
        project = tomllib.loads((ROOT / 'pyproject.toml').read_text(encoding='utf-8'))
        for requirement in project['project']['dependencies']:
            with self.subTest(requirement):
                match = REQUIREMENT.fullmatch(requirement)
                self.assertIsNotNone(
                    match, f'{requirement!r}: only == and >= are checked here'
                )
                assert match is not None
                name, operator, version = normalized(match[1]), match[2], match[3]
                self.assertIn(name, pins, f'{name} is not in requirements.lock')
                if operator == '==':
                    self.assertEqual(pins[name], version)
                else:
                    self.assertGreaterEqual(release(pins[name]), release(version))

    def test_the_tests_run_against_the_locked_versions(self) -> None:
        for name, version in pinned().items():
            with self.subTest(name):
                self.assertEqual(metadata.version(name), version)


if __name__ == '__main__':
    unittest.main()
