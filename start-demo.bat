@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
set DEMO_MODE=1
node server.demo.js
