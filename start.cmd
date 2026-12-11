@echo off
setlocal
cd /d "%~dp0"
set "TASK_NODE=node"
if exist "C:\Program Files\WindowsApps\OpenAI.Codex_26.1201.5006.0_x64__2p2nqsd0c76g0\app\resources\cua_node\bin\node.exe" set "TASK_NODE=C:\Program Files\WindowsApps\OpenAI.Codex_26.1201.5006.0_x64__2p2nqsd0c76g0\app\resources\cua_node\bin\node.exe"
"%TASK_NODE%" --preserve-symlinks --preserve-symlinks-main run.cjs %*
