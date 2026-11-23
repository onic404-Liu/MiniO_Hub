@echo off
REM 在 Windows 本機打包：需先安裝 Python 3.10+
pip install pystray pillow requests pyinstaller
pyinstaller --onefile --noconsole --name ClaudeUsageTray claude_usage_tray.py
echo.
echo 完成：dist\ClaudeUsageTray.exe
pause
