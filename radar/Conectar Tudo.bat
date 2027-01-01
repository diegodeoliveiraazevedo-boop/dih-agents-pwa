@echo off
chcp 65001 >nul
title DIH Agents PWA - Conectar Tudo
cd /d "%~dp0.."
node radar/conectar-tudo.mjs
echo.
pause
