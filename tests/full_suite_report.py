"""The nightly full browser run's report (.github/workflows/full-browser-suite.yml;
tests/browser/README.md, "The full run"). It reads what each engine's profiles
reported, writes the run's summary, and keeps the issue `fix: the full browser suite
fails on main`: a failed run opens it, or comments on it while it is open (never an
edit), marking the tests that did not fail the run before; a passing run closes it.

    python -m tests.full_suite_report REPORTS SUMMARY [--dry-run]

REPORTS holds a folder for each engine's profile, browser-run-ENGINE-PROFILE, as the
workflow's runs upload them: `exit` (the runner's exit code), `seconds`, `output.log`
and `tap/`. A run whose folder or exit code is missing stopped early, and fails the
run. SUMMARY is where this run's summary goes, which the next run compares with.
GITHUB_REPOSITORY and GITHUB_RUN_ID name the run, and gh acts with GH_TOKEN.
--dry-run files nothing: it says what it would file, in the log and on the run's page."""

import argparse
import datetime
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from tests.run_checks import PROFILES, ROOT, tap_counts

TITLE = 'fix: the full browser suite fails on main'
ENGINES = ('chromium', 'webkit')
NAMES = {'chromium': 'Chromium', 'webkit': 'WebKit'}
RUN_FOLDER = 'browser-run-{engine}-{profile}'
SUMMARY_ARTIFACT = 'full-browser-suite-summary'
# The runs on main that are full runs: nightly, and by hand.
MAIN_EVENTS = {'schedule': 'the nightly run', 'workflow_dispatch': 'a run by hand'}
COUNTED = ('tests', 'pass', 'fail', 'cancelled')
RESULT = re.compile(r'^( *)(not ok|ok) \d+ - (.*?)(?: # (SKIP|TODO).*)?$')
SUBTEST = re.compile(r'^( *)# Subtest: (.*)$')
TYPE = re.compile(r"^\s*type: '(\w+)'")
VERSION = re.compile(r"^version = '([^']+)'$", re.MULTILINE)
TAIL_LINES = 40
Json = dict[str, Any]


def results(text: str) -> list[tuple[str, str]]:
    """Every test in a TAP file, as ('describe :: test', 'ok' or 'not ok'): not the
    describes, which report the tests inside them."""
    lines = text.splitlines()
    found: list[tuple[str, str]] = []
    stack: dict[int, str] = {}
    for index, line in enumerate(lines):
        subtest = SUBTEST.match(line)
        if subtest:
            level = len(subtest[1]) // 4
            stack[level] = subtest[2]
            for deeper in [key for key in stack if key > level]:
                del stack[deeper]
            continue
        result = RESULT.match(line)
        if not result:
            continue
        level = len(result[1]) // 4
        kind = next(
            (
                typed[1]
                for following in lines[index + 1 : index + 6]
                if (typed := TYPE.match(following))
            ),
            '',
        )
        if kind != 'test':
            continue
        path = [stack[key] for key in sorted(stack) if key < level] + [result[3]]
        found.append((' :: '.join(path), result[2]))
    return found


def tail(text: str) -> str:
    return '\n'.join(text.rstrip().splitlines()[-TAIL_LINES:])


def read_run(folder: Path) -> Json:
    """One engine's profile, as its job left it: its exit code (None when it stopped
    before the runner ended), seconds, counts and failed tests, and the end of its
    output when it failed with no test to name, or the runner crashed."""
    counts = dict.fromkeys(COUNTED, 0)
    failed: list[str] = []
    tap = folder / 'tap'
    for file in sorted(tap.glob('*.tap')) if tap.is_dir() else []:
        text = file.read_text(encoding='utf-8', errors='replace')
        for key, value in tap_counts(text).items():
            if key in counts:
                counts[key] += value
        failed.extend(name for name, state in results(text) if state == 'not ok')
    code = folder / 'exit'
    exit_code = int(code.read_text(encoding='utf-8')) if code.is_file() else None
    took = folder / 'seconds'
    seconds = int(took.read_text(encoding='utf-8')) if took.is_file() else None
    passed = (
        exit_code == 0
        and counts['tests'] > 0
        and counts['fail'] == 0
        and counts['cancelled'] == 0
    )
    log = folder / 'output.log'
    said = log.read_text(encoding='utf-8', errors='replace') if log.is_file() else ''
    crashed = 'Traceback (most recent call last)' in said
    output = tail(said) if not passed and (not failed or crashed) else ''
    return dict(
        exit=exit_code,
        seconds=seconds,
        **counts,
        failed=sorted(failed),
        passed=passed,
        output=output,
    )


def read_runs(reports: Path) -> list[Json]:
    """Every engine's every profile, in order; one that left nothing stopped early."""
    return [
        dict(
            engine=engine,
            profile=profile,
            **read_run(reports / RUN_FOLDER.format(engine=engine, profile=profile)),
        )
        for engine in ENGINES
        for profile in PROFILES
    ]


def label(run: Json) -> str:
    return f'{NAMES[run["engine"]]} · {run["profile"]}'


def minutes(seconds: int | None) -> str:
    if seconds is None:
        return 'unknown'
    return f'{seconds // 60} min {seconds % 60} s'


def code_span(text: str) -> str:
    longest = max((len(run) for run in re.findall(r'`+', text)), default=0)
    fence = '`' * (longest + 1)
    pad = ' ' if text.startswith('`') or text.endswith('`') else ''
    return f'{fence}{pad}{text}{pad}{fence}'


def failures(summary: Json) -> set[str]:
    return {name for run in summary['runs'] for name in run['failed']}


def where(summary: Json) -> str:
    """Which branch, commit and run: 'main at `abc1234` (0.80.1), in the nightly run
    of …'. A pull request's run is a trial of the nightly one."""
    run = MAIN_EVENTS.get(summary['event'], 'a trial run')
    return (
        f'{summary["branch"]} at `{summary["commit"][:7]}` ({summary["version"]}), '
        f'in {run} of {summary["started"]}'
    )


def failure_body(summary: Json, previous: Json | None) -> str:
    lines = [
        f'The full browser suite fails on {where(summary)}: {summary["url"]}',
        '',
        '| Run | Tests | Passed | Failed | Cancelled | Time |',
        '|---|---|---|---|---|---|',
    ]
    for run in summary['runs']:
        lines.append(
            f'| {label(run)} | {run["tests"]} | {run["pass"]} | {run["fail"]} '
            f'| {run["cancelled"]} | {minutes(run["seconds"])} |'
        )
    before = None if previous is None else failures(previous)
    for run in summary['runs']:
        if run['passed']:
            continue
        lines += ['', f'**{label(run)}** failed:']
        for name in run['failed']:
            new = before is not None and name not in before
            lines.append(f'- {code_span(name)}' + (' **new**' if new else ''))
        if run['exit'] is None:
            lines.append(
                '- it stopped before the runner ended: its job left no exit code.'
            )
        elif not run['failed']:
            lines.append(f'- no test failed: the run itself exited {run["exit"]}.')
        if run['output']:
            ticks = re.findall(r'`+', run['output'])
            longest = max((len(found) for found in ticks), default=0)
            fence = '`' * max(3, longest + 1)
            lines += ['', 'The end of its output:', '', fence, run['output'], fence]
    if previous is None or before is None:
        lines += ['', 'This is the first full run on main, so nothing is marked new.']
    else:
        lines += [
            '',
            '**new** marks a test that did not fail in the run before, on '
            f'{where(previous)}.',
        ]
        again = sorted(before - failures(summary))
        if again:
            lines += ['', 'No longer failing since then:']
            lines += [f'- {code_span(name)}' for name in again]
    lines += [
        '',
        'Run it again with `python tests/run_checks.py browser --full --browser '
        'chromium` (or `webkit`), as tests/browser/README.md ("The full run") says.',
    ]
    return '\n'.join(lines) + '\n'


def passing_body(summary: Json) -> str:
    parts = [
        f'{label(run)} {run["tests"]} tests in {minutes(run["seconds"])}'
        for run in summary['runs']
    ]
    return (
        f'The full browser suite passes on {where(summary)}: '
        + ', '.join(parts)
        + f'. {summary["url"]}\n'
    )


def gh(args: list[str]) -> str:
    """Runs gh as GH_TOKEN's account; a failure raises, with what gh said."""
    done = subprocess.run(['gh', *args], capture_output=True, text=True)
    if done.returncode != 0:
        raise RuntimeError(
            f'gh {" ".join(args)} exited {done.returncode}:\n{done.stderr}'
        )
    return done.stdout


def gh_json(args: list[str]) -> Any:
    return json.loads(gh(args))


def this_run(repository: str, run_id: str) -> Json:
    return gh_json(['api', f'repos/{repository}/actions/runs/{run_id}'])


def previous_summary(repository: str, run: Json) -> Json | None:
    """The summary of main's last full run before this one (nightly, or by hand) that
    left one: None before the first."""
    earlier_runs = gh_json(
        [
            'api',
            f'repos/{repository}/actions/workflows/{run["workflow_id"]}/runs'
            '?branch=main&status=completed&per_page=100',
        ]
    )['workflow_runs']
    for earlier in earlier_runs:
        if (
            earlier['id'] == run['id']
            or earlier['event'] not in MAIN_EVENTS
            or earlier['created_at'] >= run['created_at']
        ):
            continue
        artifacts = gh_json(
            ['api', f'repos/{repository}/actions/runs/{earlier["id"]}/artifacts']
        )['artifacts']
        if not any(
            artifact['name'] == SUMMARY_ARTIFACT and not artifact['expired']
            for artifact in artifacts
        ):
            continue
        with tempfile.TemporaryDirectory() as folder:
            gh(
                [
                    'run',
                    'download',
                    str(earlier['id']),
                    '--repo',
                    repository,
                    '--name',
                    SUMMARY_ARTIFACT,
                    '--dir',
                    folder,
                ]
            )
            return json.loads((Path(folder) / 'summary.json').read_text('utf-8'))
    return None


def open_issue(repository: str) -> Json | None:
    found = gh_json(
        [
            'issue',
            'list',
            '--repo',
            repository,
            '--state',
            'open',
            '--search',
            f'"{TITLE}" in:title',
            '--json',
            'number,title,url',
        ]
    )
    matches = [issue for issue in found if issue['title'] == TITLE]
    if len(matches) > 1:
        raise RuntimeError(
            f'{len(matches)} open issues are titled {TITLE!r}: '
            + ', '.join(issue['url'] for issue in matches)
        )
    return matches[0] if matches else None


def keep_issue(
    summary: Json, previous: Json | None, repository: str, dry_run: bool
) -> tuple[str, str]:
    """Opens, comments on or closes the issue: what it did, and what it said there."""
    issue = open_issue(repository)
    if all(run['passed'] for run in summary['runs']):
        if issue is None:
            return 'No issue was open, so none was closed.', ''
        body = passing_body(summary)
        if dry_run:
            return f'Would close {issue["url"]}, commenting:', body
        gh(
            [
                'issue',
                'close',
                str(issue['number']),
                '--repo',
                repository,
                '--comment',
                body,
            ]
        )
        return f'Closed {issue["url"]}, commenting:', body
    body = failure_body(summary, previous)
    failed = sum(len(run['failed']) for run in summary['runs'])
    with tempfile.NamedTemporaryFile('w', suffix='.md', delete=False) as file:
        file.write(body)
    try:
        if issue is None:
            if dry_run:
                return f'Would open {TITLE!r} ({failed} failed):', body
            url = gh(
                [
                    'issue',
                    'create',
                    '--repo',
                    repository,
                    '--title',
                    TITLE,
                    '--body-file',
                    file.name,
                ]
            ).strip()
            return f'Opened {url} ({failed} failed):', body
        if dry_run:
            return f'Would comment on {issue["url"]} ({failed} failed):', body
        url = gh(
            [
                'issue',
                'comment',
                str(issue['number']),
                '--repo',
                repository,
                '--body-file',
                file.name,
            ]
        ).strip()
        return f'Commented on {url} ({failed} failed):', body
    finally:
        os.unlink(file.name)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('reports', type=Path, help="the runs' folders")
    parser.add_argument('summary', type=Path, help="where this run's summary goes")
    parser.add_argument(
        '--dry-run', action='store_true', help='say what it would file; file nothing'
    )
    args = parser.parse_args()
    repository = os.environ['GITHUB_REPOSITORY']
    run = this_run(repository, os.environ['GITHUB_RUN_ID'])
    version = VERSION.search((ROOT / 'pyproject.toml').read_text(encoding='utf-8'))
    if version is None:
        raise RuntimeError('pyproject.toml names no version.')
    started = datetime.datetime.fromisoformat(run['run_started_at'])
    summary: Json = dict(
        commit=run['head_sha'],
        version=version[1],
        started=f'{started:%Y-%m-%d %H:%M} UTC',
        url=run['html_url'],
        branch=run['head_branch'],
        event=run['event'],
        runs=read_runs(args.reports),
    )
    args.summary.write_text(json.dumps(summary, indent=2), encoding='utf-8')
    for each in summary['runs']:
        print(
            f'{label(each)}: {each["tests"]} tests, {each["pass"]} passed, '
            f'{each["fail"]} failed, {each["cancelled"]} cancelled, '
            f'{minutes(each["seconds"])} (exit {each["exit"]})',
            flush=True,
        )
    did, said = keep_issue(
        summary, previous_summary(repository, run), repository, args.dry_run
    )
    print(did, said, sep='\n', flush=True)
    page = os.environ.get('GITHUB_STEP_SUMMARY')
    if page:
        with open(page, 'a', encoding='utf-8') as out:
            out.write(f'{did}\n\n{said}\n')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
