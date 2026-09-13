Write-Host "=======================================================" -ForegroundColor Cyan
Write-Host "Pushing Person 4 to GitHub: embedded-purdue/vibe-clone" -ForegroundColor Cyan
Write-Host "=======================================================" -ForegroundColor Cyan

$git = "C:\Users\titon\.gemini\antigravity\scratch\mingit\cmd\git.exe"
& $git push -u origin main

if ($LASTEXITCODE -eq 0) {
    Write-Host "`n[SUCCESS] Successfully pushed to https://github.com/embedded-purdue/vibe-clone!" -ForegroundColor Green
} else {
    Write-Host "`n[INFO] If this repository already had files/commits on GitHub, pull and rebase first by running:" -ForegroundColor Yellow
    Write-Host "& '$git' pull origin main --rebase" -ForegroundColor White
    Write-Host "Then run this push script again." -ForegroundColor Yellow
}
