.PHONY: pull run run-update update-run clean-disk

pull:
	docker compose pull

run:
	docker compose down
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
