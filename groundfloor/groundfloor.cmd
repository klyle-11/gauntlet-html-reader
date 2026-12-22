@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "GF_PACKAGE=%~dp0"
set "GF_VENV=%GF_PACKAGE%.venv"
set "GF_PYTHON=%GF_VENV%\Scripts\python.exe"
if not exist "%GF_PACKAGE%groundfloor.py" goto :incomplete_package
if not exist "%GF_PACKAGE%bootstrap.py" goto :incomplete_package
if not exist "%GF_PYTHON%" goto :create_venv
"%GF_PYTHON%" -I -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)" >nul 2>&1
if not errorlevel 1 goto :check_dependencies

:create_venv
set "GF_BOOTSTRAP=py.exe -3"
py.exe -3 -I -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)" >nul 2>&1
if not errorlevel 1 goto :bootstrap
set "GF_BOOTSTRAP=python.exe"
python.exe -I -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 9) else 1)" >nul 2>&1
if errorlevel 1 goto :missing_python

:bootstrap
echo Creating the Ground Floor environment...
%GF_BOOTSTRAP% -I -m venv "%GF_VENV%"
if errorlevel 1 goto :venv_failed
if not exist "%GF_PYTHON%" goto :venv_failed

:check_dependencies
"%GF_PYTHON%" -I "%GF_PACKAGE%bootstrap.py" %*
if errorlevel 1 goto :install_failed
if not "%~1"=="" goto :launch
start "" "%GF_VENV%\Scripts\pythonw.exe" "%GF_PACKAGE%desktop_main.pyw"
exit /b %errorlevel%

:launch
set "GROUNDFLOOR_LAUNCH_DESKTOP=1"
"%GF_PYTHON%" "%GF_PACKAGE%groundfloor.py" %*
exit /b %errorlevel%

:incomplete_package
>&2 echo Ground Floor files are missing. Extract the entire ZIP before running groundfloor.cmd.
exit /b 1

:missing_python
>&2 echo Ground Floor needs Python 3.9 or newer. Install Python from python.org with the py launcher or add python.exe to PATH, then reopen the terminal.
exit /b 1

:venv_failed
>&2 echo Ground Floor could not create its Python environment. Check that the extracted folder is writable and the Python installation includes venv and pip.
exit /b 1

:install_failed
>&2 echo Ground Floor could not install the pinned dependencies. Check the pip error above, then run groundfloor.cmd again.
exit /b 1
