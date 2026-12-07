from datetime import datetime

from eight_characters.conventions import (
    ZI_CONVENTION_SPLIT_MIDNIGHT,
    ZI_CONVENTION_WHOLE_ZI_23,
    ConventionSettings,
)
from eight_characters.sexagenary import Pillar


def validate_pillar_set(pillars: dict[str, Pillar]) -> None:
    for pillar in pillars.values():
        pillar.validate_polarity()


def model_uncertainty_seconds_for_year(year_value: int) -> float:
    if year_value < 1972:
        return 1.5
    return 0.5


def hour_boundary_distance_seconds(basis_dt: datetime) -> float:
    """Seconds on this clock to the nearest odd hour (23:00, 01:00, 03:00 … 21:00),
    where the hour's branch changes: 0 at an odd hour, 3600 at an even one. The clock is
    the one `hour_basis` reads; neither Zi convention moves 23:00, and the stem changes
    a day boundary brings are the hour pillar's `changes`, not this distance."""
    seconds_since_odd_hour = (
        ((basis_dt.hour - 1) % 2) * 3600.0
        + basis_dt.minute * 60.0
        + basis_dt.second
        + basis_dt.microsecond / 1_000_000.0
    )
    return min(seconds_since_odd_hour, 7200.0 - seconds_since_odd_hour)


def is_zi_hour_window(basis_dt: datetime) -> bool:
    return basis_dt.hour in (23, 0)


def build_alternative_zi_convention(
    conventions: ConventionSettings,
) -> ConventionSettings:
    if conventions.zi_convention == ZI_CONVENTION_SPLIT_MIDNIGHT:
        return ConventionSettings(
            zi_convention=ZI_CONVENTION_WHOLE_ZI_23,
            hour_basis=conventions.hour_basis,
            day_boundary_basis=conventions.day_boundary_basis,
        )
    return ConventionSettings(
        zi_convention=ZI_CONVENTION_SPLIT_MIDNIGHT,
        hour_basis=conventions.hour_basis,
        day_boundary_basis=conventions.day_boundary_basis,
    )
