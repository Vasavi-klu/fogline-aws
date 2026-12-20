#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
echo "== Backend (pytest)"
(cd backend && python3 -m pytest -q)
echo "== Frontend (vitest)"
(cd frontend && npm test --silent)
