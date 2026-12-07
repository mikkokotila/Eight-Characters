import asyncio
import json
import re
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from dataclasses import asdict, replace
from datetime import date
from pathlib import Path
from typing import Any, Literal, cast

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, ConfigDict, Field, model_validator
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException
from typing_extensions import TypedDict

from eight_characters import __version__
from eight_characters.accounts.billing_access import BillingHold
from eight_characters.accounts.records import (
    Birth,
    ChosenSchools,
    RecordError,
    Schools,
)
from eight_characters.accounts.records import Place as AccountPlace
from eight_characters.accounts.store import BillingReadOnly
from eight_characters.accounts.web import (
    AccountsDependency,
    BirthBody,
    PlaceRequest,
    SessionDependency,
    account_view,
    accounts_from_environment,
    admin_router,
    birth_of,
    count_chart_request,
    place_of,
    require_account,
)
from eight_characters.accounts.web import provider_router as billing_provider_router
from eight_characters.accounts.web import router as account_router
from eight_characters.canon import CANON_LANGUAGES, load_canon
from eight_characters.conventions import ConventionSettings
from eight_characters.data import (
    BRANCHES,
    STEMS,
    ChartPayload,
    Language,
    build_chart,
    build_luck_chart,
)
from eight_characters.day_master_context import build_day_master_context
from eight_characters.engine import compute_engine_payload
from eight_characters.evolution.parameters import ModelParameters
from eight_characters.evolution.pipeline import EvolutionInput, run_natal_mvp
from eight_characters.evolution.primitives import (
    ELEMENT_EARTH,
    ELEMENT_FIRE,
    ELEMENT_METAL,
    ELEMENT_WATER,
    ELEMENT_WOOD,
    life_stage_anchor,
)
from eight_characters.explorer.build_data_js_from_evolution import (
    build_multi_basin_graph_data,
)
from eight_characters.explorer_controls import (
    DEFAULT_EXPLORER_RUN,
    ExplorerRun,
    catalogue,
    describe_model,
    resolve_model_parameters,
)
from eight_characters.first_chart import (
    FirstChart,
    FirstChartInputError,
    Place,
    birth_date,
    build_first_chart,
    clock_time,
    parse_first_birth,
)
from eight_characters.geocoding import load_geocoding_config
from eight_characters.interactions import detect_interactions
from eight_characters.luck_context import build_luck_context
from eight_characters.luck_pillars import (
    DEFAULT_LUCK_PILLAR_COUNT,
    MAX_LUCK_PILLAR_COUNT,
)
from eight_characters.mappings import hidden_stems_lookup as _load_hidden_stems_lookup
from eight_characters.mappings import ten_gods_lookup as _load_ten_gods_lookup
from eight_characters.nutation import nutation_series
from eight_characters.policy import MAX_SUPPORTED_YEAR, MIN_SUPPORTED_YEAR
from eight_characters.reading import (
    build_luck_reading,
    build_reading,
    check_reading_canon,
)
from eight_characters.refusals import AccountRefused, ClockTimeRefused, refused
from eight_characters.role_profile import build_role_profile
from eight_characters.school_catalog import Catalog, school_catalog
from eight_characters.school_presets import (
    FavourableSchool,
    SeasonSchool,
    TransitSchool,
)
from eight_characters.security_headers import SecurityHeaders
from eight_characters.ten_gods import (
    DAY_MASTER,
    DayMasterName,
    TenGodName,
)
from eight_characters.time_convert import (
    AmbiguousTimeError,
    BirthInput,
    Gender,
    NonexistentTimeError,
)
from eight_characters.today import (
    DaysAnswer,
    TodayAnswer,
    TodayInputError,
    Whose,
    build_days,
    build_today,
)
from eight_characters.vsop87d import earth_series

BASE_DIR = Path(__file__).resolve().parent
EXPLORER_DIR = BASE_DIR / 'explorer'

BRANCH_ID_BY_CHAR: dict[str, int] = {
    char: index + 1
    for index, char in enumerate(
        ('子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥')
    )
}
ELEMENT_INDEX_BY_NAME: dict[str, int] = {
    'wood': ELEMENT_WOOD,
    'fire': ELEMENT_FIRE,
    'earth': ELEMENT_EARTH,
    'metal': ELEMENT_METAL,
    'water': ELEMENT_WATER,
}
QI_HIERARCHY_BY_TYPE: dict[str, int] = {'main': 3, 'middle': 2, 'residual': 1}


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
    # Validate service and account settings before accepting requests.
    load_geocoding_config()
    accounts = accounts_from_environment()
    if accounts.billing is None:
        yield
    else:
        try:
            async with asyncio.TaskGroup() as group:
                task = group.create_task(accounts.billing.run())
                try:
                    yield
                finally:
                    task.cancel()
                    accounts.billing.authority.stop(accounts.billing.epoch)
        finally:
            accounts.billing.native.client.close()


app = FastAPI(title='Eightchord', lifespan=lifespan)
app.include_router(account_router)
app.include_router(admin_router)
app.include_router(billing_provider_router)
app.add_middleware(SecurityHeaders)


@app.exception_handler(BillingHold)
async def billing_temporarily_held(_request: Request, exc: BillingHold) -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={
            'detail': 'Billing verification is temporarily unavailable.',
            'billing': {'status': 'held', 'reason': exc.reason},
        },
        headers={'Cache-Control': 'no-store'},
    )


@app.exception_handler(BillingReadOnly)
async def billing_reader_write_refused(
    _request: Request, _exc: BillingReadOnly
) -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={
            'detail': 'Account changes are temporarily unavailable during billing recovery.'
        },
    )


# Charts need an account, but for the first chart (/api/first_chart). The start page,
# place search and the explorer's sample and settings stay open.
ACCOUNT_REQUIRED = [Depends(require_account)]
app.mount('/static', StaticFiles(directory=BASE_DIR / 'static'), name='static')
templates = Jinja2Templates(directory=BASE_DIR / 'templates')


def _validation_error_message(exc: RequestValidationError) -> str:
    details: list[str] = []
    for error in exc.errors():
        raw_location = error.get('loc', ())
        location_parts = [str(part) for part in raw_location if str(part) != 'body']
        location = '.'.join(location_parts)
        message = str(error.get('msg', 'Invalid request payload.'))
        if location:
            details.append(f'{location}: {message}')
        else:
            details.append(message)
    if details:
        return '; '.join(details)
    return 'Invalid request payload.'


@app.exception_handler(RequestValidationError)
async def request_validation_exception_handler(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=400,
        content={'detail': _validation_error_message(exc)},
    )


# The page for an address the app does not have, in the website's words and in
# Chinese: in the language the reader chose in the app, where the browser keeps that
# choice (the page's script reads it), and otherwise the one the browser asks for first.
NOT_FOUND_TEXTS: dict[str, dict[str, str]] = {
    'en': {
        'lang': 'en',
        'title': 'Not found',
        'heading': 'This page is not here.',
        'line': 'It may have moved, or it never was.',
        'home': 'Go to the home page',
    },
    'zh': {
        'lang': 'zh-Hans',
        'title': '页面不存在',
        'heading': '这个页面不在这里。',
        'line': '它也许已经移走，也许从来就没有过。',
        'home': '回到首页',
    },
}


def _asked_language(accept_language: str) -> str:
    """'zh' when a browser's first language (by its weights) is Chinese, else 'en'. A
    weight of 0 refuses its language, and one that is malformed or out of the range 0 to
    1 leaves its language out: the browser's other languages still say what it asks for."""
    asked: list[tuple[float, int, str]] = []
    for index, part in enumerate(accept_language.split(',')):
        # RFC 9110: a language range, then optionally `;q=` its weight, with space allowed
        # around the semicolon and the parameter's name in either case.
        tag, _, rest = part.partition(';')
        tag = tag.strip()
        weight = 1.0
        if rest.strip():
            name, _, value = rest.partition('=')
            if name.strip().lower() != 'q':
                continue
            try:
                weight = float(value.strip())
            except ValueError:
                continue
        if tag and 0 < weight <= 1:
            asked.append((-weight, index, tag.lower()))
    if not asked:
        return 'en'
    first = min(asked)[2]
    return 'zh' if first == 'zh' or first.startswith('zh-') else 'en'


@app.exception_handler(StarletteHTTPException)
async def not_found_page(request: Request, exc: StarletteHTTPException) -> Response:
    """A browser opening an address the app does not have gets a page saying so, in
    the website's words; the API, code asking (scripts, styles, fetch) and every other
    refusal keep FastAPI's own answer."""
    if (
        exc.status_code == 404
        and request.method in ('GET', 'HEAD')
        and not request.url.path.startswith('/api/')
        and 'text/html' in request.headers.get('accept', '')
    ):
        language = _asked_language(request.headers.get('accept-language', ''))
        return templates.TemplateResponse(
            request,
            'not_found.html',
            {
                'app_version': __version__,
                'texts': NOT_FOUND_TEXTS[language],
                'all_texts': NOT_FOUND_TEXTS,
            },
            status_code=404,
            headers={'Vary': 'Accept-Language'},
        )
    return await http_exception_handler(request, exc)


@app.exception_handler(ClockTimeRefused)
async def clock_time_refused(request: Request, exc: ClockTimeRefused) -> JSONResponse:
    """A birth time the place's clocks skipped or repeated: refused in English, with
    its kind for the pages to say in their own words (eight_characters/refusals.py)."""
    return JSONResponse(
        status_code=exc.status_code, content={'detail': exc.detail, 'clock': exc.clock}
    )


@app.exception_handler(AccountRefused)
async def account_refused(request: Request, exc: AccountRefused) -> JSONResponse:
    """An address an admin cannot add: refused in English, with its kind for the
    pages to say in their own words (eight_characters/refusals.py)."""
    return JSONResponse(
        status_code=exc.status_code,
        content={'detail': exc.detail, 'refusal': exc.refusal},
    )


# ── Request / Response models ──


# The longest place name sent on to the geocoder, from the place search or the city
# lookup: well above the longest line a suggestion writes back into the field (city,
# region and country), which the reader may edit and so send again. The pages' place
# fields take no more (templates/index.html).
PLACE_NAME_MAX_LENGTH = 200
# Asked of the geocoder so that the settlements left after filtering can still fill
# the requested number of suggestions.
SUGGEST_CANDIDATE_COUNT = 20


class ChartRequest(BaseModel):
    # A misspelt or unknown field is refused, never dropped without a word.
    model_config = ConfigDict(extra='forbid')

    date: str  # YYYY-MM-DD
    time: str  # HH:MM or HH:MM:SS
    hour_stem: str  # Chinese character
    hour_branch: str
    day_stem: str
    day_branch: str
    month_stem: str
    month_branch: str
    year_stem: str
    year_branch: str
    lang: Language = 'en'


class LocationInput(BaseModel):
    model_config = ConfigDict(extra='forbid')

    timezone: str
    # Finite and in range: a NaN passes every comparison, and would reach the engine.
    longitude: float = Field(ge=-180.0, le=180.0, allow_inf_nan=False)
    latitude: float = Field(ge=-90.0, le=90.0, allow_inf_nan=False)
    # Which pass of a time the clocks repeat: 0 the first, 1 the second.
    fold: int | None = Field(default=None, ge=0, le=1, strict=True)


class ConventionInput(BaseModel):
    model_config = ConfigDict(extra='forbid')

    zi_convention: str = 'split_midnight'
    hour_basis: str = 'true_solar'
    day_boundary_basis: str = 'true_solar'


class FourPillarsRequest(BaseModel):
    # A misspelt include_ flag would otherwise give a chart without what was meant.
    model_config = ConfigDict(extra='forbid')

    date: str
    time: str
    location: LocationInput | None = None
    city: str | None = Field(default=None, max_length=PLACE_NAME_MAX_LENGTH)
    country: str | None = Field(default=None, max_length=PLACE_NAME_MAX_LENGTH)
    conventions: ConventionInput = Field(default_factory=ConventionInput)
    birth_time_uncertainty_seconds: float | None = None
    gender: Gender | None = None
    include_luck_pillars: bool = False
    luck_pillar_count: int = Field(
        default=DEFAULT_LUCK_PILLAR_COUNT,
        ge=1,
        le=MAX_LUCK_PILLAR_COUNT,
        strict=True,
    )
    include_luck_context: bool = False
    include_chart: bool = False
    include_hidden_stems: bool = False
    include_ten_gods: bool = False
    include_interactions: bool = False
    include_day_master_context: bool = False
    include_role_profile: bool = False
    include_reading: bool = False
    lang: Language = 'en'

    @model_validator(mode='after')
    def validate_luck_gender(self) -> 'FourPillarsRequest':
        if self.include_luck_pillars and self.gender is None:
            raise ValueError('gender is required when include_luck_pillars is true.')
        if self.include_luck_context and not self.include_luck_pillars:
            raise ValueError('include_luck_context requires include_luck_pillars.')
        return self


class EvolutionRunSettings(BaseModel):
    # Each range is ExplorerRun's (explorer_controls.py); strict, so true is no number.
    model_config = ConfigDict(extra='forbid', strict=True)

    particles: int | None = None
    temperature_steps: int | None = None
    sweeps_per_step: int | None = None
    seed: int | None = None
    dbscan_eps: float | None = Field(default=None, allow_inf_nan=False)
    dbscan_min_samples: int | None = None


class EvolutionExplorerRequest(BaseModel):
    # A misspelt override would otherwise be dropped without a word.
    model_config = ConfigDict(extra='forbid')

    date: str
    time: str
    location: LocationInput | None = None
    city: str | None = Field(default=None, max_length=PLACE_NAME_MAX_LENGTH)
    country: str | None = Field(default=None, max_length=PLACE_NAME_MAX_LENGTH)
    conventions: ConventionInput = Field(default_factory=ConventionInput)
    birth_time_uncertainty_seconds: float | None = None
    basin_index: int = 0
    flux_threshold: float = 0.0
    run: EvolutionRunSettings | None = None
    # Overrides of the model's parameters, by name (LAMBDA_MODE); resolved and
    # range-checked by explorer_controls.resolve_model_parameters.
    model: dict[str, Any] | None = None


class LocationSearchRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')

    city: str = Field(max_length=PLACE_NAME_MAX_LENGTH)
    country: str | None = Field(default=None, max_length=PLACE_NAME_MAX_LENGTH)


# The languages a place is looked up in: the page's. In Chinese a place is found by
# its Chinese name, and named in Chinese where the geocoder knows the name.
PlaceLanguage = Literal['en', 'zh']


class LocationSuggestRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')

    query: str = Field(max_length=PLACE_NAME_MAX_LENGTH)
    # As many as the geocoder is asked for, at most: a limit outside is refused.
    limit: int = Field(default=6, ge=1, le=SUGGEST_CANDIDATE_COUNT)
    language: PlaceLanguage = 'en'


class FirstChartPlace(BaseModel):
    # A place as /api/location_suggest gives it: its zone and coordinates.
    model_config = ConfigDict(extra='forbid', strict=True)

    timezone: str
    latitude: float = Field(ge=-90.0, le=90.0, allow_inf_nan=False)
    longitude: float = Field(ge=-180.0, le=180.0, allow_inf_nan=False)
    # Which pass of a time the clocks repeat: 0 the first, 1 the second.
    fold: int | None = Field(default=None, ge=0, le=1)


class FirstChartConventions(BaseModel):
    # The one convention a chart's link names: when the day changes at night.
    model_config = ConfigDict(extra='forbid', strict=True)

    zi_convention: str


class FirstChartRequest(BaseModel):
    # Asked without an account, so a misspelt or unknown field is refused, never
    # dropped without a word.
    model_config = ConfigDict(extra='forbid', strict=True)

    date: str
    time: str | None = None
    location: FirstChartPlace | None = None
    conventions: FirstChartConventions | None = None
    # The language of the Day Master's words: the canon's, English or Chinese.
    language: Literal['en', 'zh'] = 'en'


class SchoolsChoice(BaseModel):
    # The schools for this answer; each left out follows the default.
    model_config = ConfigDict(extra='forbid', strict=True)

    favourable: FavourableSchool | None = None
    season: SeasonSchool | None = None
    transits: TransitSchool | None = None


class TodayCharts(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)

    own: BirthBody = Field(alias='self')
    partner: BirthBody | None = None


class TodayBasis(BaseModel):
    # The chart the page is on, as `self`, and what the account keeps for Today
    # (GET /api/account/settings): a partner's chart, where the person is, and the
    # schools chosen; and whose chart is read.
    model_config = ConfigDict(extra='forbid', strict=True)

    place: PlaceRequest
    charts: TodayCharts
    chart: Whose = 'self'
    schools: SchoolsChoice = Field(default_factory=SchoolsChoice)


class TodayRequest(TodayBasis):
    # A day, and the language its readings are in.
    date: str
    lang: Literal['fi', 'en', 'zh']


class DaysRequest(TodayBasis):
    # The date the days run from: after it, or before it, one of the two.
    after: str | None = None
    before: str | None = None


class HiddenStemsRequest(BaseModel):
    year_pillar: str
    month_pillar: str
    day_pillar: str
    hour_pillar: str


class ResolvedCity(BaseModel):
    city: str
    region: str
    country: str
    timezone: str


class GeocodeResult(TypedDict, total=False):
    name: str
    admin1: str
    country: str
    timezone: str
    longitude: float
    latitude: float
    feature_code: str
    population: int


# Birthplaces are settlements: GeoNames populated places (PPL*) and administrative
# areas (ADM*). Airports, glaciers, islands, parks, mountains and whole countries
# are not offered, since a chart computed for their coordinates is for the wrong
# place. Every city-state (Hong Kong, Singapore, Monaco) has its own PPLC entry.
SETTLEMENT_FEATURE_CODE_PREFIXES = ('PPL', 'ADM')
# A Chinese city's name is written with 市 or without it (大连市, 大连), and the
# geocoder knows each city by one of the two, matching a name of two characters only
# exactly: 大连 finds only villages. A Chinese name is looked up both ways.
CITY_SUFFIX = '市'
# How each language joins a place's name, region and country into one line.
PLACE_LINE_SEPARATOR: dict[PlaceLanguage, str] = {'en': ', ', 'zh': '，'}


def _is_settlement(result: GeocodeResult) -> bool:
    feature_code = result.get('feature_code') or ''
    return feature_code.startswith(SETTLEMENT_FEATURE_CODE_PREFIXES)


class ResolvedPlace(TypedDict):
    """A geocoded place together with the coordinates the engine computes for."""

    city: str
    region: str
    country: str
    timezone: str
    latitude: float
    longitude: float


class LocationSuggestion(ResolvedPlace):
    display: str


class CityLookupServiceError(RuntimeError):
    """Raised when upstream geocoding service is unavailable or fails."""


def _parse_date_and_time(
    date_value: str, time_value: str
) -> tuple[int, int, int, int, int, int]:
    """The date as YYYY-MM-DD and the time as HH:MM or HH:MM:SS, as the first chart
    reads them: a date that does not exist is named as such."""
    day = birth_date(date_value)
    clock = clock_time(time_value)
    return (day.year, day.month, day.day, clock.hour, clock.minute, clock.second)


async def _resolve_city_location(
    city: str, country: str | None = None
) -> tuple[LocationInput, ResolvedCity]:
    city_name = city.strip()
    country_name = (country or '').strip()
    if not city_name:
        raise ValueError('city must not be empty.')

    query = f'{city_name}, {country_name}' if country_name else city_name
    count = 8 if country_name else 1
    results = await _search_city_candidates(query, count=count)
    if not results:
        if country_name:
            raise ValueError(
                f'Could not resolve city/country combination: {city_name}, {country_name}'
            )
        raise ValueError(f'Could not resolve city: {city_name}')

    if not country_name:
        return _city_models_from_result(results[0], city_name)

    target_country = country_name.casefold()
    for candidate in results:
        candidate_country = str(candidate.get('country') or '').strip().casefold()
        if candidate_country == target_country:
            return _city_models_from_result(candidate, city_name)
    raise ValueError(
        f'Could not resolve city/country combination: {city_name}, {country_name}'
    )


async def _search_city_candidates(
    query: str, count: int = 6, language: PlaceLanguage = 'en'
) -> list[GeocodeResult]:
    city_name = query.strip()
    if not city_name:
        return []

    safe_count = max(1, min(count, 20))
    geocoding = load_geocoding_config()
    params: dict[str, str | int] = {
        'name': city_name,
        'count': safe_count,
        'language': language,
    }
    if geocoding.api_key:
        params['apikey'] = geocoding.api_key
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(
                geocoding.url,
                params=params,
            )
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        raise CityLookupServiceError('City lookup service returned an error.') from exc
    except httpx.RequestError as exc:
        raise CityLookupServiceError('City lookup service request failed.') from exc

    payload = cast(dict[str, Any], response.json())
    raw_results_obj = payload.get('results')
    if not isinstance(raw_results_obj, list):
        return []
    raw_results = cast(list[object], raw_results_obj)
    results: list[GeocodeResult] = []
    for item in raw_results:
        if isinstance(item, dict):
            results.append(cast(GeocodeResult, item))
    return results


def _is_han(text: str) -> bool:
    return any('\u4e00' <= char <= '\u9fff' for char in text)


async def _suggest_candidates(
    query: str, language: PlaceLanguage
) -> list[GeocodeResult]:
    """The places a typed name may mean, in the geocoder's order. A Chinese name is
    looked up with 市 and without it, and the places of both answers come largest first,
    so that a city stands before the villages that share its name."""
    if language != 'zh':
        return await _search_city_candidates(
            query, count=SUGGEST_CANDIDATE_COUNT, language=language
        )
    if _is_han(query):
        other = (
            query.removesuffix(CITY_SUFFIX)
            if query.endswith(CITY_SUFFIX)
            else query + CITY_SUFFIX
        )
        names = [query] if len(other) < 2 else [query, other]
    else:
        names = [query]
    answers = await asyncio.gather(
        *(
            _search_city_candidates(name, count=SUGGEST_CANDIDATE_COUNT, language='zh')
            for name in names
        )
    )
    places: list[GeocodeResult] = []
    seen: set[tuple[object, object, object]] = set()
    for answer in answers:
        for result in answer:
            key = (result.get('name'), result.get('latitude'), result.get('longitude'))
            if key not in seen:
                seen.add(key)
                places.append(_one_chinese_name(result))
    if len(names) > 1:
        # Stable: places of the same size keep the geocoder's order.
        places.sort(key=lambda result: -(result.get('population') or 0))
    return places


def _one_chinese_name(result: GeocodeResult) -> GeocodeResult:
    """The geocoder's Chinese names sometimes give two spellings, '臺灣省 or 台灣省':
    a place's line names it by the first."""
    named: dict[str, object] = dict(result)
    for field in ('name', 'admin1', 'country'):
        value = named.get(field)
        if isinstance(value, str) and ' or ' in value:
            named[field] = value.split(' or ')[0]
    return cast(GeocodeResult, named)


def _city_models_from_result(
    top_match: GeocodeResult,
    city_fallback: str,
) -> tuple[LocationInput, ResolvedCity]:
    timezone_name = top_match.get('timezone')
    longitude = top_match.get('longitude')
    latitude = top_match.get('latitude')
    if timezone_name is None or longitude is None or latitude is None:
        raise ValueError('City resolution returned incomplete location data.')

    resolved_location = LocationInput(
        timezone=str(timezone_name),
        longitude=float(longitude),
        latitude=float(latitude),
    )
    resolved_city = ResolvedCity(
        city=str(top_match.get('name') or city_fallback),
        region=str(top_match.get('admin1') or ''),
        country=str(top_match.get('country') or ''),
        timezone=str(timezone_name),
    )
    return resolved_location, resolved_city


def _resolved_place(
    location: LocationInput, resolved_city: ResolvedCity
) -> ResolvedPlace:
    return {
        'city': resolved_city.city,
        'region': resolved_city.region,
        'country': resolved_city.country,
        'timezone': resolved_city.timezone,
        'latitude': location.latitude,
        'longitude': location.longitude,
    }


def _build_four_pillars_result(
    *,
    date_value: str,
    time_value: str,
    location: LocationInput,
    conventions_input: ConventionInput,
    birth_time_uncertainty_seconds: float | None,
    gender: Gender | None = None,
    include_luck_pillars: bool = False,
    luck_pillar_count: int = DEFAULT_LUCK_PILLAR_COUNT,
) -> dict[str, Any]:
    year, month, day, hour, minute, second = _parse_date_and_time(
        date_value, time_value
    )
    conventions = ConventionSettings(
        zi_convention=conventions_input.zi_convention,
        hour_basis=conventions_input.hour_basis,
        day_boundary_basis=conventions_input.day_boundary_basis,
    )
    birth_input = BirthInput(
        year=year,
        month=month,
        day=day,
        hour=hour,
        minute=minute,
        second=second,
        timezone_name=location.timezone,
        longitude=location.longitude,
        latitude=location.latitude,
        fold=location.fold,
        birth_time_uncertainty_seconds=birth_time_uncertainty_seconds,
        conventions=conventions,
        gender=gender,
    )
    engine_payload = compute_engine_payload(
        birth_input,
        include_luck_pillars=include_luck_pillars,
        luck_pillar_count=luck_pillar_count,
    )

    result = {
        'solar_time': {
            'utc_time': engine_payload['intermediate']['utc_time'],
            'local_mean_solar_time': engine_payload['intermediate'][
                'local_mean_solar_time'
            ],
            'true_solar_time': engine_payload['intermediate']['true_solar_time'],
            'equation_of_time_minutes': engine_payload['intermediate'][
                'equation_of_time_minutes'
            ],
        },
        'four_pillars': engine_payload['pillars'],
        'flags': engine_payload['flags'],
        'engine': engine_payload['engine'],
    }
    if include_luck_pillars:
        result['luck_pillars'] = engine_payload['luck_pillars']
    return result


def _pillar_component_from_four_pillars(
    four_pillars: dict[str, Any],
    pillar_name: str,
    component_name: str,
) -> str:
    pillar_raw = four_pillars.get(pillar_name)
    if not isinstance(pillar_raw, dict):
        raise ValueError(f'four_pillars.{pillar_name} is missing or invalid')
    pillar = cast(dict[str, Any], pillar_raw)

    component_raw = pillar.get(component_name)
    if not isinstance(component_raw, dict):
        raise ValueError(
            f'four_pillars.{pillar_name}.{component_name} is missing or invalid'
        )
    component = cast(dict[str, Any], component_raw)

    chinese_char_raw = component.get('chinese')
    if not isinstance(chinese_char_raw, str) or not chinese_char_raw:
        raise ValueError(
            f'four_pillars.{pillar_name}.{component_name}.chinese is missing or invalid'
        )
    return chinese_char_raw


def _pillar_text_for_hidden_stems(
    four_pillars: dict[str, Any],
    pillar_name: str,
) -> str:
    stem_char = _pillar_component_from_four_pillars(
        four_pillars=four_pillars,
        pillar_name=pillar_name,
        component_name='stem',
    )
    branch_char = _pillar_component_from_four_pillars(
        four_pillars=four_pillars,
        pillar_name=pillar_name,
        component_name='branch',
    )
    return f'{stem_char}{branch_char}'


def _chart_components_from_four_pillars(
    four_pillars: dict[str, Any],
) -> dict[str, tuple[str, str]]:
    components: dict[str, tuple[str, str]] = {}
    for pillar_name in ('year', 'month', 'day', 'hour'):
        components[pillar_name] = (
            _pillar_component_from_four_pillars(
                four_pillars=four_pillars,
                pillar_name=pillar_name,
                component_name='stem',
            ),
            _pillar_component_from_four_pillars(
                four_pillars=four_pillars,
                pillar_name=pillar_name,
                component_name='branch',
            ),
        )
    return components


def _build_chart_from_four_pillars(
    *,
    date_value: str,
    time_value: str,
    lang: str,
    four_pillars: dict[str, Any],
) -> ChartPayload:
    chart_components = _chart_components_from_four_pillars(four_pillars)
    hour_stem, hour_branch = chart_components['hour']
    day_stem, day_branch = chart_components['day']
    month_stem, month_branch = chart_components['month']
    year_stem, year_branch = chart_components['year']

    return build_chart(
        date_value,
        time_value,
        hour_stem,
        hour_branch,
        day_stem,
        day_branch,
        month_stem,
        month_branch,
        year_stem,
        year_branch,
        lang=lang,
    )


async def _resolve_four_pillars_location(
    payload: FourPillarsRequest,
) -> tuple[LocationInput, ResolvedCity | None]:
    city_name = (payload.city or '').strip()
    country_name = (payload.country or '').strip()
    has_city_fields = bool(city_name or country_name)

    if payload.location is not None and has_city_fields:
        raise ValueError('Provide either location or city/country, not both.')
    if payload.location is not None:
        return payload.location, None
    if not has_city_fields:
        raise ValueError('Provide either location or city/country.')
    if not city_name or not country_name:
        raise ValueError(
            'Both city and country are required when using city/country input.'
        )
    return await _resolve_city_location(city_name, country_name)


def _validate_pillar_text(pillar_text: str, field_name: str) -> tuple[str, str]:
    value = pillar_text.strip()
    if len(value) != 2:
        raise ValueError(f'{field_name} must be exactly 2 Chinese characters.')
    stem_char, branch_char = value[0], value[1]
    if stem_char not in STEMS:
        raise ValueError(f'Invalid stem in {field_name}: {stem_char}')
    if branch_char not in BRANCHES:
        raise ValueError(f'Invalid branch in {field_name}: {branch_char}')
    return stem_char, branch_char


def _build_hidden_stems_result(
    payload: HiddenStemsRequest,
) -> dict[str, dict[str, Any]]:
    lookup = _load_hidden_stems_lookup()
    pillar_inputs = {
        'year': payload.year_pillar,
        'month': payload.month_pillar,
        'day': payload.day_pillar,
        'hour': payload.hour_pillar,
    }
    qi_types = ['main', 'middle', 'residual']
    result: dict[str, dict[str, Any]] = {}
    for pillar_name, pillar_text in pillar_inputs.items():
        stem_char, branch_char = _validate_pillar_text(
            pillar_text,
            field_name=f'{pillar_name}_pillar',
        )
        hidden_chars = lookup.get(branch_char)
        if hidden_chars is None:
            raise ValueError(f'No hidden stem mapping found for branch: {branch_char}')
        enriched: list[dict[str, Any]] = []
        for i, h_char in enumerate(hidden_chars):
            stem_info = STEMS.get(h_char)
            if stem_info is None:
                raise ValueError(f'Unknown stem character in hidden stems: {h_char}')
            enriched.append(
                {
                    'char': h_char,
                    'pinyin': stem_info['pinyin'],
                    'element': stem_info['element'],
                    'polarity': stem_info['polarity'],
                    'qi_type': qi_types[i] if i < len(qi_types) else 'residual',
                }
            )
        result[pillar_name] = {
            'pillar': f'{stem_char}{branch_char}',
            'branch': branch_char,
            'hidden_stems': enriched,
        }
    return result


# Every chart request needs both mappings and the astronomical model tables: a
# broken or altered table stops the app at startup instead of failing requests one
# by one.
_load_hidden_stems_lookup()
_load_ten_gods_lookup()
earth_series()
nutation_series()
# The canon's taxonomy in each of its languages, and every sentence and label the
# readings rely on in each.
for _language in CANON_LANGUAGES:
    check_reading_canon(load_canon(_language))


def _build_ten_gods_result(
    payload: HiddenStemsRequest,
) -> dict[str, dict[str, Any]]:
    pillars = {
        pillar_name: _validate_pillar_text(
            pillar_text,
            field_name=f'{pillar_name}_pillar',
        )
        for pillar_name, pillar_text in (
            ('year', payload.year_pillar),
            ('month', payload.month_pillar),
            ('day', payload.day_pillar),
            ('hour', payload.hour_pillar),
        )
    }
    ten_gods_lookup = _load_ten_gods_lookup()
    hidden_stems = _build_hidden_stems_result(payload)
    day_master_char = pillars['day'][0]
    result: dict[str, dict[str, Any]] = {}
    for pillar_name, (stem_char, branch_char) in pillars.items():
        stem_info = STEMS[stem_char]
        stem_ten_god: TenGodName | DayMasterName = (
            DAY_MASTER
            if pillar_name == 'day'
            else ten_gods_lookup[(day_master_char, stem_char)]
        )
        hidden_entries = cast(
            list[dict[str, Any]], hidden_stems[pillar_name]['hidden_stems']
        )
        result[pillar_name] = {
            'pillar': f'{stem_char}{branch_char}',
            'stem': {
                'char': stem_char,
                'element': stem_info['element'],
                'polarity': stem_info['polarity'],
                'ten_god': stem_ten_god,
            },
            'branch': branch_char,
            'hidden_stems': [
                {
                    **hidden_entry,
                    'ten_god': ten_gods_lookup[(day_master_char, hidden_entry['char'])],
                }
                for hidden_entry in hidden_entries
            ],
        }
    return result


def _stem_profile(stem_char: str) -> tuple[tuple[int, int, int, int, int], int, int]:
    stem_info = STEMS.get(stem_char)
    if stem_info is None:
        raise ValueError(f'Unknown stem in evolution input: {stem_char}')

    element_name_raw = stem_info.get('element')
    element_name = element_name_raw.strip().lower()
    element_index = ELEMENT_INDEX_BY_NAME.get(element_name)
    if element_index is None:
        raise ValueError(f'Unknown element for stem {stem_char}: {element_name_raw}')

    polarity_raw = stem_info.get('polarity')
    polarity_name = polarity_raw.strip().lower()
    if polarity_name == 'yang':
        polarity = 1
    elif polarity_name == 'yin':
        polarity = 0
    else:
        raise ValueError(f'Unknown polarity for stem {stem_char}: {polarity_raw}')

    one_hot = [0, 0, 0, 0, 0]
    one_hot[element_index] = 1
    one_hot_tuple = cast(tuple[int, int, int, int, int], tuple(one_hot))
    return one_hot_tuple, element_index, polarity


def _build_evolution_input_from_four_pillars(
    *,
    four_pillars: dict[str, Any],
    hidden_stems: dict[str, dict[str, Any]],
) -> EvolutionInput:
    branch_ids: list[int] = []
    base_elements: list[tuple[int, int, int, int, int]] = []
    polarities: list[int] = []
    hierarchy_levels: list[int] = []
    positions: list[int] = []
    masks: list[int] = []
    vitality_stages: list[int] = []
    day_master_index = -1
    entity_index = 0

    for pillar_position, pillar_name in enumerate(
        ('year', 'month', 'day', 'hour'), start=1
    ):
        stem_char = _pillar_component_from_four_pillars(
            four_pillars=four_pillars,
            pillar_name=pillar_name,
            component_name='stem',
        )
        branch_char = _pillar_component_from_four_pillars(
            four_pillars=four_pillars,
            pillar_name=pillar_name,
            component_name='branch',
        )
        branch_id = BRANCH_ID_BY_CHAR.get(branch_char)
        if branch_id is None:
            raise ValueError(f'Unknown branch in evolution input: {branch_char}')
        branch_ids.append(branch_id)

        stem_one_hot, stem_element_index, stem_polarity = _stem_profile(stem_char)
        base_elements.append(stem_one_hot)
        polarities.append(stem_polarity)
        hierarchy_levels.append(4)
        positions.append(pillar_position)
        masks.append(1)
        vitality_stages.append(
            life_stage_anchor(stem_element_index, stem_polarity, branch_id)
        )

        if pillar_name == 'day':
            day_master_index = entity_index
        entity_index += 1

        pillar_hidden_raw = hidden_stems.get(pillar_name)
        if not isinstance(pillar_hidden_raw, dict):
            continue
        pillar_hidden = pillar_hidden_raw
        hidden_entries_raw = pillar_hidden.get('hidden_stems')
        if not isinstance(hidden_entries_raw, list):
            continue
        hidden_entries = cast(list[object], hidden_entries_raw)
        for hidden_entry_raw in hidden_entries:
            if not isinstance(hidden_entry_raw, dict):
                continue
            hidden_entry = cast(dict[str, Any], hidden_entry_raw)
            hidden_char_raw = hidden_entry.get('char')
            if not isinstance(hidden_char_raw, str) or not hidden_char_raw:
                continue
            qi_type_raw = hidden_entry.get('qi_type')
            qi_type = (
                qi_type_raw.strip().lower()
                if isinstance(qi_type_raw, str)
                else 'residual'
            )
            hierarchy = QI_HIERARCHY_BY_TYPE.get(qi_type, 1)

            hidden_one_hot, hidden_element_index, hidden_polarity = _stem_profile(
                hidden_char_raw
            )
            base_elements.append(hidden_one_hot)
            polarities.append(hidden_polarity)
            hierarchy_levels.append(hierarchy)
            positions.append(pillar_position)
            masks.append(1)
            vitality_stages.append(
                life_stage_anchor(hidden_element_index, hidden_polarity, branch_id)
            )
            entity_index += 1

    if len(branch_ids) != 4:
        raise ValueError('Evolution input requires four branch ids.')
    if day_master_index < 0:
        raise ValueError('Evolution input requires a valid Day Master index.')
    branch_ids_tuple: tuple[int, int, int, int] = (
        branch_ids[0],
        branch_ids[1],
        branch_ids[2],
        branch_ids[3],
    )

    return EvolutionInput(
        branch_ids=branch_ids_tuple,
        base_elements=tuple(base_elements),
        polarities=tuple(polarities),
        hierarchy_levels=tuple(hierarchy_levels),
        positions=tuple(positions),
        masks=tuple(masks),
        vitality_stages=tuple(vitality_stages),
        day_master_index=day_master_index,
    )


def _build_evolution_explorer_graph_data(
    evolution_input: EvolutionInput,
    basin_index: int,
    flux_threshold: float,
    run: ExplorerRun,
    parameters: ModelParameters,
) -> dict[str, Any]:
    evolution_output = run_natal_mvp(
        evolution_input=evolution_input,
        inference_config=run.inference_config(),
        postprocess_config=run.postprocess_config(),
        parameters=parameters,
    )
    evolution_payload = cast(
        dict[str, Any], json.loads(json.dumps(asdict(evolution_output)))
    )
    # With one particle to a core, every particle makes a basin of its own at the
    # least; a larger core can leave every particle outside any basin.
    if not evolution_payload.get('basins'):
        raise ValueError(
            'No basin formed: no particle had run.dbscan_min_samples '
            f'({run.dbscan_min_samples}) particles within run.dbscan_eps '
            f'({run.dbscan_eps}). Widen the radius or lower the minimum.'
        )
    return build_multi_basin_graph_data(
        evolution_payload,
        basin_index=max(0, basin_index),
        flux_threshold=max(0.0, flux_threshold),
        parameters=parameters,
    )


def _explorer_run(settings: EvolutionRunSettings | None) -> ExplorerRun:
    if settings is None:
        return DEFAULT_EXPLORER_RUN
    return replace(DEFAULT_EXPLORER_RUN, **settings.model_dump(exclude_none=True))


# ── Routes ──


@app.get('/', response_class=HTMLResponse)
async def index(
    request: Request,
    accounts: AccountsDependency,
    current: SessionDependency,
):
    """Serve the single-page application, naming the signed-in account, if any."""
    stem_options = [
        {
            'char': ch,
            'pinyin': s['pinyin'],
            'element_fi': s['element_fi'],
            'polarity': s['polarity'],
        }
        for ch, s in STEMS.items()
    ]
    branch_options = [
        {
            'char': ch,
            'pinyin': b['pinyin'],
            'animal_fi': b['animal_fi'],
            'element_fi': b['element_fi'],
            'polarity': b['polarity'],
        }
        for ch, b in BRANCHES.items()
    ]
    page = templates.TemplateResponse(
        request,
        'index.html',
        {
            'stem_options': stem_options,
            'branch_options': branch_options,
            'app_version': __version__,
            'turnstile_site_key': accounts.config.turnstile_site_key,
            'account': None
            if current is None
            else account_view(accounts, current.user),
            'billing_enabled': accounts.billing is not None,
            # Link previews name the app at its own address (EC_APP_ORIGIN).
            'app_url': accounts.config.origin + '/',
            # The engine accepts any local date within its supported years.
            'birth_date_min': f'{MIN_SUPPORTED_YEAR:04d}-01-01',
            'birth_date_max': f'{MAX_SUPPORTED_YEAR:04d}-12-31',
        },
    )
    # The page names who is signed in: no shared cache may keep it, and the browser
    # asks again before showing it anew.
    page.headers['Cache-Control'] = 'private, no-cache'
    return page


@app.get('/favicon.ico', include_in_schema=False)
async def favicon() -> FileResponse:
    """Serve the tab icon where browsers look for it by default."""
    return FileResponse(
        BASE_DIR / 'static' / 'favicon.ico', media_type='image/vnd.microsoft.icon'
    )


@app.get('/explorer/', response_class=HTMLResponse)
async def explorer_page(request: Request):
    """Serve the evolution explorer, its assets versioned like the index's."""
    return templates.TemplateResponse(
        request, 'explorer.html', {'app_version': __version__}
    )


# Mounted after the page route, which a mount at the same prefix would shadow.
app.mount('/explorer', StaticFiles(directory=EXPLORER_DIR), name='explorer')


@app.post('/api/chart', dependencies=ACCOUNT_REQUIRED)
async def create_chart(payload: ChartRequest) -> ChartPayload:
    """Return structured chart data for rendering."""
    # Validate characters
    for field in ['hour_stem', 'day_stem', 'month_stem', 'year_stem']:
        if getattr(payload, field) not in STEMS:
            raise HTTPException(
                status_code=400,
                detail=f'Invalid stem: {getattr(payload, field)}',
            )
    for field in ['hour_branch', 'day_branch', 'month_branch', 'year_branch']:
        if getattr(payload, field) not in BRANCHES:
            raise HTTPException(
                status_code=400,
                detail=f'Invalid branch: {getattr(payload, field)}',
            )
    try:
        _parse_date_and_time(payload.date, payload.time)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    chart = build_chart(
        payload.date,
        payload.time,
        payload.hour_stem,
        payload.hour_branch,
        payload.day_stem,
        payload.day_branch,
        payload.month_stem,
        payload.month_branch,
        payload.year_stem,
        payload.year_branch,
        lang=payload.lang,
    )
    return chart


@app.post('/api/four_pillars', dependencies=ACCOUNT_REQUIRED)
async def calculate_four_pillars(payload: FourPillarsRequest) -> dict[str, Any]:
    """Calculate true solar time and four pillars from date/time with either location or city/country."""
    try:
        location, resolved_city = await _resolve_four_pillars_location(payload)
        result = _build_four_pillars_result(
            date_value=payload.date,
            time_value=payload.time,
            location=location,
            conventions_input=payload.conventions,
            birth_time_uncertainty_seconds=payload.birth_time_uncertainty_seconds,
            gender=payload.gender,
            include_luck_pillars=payload.include_luck_pillars,
            luck_pillar_count=payload.luck_pillar_count,
        )
    except NonexistentTimeError as exc:
        raise ClockTimeRefused('skipped', str(exc)) from exc
    except AmbiguousTimeError as exc:
        raise ClockTimeRefused('repeated', str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail='Internal engine error.') from exc

    response: dict[str, Any] = {
        'solar_time': result['solar_time'],
        'four_pillars': result['four_pillars'],
        'flags': result['flags'],
        'engine': result['engine'],
    }
    if resolved_city is not None:
        response['resolved_location'] = _resolved_place(location, resolved_city)

    if payload.include_luck_pillars:
        response['luck_pillars'] = result['luck_pillars']

    four_pillars = cast(dict[str, Any], result['four_pillars'])
    try:
        if payload.include_chart:
            response['chart'] = _build_chart_from_four_pillars(
                date_value=payload.date,
                time_value=payload.time,
                lang=payload.lang,
                four_pillars=four_pillars,
            )
            # A chart with luck pillars draws them as it draws the natal pillars.
            if payload.include_luck_pillars:
                response['luck_chart'] = build_luck_chart(
                    [
                        (
                            pillar['sequence'],
                            pillar['stem']['chinese'],
                            pillar['branch']['chinese'],
                        )
                        for pillar in result['luck_pillars']['pillars']
                    ],
                    lang=payload.lang,
                )
        if payload.include_role_profile:
            response['role_profile'] = build_role_profile(
                _chart_components_from_four_pillars(four_pillars),
                _load_hidden_stems_lookup(),
                _load_ten_gods_lookup(),
            )
        if payload.include_day_master_context:
            response['day_master_context'] = build_day_master_context(
                _chart_components_from_four_pillars(four_pillars),
                _load_hidden_stems_lookup(),
                _load_ten_gods_lookup(),
            )
        if payload.include_interactions:
            response['interactions'] = detect_interactions(
                _chart_components_from_four_pillars(four_pillars)
            )
        if payload.include_luck_context:
            response['luck_context'] = build_luck_context(
                _chart_components_from_four_pillars(four_pillars),
                result['luck_pillars']['pillars'],
                _load_hidden_stems_lookup(),
                _load_ten_gods_lookup(),
            )
        if payload.include_reading:
            components = _chart_components_from_four_pillars(four_pillars)
            natal_interactions = detect_interactions(components)
            # The canon is written in English and Chinese: a Chinese chart reads it
            # in Chinese, any other in English (a Finnish page asks for none).
            canon = load_canon('zh' if payload.lang == 'zh' else 'en')
            response['reading'] = build_reading(
                canon,
                components,
                _load_ten_gods_lookup(),
                natal_interactions,
            )
            # With its luck context, a chart reads each of its luck pillars too.
            if payload.include_luck_context:
                response['luck_reading'] = build_luck_reading(
                    canon,
                    components,
                    _load_ten_gods_lookup(),
                    natal_interactions,
                    result['luck_pillars']['pillars'],
                    response['luck_context']['decades'],
                )
        if payload.include_hidden_stems or payload.include_ten_gods:
            hidden_stems_request = HiddenStemsRequest(
                year_pillar=_pillar_text_for_hidden_stems(four_pillars, 'year'),
                month_pillar=_pillar_text_for_hidden_stems(four_pillars, 'month'),
                day_pillar=_pillar_text_for_hidden_stems(four_pillars, 'day'),
                hour_pillar=_pillar_text_for_hidden_stems(four_pillars, 'hour'),
            )
            if payload.include_hidden_stems:
                response['hidden_stems'] = _build_hidden_stems_result(
                    hidden_stems_request
                )
            if payload.include_ten_gods:
                response['ten_gods'] = _build_ten_gods_result(hidden_stems_request)
    except ValueError as exc:
        raise HTTPException(status_code=500, detail='Internal engine error.') from exc

    return response


@app.post('/api/first_chart')
def first_chart(
    payload: FirstChartRequest, request: Request, accounts: AccountsDependency
) -> FirstChart:
    """The first chart, without an account: what a date settles, alone or with its
    place and time (eight_characters/first_chart.py). Each client may ask for a
    limited number an hour."""
    place = payload.location
    try:
        birth = parse_first_birth(
            payload.date,
            payload.time,
            None
            if place is None
            else Place(
                timezone=place.timezone,
                latitude=place.latitude,
                longitude=place.longitude,
                fold=place.fold,
            ),
            *(
                ()
                if payload.conventions is None
                else (payload.conventions.zi_convention,)
            ),
        )
    except FirstChartInputError as exc:
        raise refused(str(exc), exc.clock) from exc
    count_chart_request(request, accounts)
    try:
        return build_first_chart(birth, payload.language)
    except FirstChartInputError as exc:
        # A clock time the place skipped, or repeated without a fold.
        raise refused(str(exc), exc.clock) from exc


@app.get('/api/evolution_controls')
async def evolution_controls() -> dict[str, Any]:
    """The explorer's run settings, conventions and model parameters, with ranges."""
    return catalogue()


@app.post('/api/evolution_explorer', dependencies=ACCOUNT_REQUIRED)
async def evolution_explorer(payload: EvolutionExplorerRequest) -> dict[str, Any]:
    """Build explorer graph data from date/time and city/location input."""
    try:
        run = _explorer_run(payload.run)
        parameters = resolve_model_parameters(payload.model or {})
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    resolved_city: ResolvedCity | None = None
    try:
        location_payload = FourPillarsRequest(
            date=payload.date,
            time=payload.time,
            location=payload.location,
            city=payload.city,
            country=payload.country,
            conventions=payload.conventions,
            birth_time_uncertainty_seconds=payload.birth_time_uncertainty_seconds,
            include_chart=False,
            include_hidden_stems=False,
            lang='fi',
        )
        location, resolved_city = await _resolve_four_pillars_location(location_payload)
        four_pillars_result = _build_four_pillars_result(
            date_value=payload.date,
            time_value=payload.time,
            location=location,
            conventions_input=payload.conventions,
            birth_time_uncertainty_seconds=payload.birth_time_uncertainty_seconds,
        )
        four_pillars = cast(dict[str, Any], four_pillars_result['four_pillars'])
        hidden_stems_payload = _build_hidden_stems_result(
            HiddenStemsRequest(
                year_pillar=_pillar_text_for_hidden_stems(four_pillars, 'year'),
                month_pillar=_pillar_text_for_hidden_stems(four_pillars, 'month'),
                day_pillar=_pillar_text_for_hidden_stems(four_pillars, 'day'),
                hour_pillar=_pillar_text_for_hidden_stems(four_pillars, 'hour'),
            )
        )
        evolution_input = _build_evolution_input_from_four_pillars(
            four_pillars=four_pillars,
            hidden_stems=hidden_stems_payload,
        )
        graph_data = await run_in_threadpool(
            _build_evolution_explorer_graph_data,
            evolution_input,
            payload.basin_index,
            payload.flux_threshold,
            run,
            parameters,
        )
    except CityLookupServiceError as exc:
        raise HTTPException(
            status_code=500,
            detail='City lookup service unavailable.',
        ) from exc
    except (ValueError, AmbiguousTimeError, NonexistentTimeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail='Internal engine error.') from exc

    response: dict[str, Any] = {
        'graph_data': {
            **graph_data,
            'parameters': {
                'run': run.describe(),
                'conventions': payload.conventions.model_dump(),
                'model': describe_model(parameters),
            },
        }
    }
    if resolved_city is not None:
        response['resolved_location'] = _resolved_place(location, resolved_city)
    return response


@app.post('/api/location_search')
async def location_search(payload: LocationSearchRequest) -> dict[str, ResolvedPlace]:
    """Resolve a free-text city query and return canonical city metadata."""
    try:
        location, resolved_city = await _resolve_city_location(
            payload.city, payload.country
        )
    except CityLookupServiceError as exc:
        raise HTTPException(
            status_code=500,
            detail='City lookup service unavailable.',
        ) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail='Internal engine error.') from exc

    return {'resolved_location': _resolved_place(location, resolved_city)}


@app.post('/api/location_suggest')
async def location_suggest(
    payload: LocationSuggestRequest,
) -> dict[str, list[LocationSuggestion]]:
    """Return settlement suggestions for autosuggest input."""
    query = payload.query.strip()
    if not query:
        return {'suggestions': []}
    limit = payload.limit

    try:
        results = await _suggest_candidates(query, payload.language)
    except CityLookupServiceError as exc:
        raise HTTPException(
            status_code=500,
            detail='City lookup service unavailable.',
        ) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail='Internal engine error.') from exc

    suggestions: list[LocationSuggestion] = []
    for result in results:
        if len(suggestions) == limit:
            break
        if not _is_settlement(result):
            continue
        try:
            location, resolved_city = _city_models_from_result(result, query)
        except ValueError:
            continue
        place = _resolved_place(location, resolved_city)
        # Places often share a name, so the label carries the region; the coordinates
        # tell apart the ones that share a region too.
        label_parts = (place['city'], place['region'], place['country'])
        separator = PLACE_LINE_SEPARATOR[payload.language]
        suggestions.append(
            {**place, 'display': separator.join(part for part in label_parts if part)}
        )

    return {'suggestions': suggestions}


@app.post('/api/hidden_stems', dependencies=ACCOUNT_REQUIRED)
async def hidden_stems(
    payload: HiddenStemsRequest,
) -> dict[str, dict[str, dict[str, Any]]]:
    """Resolve hidden stems for the four supplied pillar pairs."""
    try:
        hidden_stems_payload = _build_hidden_stems_result(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail='Internal hidden stems lookup error.'
        ) from exc

    return {'hidden_stems': hidden_stems_payload}


# ── Today ──


_DAY = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}')


def _day(text: str, field: str = 'date') -> date:
    """The date a request names in `field`; 400 naming that field, or the date, if it
    is not one."""
    if _DAY.fullmatch(text) is None:
        raise HTTPException(
            status_code=400, detail=f'{field} must be in YYYY-MM-DD format.'
        )
    try:
        return date.fromisoformat(text)
    except ValueError as exc:
        raise HTTPException(
            status_code=400, detail=f'{text} is not a date that exists.'
        ) from exc


@app.get('/api/schools')
def schools() -> Catalog:
    """Every school Today can follow, in Finnish and English, with its sources and
    which is the default (docs/Today.md)."""
    return school_catalog()


def _today_basis(
    payload: TodayBasis,
) -> tuple[AccountPlace, Birth, Birth | None, Schools]:
    """What a day, or days, are read for: the place, the chart read and the other one
    sent (None for no partner), and the schools. 400 for any that cannot be read, and
    for the partner's chart asked for without one."""
    try:
        place = place_of(payload.place)
        own = birth_of(payload.charts.own)
        partner = (
            None if payload.charts.partner is None else birth_of(payload.charts.partner)
        )
        chosen = ChosenSchools(
            favourable=payload.schools.favourable,
            season=payload.schools.season,
            transits=payload.schools.transits,
        )
    except (FirstChartInputError, TodayInputError) as exc:
        raise refused(str(exc), exc.clock) from exc
    except RecordError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if payload.chart == 'self':
        return place, own, partner, chosen.effective()
    if partner is None:
        raise HTTPException(
            status_code=400, detail="chart is partner, but no partner's chart is sent."
        )
    return place, partner, own, chosen.effective()


@app.post('/api/today', dependencies=ACCOUNT_REQUIRED)
def today_from_request(payload: TodayRequest, response: Response) -> TodayAnswer:
    """Everything Today shows for a date: for the chart sent as `self`, with a
    partner's beside it, at a place, by the schools chosen (docs/Today.md)."""
    day = _day(payload.date)
    place, subject, other, schools_used = _today_basis(payload)
    try:
        answer = build_today(
            day, place, subject, other, schools_used, payload.lang, payload.chart
        )
    except TodayInputError as exc:
        raise refused(str(exc), exc.clock) from exc
    response.headers['Cache-Control'] = 'private, no-cache'
    return answer


@app.post('/api/today/days', dependencies=ACCOUNT_REQUIRED)
def today_days_from_request(payload: DaysRequest, response: Response) -> DaysAnswer:
    """The days of three weeks after a date, or before it, each as a day's run has it,
    for the chart read at a place by the schools chosen: for Today's carousel to go
    past a day's own run (docs/api.md)."""
    if (payload.after is None) == (payload.before is None):
        raise HTTPException(
            status_code=400, detail='Send after or before: the date the days run from.'
        )
    after = None if payload.after is None else _day(payload.after, 'after')
    before = None if payload.before is None else _day(payload.before, 'before')
    place, subject, _other, schools_used = _today_basis(payload)
    try:
        answer = build_days(
            subject, place, schools_used, payload.chart, after=after, before=before
        )
    except TodayInputError as exc:
        raise refused(str(exc), exc.clock) from exc
    response.headers['Cache-Control'] = 'private, no-cache'
    return answer
