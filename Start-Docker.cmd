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
echo [1] Repair the sample checkout bug in Docker
echo [2] Review a trusted Java project and test repairs in Docker
echo [3] Trace changes in a local Java project without running its code
choice /c 123 /n /m "Choose 1, 2 or 3: "
if errorlevel 4 goto failed
if errorlevel 3 goto analysis
if errorlevel 2 goto repair
call :sample || goto failed
set "repo=build\sample-repo"
set "scope=examples/shop"
set "base=main"
set "mode=--repair rules"
goto docker
:analysis
set "mode="
goto custom
:repair
set "mode=--repair rules"
:custom
set "repo="
set "scope="
set "base=HEAD~1"
echo Select the root folder of a Git repository in the folder picker.
for /f "usebackq delims=" %%P in (`powershell.exe -NoProfile -STA -Command "Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description='Choose your Java Git repository'; $f.ShowNewFolderButton=$false; if ($f.ShowDialog() -eq 'OK') { $f.SelectedPath }"`) do set "repo=%%P"
if not defined repo set /p "repo=Paste the Git repository folder or press Enter to cancel: "
if not defined repo exit /b 0
set "repo=%repo:"=%"
if not exist "%repo%\.git" (
  echo Select the project folder containing .git. A ZIP or a single Java file has no history.
  goto failed
)
git -C "%repo%" rev-parse --verify HEAD~1 >nul || goto history
echo Comparing the last two commits. Uncommitted edits are excluded.
set /p "scope=Module path with forward slashes, or Enter for the repository root: "
if not defined mode goto review
echo Docker mode requires JDK-only code and unchanged main-method Test.java checks.
choice /m "Run this trusted repository's tests in Docker"
if errorlevel 2 exit /b 0
:docker
where docker >nul 2>&1 || goto dockerneeded
docker info --format "{{.OSType}}"
if not errorlevel 1 goto ready
echo Waiting for Docker Desktop...
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
set /a tries=0
:wait
timeout /t 3 /nobreak >nul
docker info --format "{{.OSType}}" >nul 2>&1 && goto ready
set /a tries+=1
if %tries% LSS 40 goto wait
docker info --format "{{.OSType}}"
goto dockerneeded
:ready
docker image inspect eclipse-temurin:21-jdk >nul 2>&1
if not errorlevel 1 goto review
docker pull eclipse-temurin:21-jdk || goto failed
:review
echo Opening http://127.0.0.1:8787/ when ready. Press Ctrl+C to stop.
if not defined scope goto root
java -jar build/prscope.jar review --repo "%repo%" --scope "%scope%" --base "%base%" --head HEAD %mode% --serve --open
if errorlevel 1 goto failed
exit /b 0
:root
java -jar build/prscope.jar review --repo "%repo%" --base "%base%" --head HEAD %mode% --serve --open
if errorlevel 1 goto failed
exit /b 0
:history
echo This project needs two commits. For individual files use Compare Java in Start-Windows.cmd.
goto failed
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
