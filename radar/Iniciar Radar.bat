@echo off
setlocal
title dih-radar - Scanner Local de IAs (127.0.0.1:47830)
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo [dih-radar] ERRO: Node.js nao encontrado no PATH.
  echo Instale o Node.js LTS em https://nodejs.org/ e tente novamente.
  pause
  exit /b 1
)

echo [dih-radar] Iniciando servidor local em http://127.0.0.1:47830 ...
start "" cmd /c "timeout /t 1 /nobreak >nul && start http://127.0.0.1:47830"
node dih-radar.mjs

if errorlevel 1 (
  echo.
  echo [dih-radar] O servidor encerrou com erro.
  pause
)
endlocal
