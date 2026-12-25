# Khởi động môi trường phát triển: backend + frontend
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Đang khởi động dịch vụ backend (backend-node)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\backend-node'; npm run dev" -WindowStyle Normal

Write-Host "Đang khởi động dịch vụ frontend (frontweb)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontweb'; npm run dev" -WindowStyle Normal

Write-Host "Máy chủ phát triển đã khởi động!" -ForegroundColor Green
Write-Host "  Backend: http://localhost:5680" -ForegroundColor Yellow
Write-Host "  Frontend: http://localhost:3014" -ForegroundColor Yellow
