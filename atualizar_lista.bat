@echo off
REM Atualiza a lista de precos do portal com a planilha mensal da WEG.
REM Uso: arraste a planilha "Montagem de kits representantes-integradores AAAA-MM R0.xlsx" sobre este arquivo,
REM      ou rode:  atualizar_lista.bat "caminho\da\planilha.xlsx"
cd /d "%~dp0"
python scripts\atualizar_lista.py "%~1"
if errorlevel 1 goto fim
node tests\teste_kit.js
node tests\teste_listas.js
echo.
echo Confira acima. Se estiver tudo certo, publique com:
echo   git add api/dados/listas
echo   git commit -m "Lista de precos WEG atualizada"
echo   git push
:fim
pause
