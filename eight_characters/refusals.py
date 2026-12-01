"""Refusals the pages say in their own words.

A clock time its place's clocks skipped or repeated cannot be charted as given. The
API refuses it with 400 as any other bad request, its `detail` in English for any
caller, and names its kind in `clock` ('skipped' or 'repeated'), which the pages
translate. An address an admin cannot add is refused the same way, its kind in
`refusal`: one that has an account already, or one that is not an email address
(main.py registers the handlers that write them)."""

from typing import Literal

from fastapi import HTTPException

from eight_characters.time_convert import ClockRefusal

AccountRefusal = Literal['account_exists', 'bad_email']


class ClockTimeRefused(HTTPException):
    def __init__(self, clock: ClockRefusal, detail: str) -> None:
        super().__init__(status_code=400, detail=detail)
        self.clock: ClockRefusal = clock


class AccountRefused(HTTPException):
    def __init__(self, refusal: AccountRefusal, detail: str) -> None:
        super().__init__(status_code=400, detail=detail)
        self.refusal: AccountRefusal = refusal


def refused(message: str, clock: ClockRefusal | None) -> HTTPException:
    """A 400 for a birth that cannot be charted: one that names its clock's kind, when
    it is a clock time the place skipped or repeated."""
    if clock is None:
        return HTTPException(status_code=400, detail=message)
    return ClockTimeRefused(clock, message)
