<h3 align="center">Eightchord: the Four Pillars app, with its deterministic engine and API.</h3>
<p align="center">
<a href="#value-proposition">Value Proposition</a> •
<a href="#quick-start">Quick Start</a> •
<a href="#contributing">Contributing</a> •
<a href="#license">License</a>
</p>
<hr>

# Value Proposition

This repository is the app at [my.eightchord.com](https://my.eightchord.com). Its engine
computes true solar time and the Four Pillars (year, month, day, hour) with rigorous
deterministic conventions and explicit ambiguity flags, and the app reads each chart from
its own canon, in English and Chinese: luck pillars, Today, comparisons and saved charts,
with accounts. The same engine answers through the API.

# Quick Start

If your environment is already configured, with the account settings in
[Accounts, on a laptop](docs/Developer/Accounts.md#on-a-laptop), use these three
examples:

1) Running the app

```bash
uvicorn eight_characters.main:app --reload
```

2) Checking the service

```bash
curl http://127.0.0.1:8000/
```

3) Calling the Four Pillars API, with the session cookie of a browser signed in to
the page (charts need an account)

```bash
curl -X POST 'http://127.0.0.1:8000/api/four_pillars' \
  -b "ec_session=$SESSION" \
  -H 'Content-Type: application/json' \
  -d '{
    "date": "1988-02-04",
    "time": "16:30:00",
    "city": "Chengdu",
    "country": "China"
  }'
```

For complete setup, configuration, and deployment instructions, see
[Get Started](docs/Developer/Get-Started.md).

# Contributing

The simplest way to contribute is by picking up an
[open issue](https://github.com/mikkokotila/Eight-Characters/issues).

Before contributing, start with [Get Started](docs/Developer/Get-Started.md).

# Vulnerabilities

Report vulnerabilities privately through
[GitHub Security Advisories](https://github.com/mikkokotila/Eight-Characters/security/advisories/new).

# Citations

If you use Eight Characters for published work, please cite:

Eight Characters [Computer software]. (2026). Retrieved from
https://github.com/mikkokotila/Eight-Characters.

# License

[MIT License](LICENSE.md).
