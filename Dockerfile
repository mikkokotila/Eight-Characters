FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential git openssh-client \
    && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml README.md requirements.lock /app/
COPY eight_characters /app/eight_characters

# Exactly the locked versions, which CI tested; `pip check` stops the build if the lock
# misses anything the app needs.
RUN pip install --upgrade pip \
    && pip install --no-deps -r requirements.lock \
    && pip install --no-deps . \
    && pip check

EXPOSE 8000

CMD sh -c "uvicorn eight_characters.main:app --host 0.0.0.0 --port ${PORT:-8000}"
