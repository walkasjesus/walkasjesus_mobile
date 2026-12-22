#!/bin/bash
set -e

cd -- "$(dirname -- "$0")"

if [[ ! -x .venv/bin/python ]]; then
    echo "ERROR: backend/.venv/bin/python not found. Set up the backend environment first; see README.md." >&2
    exit 1
fi

if [[ $# -eq 0 || $1 == -* ]]; then
    set -- 127.0.0.1:8001 "$@"
fi

exec .venv/bin/python manage.py runserver "$@"
