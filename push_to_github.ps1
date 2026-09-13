Write-Host "=======================================================" -ForegroundColor Cyan
Write-Host "Pushing Person 4 Branch to: embedded-purdue/vibe-clone" -ForegroundColor Cyan
Write-Host "=======================================================" -ForegroundColor Cyan

$git = "C:\Users\titon\.gemini\antigravity\scratch\mingit\cmd\git.exe"
& $git push -u origin person-4-backend

if ($LASTEXITCODE -eq 0) {
    Write-Host "`n[SUCCESS] Successfully pushed branch 'person-4-backend' to GitHub!" -ForegroundColor Green
    Write-Host "`nTo open your Pull Request:" -ForegroundColor Yellow
    Write-Host "1. Visit: https://github.com/embedded-purdue/vibe-clone" -ForegroundColor White
    Write-Host "2. Click the green 'Compare & pull request' button" -ForegroundColor White
    Write-Host "3. Click 'Create pull request'" -ForegroundColor White
} else {
    Write-Host "`n[ERROR] Push failed. Check your GitHub permissions for embedded-purdue/vibe-clone." -ForegroundColor Red
}
