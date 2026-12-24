@echo off
rem Korean text lives in files\*.txt because cmd can misread non-ASCII batch files.
setlocal DisableDelayedExpansion
chcp 65001 >nul
title Lecture Feedback

if not exist "%~dp0files\server.mjs" (
  echo Some files are missing. Extract or copy the whole folder, then try again.
  pause
  exit /b 1
)

node -e "process.exit(+process.versions.node.split('.')[0] >= 24 ? 0 : 1)" >nul 2>nul
if %errorlevel% neq 0 (
  type "%~dp0files\no-node.txt"
  pause
  exit /b 1
)

node "%~dp0files\server.mjs"
if %errorlevel% neq 0 (
  type "%~dp0files\stopped.txt"
  pause
  exit /b 1
)
