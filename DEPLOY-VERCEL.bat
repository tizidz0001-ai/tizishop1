@echo off
chcp 65001 >nul
echo Cai Vercel CLI...
call npm install -g vercel
if errorlevel 1 pause & exit /b 1
echo Dang nhap Vercel...
call vercel login
if errorlevel 1 pause & exit /b 1
echo Tao deployment preview...
call vercel
if errorlevel 1 pause & exit /b 1
echo.
echo Tiep theo, vao Vercel Project Settings va them TRAFFIC68_API_KEY + PUBLIC_SITE_URL.
echo Sau do chay: vercel --prod
pause
