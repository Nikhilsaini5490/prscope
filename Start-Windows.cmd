@echo off
setlocal
cd /d "%~dp0"
where java >nul 2>nul || goto missing
echo Starting PRScope. Please wait for the example tests to finish.
echo Leave this window open. Press Ctrl+C to stop the local app.
if exist "PRScope.jar" (
  java -Xmx512m -jar PRScope.jar demo --open
) else (
  java Build.java demo --open
)
if errorlevel 1 goto error
exit /b 0
:missing
echo Java was not found. Install the Windows x64 JDK 21 to use Compare Java.
echo https://adoptium.net/temurin/releases/?version=21
if exist "Open-Demo.html" start "" "%~dp0Open-Demo.html"
pause
exit /b 1
:error
echo Check java -version and make sure port 8787 is free.
echo For another port run java Build.java demo --port 9091 --open
echo See README.md for more help.
pause
exit /b 1
