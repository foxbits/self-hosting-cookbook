SHELL := /bin/bash
-include .env
.PHONY: pull build run run-update update-run create-db delete-db delete-volume generate-override clean-override clean-disk

pull:
	@echo "Both luna services build from local Dockerfiles; run 'make build' to pull refreshed base images."

build:
	docker compose build --pull

clean-override:
	@rm -f docker-compose.override.yml

generate-override:
	$(MAKE) clean-override
	@if [ -n "$(OPEN_TERMINAL_MOUNTS)" ]; then \
		echo "services:" > docker-compose.override.yml; \
		echo "  open-terminal:" >> docker-compose.override.yml; \
		echo "    volumes:" >> docker-compose.override.yml; \
		IFS=',' read -ra PARTS <<< "$(OPEN_TERMINAL_MOUNTS)"; \
		for part in "$${PARTS[@]}"; do \
			part="$$(printf '%s' "$${part}" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$$//')"; \
			source_path="$${part%%:*}"; \
			target_path="$${part#*:}"; \
			if [ -z "$${source_path}" ] || [ -z "$${target_path}" ] || [ "$${source_path}" = "$${part}" ]; then \
				echo "Invalid OPEN_TERMINAL_MOUNTS entry '$${part}': expected <host-folder>:<container-folder>" >&2; \
				rm -f docker-compose.override.yml; \
				exit 1; \
			fi; \
			echo "      - \"$${source_path}:$${target_path}\"" >> docker-compose.override.yml; \
		done; \
		echo "Generated docker-compose.override.yml"; \
	fi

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
	$(MAKE) generate-override
	@if [ -f docker-compose.override.yml ]; then \
		docker compose -f docker-compose.yml -f docker-compose.override.yml up -d; \
	else \
		docker compose up -d; \
	fi

run-update:
	$(MAKE) build
	$(MAKE) run
	$(MAKE) clean-disk

# Alias for run-update
update-run: run-update

clean-disk:
	docker system prune -f
	docker image prune -a -f
