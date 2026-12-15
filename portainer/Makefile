.PHONY: build run run-update update-run clean-disk

build:
	docker compose pull
	docker compose build --no-cache

run:
	docker compose down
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
