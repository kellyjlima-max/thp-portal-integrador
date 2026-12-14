@echo off
REM Importa a(s) exportacao(oes) do Planner para o portal (vale a etapa mais adiantada entre portal e Planner).
REM Uso: arraste um ou mais .xlsx exportados do Planner sobre este arquivo.
REM Requer uma vez: pip install openpyxl
cd /d "%~dp0"
python scripts\atualizar_planner.py %*
if errorlevel 1 goto fim
echo.
echo Publique com:
echo   git add api/dados/planner.json
echo   git commit -m "Planner atualizado"
echo   git push
:fim
pause
