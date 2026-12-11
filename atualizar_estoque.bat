@echo off
REM Atualiza o estoque WEG mostrado no portal (aba Novo pedido Solar).
REM Uso: arraste o PDF "INFORMATIVO DE ESTOQUE dd.mm.aaaa.pdf" sobre este arquivo.
REM Requer uma vez: pip install pypdf
cd /d "%~dp0"
python scripts\atualizar_estoque.py "%~1"
if errorlevel 1 goto fim
echo.
echo Confira acima. Se estiver tudo certo, publique com:
echo   git add api/dados/estoque.json
echo   git commit -m "Estoque WEG atualizado"
echo   git push
:fim
pause
