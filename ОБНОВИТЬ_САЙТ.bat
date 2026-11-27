@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "SITE_PYTHON=python"
python -c "import PIL" >nul 2>&1
if errorlevel 1 (
    set "SITE_PYTHON=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python313\python.exe" -c "import PIL" >nul 2>&1
    if errorlevel 1 set "SITE_PYTHON=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
)
"%SITE_PYTHON%" -c "import PIL" >nul 2>&1
if errorlevel 1 (
    echo ERROR: Python with Pillow is required.
    pause
    exit /b 1
)
if exist ".git\index.lock" (echo ERROR: Git index is locked. & pause & exit /b 1)
if exist ".git\HEAD.lock" (echo ERROR: Git HEAD is locked. & pause & exit /b 1)
echo === Preparing pages ===
"%SITE_PYTHON%" convert_accordion.py --no-wait
if errorlevel 1 goto failed
"%SITE_PYTHON%" propagate.py --no-wait
if errorlevel 1 goto failed
"%SITE_PYTHON%" tools/seo_static.py
if errorlevel 1 goto failed
echo === Saving changes ===
git add -A
if errorlevel 1 goto failed
git diff --cached --quiet
if errorlevel 1 (
    git commit -m "Update site"
    if errorlevel 1 goto failed
)
echo === Publishing ===
git push origin HEAD:main
if errorlevel 1 goto failed
echo Done. Wait a few minutes and refresh the site.
pause
exit /b 0
:failed
echo ERROR: Update stopped. Check the message above.
pause
exit /b 1
