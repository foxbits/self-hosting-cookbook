.PHONY: pull build run run-update update-run create-db delete-db delete-volume clean-disk

pull:
	@echo "Both luna services build from local Dockerfiles; run 'make build' to pull refreshed base images."

build:
	docker compose build --pull

create-db:
	@if [ "$$(grep -E '^DATABASE_TYPE=' .env | cut -d'=' -f2)" = "postgresql" ]; then \
		docker exec -e PGPASSWORD=$$(grep -E '^POSTGRES_PASSWORD=' .env | cut -d'=' -f2) datastore-sql psql -U $$(grep -E '^POSTGRES_USER=' .env | cut -d'=' -f2) -c "CREATE DATABASE openwebui;" 2>/dev/null || true; \
	fi

delete-db:
	@if [ "$$(grep -E '^DATABASE_TYPE=' .env | cut -d'=' -f2)" = "postgresql" ]; then \
		docker exec -e PGPASSWORD=$$(grep -E '^POSTGRES_PASSWORD=' .env | cut -d'=' -f2) datastore-sql psql -U $$(grep -E '^POSTGRES_USER=' .env | cut -d'=' -f2) -c "DROP DATABASE openwebui;" 2>/dev/null || true; \
	fi

delete-volume:
	docker volume rm -f luna_openwebui-data luna_open-terminal-data

run:
	docker compose down
	$(MAKE) create-db
	docker compose up -d

run-update:
	$(MAKE) build
	$(MAKE) run
	$(MAKE) clean-disk

# Alias for run-update
update-run: run-update

clean-disk:
	docker system prune -f
	docker image prune -a -f
