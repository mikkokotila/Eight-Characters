import os
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient

from eight_characters.geocoding import CUSTOMER_URL, PUBLIC_URL, load_geocoding_config
from eight_characters.main import (
    CityLookupServiceError,
    LocationInput,
    ResolvedCity,
    _search_city_candidates,
    app,
)


class TestGeocodingConfig(unittest.TestCase):
    def test_unconfigured_connection_preserves_public_evaluation(self) -> None:
        config = load_geocoding_config({})
        self.assertEqual(config.url, PUBLIC_URL)
        self.assertEqual(config.api_key, '')

    def test_customer_key_is_excluded_from_representation(self) -> None:
        config = load_geocoding_config(
            {'EC_GEOCODING_URL': CUSTOMER_URL, 'EC_GEOCODING_API_KEY': 'fixture-key'}
        )
        self.assertNotIn('fixture-key', repr(config))

    def test_invalid_or_mismatched_configuration_fails(self) -> None:
        for values in [
            {'EC_GEOCODING_URL': ''},
            {
                'EC_GEOCODING_URL': 'https://example.com/v1/search',
                'EC_GEOCODING_API_KEY': 'fixture-key',
            },
            {'EC_GEOCODING_URL': PUBLIC_URL + '?apikey=fixture-key'},
            {'EC_GEOCODING_URL': CUSTOMER_URL},
            {'EC_GEOCODING_API_KEY': 'fixture-key'},
            {'EC_GEOCODING_URL': CUSTOMER_URL, 'EC_GEOCODING_API_KEY': 'fixture-key\n'},
        ]:
            with self.subTest(values=values), self.assertRaises(ValueError) as raised:
                load_geocoding_config(values)
            self.assertNotIn('fixture-key', str(raised.exception))

    def test_invalid_connection_stops_startup(self) -> None:
        with patch.dict(
            os.environ, {'EC_GEOCODING_URL': CUSTOMER_URL, 'EC_GEOCODING_API_KEY': ''}
        ):
            with self.assertRaisesRegex(ValueError, 'requires EC_GEOCODING_API_KEY'):
                with TestClient(app):
                    self.fail('Invalid geocoding configuration started serving.')


class TestGeocodingRouting(unittest.IsolatedAsyncioTestCase):
    async def test_customer_request_uses_only_customer_endpoint(self) -> None:
        requests: list[httpx.Request] = []

        def respond(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            return httpx.Response(200, json={'results': []})

        client = httpx.AsyncClient(transport=httpx.MockTransport(respond))
        with patch.dict(
            os.environ,
            {'EC_GEOCODING_URL': CUSTOMER_URL, 'EC_GEOCODING_API_KEY': 'fixture-key'},
        ):
            with patch('eight_characters.main.httpx.AsyncClient', return_value=client):
                self.assertEqual(
                    await _search_city_candidates(' Helsinki ', count=50), []
                )
        self.assertEqual(len(requests), 1)
        self.assertEqual(str(requests[0].url).split('?')[0], CUSTOMER_URL)
        self.assertEqual(
            dict(requests[0].url.params),
            {
                'name': 'Helsinki',
                'count': '20',
                'language': 'en',
                'apikey': 'fixture-key',
            },
        )

    async def test_failed_customer_request_never_falls_back(self) -> None:
        requests: list[httpx.Request] = []

        def respond(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            return httpx.Response(403)

        client = httpx.AsyncClient(transport=httpx.MockTransport(respond))
        with patch.dict(
            os.environ,
            {'EC_GEOCODING_URL': CUSTOMER_URL, 'EC_GEOCODING_API_KEY': 'fixture-key'},
        ):
            with patch('eight_characters.main.httpx.AsyncClient', return_value=client):
                with self.assertRaises(CityLookupServiceError) as raised:
                    await _search_city_candidates('Helsinki')
        self.assertEqual(len(requests), 1)
        self.assertEqual(str(requests[0].url).split('?')[0], CUSTOMER_URL)
        self.assertNotIn('fixture-key', str(raised.exception))


class TestApiLocationSearchEndpoint(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_location_search_resolves_city_and_country(self) -> None:
        with patch(
            'eight_characters.main._resolve_city_location',
            new=AsyncMock(
                return_value=(
                    LocationInput(
                        timezone='Europe/Helsinki',
                        longitude=24.9384,
                        latitude=60.1699,
                    ),
                    ResolvedCity(
                        city='Helsinki',
                        region='Uusimaa',
                        country='Finland',
                        timezone='Europe/Helsinki',
                    ),
                )
            ),
        ) as resolve_mock:
            response = self.client.post(
                '/api/location_search',
                json={'city': 'Helsinki', 'country': 'Finland'},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                'resolved_location': {
                    'city': 'Helsinki',
                    'region': 'Uusimaa',
                    'country': 'Finland',
                    'timezone': 'Europe/Helsinki',
                    'latitude': 60.1699,
                    'longitude': 24.9384,
                }
            },
        )
        resolve_mock.assert_awaited_once_with('Helsinki', 'Finland')

    def test_location_search_accepts_city_without_country(self) -> None:
        with patch(
            'eight_characters.main._resolve_city_location',
            new=AsyncMock(
                return_value=(
                    LocationInput(
                        timezone='Europe/Helsinki',
                        longitude=24.9384,
                        latitude=60.1699,
                    ),
                    ResolvedCity(
                        city='Helsinki',
                        region='Uusimaa',
                        country='Finland',
                        timezone='Europe/Helsinki',
                    ),
                )
            ),
        ) as resolve_mock:
            response = self.client.post(
                '/api/location_search', json={'city': 'Helsinki'}
            )

        self.assertEqual(response.status_code, 200)
        resolve_mock.assert_awaited_once_with('Helsinki', None)

    def test_location_search_returns_400_on_resolution_error(self) -> None:
        with patch(
            'eight_characters.main._resolve_city_location',
            new=AsyncMock(side_effect=ValueError('Could not resolve city')),
        ):
            response = self.client.post(
                '/api/location_search', json={'city': 'Nowhere'}
            )
        self.assertEqual(response.status_code, 400)
        self.assertIn('Could not resolve city', response.json()['detail'])

    def test_location_search_returns_500_on_lookup_service_error(self) -> None:
        with patch(
            'eight_characters.main._resolve_city_location',
            new=AsyncMock(
                side_effect=CityLookupServiceError(
                    'City lookup service request failed.'
                )
            ),
        ):
            response = self.client.post(
                '/api/location_search', json={'city': 'Helsinki'}
            )
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json()['detail'], 'City lookup service unavailable.')


def _geocoded(
    name: str,
    admin1: str | None,
    country: str | None,
    timezone: str,
    latitude: float,
    longitude: float,
    feature_code: str,
) -> dict[str, object]:
    return {
        'name': name,
        'admin1': admin1,
        'country': country,
        'timezone': timezone,
        'latitude': latitude,
        'longitude': longitude,
        'feature_code': feature_code,
    }


# Open-Meteo answers (2026-09-25), in the geocoder's order.
HELSINKI_ANSWER = [
    _geocoded(
        'Helsinki', 'Uusimaa', 'Finland', 'Europe/Helsinki', 60.16952, 24.93545, 'PPLC'
    ),
    _geocoded(
        'Helsinkibreen',
        'Svalbard',
        None,
        'Arctic/Longyearbyen',
        78.95583,
        16.83507,
        'GLCR',
    ),
    _geocoded(
        'Helsinkisaari',
        'Kymenlaakso',
        'Finland',
        'Europe/Helsinki',
        60.53756,
        27.10173,
        'ISL',
    ),
    _geocoded(
        'Helsinki Airport',
        'Uusimaa',
        'Finland',
        'Europe/Helsinki',
        60.31722,
        24.96333,
        'AIRP',
    ),
    _geocoded(
        'Helsinki-Malmi Airport',
        'Uusimaa',
        'Finland',
        'Europe/Helsinki',
        60.25456,
        25.04283,
        'AIRP',
    ),
]
LUXEMBOURG_ANSWER = [
    _geocoded(
        'Luxembourg', None, 'Luxembourg', 'Europe/Luxembourg', 49.75, 6.16667, 'PCLI'
    ),
    _geocoded(
        'Luxembourg',
        'Luxembourg',
        'Luxembourg',
        'Europe/Luxembourg',
        49.60982,
        6.13268,
        'PPLC',
    ),
    _geocoded(
        'Luxemburg',
        'Wisconsin',
        'United States',
        'America/Chicago',
        44.53861,
        -87.70398,
        'PPL',
    ),
    _geocoded(
        'Luxembourg Findel Airport',
        'Luxembourg',
        'Luxembourg',
        'Europe/Luxembourg',
        49.62658,
        6.21152,
        'AIRP',
    ),
]
HONG_KONG_ANSWER = [
    _geocoded('Hong Kong', None, None, 'Asia/Hong_Kong', 22.27832, 114.17469, 'PPLC'),
    _geocoded('Hong Kong', None, None, 'Asia/Hong_Kong', 22.26686, 114.17885, 'ISL'),
    _geocoded('Hong Kong', None, None, 'Asia/Hong_Kong', 22.25, 114.16667, 'PCLS'),
    _geocoded(
        'Hong Kong',
        'Baja California Sur',
        'Mexico',
        'America/Mazatlan',
        22.95805,
        -109.93898,
        'PPL',
    ),
]


class TestApiLocationSuggestEndpoint(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def suggest(
        self, answer: list[dict[str, object]], query: str, limit: int
    ) -> list[str]:
        with patch(
            'eight_characters.main._search_city_candidates',
            new=AsyncMock(return_value=answer),
        ) as search_mock:
            response = self.client.post(
                '/api/location_suggest', json={'query': query, 'limit': limit}
            )
        self.assertEqual(response.status_code, 200)
        search_mock.assert_awaited_once_with(query, count=20, language='en')
        return [suggestion['display'] for suggestion in response.json()['suggestions']]

    def test_only_settlements_are_suggested(self) -> None:
        self.assertEqual(
            self.suggest(HELSINKI_ANSWER, 'Helsinki', 8), ['Helsinki, Uusimaa, Finland']
        )

    def test_a_country_is_not_suggested_in_place_of_its_capital(self) -> None:
        self.assertEqual(
            self.suggest(LUXEMBOURG_ANSWER, 'Luxembourg', 8),
            [
                'Luxembourg, Luxembourg, Luxembourg',
                'Luxemburg, Wisconsin, United States',
            ],
        )

    def test_a_city_state_without_a_country_is_still_suggested(self) -> None:
        self.assertEqual(
            self.suggest(HONG_KONG_ANSWER, 'Hong Kong', 8),
            ['Hong Kong', 'Hong Kong, Baja California Sur, Mexico'],
        )

    def test_administrative_areas_are_settlements(self) -> None:
        # Hypothetical row: the geocoder rarely returns ADM* for place names.
        municipality = _geocoded(
            'Vantaa',
            'Uusimaa',
            'Finland',
            'Europe/Helsinki',
            60.29414,
            25.04099,
            'ADM3',
        )
        self.assertEqual(
            self.suggest([municipality], 'Vantaa', 8), ['Vantaa, Uusimaa, Finland']
        )

    def test_a_result_without_a_feature_code_is_not_suggested(self) -> None:
        unclassified = {**HELSINKI_ANSWER[0]}
        del unclassified['feature_code']
        self.assertEqual(self.suggest([unclassified], 'Helsinki', 8), [])

    def test_the_limit_counts_settlements_only(self) -> None:
        answer = [HONG_KONG_ANSWER[2], *LUXEMBOURG_ANSWER, HELSINKI_ANSWER[0]]
        self.assertEqual(
            self.suggest(answer, 'Lux', 2),
            [
                'Luxembourg, Luxembourg, Luxembourg',
                'Luxemburg, Wisconsin, United States',
            ],
        )
        self.assertEqual(len(self.suggest(answer, 'Lux', 3)), 3)


def _chinese(
    name: str, admin1: str, latitude: float, longitude: float, population: int
) -> dict[str, object]:
    return {
        **_geocoded(name, admin1, '中国', 'Asia/Shanghai', latitude, longitude, 'PPL'),
        'population': population,
    }


# Open-Meteo answers in Chinese (2026-11-30): the city of Dalian is known as 大连市,
# and 大连 alone finds only villages of that name.
DALIAN_VILLAGES = [
    _chinese('大连', '福建省', 26.0, 119.1, 0),
    _chinese('大连', '海南', 19.5, 109.6, 0),
]
DALIAN_CITY = [_chinese('大连市', '辽宁', 38.91222, 121.60222, 7450785)]


class TestChineseLocationSuggest(unittest.TestCase):
    """A Chinese page finds a place by its Chinese name, and names it in Chinese."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def suggest(
        self, answers: dict[str, list[dict[str, object]]], query: str
    ) -> tuple[list[str], list[tuple[str, int, str]]]:
        asked: list[tuple[str, int, str]] = []

        async def search(name: str, count: int, language: str) -> list[object]:
            asked.append((name, count, language))
            return answers[name]

        with patch('eight_characters.main._search_city_candidates', new=search):
            response = self.client.post(
                '/api/location_suggest',
                json={'query': query, 'limit': 8, 'language': 'zh'},
            )
        self.assertEqual(response.status_code, 200)
        return [s['display'] for s in response.json()['suggestions']], asked

    def test_a_chinese_name_is_looked_up_with_and_without_its_city_suffix(self) -> None:
        shown, asked = self.suggest(
            {'大连': DALIAN_VILLAGES, '大连市': DALIAN_CITY}, '大连'
        )
        self.assertEqual(asked, [('大连', 20, 'zh'), ('大连市', 20, 'zh')])
        # The city first, the villages that share its name after it, each named in
        # Chinese and joined with Chinese commas.
        self.assertEqual(
            shown, ['大连市，辽宁，中国', '大连，福建省，中国', '大连，海南，中国']
        )

    def test_a_name_with_its_suffix_is_looked_up_without_it_too(self) -> None:
        shown, asked = self.suggest(
            {'大连市': DALIAN_CITY, '大连': DALIAN_VILLAGES}, '大连市'
        )
        self.assertEqual(asked, [('大连市', 20, 'zh'), ('大连', 20, 'zh')])
        self.assertEqual(shown[0], '大连市，辽宁，中国')

    def test_a_place_both_answers_hold_is_suggested_once(self) -> None:
        shown, _ = self.suggest({'北京': DALIAN_CITY, '北京市': DALIAN_CITY}, '北京')
        self.assertEqual(shown, ['大连市，辽宁，中国'])

    def test_a_latin_name_on_a_chinese_page_is_looked_up_once_in_chinese(self) -> None:
        shown, asked = self.suggest({'Dalian': DALIAN_CITY}, 'Dalian')
        self.assertEqual(asked, [('Dalian', 20, 'zh')])
        self.assertEqual(shown, ['大连市，辽宁，中国'])

    def test_a_single_character_is_not_looked_up_with_the_suffix_alone(self) -> None:
        _, asked = self.suggest({'市': []}, '市')
        self.assertEqual(asked, [('市', 20, 'zh')])

    def test_a_name_given_in_two_spellings_is_named_by_the_first(self) -> None:
        taipei = {
            **_geocoded(
                '台北市',
                '臺灣省 or 台灣省',
                '台湾',
                'Asia/Taipei',
                25.04776,
                121.53185,
                'PPLC',
            ),
            'population': 7871900,
        }
        shown, _ = self.suggest({'台北': [], '台北市': [taipei]}, '台北')
        self.assertEqual(shown, ['台北市，臺灣省，台湾'])

    def test_a_failed_lookup_of_either_name_fails_the_suggestion(self) -> None:
        async def search(name: str, count: int, language: str) -> list[object]:
            if name == '大连市':
                raise CityLookupServiceError('City lookup service request failed.')
            return DALIAN_VILLAGES

        with patch('eight_characters.main._search_city_candidates', new=search):
            response = self.client.post(
                '/api/location_suggest',
                json={'query': '大连', 'limit': 8, 'language': 'zh'},
            )
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json()['detail'], 'City lookup service unavailable.')

    def test_only_the_offered_languages_are_accepted(self) -> None:
        response = self.client.post(
            '/api/location_suggest',
            json={'query': 'Helsinki', 'limit': 8, 'language': 'fi'},
        )
        # The app answers a malformed request with 400.
        self.assertEqual(response.status_code, 400)


class TestGeocoderLanguage(unittest.IsolatedAsyncioTestCase):
    async def test_the_geocoder_is_asked_in_the_language_given(self) -> None:
        requests: list[httpx.Request] = []

        def respond(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            return httpx.Response(200, json={'results': []})

        client = httpx.AsyncClient(transport=httpx.MockTransport(respond))
        with patch.dict(os.environ, {'EC_GEOCODING_URL': PUBLIC_URL}):
            with patch('eight_characters.main.httpx.AsyncClient', return_value=client):
                await _search_city_candidates('大连', count=20, language='zh')
        self.assertEqual(dict(requests[0].url.params)['language'], 'zh')


if __name__ == '__main__':
    unittest.main()
