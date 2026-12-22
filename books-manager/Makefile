.PHONY: pull create-db run run-update update-run clean-disk

SHELL := /bin/sh

pull:
	docker compose pull

create-db:
	@DB_USER=$$(grep -E '^POSTGRES_USER=' .env | cut -d'=' -f2) ; \
	DB_PASS=$$(grep -E '^POSTGRES_PASSWORD=' .env | cut -d'=' -f2) ; \
	DB_NAME=$$(grep -E '^POSTGRES_DB=' .env | cut -d'=' -f2) ; \
	if [ -z "$${DB_USER}" ] || [ -z "$${DB_PASS}" ] || [ -z "$${DB_NAME}" ]; then \
		echo "POSTGRES_USER, POSTGRES_PASSWORD and POSTGRES_DB must be set in .env" >&2 ; \
		exit 1 ; \
	fi ; \
	DB_EXISTS=$$(docker exec -e PGPASSWORD="$${DB_PASS}" datastore-sql psql -U "$${DB_USER}" -tAc "SELECT 1 FROM pg_database WHERE datname='$${DB_NAME}'" 2>/dev/null) ; \
	if [ "$${DB_EXISTS}" != "1" ]; then \
		echo "Creating database $${DB_NAME}..." ; \
		docker exec -e PGPASSWORD="$${DB_PASS}" datastore-sql psql -U "$${DB_USER}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE $${DB_NAME};" ; \
	else \
		echo "Database $${DB_NAME} already exists, skipping creation." ; \
	fi ; \
	echo "Ensuring BookOrbit extensions in $${DB_NAME}..." ; \
	docker exec -e PGPASSWORD="$${DB_PASS}" datastore-sql psql -U "$${DB_USER}" -d "$${DB_NAME}" -v ON_ERROR_STOP=1 -c 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp"; CREATE EXTENSION IF NOT EXISTS pg_trgm; CREATE EXTENSION IF NOT EXISTS unaccent; CREATE EXTENSION IF NOT EXISTS vector;'

run:
	docker compose down
	$(MAKE) create-db
	docker compose up -d

run-update:
	$(MAKE) pull
	$(MAKE) run
	$(MAKE) clean-disk

# Alias for run-update
update-run: run-update

clean-disk:
	docker system prune -f
	docker image prune -a -f
