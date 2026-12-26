@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
if errorlevel 1 goto failed
echo PRScope - Java 21 and Docker Desktop
where java >nul 2>&1 || goto jdk
where javac >nul 2>&1 || goto jdk
where git >nul 2>&1 || goto gitneeded
java -version
java Build.java build || goto jdk
if /i "%~1"=="--check" goto check
where docker >nul 2>&1 || goto dockerneeded
docker info >nul 2>&1
if not errorlevel 1 goto ready
echo Starting Docker Desktop. Allow up to two minutes for Linux containers.
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
set /a tries=0
:wait
timeout /t 3 /nobreak >nul
docker info >nul 2>&1 && goto ready
set /a tries+=1
if %tries% LSS 40 goto wait
goto dockerneeded
:ready
docker info --format "{{.OSType}}" | findstr /ix linux >nul || goto dockerneeded
docker image inspect eclipse-temurin:21-jdk >nul 2>&1
if errorlevel 1 docker pull eclipse-temurin:21-jdk
if errorlevel 1 goto failed
echo [1] Test and repair the bundled checkout regression
echo [2] Review the last commit of a trusted local Java repository
choice /c 12 /n /m "Choose 1 or 2: "
if errorlevel 3 goto failed
if errorlevel 2 goto custom
call :sample || goto failed
set "repo=build\sample-repo"
set "scope=examples/shop"
set "base=main"
goto review
:custom
set "repo="
set "scope="
set "base=HEAD~1"
set /p "repo=Full Git folder path without quotes: "
if not defined repo goto failed
set "repo=%repo:"=%"
if not exist "%repo%\.git" goto failed
set /p "scope=Module containing src/main/java or Enter for root: "
echo Only use trusted JDK-only projects with unchanged main-method Test.java tests.
choice /m "Run tests in Linux containers and try comparison repairs"
if errorlevel 2 exit /b 0
:review
echo Opening the review at http://127.0.0.1:8787/ when ready. Press Ctrl+C to stop.
java -jar build/prscope.jar review --repo "%repo%" --scope "%scope%" --base "%base%" --head HEAD --repair rules --serve --open
if errorlevel 1 goto failed
exit /b 0
:sample
if exist "build\sample-repo\.git" exit /b 0
java -jar build/prscope.jar sample
exit /b %errorlevel%
:check
call :sample || goto failed
java -jar build/prscope.jar review --repo build/sample-repo --scope examples/shop --base main --head HEAD
exit /b %errorlevel%
:jdk
echo Install JDK 21 and enable PATH, then reopen this launcher.
echo winget install --id EclipseAdoptium.Temurin.21.JDK -e
goto failed
:gitneeded
echo Install Git and reopen this launcher.
echo winget install --id Git.Git -e
goto failed
:dockerneeded
echo Install or start Docker Desktop in Linux container mode and retry.
echo https://www.docker.com/products/docker-desktop/
:failed
echo Setup or review stopped. Check the message above.
if /i "%~1"=="--check" exit /b 1
pause
exit /b 1
