@echo off
title Push Person 4 Backend to DocuReader Branch
echo =======================================================
echo Pushing to: embedded-purdue/vibe-clone (branch: docureader)
echo =======================================================
cd /d "%~dp0"
"C:\Users\titon\.gemini\antigravity\scratch\mingit\cmd\git.exe" push origin docureader
echo.
if %ERRORLEVEL% equ 0 (
    echo [SUCCESS] Pushed to branch 'docureader' successfully!
    echo.
    echo To create your Pull Request into main:
    echo 1. Visit: https://github.com/embedded-purdue/vibe-clone/compare/main...docureader
    echo 2. Click "Create pull request".
) else (
    echo [ERROR] Push failed. Make sure you are authenticated with GitHub.
)
echo.
pause
