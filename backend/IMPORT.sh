#!/bin/bash
#
# Download the website's public catalog and validate and activate it in the
# mobile backend. Existing groups and treatment snapshots are not changed.
# Usage: ./IMPORT.sh [website-base-url]
# The default website is http://localhost:8000. Reload the app afterward.
# Set NO_COLOR to disable terminal colors.

set -euo pipefail

cd -- "$(dirname -- "$0")"

status() {
    local color="$1" message="$2"
    if [[ -t 1 && -z "${NO_COLOR:-}" && "${TERM:-}" != dumb ]]; then
        printf '\033[%sm%s\033[0m\n' "$color" "$message"
    else
        printf '%s\n' "$message"
    fi
}

if [[ $# -gt 1 ]]; then
    echo "Usage: $0 [website-base-url]" >&2
    exit 1
fi

if [[ ! -x .venv/bin/python ]]; then
    echo "ERROR: backend/.venv/bin/python not found. Set up the backend environment first; see README.md." >&2
    exit 1
fi

website_url="${1:-http://localhost:8000}"
website_url="${website_url%/}"
case "$website_url" in
    http://*|https://*) ;;
    *)
        echo "ERROR: website-base-url must start with http:// or https://." >&2
        exit 1
        ;;
esac

catalog_file="$(mktemp "${TMPDIR:-/tmp}/walkasjesus-catalog.XXXXXXXX")"
trap 'rm -f -- "$catalog_file"' EXIT

status 36 "INFO: Downloading the website catalog."
curl --fail --silent --show-error --location --proto '=http,https' --proto-redir '=http,https' \
    --output "$catalog_file" -- "$website_url/api/mobile/v1/catalog/"
if [[ -n "${NO_COLOR:-}" ]]; then
    .venv/bin/python manage.py import_catalog "$catalog_file" --no-color
else
    .venv/bin/python manage.py import_catalog "$catalog_file"
fi
status 32 "INFO: Catalog import completed. Reload the app."
