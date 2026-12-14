@echo off
REM Einzelspuren lokal transkribieren. Ordner oder Datei auf diese Datei ziehen,
REM oder doppelklicken und den Ordner eingeben.
setlocal
cd /d "%~dp0"
set "ZIEL=%~1"
if "%ZIEL%"=="" set /p ZIEL=Ordner mit den Einzelspuren (Pfad einfuegen): 
if not exist ".venv\Scripts\python.exe" (
  echo Einmalige Einrichtung: Python-Umgebung und faster-whisper werden installiert ...
  py -3.12 -m venv .venv || py -3.11 -m venv .venv || (echo Python 3.11 oder 3.12 fehlt. & pause & exit /b 1)
  ".venv\Scripts\python.exe" -m pip install --upgrade pip >nul
  ".venv\Scripts\python.exe" -m pip install "faster-whisper==1.2.1" || (echo Installation fehlgeschlagen. & pause & exit /b 1)
)
".venv\Scripts\python.exe" transkribieren.py "%ZIEL%" %2 %3 %4 %5
pause
