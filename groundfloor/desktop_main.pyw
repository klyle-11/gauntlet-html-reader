"""Windowed entry point for the desktop bundle and pythonw."""
import sys

import groundfloor

groundfloor.main(["--desktop", *sys.argv[1:]])
