.PHONY: install dev-api dev-worker test test-all lint format db-migrate seed compute-conjunctions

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
	uv run mypy packages apps

format:
	uv run ruff format .
	uv run ruff check --fix .

db-migrate:
	uv run alembic upgrade head

fetch-tle:
	uv run python -c "import asyncio; from worker.main import fetch_and_store_tles; asyncio.run(fetch_and_store_tles())"

fetch-weather:
	uv run python -c "import asyncio; from worker.main import fetch_and_store_weather; asyncio.run(fetch_and_store_weather())"

compute-conjunctions:
	uv run python -c "from worker.main import compute_and_store_conjunctions; print('stored', compute_and_store_conjunctions())"

seed:
	uv run python -c "from shared.database.engine import create_db_and_tables; create_db_and_tables()"
	uv run python -c "import asyncio; from worker.main import fetch_and_store_tles; asyncio.run(fetch_and_store_tles())"
	uv run python -c "from worker.main import compute_and_store_conjunctions; print('stored', compute_and_store_conjunctions())"
