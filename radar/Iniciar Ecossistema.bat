@echo off
chcp 65001 >nul
title dih-agents · Ecossistema de IA Local
cd /d "%~dp0.."

where node >nul 2>nul
if errorlevel 1 (
  echo [ERRO] Node.js nao encontrado no PATH. Instale o Node.js LTS em https://nodejs.org/
  pause
  exit /b 1
)

echo Iniciando Ecossistema de IA Local (LM Studio, Ollama, ComfyUI, Kokoro e dih-bridge)...
node radar\dih-launcher.mjs --open
pause
