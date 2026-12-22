"""Install only the selected interface's pinned dependencies into the launcher's venv."""

from importlib import metadata
from pathlib import Path
import subprocess
import sys

from pip._vendor.packaging.requirements import Requirement


def installed(pin):
    requirement = Requirement(pin)
    if requirement.marker and not requirement.marker.evaluate():
        return True  # Pinned for a different Python version.
    try:
        return metadata.version(requirement.name) in requirement.specifier
    except metadata.PackageNotFoundError:
        return False


def ensure_dependencies(args):
    reports = {"--status", "--modules", "--activities", "--skills", "--notebook", "--export"}
    if {"--plain", "--help", "-h", "--version", *reports}.intersection(args):
        return
    interface = "tui" if "--tui" in args else "desktop"
    requirements = Path(__file__).with_name(f"requirements-{interface}.txt")
    pins = requirements.read_text(encoding="utf-8").splitlines()
    if all(installed(pin) for pin in pins):
        return
    print(f"Installing Ground Floor {interface} dependencies…", flush=True)
    pip = [sys.executable, "-I", "-m", "pip"]
    subprocess.run([*pip, "install", "--disable-pip-version-check", "--no-input", "-r", str(requirements)], check=True)
    subprocess.run([*pip, "check"], check=True)


if __name__ == "__main__":
    ensure_dependencies(sys.argv[1:])
