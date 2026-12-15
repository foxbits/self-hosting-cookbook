.PHONY: build run run-update update-run clean-disk

build:
	docker compose pull
	$(eval DOCKER_GID=$(shell stat -c '%g' /var/run/docker.sock))
	DOCKER_GID=$(DOCKER_GID) docker compose build --no-cache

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
