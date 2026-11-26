#!/bin/bash
set -euo pipefail

app_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
venv="$app_dir/.venv"
venv_python="$venv/bin/python"
requirements="$app_dir/requirements-tui.txt"
stamp="$venv/groundfloor-requirements.txt"
version_check='import sys; sys.exit(not ((3, 9) <= sys.version_info[:2] < (4, 0)))'
installed_check='from importlib.metadata import version; from pathlib import Path; import sys, textual; pins = Path(sys.argv[1]).read_text(encoding="utf-8").splitlines(); sys.exit("textual==" + version("textual") not in pins)'

if [[ ! -f "$app_dir/groundfloor.py" || ! -f "$requirements" ]]; then
    printf 'Ground Floor files are missing. Extract the entire ZIP before running groundfloor.command.\n' >&2
    exit 1
fi

if [[ ! -x "$venv_python" ]] || ! "$venv_python" -I -c "$version_check" >/dev/null 2>&1; then
    python=""
    for candidate in python3 /opt/homebrew/bin/python3 /usr/local/bin/python3; do
        path="$(command -v "$candidate" || true)"
        [[ -n "$path" ]] || continue
        if [[ "$path" == /usr/bin/python3 && "$(uname -s)" == Darwin ]] &&
                ! xcode-select -p >/dev/null 2>&1; then
            continue
        fi
        if "$path" -I -c "$version_check" >/dev/null 2>&1; then
            python="$path"
            break
        fi
    done
    if [[ -z "$python" ]]; then
        printf 'Ground Floor needs Python 3.9 or newer. Install it from https://www.python.org/downloads/ and reopen this launcher.\n' >&2
        exit 1
    fi
    printf 'Creating the Ground Floor environment…\n'
    "$python" -I -m venv "$venv"
fi

if ! cmp -s "$requirements" "$stamp" ||
        ! "$venv_python" -I -c "$installed_check" "$requirements" >/dev/null 2>&1; then
    printf 'Installing Ground Floor terminal dependencies…\n'
    "$venv_python" -I -m pip install --disable-pip-version-check --no-input -r "$requirements"
    "$venv_python" -I -m pip check
    cp "$requirements" "$stamp"
fi

export GROUNDFLOOR_LAUNCH_TUI=1
exec "$venv_python" "$app_dir/groundfloor.py" "$@"
