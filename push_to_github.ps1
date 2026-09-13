Write-Host "=======================================================" -ForegroundColor Cyan
Write-Host "Pushing to: embedded-purdue/vibe-clone (branch: docureader)" -ForegroundColor Cyan
Write-Host "=======================================================" -ForegroundColor Cyan

$git = "C:\Users\titon\.gemini\antigravity\scratch\mingit\cmd\git.exe"
& $git push origin docureader

if ($LASTEXITCODE -eq 0) {
    Write-Host "`n[SUCCESS] Successfully pushed to branch 'docureader' on GitHub!" -ForegroundColor Green
    Write-Host "`nTo open your Pull Request into main:" -ForegroundColor Yellow
    Write-Host "1. Visit: https://github.com/embedded-purdue/vibe-clone/compare/main...docureader" -ForegroundColor White
    Write-Host "2. Click the green 'Create pull request' button" -ForegroundColor White
} else {
    Write-Host "`n[ERROR] Push failed. Check your GitHub authentication." -ForegroundColor Red
}
