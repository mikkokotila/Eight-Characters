# API Endpoints (Developer)

## Goals

- Keep endpoint contracts explicit and stable.
- Ensure one consistent error shape for all API failures.
- Document cross-endpoint dependencies and frontend usage.

## Endpoint Inventory

The account endpoints (`/api/account/...`) are described in [Accounts](Accounts.md).

### `POST /api/four_pillars`

- **Purpose**: canonical compute endpoint for solar time + Four Pillars.
- **Primary callers**: frontend submit flow and external API clients.
- **Input modes**:
  - explicit `location` (`timezone`, `longitude`, `latitude`, optional `fold`)
  - `city` + `country` (resolved through geocoding to the first match in that
    country; the response's `resolved_location` names the place used,
    including its `region`, `latitude` and `longitude`)
- **Optional enrichments**:
  - `include_luck_pillars=true` adds ten-year pillars; `gender` (`male`/`female`)
    is then required, and `luck_pillar_count` is a strict integer 1-12 (default 10).
    See [Luck pillars](../Luck-Pillars.md) for calculation and uncertainty contracts.
  - `include_chart=true` adds chart payload from `build_chart`
  - `include_hidden_stems=true` adds hidden stems payload from `_build_hidden_stems_result`
  - `include_ten_gods=true` adds ten gods payload from `_build_ten_gods_result`
    (stem and hidden stem ten gods relative to the Day Master)
- **Internal calls**:
  - `_resolve_four_pillars_location`
  - `_build_four_pillars_result`
  - (optional) `build_chart`
  - (optional) `_build_hidden_stems_result`
  - (optional) `_build_ten_gods_result`
- **Error behavior**:
  - `400` for user/input/time-validation errors
  - `500` for unexpected internal errors

### `POST /api/evolution_explorer`

- **Purpose**: graph data for the evolution explorer page.
- **Primary callers**: `eight_characters/explorer/app.js`.
- **Input modes**: the same as `POST /api/four_pillars` (`location`, or
  `city` + `country`), plus `basin_index` and `flux_threshold`, and the
  optional `run` settings and `model` overrides. Unknown fields are rejected.
- **Internal calls**:
  - `_explorer_run` and `explorer_controls.resolve_model_parameters`, before any
    other work: the run's `ExplorerRun` and `ModelParameters`, range-checked
  - `_resolve_four_pillars_location`
  - `_build_four_pillars_result`
  - `_build_hidden_stems_result`
  - `_build_evolution_input_from_four_pillars`
  - `_build_evolution_explorer_graph_data` (in a worker thread), which runs the
    engine and draws the graph with the same `ModelParameters`
- **Error behavior**:
  - `400` for user/input/time-validation errors, for an override out of range,
    unknown or of the wrong shape, and for a run that forms no basin
  - `500` when the geocoder is unavailable or for unexpected internal errors

### `GET /api/evolution_controls`

- **Purpose**: the explorer's run settings, conventions and model parameters,
  with their defaults, ranges and labels.
- **Primary callers**: `eight_characters/explorer/parameters.js`, when the
  parameter pane first opens.
- **Internal calls**: `explorer_controls.catalogue`.

### `POST /api/chart`

- **Purpose**: render payload endpoint for explicit pillar-character inputs.
- **Primary callers**: external clients that already have pillar characters.
- **Internal calls**: `build_chart`.
- **Validation**:
  - stem fields are validated against `STEMS`
  - branch fields are validated against `BRANCHES`
- **Error behavior**:
  - `400` with `detail` for invalid stem/branch values

### `POST /api/hidden_stems`

- **Purpose**: hidden stem expansion for four two-character pillars.
- **Primary callers**: external API clients and optional backend composition path.
- **Internal calls**: `_build_hidden_stems_result`.
- **Error behavior**:
  - `400` with `detail` for invalid pillar format/content

### `POST /api/location_suggest`

- **Purpose**: autosuggest while user types location text.
- **Primary callers**: frontend location input.
- **Internal calls**:
  - `_suggest_candidates`, which asks `_search_city_candidates` for
    `SUGGEST_CANDIDATE_COUNT`, 20, candidates in the request's `language`; a
    Chinese name is asked for with 市 and without it, and the two answers are
    merged, largest place first
  - `_is_settlement`
  - `_city_models_from_result`
  - `_resolved_place`
- **Notes**:
  - empty query returns `{"suggestions": []}` without error
  - only settlements are suggested: GeoNames feature codes `PPL*` (populated
    places) and `ADM*` (administrative areas); airports, glaciers, islands,
    parks, mountains, countries and results without a feature code are left
    out, and `limit` (clamped to 1-20) counts the settlements kept
  - each suggestion is one geocoded place: `city`, `region`, `country`,
    `timezone`, `latitude`, `longitude` and a `display` label joining city,
    region and country (`, ` in English, `，` in Chinese)
  - names repeat (four places called Chengdu in China, two per province), so
    only the coordinates identify a place; callers compute with the chosen
    suggestion's coordinates as `location`, never by re-resolving its name
- **Error behavior**:
  - `400` for invalid query params
  - `500` for unexpected failures

### `POST /api/location_search`

- **Purpose**: deterministic city resolution endpoint.
- **Primary callers**: currently external/programmatic clients (not required by current frontend flow).
- **Input**: `city` and optional `country`.
- **Output**: `resolved_location` with the first match's `city`, `region`,
  `country`, `timezone`, `latitude` and `longitude`.
- **Internal calls**: `_resolve_city_location`, `_resolved_place`.
- **Error behavior**:
  - `400` with `detail` when a city cannot be resolved
  - `500` for unexpected failures

## Mapping Data

- Canonical mapping assets live in `eight_characters/resources/mappings/`.
- Current tracked mappings:
  - `hidden-stems.csv`
  - `ten-gods.csv`
  - `stem-map.csv`
  - `branch-mapping.csv`
- Runtime hidden stems lookup in `eight_characters/main.py` reads from this directory first.
- Runtime ten gods lookup in `eight_characters/main.py` reads `ten-gods.csv`
  through `parse_ten_gods_mapping` (`eight_characters/ten_gods.py`). It rejects
  a malformed or incomplete table, and any cell that disagrees with the
  element-cycle derivation in `evolution.primitives.ten_god_index`, instead of
  skipping it. Both mappings load when `main` is imported, so a broken table
  stops the app at startup. `tests/test_api_ten_gods.py` also checks the table
  against the `lunar-python` reference.

## Frontend Flow

Current UI submit flow:

1. `POST /api/four_pillars` with:
   - `location` built from the picked suggestion's `timezone`, `latitude` and
     `longitude` (never its `city` and `country`, which would be resolved
     again to the first place so named)
   - `date`, `time`
   - `include_chart=true`
   - `include_hidden_stems=true`
   - `include_ten_gods=true`
   - `include_interactions=true`, `include_day_master_context=true`,
     `include_role_profile=true`

   Before the request the page checks the date and time itself: the date
   field's `min`/`max` come from the engine policy's supported years
   (`MIN_SUPPORTED_YEAR`, `MAX_SUPPORTED_YEAR`), and a missing or
   out-of-range value is named beneath its own field in the page language.
   While the request runs, Create chart reads "Creating chart…", is disabled
   and the form is `aria-busy`. A failed request, or chart evidence that fails
   its consistency checks, is shown in the form's alert region above the
   button, never in the location status.
2. Render chart from `response.chart`, with the picked suggestion's `city`
   appended to the header; the tab title names the chart the same way.
3. Render ten gods on the card backs from `response.ten_gods`.
4. Render hidden stems from `response.hidden_stems`.

The chart's Evolution view opens the explorer page (`GET /explorer/`, rendered
from `templates/explorer.html` with versioned asset URLs) with the chart's birth
in the URL: `date`, `time`, and the picked place's `latitude`, `longitude` and
`timezone`. The explorer sends them to `POST /api/evolution_explorer` as
`location`. It still accepts older links that carry `city` and `country`
instead (resolved by name), shows an error in its status bar for a link with
only part of the birth or with both kinds of place, and shows the bundled
sample chart (`explorer/data.js`) only when the URL has no birth at all.

The explorer's parameter pane (`explorer/parameters.js`) asks
`GET /api/evolution_controls` when it first opens. Its Recompute asks
`POST /api/evolution_explorer` again for the same birth and basin, with `run`,
`conventions` and `model` holding every value that differs from its default.
The answer's `graph_data.parameters` tells the pane what the graph was computed
with, and `app.js` draws the new graph through `window.EC_EXPLORER.redraw`.

Chart card interactions:

- The display switch shows characters, Ten Gods or hidden stems on every card.
- Quick click on a branch card toggles its hidden stems panel.
- Holding any card for half a second flips it to its ten god; branch cards list
  the ten god of every hidden stem, with their qi type. Holding again flips it
  back. A card changed by hand makes the display switch read mixed; pressing
  its choice again shows it on every card.
- The chart's EN/中文 switch requests the same chart again with the other `lang`,
  keeping the display.

Location typing flow:

1. `POST /api/location_suggest` while user types. The field is an ARIA
   combobox and the list, hanging from it, a listbox. Each option shows the
   suggestion's `display` label with its coordinates and timezone, which tell
   apart places that share a name and region. An empty answer reads "No
   matching places."; an answer without a `suggestions` array is a failed
   search.
2. User selects a suggestion. The page keeps the whole suggestion and shows
   its coordinates in the status line. The field stays editable: any edit
   drops the pick and searches again, and Create chart stays disabled until a
   suggestion is picked.
3. Edit returns from the chart to the form with the pick, date and time
   kept, so another chart for the same place needs no new pick. New chart
   returns to an empty form.

## Error Contract (All Endpoints)

Non-2xx responses must be:

```json
{
  "detail": "Human-readable error message"
}
```

FastAPI request validation errors are normalized through a global
`RequestValidationError` handler and returned as `400` with this same payload
shape.

## Geocoding connection

Place search uses Open-Meteo. With no customer configuration, its public endpoint
remains available for non-commercial evaluation. Before commercial use, acquire or
supply an appropriate [licence](https://open-meteo.com/en/pricing), then configure:

```
EC_GEOCODING_URL=https://customer-geocoding-api.open-meteo.com/v1/search
EC_GEOCODING_API_KEY=<server-only customer key>
```

The customer endpoint and key are required together. Unsupported URLs, whitespace
in keys and keys attached to the public endpoint stop startup. Customer errors never
trigger a public-endpoint retry. Keys stay outside Git and client responses; do not
enable HTTP client's request-URL logging because Open-Meteo authenticates by query
parameter. Installation, commercial licence and a native customer lookup must be
verified separately; configuration tests alone do not establish licensed access.
