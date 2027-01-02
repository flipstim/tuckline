# SPDX-FileCopyrightText: Copyright (C) Nicolas Lamirault <nicolas.lamirault@gmail.com>
# SPDX-License-Identifier: Apache-2.0

BANNER = T U C K L I N E

SHELL = /bin/bash -o pipefail

DIR = $(shell pwd)

# Local web server for the game (browsers block assets over file://)
PORT ?= 8000

# Colors for terminal output
NO_COLOR=\033[0m
OK_COLOR=\033[32;01m
ERROR_COLOR=\033[31;01m
WARN_COLOR=\033[33;01m
INFO_COLOR=\033[36m
WHITE_COLOR=\033[1m
MAKE_COLOR=\033[33;01m%-20s\033[0m

.DEFAULT_GOAL := help

# Define common messages
# OK=[✅]
# KO=[🔴]
# WARN=[⚠️]
# INFO=[🔵]
OK=[🟢]
KO=[🔴]
WARN=[🟠]
INFO=[🔵]


.PHONY: help
help:
	@echo -e "$(OK_COLOR)      $(BANNER)$(NO_COLOR)"
	@echo "------------------------------------------------------------------"
	@echo ""
	@awk 'BEGIN {FS = ":.*##"; printf "Usage: make ${INFO_COLOR}<target>${NO_COLOR}\n"} /^[a-zA-Z_-]+:.*?##/ { printf "  ${INFO_COLOR}%-25s${NO_COLOR} %s\n", $$1, $$2 } /^##@/ { printf "\n${WHITE_COLOR}%s${NO_COLOR}\n", substr($$0, 5) } ' $(MAKEFILE_LIST)
	@echo ""

guard-%:
	@if [ "${${*}}" = "" ]; then \
		echo -e "$(ERROR_COLOR)Environment variable $* not set$(NO_COLOR)"; \
		exit 1; \
	fi

check-%:
	@if $$(hash $* 2> /dev/null); then \
		echo -e "$(OK_COLOR)$(OK)$(NO_COLOR) $*"; \
	else \
		echo -e "$(ERROR_COLOR)$(KO)$(NO_COLOR) $*"; \
	fi

.PHONY: clean
clean: ## Clean project
	@echo -e "$(INFO)$(INFO_COLOR)[Clean] Processing $(NO_COLOR)"

.PHONY: lint
lint: ## Run the prek hooks on all files
	@echo -e "$(INFO)$(INFO_COLOR)[Lint] Running prek hooks $(NO_COLOR)"
	@prek run -a

.PHONY: serve
serve: ## Serve the game on http://localhost:8000 (override with PORT=<port>)
	@echo -e "$(INFO)$(INFO_COLOR)[Serve] http://localhost:$(PORT) (Ctrl-C to stop) $(NO_COLOR)"
	@python3 -m http.server $(PORT) --bind 127.0.0.1 --directory $(DIR)/src

.PHONY: precache
precache: ## Update the list of files kept for offline play
	@python3 $(DIR)/hack/precache.py

# Python environment for the tests, rebuilt when tests/requirements.txt changes
VENV = $(DIR)/.venv

$(VENV)/.installed: tests/requirements.txt
	@echo -e "$(INFO)$(INFO_COLOR)[Test] Installing the headless browser $(NO_COLOR)"
	@python3 -m venv $(VENV)
	@$(VENV)/bin/pip install --quiet --requirement tests/requirements.txt
	@$(VENV)/bin/playwright install chromium
	@touch $@

.PHONY: test
test: $(VENV)/.installed ## Race on every road, then offline, in a headless browser
	@echo -e "$(INFO)$(INFO_COLOR)[Test] Racing on every road $(NO_COLOR)"
	@$(VENV)/bin/python tests/smoke.py
	@echo -e "$(INFO)$(INFO_COLOR)[Test] Playing offline $(NO_COLOR)"
	@$(VENV)/bin/python tests/offline.py
