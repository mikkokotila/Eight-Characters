import json
import random
import unittest
from datetime import datetime, timedelta

from eight_characters import __version__
from eight_characters.conventions import (
    ALLOWED_DAY_BOUNDARY_BASES,
    ALLOWED_HOUR_BASES,
    ALLOWED_ZI_CONVENTIONS,
    ConventionSettings,
)
from eight_characters.engine import compute_engine_json, compute_engine_payload
from eight_characters.integrity import (
    hour_boundary_distance_seconds,
    model_uncertainty_seconds_for_year,
)
from eight_characters.output import dumps_deterministic
from eight_characters.time_convert import BirthInput


class TestIntegrityAndOutputContract(unittest.TestCase):
    def test_model_uncertainty_routing(self) -> None:
        self.assertEqual(model_uncertainty_seconds_for_year(1960), 1.5)
        self.assertEqual(model_uncertainty_seconds_for_year(2024), 0.5)

    def test_engine_payload_contains_required_sections(self) -> None:
        payload = compute_engine_payload(
            BirthInput(
                year=1988,
                month=2,
                day=4,
                hour=16,
                minute=30,
                second=0,
                timezone_name='Asia/Shanghai',
                longitude=104.066,
                latitude=30.658,
                conventions=ConventionSettings(),
            )
        )
        self.assertIn('engine', payload)
        self.assertIn('input', payload)
        self.assertIn('intermediate', payload)
        self.assertIn('pillars', payload)
        self.assertIn('flags', payload)
        self.assertIn('year', payload['pillars'])
        self.assertIn('month', payload['pillars'])
        self.assertIn('day', payload['pillars'])
        self.assertIn('hour', payload['pillars'])

    def test_deterministic_json_sorting(self) -> None:
        def changes() -> dict[str, dict[str, float]]:
            return {'previous': {'seconds': 44.044}, 'next': {'seconds': 22369.4567}}

        payload = {
            'z': 1,
            'a': {
                'd': 2.123456789,
                'c': 1,
            },
            'engine': {'version': '0.6.0'},
            'intermediate': {
                'solar_longitude_deg': 123.123456789,
                'equation_of_time_minutes': -13.854,
                'delta_t_seconds': 55.83,
                'tt_julian_date': 2447198.85481481,
            },
            'pillars': {
                'year': {
                    'boundary': {'distance_seconds': -1536.044},
                    'changes': changes(),
                },
                'month': {
                    'boundary': {'distance_seconds': 2592000.033},
                    'changes': changes(),
                },
                'day': {'changes': changes()},
                'hour': {'changes': changes()},
            },
            'flags': {
                'hour_boundary_proximity_seconds': 3044.7938,
                'model_uncertainty_seconds': 0.5123,
            },
        }
        serialized = dumps_deterministic(payload)
        self.assertTrue(serialized.startswith('{"a"'))
        # Distances to pillar changes are given to a tenth of a second, and so is the
        # distance to the hour's branch boundary.
        self.assertIn('"next":{"seconds":22369.5}', serialized)
        self.assertIn('"hour_boundary_proximity_seconds":3044.8', serialized)

    def test_compute_engine_json_is_valid_json(self) -> None:
        output_json = compute_engine_json(
            BirthInput(
                year=1988,
                month=2,
                day=4,
                hour=16,
                minute=30,
                second=0,
                timezone_name='Asia/Shanghai',
                longitude=104.066,
                latitude=30.658,
            )
        )
        parsed = json.loads(output_json)
        self.assertEqual(parsed['engine']['version'], __version__)
        self.assertIn('tt_julian_date', parsed['intermediate'])


def _odd_hour_distance(reading: datetime) -> float:
    """The distance to the nearest odd hour, found among the odd hours themselves on
    the reading's day and the days either side."""
    midnight = reading.replace(hour=0, minute=0, second=0, microsecond=0)
    odd_hours = [
        midnight + timedelta(days=offset, hours=hour)
        for offset in (-1, 0, 1)
        for hour in range(1, 24, 2)
    ]
    return min(abs((reading - odd).total_seconds()) for odd in odd_hours)


def _helsinki(conventions: ConventionSettings) -> BirthInput:
    # Summer time: the civil clock shows 17:30, the true solar clock 16:09:15.
    return BirthInput(
        year=1988,
        month=6,
        day=15,
        hour=17,
        minute=30,
        second=0,
        timezone_name='Europe/Helsinki',
        longitude=24.94,
        latitude=60.17,
        conventions=conventions,
    )


class TestHourBoundaryProximity(unittest.TestCase):
    """The hour's branch changes at the odd hours, 23:00, 01:00 … 21:00, where the
    double hours begin: the flag is the distance to the nearest of them, not to the
    nearest clock hour (#89)."""

    def test_every_clock_hour(self) -> None:
        for hour in range(24):
            expected = 0.0 if hour % 2 == 1 else 3600.0
            self.assertEqual(
                hour_boundary_distance_seconds(datetime(2024, 6, 1, hour)),
                expected,
                hour,
            )

    def test_within_a_double_hour(self) -> None:
        self.assertEqual(
            hour_boundary_distance_seconds(datetime(2024, 6, 1, 15, 45)), 2700.0
        )
        self.assertEqual(
            hour_boundary_distance_seconds(datetime(2024, 6, 1, 16, 15)), 2700.0
        )
        self.assertEqual(
            hour_boundary_distance_seconds(datetime(2024, 6, 1, 16, 50)), 600.0
        )

    def test_the_zi_hour_across_midnight(self) -> None:
        self.assertEqual(
            hour_boundary_distance_seconds(datetime(2024, 6, 1, 23, 30)), 1800.0
        )
        self.assertEqual(
            hour_boundary_distance_seconds(datetime(2024, 6, 1, 23, 59, 59, 500000)),
            3599.5,
        )
        self.assertEqual(
            hour_boundary_distance_seconds(datetime(2024, 6, 2, 0, 0, 0, 500000)),
            3599.5,
        )
        self.assertEqual(
            hour_boundary_distance_seconds(datetime(2024, 6, 2, 0, 30)), 1800.0
        )

    def test_microseconds_either_side_of_an_odd_hour(self) -> None:
        self.assertAlmostEqual(
            hour_boundary_distance_seconds(datetime(2024, 6, 1, 2, 59, 59, 999999)),
            0.000001,
            delta=1e-9,
        )
        self.assertAlmostEqual(
            hour_boundary_distance_seconds(datetime(2024, 6, 1, 3, 0, 0, 1)),
            0.000001,
            delta=1e-9,
        )

    def test_agrees_with_the_odd_hours_themselves(self) -> None:
        start = datetime(2024, 6, 1)
        generator = random.Random(89)
        readings = [start + timedelta(seconds=second) for second in range(0, 86400, 7)]
        readings += [
            start + timedelta(microseconds=generator.randrange(86_400_000_000))
            for _ in range(2000)
        ]
        for reading in readings:
            distance = hour_boundary_distance_seconds(reading)
            self.assertAlmostEqual(
                distance, _odd_hour_distance(reading), delta=1e-6, msg=reading
            )
            self.assertTrue(0.0 <= distance <= 3600.0, reading)
            at_odd_hour = (
                reading.hour % 2 == 1
                and reading.minute == reading.second == reading.microsecond == 0
            )
            self.assertEqual(distance == 0.0, at_odd_hour, reading)
            # The double hours repeat every two hours.
            self.assertAlmostEqual(
                hour_boundary_distance_seconds(reading + timedelta(hours=2)),
                distance,
                delta=1e-6,
                msg=reading,
            )

    def test_it_reads_the_clock_the_hour_basis_names(self) -> None:
        civil = compute_engine_payload(
            _helsinki(ConventionSettings(hour_basis='civil'))
        )
        self.assertEqual(civil['flags']['hour_boundary_proximity_seconds'], 1800.0)
        true_solar = compute_engine_payload(_helsinki(ConventionSettings()))
        self.assertAlmostEqual(
            true_solar['flags']['hour_boundary_proximity_seconds'],
            3044.7938,
            delta=0.01,
        )

    def test_neither_zi_convention_nor_the_day_clock_moves_it(self) -> None:
        # 23:30 in Shanghai, in the Zi hour, where the conventions part.
        for hour_basis in ALLOWED_HOUR_BASES:
            distances: set[float] = set()
            for zi_convention in ALLOWED_ZI_CONVENTIONS:
                for day_boundary_basis in ALLOWED_DAY_BOUNDARY_BASES:
                    payload = compute_engine_payload(
                        BirthInput(
                            year=2020,
                            month=11,
                            day=3,
                            hour=23,
                            minute=30,
                            second=0,
                            timezone_name='Asia/Shanghai',
                            longitude=121.47,
                            latitude=31.23,
                            conventions=ConventionSettings(
                                zi_convention=zi_convention,
                                hour_basis=hour_basis,
                                day_boundary_basis=day_boundary_basis,
                            ),
                        )
                    )
                    distances.add(payload['flags']['hour_boundary_proximity_seconds'])
            self.assertEqual(len(distances), 1, hour_basis)
            if hour_basis == 'civil':
                self.assertEqual(distances, {1800.0})


if __name__ == '__main__':
    unittest.main()
