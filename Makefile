.PHONY: install dev-api dev-worker test test-all lint format db-migrate

install:
	uv sync --all-packages
	cd apps/web && pnpm install

dev-api:
	uv run uvicorn api.main:app --reload --host 0.0.0.0 --port 8000

dev-worker:
	uv run python -m worker.main

dev-web:
	cd apps/web && pnpm dev

test:
	uv run pytest tests/unit/ -x --tb=short -v

test-all:
	uv run pytest tests/ --cov --cov-report=html

lint:
	uv run ruff check .
	uv run ruff format --check .

format:
	uv run ruff format .
	uv run ruff check --fix .

db-migrate:
	uv run alembic upgrade head

fetch-tle:
	uv run python -c "import asyncio; from worker.main import fetch_and_store_tles; asyncio.run(fetch_and_store_tles())"

fetch-weather:
	uv run python -c "import asyncio; from worker.main import fetch_and_store_weather; asyncio.run(fetch_and_store_weather())"
