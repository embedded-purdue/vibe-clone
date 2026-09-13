@echo off
title Push Person 4 Backend to GitHub
echo =======================================================
echo Pushing Person 4 Branch to: embedded-purdue/vibe-clone
echo =======================================================
cd /d "%~dp0"
"C:\Users\titon\.gemini\antigravity\scratch\mingit\cmd\git.exe" push -u origin person-4-backend
echo.
if %ERRORLEVEL% equ 0 (
    echo [SUCCESS] Pushed branch 'person-4-backend' successfully!
    echo.
    echo Next step to create your Pull Request:
    echo 1. Go to https://github.com/embedded-purdue/vibe-clone
    echo 2. Click the green "Compare & pull request" button.
    echo 3. Click "Create pull request".
) else (
    echo [ERROR] Push failed. Make sure you are signed into GitHub with write access to embedded-purdue/vibe-clone.
)
echo.
pause
