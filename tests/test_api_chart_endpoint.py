import unittest

from tests.accounts_support import signed_in_client


class TestApiChartEndpoint(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = signed_in_client(cls)

    def test_chart_returns_structured_payload(self) -> None:
        response = self.client.post(
            '/api/chart',
            json={
                'date': '1988-02-04',
                'time': '16:30:00',
                'hour_stem': '壬',
                'hour_branch': '申',
                'day_stem': '己',
                'day_branch': '丑',
                'month_stem': '癸',
                'month_branch': '丑',
                'year_stem': '丁',
                'year_branch': '卯',
                'lang': 'en',
            },
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertIn('header', payload)
        self.assertIn('pillars', payload)
        self.assertEqual(len(payload['pillars']), 4)

    def test_a_chinese_chart_is_labelled_in_chinese(self) -> None:
        response = self.client.post(
            '/api/chart',
            json={
                'date': '1988-02-04',
                'time': '16:30',
                'hour_stem': '壬',
                'hour_branch': '申',
                'day_stem': '己',
                'day_branch': '丑',
                'month_stem': '癸',
                'month_branch': '丑',
                'year_stem': '丁',
                'year_branch': '卯',
                'lang': 'zh',
            },
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload['header'], '1988年2月4日 · 16:30')
        hour, day, month, year = payload['pillars']
        self.assertEqual(
            [p['label'] for p in payload['pillars']],
            ['行动之门', '内在之光', '内在季节', '生命场域'],
        )
        self.assertEqual(month['value'], '2月')
        self.assertEqual(
            (hour['stem']['label'], hour['branch']['element_label']), ('阳水', '阳金')
        )
        self.assertEqual(
            (day['stem']['label'], day['branch']['animal_name']), ('阴土', '牛')
        )
        self.assertEqual(year['branch']['animal_name'], '兔')

    def test_chart_rejects_invalid_stem(self) -> None:
        response = self.client.post(
            '/api/chart',
            json={
                'date': '1988-02-04',
                'time': '16:30:00',
                'hour_stem': 'X',
                'hour_branch': '申',
                'day_stem': '己',
                'day_branch': '丑',
                'month_stem': '癸',
                'month_branch': '丑',
                'year_stem': '丁',
                'year_branch': '卯',
            },
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('Invalid stem', response.json()['detail'])

    def test_chart_rejects_invalid_branch(self) -> None:
        response = self.client.post(
            '/api/chart',
            json={
                'date': '1988-02-04',
                'time': '16:30:00',
                'hour_stem': '壬',
                'hour_branch': 'X',
                'day_stem': '己',
                'day_branch': '丑',
                'month_stem': '癸',
                'month_branch': '丑',
                'year_stem': '丁',
                'year_branch': '卯',
            },
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('Invalid branch', response.json()['detail'])

    def test_chart_rejects_invalid_date_format(self) -> None:
        response = self.client.post(
            '/api/chart',
            json={
                'date': '1988/02/04',
                'time': '16:30:00',
                'hour_stem': '壬',
                'hour_branch': '申',
                'day_stem': '己',
                'day_branch': '丑',
                'month_stem': '癸',
                'month_branch': '丑',
                'year_stem': '丁',
                'year_branch': '卯',
            },
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('date must be in YYYY-MM-DD format.', response.json()['detail'])

    def test_request_validation_errors_are_normalized(self) -> None:
        response = self.client.post(
            '/api/chart',
            json={
                'date': '1988-02-04',
                'time': '16:30:00',
                'hour_stem': '壬',
                'hour_branch': '申',
                'day_branch': '丑',
                'month_stem': '癸',
                'month_branch': '丑',
                'year_stem': '丁',
                'year_branch': '卯',
            },
        )
        self.assertEqual(response.status_code, 400)
        payload = response.json()
        self.assertIn('detail', payload)
        self.assertIsInstance(payload['detail'], str)
        self.assertIn('day_stem', payload['detail'])


CHART = {
    'date': '1988-02-04',
    'time': '16:30',
    'hour_stem': '壬',
    'hour_branch': '申',
    'day_stem': '己',
    'day_branch': '丑',
    'month_stem': '癸',
    'month_branch': '丑',
    'year_stem': '丁',
    'year_branch': '卯',
}


class TestApiChartRefusesInvalidInput(unittest.TestCase):
    # #60: a language the chart has not, an unknown field and a loose clock time are
    # refused, not drawn as something else.
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = signed_in_client(cls)

    def test_a_request_without_lang_is_answered_in_english(self) -> None:
        # Not in Finnish, as it was: the app's languages are English and Chinese.
        answers = {
            lang: self.client.post(
                '/api/chart', json=CHART if lang is None else {**CHART, 'lang': lang}
            ).json()
            for lang in (None, 'en', 'fi')
        }
        self.assertEqual(answers[None], answers['en'])
        self.assertNotEqual(answers[None], answers['fi'])

    def test_a_language_it_does_not_have(self) -> None:
        response = self.client.post('/api/chart', json={**CHART, 'lang': 'xx'})
        self.assertEqual(response.status_code, 400)
        self.assertIn('lang', response.json()['detail'])

    def test_an_unknown_field(self) -> None:
        response = self.client.post('/api/chart', json={**CHART, 'language': 'en'})
        self.assertEqual(response.status_code, 400)
        self.assertIn('language', response.json()['detail'])

    def test_a_loose_clock_time(self) -> None:
        response = self.client.post('/api/chart', json={**CHART, 'time': '7:5'})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json()['detail'], 'time must be in HH:MM or HH:MM:SS format.'
        )

    def test_a_date_that_does_not_exist(self) -> None:
        response = self.client.post('/api/chart', json={**CHART, 'date': '1988-02-30'})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json()['detail'], '1988-02-30 is not a date that exists.'
        )


if __name__ == '__main__':
    unittest.main()
