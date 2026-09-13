@echo off
title Push DocuReader Backend to GitHub
echo =======================================================
echo Pushing Person 4 to GitHub: embedded-purdue/vibe-clone
echo =======================================================
cd /d "%~dp0"
"C:\Users\titon\.gemini\antigravity\scratch\mingit\cmd\git.exe" push -u origin main
echo.
if %ERRORLEVEL% equ 0 (
    echo [SUCCESS] Pushed successfully to https://github.com/embedded-purdue/vibe-clone!
) else (
    echo [NOTE] If remote rejected or has existing commits, try running:
    echo "C:\Users\titon\.gemini\antigravity\scratch\mingit\cmd\git.exe" pull origin main --rebase
    echo then run this script again.
)
echo.
pause
