#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
mkdir -p data
exec uvicorn app.main:app --host 127.0.0.1 --port 8000
