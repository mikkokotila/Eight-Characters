"""The nightly full browser run's report (tests/full_suite_report.py): what it reads from
each engine's profiles, what it files, when it opens, comments on or closes the issue,
which run it compares with, and that the workflow runs what it reads."""

import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any
from unittest import mock

from tests import full_suite_report as report
from tests.run_checks import PROFILES, ROOT

WORKFLOW = ROOT / '.github' / 'workflows' / 'full-browser-suite.yml'
DESCRIBE = 'webkit / desktop / settings'

# Node's TAP for one suite's profile: a describe with a passed, a skipped and a failed
# test, the describe itself failed for the failed test inside it.
FAILED_TAP = f"""TAP version 13
# Subtest: {DESCRIBE}
    # Subtest: a chart opens
    ok 1 - a chart opens
      ---
      duration_ms: 1.5
      type: 'test'
      ...
    # Subtest: a skipped one
    ok 2 - a skipped one # SKIP
      ---
      duration_ms: 0.1
      type: 'test'
      ...
    # Subtest: Edit, then Create chart
    not ok 3 - Edit, then Create chart
      ---
      duration_ms: 35518.8
      type: 'test'
      location: 'tests/browser/profiles.mjs:37:39'
      failureType: 'testCodeFailure'
      error: 'locator.waitFor: Timeout 30000ms exceeded.'
      code: 'ERR_TEST_FAILURE'
      ...
    1..3
not ok 1 - {DESCRIBE}
  ---
  duration_ms: 35600.2
  type: 'suite'
  location: 'tests/browser/settings.test.mjs:1:1'
  failureType: 'subtestsFailed'
  error: '1 subtest failed'
  code: 'ERR_TEST_FAILURE'
  ...
1..1
# tests 3
# suites 1
# pass 2
# fail 1
# cancelled 0
# skipped 1
# todo 0
# duration_ms 35700.1
"""
PASSED_TAP = f"""TAP version 13
# Subtest: {DESCRIBE}
    # Subtest: a chart opens
    ok 1 - a chart opens
      ---
      duration_ms: 1.5
      type: 'test'
      ...
    1..1
ok 1 - {DESCRIBE}
  ---
  duration_ms: 2.0
  type: 'suite'
  ...
1..1
# tests 1
# suites 1
# pass 1
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 2.1
"""
FAILED_TEST = f'{DESCRIBE} :: Edit, then Create chart'


def write_run(
    folder: Path,
    tap: str | None,
    exit_code: int | None,
    output: str = 'Running the full browser suite in webkit.\n',
) -> Path:
    """A run's folder as its job uploads it: what is None, the job never wrote."""
    folder.mkdir(parents=True)
    if tap is not None:
        (folder / 'tap').mkdir()
        (folder / 'tap' / 'settings.desktop.2-of-2.tap').write_text(tap, 'utf-8')
    if exit_code is not None:
        (folder / 'exit').write_text(f'{exit_code}\n', 'utf-8')
        (folder / 'seconds').write_text('754\n', 'utf-8')
    (folder / 'output.log').write_text(output, 'utf-8')
    return folder


def run_of(
    engine: str = 'webkit',
    profile: str = 'desktop',
    *,
    failed: tuple[str, ...] = (),
    exit_code: int | None = 0,
    output: str = '',
) -> dict[str, Any]:
    return dict(
        engine=engine,
        profile=profile,
        exit=exit_code,
        seconds=754,
        tests=180,
        **{'pass': 180 - len(failed)},
        fail=len(failed),
        cancelled=0,
        failed=sorted(failed),
        passed=exit_code == 0 and not failed,
        output=output,
    )


def summary_of(*runs: dict[str, Any], commit: str = 'abc1234def') -> dict[str, Any]:
    return dict(
        commit=commit,
        version='0.80.1',
        started='2026-11-29 03:41 UTC',
        url='https://github.com/o/r/actions/runs/9',
        branch='main',
        event='schedule',
        runs=list(runs),
    )


class Results(unittest.TestCase):
    def test_tests_are_named_by_their_describe_and_describes_left_out(self) -> None:
        self.assertEqual(
            report.results(FAILED_TAP),
            [
                (f'{DESCRIBE} :: a chart opens', 'ok'),
                (f'{DESCRIBE} :: a skipped one', 'ok'),
                (FAILED_TEST, 'not ok'),
            ],
        )


class ReadRun(unittest.TestCase):
    def setUp(self) -> None:
        self.folder = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.folder)

    def test_a_failed_run_names_its_failed_tests(self) -> None:
        run = report.read_run(write_run(self.folder / 'run', FAILED_TAP, 1))
        self.assertEqual(
            (run['exit'], run['seconds'], run['tests'], run['pass'], run['fail']),
            (1, 754, 3, 2, 1),
        )
        self.assertEqual(run['failed'], [FAILED_TEST])
        self.assertFalse(run['passed'])
        self.assertEqual(run['output'], '')

    def test_a_run_passes_only_with_tests_run_and_none_failed(self) -> None:
        self.assertTrue(
            report.read_run(write_run(self.folder / 'a', PASSED_TAP, 0))['passed']
        )
        empty = report.read_run(write_run(self.folder / 'b', '', 0))
        self.assertFalse(empty['passed'])

    def test_a_run_that_left_nothing_stopped_early(self) -> None:
        run = report.read_run(self.folder / 'never-uploaded')
        self.assertEqual((run['exit'], run['seconds'], run['tests']), (None, None, 0))
        self.assertFalse(run['passed'])

    def test_a_run_that_failed_without_a_test_keeps_the_end_of_its_output(
        self,
    ) -> None:
        said = 'line\n' * 50 + 'The app server at http://127.0.0.1:1 exited (1)'
        run = report.read_run(write_run(self.folder / 'run', PASSED_TAP, 1, said))
        self.assertEqual(run['failed'], [])
        self.assertEqual(len(run['output'].splitlines()), report.TAIL_LINES)
        self.assertTrue(run['output'].endswith('exited (1)'))

    def test_a_crashed_runner_keeps_its_traceback_beside_its_failed_tests(
        self,
    ) -> None:
        said = 'Traceback (most recent call last):\nRuntimeError: a server stopped\n'
        run = report.read_run(write_run(self.folder / 'run', FAILED_TAP, 1, said))
        self.assertEqual(run['failed'], [FAILED_TEST])
        self.assertIn('RuntimeError: a server stopped', run['output'])


class ReadRuns(unittest.TestCase):
    def test_every_engine_and_profile_is_read_and_a_missing_one_stopped_early(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as folder:
            reports = Path(folder)
            write_run(reports / 'browser-run-chromium-desktop', PASSED_TAP, 0)
            runs = report.read_runs(reports)
        self.assertEqual(
            [(run['engine'], run['profile']) for run in runs],
            [(engine, profile) for engine in report.ENGINES for profile in PROFILES],
        )
        self.assertTrue(runs[0]['passed'])
        self.assertEqual([run['exit'] for run in runs[1:]], [None] * (len(runs) - 1))


class Bodies(unittest.TestCase):
    def test_the_first_failure_marks_nothing_new(self) -> None:
        body = report.failure_body(
            summary_of(run_of(failed=(FAILED_TEST,), exit_code=1)), None
        )
        self.assertIn(
            'The full browser suite fails on main at `abc1234` (0.80.1), in the '
            'nightly run of 2026-11-29 03:41 UTC: https://github.com/o/r/actions/runs/9',
            body,
        )
        self.assertIn('| WebKit · desktop | 180 | 179 | 1 | 0 | 12 min 34 s |', body)
        self.assertIn(f'**WebKit · desktop** failed:\n- `{FAILED_TEST}`\n', body)
        self.assertNotIn('**new**', body)
        self.assertIn('This is the first full run on main, so nothing is marked', body)

    def test_a_later_failure_marks_the_new_tests_and_those_no_longer_failing(
        self,
    ) -> None:
        before = summary_of(
            run_of(failed=('old one', 'still one'), exit_code=1), commit='0123456789'
        )
        now = summary_of(run_of(failed=('still one', 'new one'), exit_code=1))
        body = report.failure_body(now, before)
        self.assertIn('- `new one` **new**\n- `still one`\n', body)
        self.assertIn(
            '**new** marks a test that did not fail in the run before, on main at '
            '`0123456` (0.80.1), in the nightly run of 2026-11-29 03:41 UTC.',
            body,
        )
        self.assertIn('No longer failing since then:\n- `old one`', body)

    def test_a_run_that_stopped_early_says_so(self) -> None:
        stopped = run_of('chromium', 'mobile', exit_code=None)
        stopped |= {'seconds': None, 'tests': 0, 'pass': 0}
        body = report.failure_body(summary_of(run_of(), stopped), None)
        self.assertIn('| Chromium · mobile | 0 | 0 | 0 | 0 | unknown |', body)
        self.assertIn(
            '**Chromium · mobile** failed:\n'
            '- it stopped before the runner ended: its job left no exit code.',
            body,
        )
        self.assertNotIn('**WebKit · desktop** failed', body)

    def test_a_run_that_failed_without_a_test_shows_its_output(self) -> None:
        crashed = run_of(exit_code=1, output='RuntimeError: ```fenced```')
        body = report.failure_body(summary_of(crashed), None)
        self.assertIn('- no test failed: the run itself exited 1.', body)
        self.assertIn(
            'The end of its output:\n\n````\nRuntimeError: ```fenced```\n````', body
        )

    def test_a_name_with_backticks_stays_one_code_span(self) -> None:
        self.assertEqual(report.code_span('the `R` key'), '``the `R` key``')
        self.assertEqual(report.code_span('`edge`'), '`` `edge` ``')

    def test_a_pass_names_every_run(self) -> None:
        body = report.passing_body(summary_of(run_of(), run_of('chromium', 'mobile')))
        self.assertEqual(
            body,
            'The full browser suite passes on main at `abc1234` (0.80.1), in the '
            'nightly run of 2026-11-29 03:41 UTC: WebKit · desktop 180 tests in 12 '
            'min 34 s, Chromium · mobile 180 tests in 12 min 34 s. '
            'https://github.com/o/r/actions/runs/9\n',
        )

    def test_a_pull_requests_run_is_named_a_trial_on_its_branch(self) -> None:
        trial = summary_of(run_of(failed=('x',), exit_code=1)) | {
            'branch': 'ci/nightly',
            'event': 'pull_request',
        }
        self.assertIn(
            'fails on ci/nightly at `abc1234` (0.80.1), in a trial run of',
            report.failure_body(trial, None),
        )


def starts(args: list[str], start: tuple[str, ...]) -> bool:
    """Whether gh's arguments begin with these, the last one perhaps cut short (an API
    path before its query)."""
    return len(args) >= len(start) and all(
        arg == part or (index == len(start) - 1 and arg.startswith(part + '?'))
        for index, (part, arg) in enumerate(zip(start, args, strict=False))
    )


class FakeGh:
    """gh's answers by the start of its arguments, and every call it was given."""

    def __init__(self, answers: dict[tuple[str, ...], Any]) -> None:
        self.answers = answers
        self.calls: list[list[str]] = []

    def __call__(self, args: list[str]) -> str:
        self.calls.append(args)
        for start, answer in self.answers.items():
            if starts(args, start):
                return answer(args) if callable(answer) else answer
        raise AssertionError(f'gh was not expected to run: {args}')

    def ran(self, *start: str) -> list[list[str]]:
        return [call for call in self.calls if starts(call, start)]


ISSUE = {'number': 7, 'title': report.TITLE, 'url': 'https://github.com/o/r/issues/7'}


class KeepIssue(unittest.TestCase):
    failing = summary_of(run_of(failed=(FAILED_TEST,), exit_code=1))
    passing = summary_of(run_of())

    def keep(
        self, summary: dict[str, Any], open_issues: list[dict[str, Any]], dry: bool
    ) -> tuple[FakeGh, tuple[str, str]]:
        gh = FakeGh(
            {
                ('issue', 'list'): json.dumps(open_issues),
                ('issue', 'create'): 'https://github.com/o/r/issues/8\n',
                ('issue', 'comment'): 'https://github.com/o/r/issues/7#c1\n',
                ('issue', 'close'): '',
            }
        )
        with mock.patch.object(report, 'gh', gh):
            said = report.keep_issue(summary, None, 'o/r', dry)
        return gh, said

    def test_a_failure_with_no_issue_open_opens_one(self) -> None:
        gh, (did, body) = self.keep(self.failing, [], dry=False)
        [create] = gh.ran('issue', 'create')
        self.assertEqual(create[create.index('--title') + 1], report.TITLE)
        self.assertEqual(did, 'Opened https://github.com/o/r/issues/8 (1 failed):')
        self.assertIn(FAILED_TEST, body)

    def test_a_failure_with_the_issue_open_comments_and_never_edits(self) -> None:
        gh, (did, _) = self.keep(self.failing, [ISSUE], dry=False)
        self.assertEqual(len(gh.ran('issue', 'comment', '7')), 1)
        self.assertEqual(gh.ran('issue', 'edit') + gh.ran('issue', 'create'), [])
        self.assertTrue(did.startswith('Commented on https://github.com/o/r/issues/7'))

    def test_a_pass_closes_the_open_issue_saying_so(self) -> None:
        gh, (did, body) = self.keep(self.passing, [ISSUE], dry=False)
        [close] = gh.ran('issue', 'close', '7')
        self.assertEqual(close[close.index('--comment') + 1], body)
        self.assertEqual(did, 'Closed https://github.com/o/r/issues/7, commenting:')

    def test_a_pass_with_no_issue_open_files_nothing(self) -> None:
        gh, (did, _) = self.keep(self.passing, [], dry=False)
        self.assertEqual(gh.calls, [gh.ran('issue', 'list')[0]])
        self.assertEqual(did, 'No issue was open, so none was closed.')

    def test_a_dry_run_only_reads(self) -> None:
        for summary, issues in [
            (self.failing, []),
            (self.failing, [ISSUE]),
            (self.passing, [ISSUE]),
        ]:
            gh, (did, body) = self.keep(summary, issues, dry=True)
            self.assertEqual([call[:2] for call in gh.calls], [['issue', 'list']])
            self.assertTrue(did.startswith('Would '))
            self.assertNotEqual(body, '')

    def test_another_issue_with_a_longer_title_is_not_the_issue(self) -> None:
        other = ISSUE | {'number': 3, 'title': report.TITLE + ' in WebKit'}
        gh, _ = self.keep(self.failing, [other], dry=False)
        self.assertEqual(len(gh.ran('issue', 'create')), 1)

    def test_two_open_issues_stop_the_report(self) -> None:
        with self.assertRaisesRegex(RuntimeError, '2 open issues are titled'):
            self.keep(self.failing, [ISSUE, ISSUE | {'number': 9}], dry=False)


THIS_RUN = {
    'id': 50,
    'workflow_id': 11,
    'event': 'schedule',
    'created_at': '2026-11-29T03:41:05Z',
    'run_started_at': '2026-11-29T03:41:09Z',
    'head_sha': 'abc1234def',
    'head_branch': 'main',
    'html_url': 'https://github.com/o/r/actions/runs/50',
}


def earlier(run_id: int, event: str, created_at: str) -> dict[str, Any]:
    return {'id': run_id, 'event': event, 'created_at': created_at}


def artifacts(*names: str, expired: bool = False) -> str:
    return json.dumps(
        {'artifacts': [{'name': name, 'expired': expired} for name in names]}
    )


def downloads(summary: dict[str, Any]) -> Any:
    def download(args: list[str]) -> str:
        folder = Path(args[args.index('--dir') + 1])
        (folder / 'summary.json').write_text(json.dumps(summary), 'utf-8')
        return ''

    return download


class PreviousSummary(unittest.TestCase):
    def test_mains_last_full_run_that_left_a_summary_is_compared_with(self) -> None:
        kept = summary_of(run_of(failed=('old',), exit_code=1), commit='9999999')
        gh = FakeGh(
            {
                ('api', 'repos/o/r/actions/workflows/11/runs'): json.dumps(
                    {
                        'workflow_runs': [
                            earlier(51, 'schedule', '2026-11-30T03:41:00Z'),
                            THIS_RUN,
                            earlier(49, 'pull_request', '2026-11-28T20:00:00Z'),
                            earlier(48, 'schedule', '2026-11-28T03:41:00Z'),
                            earlier(47, 'workflow_dispatch', '2026-11-27T12:00:00Z'),
                            earlier(46, 'schedule', '2026-11-27T03:41:00Z'),
                        ]
                    }
                ),
                ('api', 'repos/o/r/actions/runs/48/artifacts'): artifacts(
                    'browser-run-webkit-desktop'
                ),
                ('api', 'repos/o/r/actions/runs/47/artifacts'): artifacts(
                    report.SUMMARY_ARTIFACT
                ),
                ('run', 'download', '47'): downloads(kept),
            }
        )
        with mock.patch.object(report, 'gh', gh):
            found = report.previous_summary('o/r', THIS_RUN)
        self.assertEqual(found, kept)
        self.assertIn('?branch=main&status=completed', gh.ran('api')[0][1])
        self.assertEqual(gh.ran('api', 'repos/o/r/actions/runs/46/artifacts'), [])

    def test_an_expired_summary_is_passed_over_and_none_before_is_the_first(
        self,
    ) -> None:
        gh = FakeGh(
            {
                ('api', 'repos/o/r/actions/workflows/11/runs'): json.dumps(
                    {'workflow_runs': [earlier(40, 'schedule', '2026-08-01T03:41:00Z')]}
                ),
                ('api', 'repos/o/r/actions/runs/40/artifacts'): artifacts(
                    report.SUMMARY_ARTIFACT, expired=True
                ),
            }
        )
        with mock.patch.object(report, 'gh', gh):
            self.assertIsNone(report.previous_summary('o/r', THIS_RUN))


class Main(unittest.TestCase):
    def test_a_failed_nightly_run_writes_its_summary_and_opens_the_issue(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as folder:
            reports = Path(folder) / 'reports'
            write_run(reports / 'browser-run-webkit-desktop', FAILED_TAP, 1)
            for engine in report.ENGINES:
                for profile in PROFILES:
                    if (engine, profile) != ('webkit', 'desktop'):
                        write_run(
                            reports / f'browser-run-{engine}-{profile}', PASSED_TAP, 0
                        )
            page = Path(folder) / 'page.md'
            gh = FakeGh(
                {
                    ('api', 'repos/o/r/actions/runs/50'): json.dumps(THIS_RUN),
                    ('api', 'repos/o/r/actions/workflows/11/runs'): json.dumps(
                        {'workflow_runs': [THIS_RUN]}
                    ),
                    ('issue', 'list'): '[]',
                    ('issue', 'create'): 'https://github.com/o/r/issues/8\n',
                }
            )
            environment = {
                'GITHUB_REPOSITORY': 'o/r',
                'GITHUB_RUN_ID': '50',
                'GITHUB_STEP_SUMMARY': str(page),
            }
            summary = Path(folder) / 'summary.json'
            with (
                mock.patch.object(report, 'gh', gh),
                mock.patch.dict(os.environ, environment),
                mock.patch.object(sys, 'argv', ['r', str(reports), str(summary)]),
                mock.patch('builtins.print'),
            ):
                self.assertEqual(report.main(), 0)
            kept = json.loads(summary.read_text('utf-8'))
            said = page.read_text('utf-8')
        self.assertEqual(
            (kept['commit'], kept['started'], kept['branch'], kept['event']),
            ('abc1234def', '2026-11-29 03:41 UTC', 'main', 'schedule'),
        )
        self.assertEqual(
            [run['passed'] for run in kept['runs']], [True, True, False, True]
        )
        self.assertEqual(len(gh.ran('issue', 'create')), 1)
        self.assertTrue(said.startswith('Opened https://github.com/o/r/issues/8'))
        self.assertIn(FAILED_TEST, said)


class TheWorkflow(unittest.TestCase):
    text = WORKFLOW.read_text(encoding='utf-8')

    def test_it_runs_every_engine_and_profile_the_report_reads(self) -> None:
        self.assertIn(f'browser: [{", ".join(report.ENGINES)}]', self.text)
        self.assertIn(f'profile: [{", ".join(PROFILES)}]', self.text)

    def test_its_artifacts_are_the_ones_the_report_reads(self) -> None:
        folder = report.RUN_FOLDER.format(
            engine='${{ matrix.browser }}', profile='${{ matrix.profile }}'
        )
        self.assertIn(f'name: {folder}', self.text)
        prefix = report.RUN_FOLDER.split('{', 1)[0]
        self.assertIn(f'pattern: {prefix}*', self.text)
        self.assertIn(f'name: {report.SUMMARY_ARTIFACT}', self.text)


if __name__ == '__main__':
    unittest.main()
