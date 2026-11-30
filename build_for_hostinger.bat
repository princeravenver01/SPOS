@echo off
echo ========================================================
echo   SILINGAN GASTRO POS - HOSTINGER DEPLOYMENT BUILDER
echo ========================================================
echo.

echo [1/4] Building Admin Back-Office (Subdomain root: /)...
cd /d %~dp0frontend
set "VITE_BASE_PATH=/"
call npm run build
if %errorlevel% neq 0 (
    echo Error building Admin panel!
    pause
    exit /b %errorlevel%
)

echo.
echo [2/4] Building POS Terminal (Subdomain root: /)...
cd /d %~dp0pos_frontend
set "VITE_BASE_PATH=/"
call npm run build
if %errorlevel% neq 0 (
    echo Error building POS Terminal!
    pause
    exit /b %errorlevel%
)
set "VITE_BASE_PATH="

echo.
echo [3/4] Preparing Hostinger Deployment Package...
cd /d %~dp0
if not exist "hostinger_deploy\public_html\admin" mkdir "hostinger_deploy\public_html\admin"
if not exist "hostinger_deploy\public_html\pos" mkdir "hostinger_deploy\public_html\pos"
if not exist "hostinger_deploy\public_html\tickets" mkdir "hostinger_deploy\public_html\tickets"

echo Copying Admin build to hostinger_deploy\public_html\admin...
xcopy /E /I /Y "frontend\dist\*" "hostinger_deploy\public_html\admin\"

echo Copying POS build to hostinger_deploy\public_html\pos...
xcopy /E /I /Y "pos_frontend\dist\*" "hostinger_deploy\public_html\pos\"

echo Setting up root .htaccess...
copy /Y "root_public_html.htaccess" "hostinger_deploy\public_html\.htaccess"

echo.
echo ========================================================
echo   BUILD COMPLETE!
echo   All production files ready in: hostinger_deploy\public_html\
echo   - /admin/   -> Admin Back-Office
echo   - /pos/     -> Cashier POS Terminal (with Offline Sync Engine)
echo ========================================================
pause
