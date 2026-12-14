"""
Importa a exportação do Planner (um .xlsx por plano de integrador, ex. "Nordeste Energia - 1037887.xlsx")
para o Portal do Integrador. No Acompanhamento/Performance vale SEMPRE a etapa mais adiantada entre o
portal (CRM/Easy/e-mails) e o Planner.

Uso (na pasta do repositório; pode passar vários arquivos de uma vez):
    python scripts\\atualizar_planner.py "Nordeste Energia - 1037887.xlsx" "Cruze - 939327.xlsx"

Gera/atualiza api/dados/planner.json (os planos que não vierem nesta importação são mantidos).
Requer: pip install openpyxl
"""
import json
import re
import sys
import unicodedata
from datetime import date
from pathlib import Path

from openpyxl import load_workbook

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "api" / "dados" / "planner.json"

# bucket do Planner → passo do portal (0 implantar · 1 liberação · 2 pagamento · 3 crédito/faturamento · 4 rota · 5 entregue)
PASSO = {
    "implantar pedido": 0,
    "aguardando liberacao do pedido": 1,
    "aguardando pagamento": 2,
    "em liberacao no credito": 3,
    "aguardando faturamento": 3,
    "em rota de entrega": 4,
    "concluido": 5,
    "entregue": 5,
}


def norm(s) -> str:
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().upper()
    return re.sub(r"\s+", " ", re.sub(r"[^A-Z ]", " ", s)).strip()


def chave_tarefa(nome) -> str:
    """'JOSÉ ABREU ARAÚJO - 1123290' / 'PEDIDO- X' → 'JOSE ABREU ARAUJO'."""
    s = re.sub(r"^\s*PEDIDO\s*-?\s*", "", str(nome or ""), flags=re.I)
    s = re.split(r"\s+-\s+\d", s)[0]
    return norm(s)


def ler(arq: Path) -> tuple:
    wb = load_workbook(arq, read_only=True, data_only=True)
    plano = ""
    if "Plano" in wb.sheetnames:
        linhas = list(wb["Plano"].iter_rows(min_row=2, max_row=2, values_only=True))
        plano = str(linhas[0][1] or "") if linhas else ""
    m = re.search(r"(\d{5,8})", plano or arq.stem)
    codigo = m.group(1) if m else (plano or arq.stem)
    aba = wb["Dados Consolidados"] if "Dados Consolidados" in wb.sheetnames else wb.worksheets[0]
    tarefas = {}
    for r in aba.iter_rows(min_row=2, values_only=True):
        nome, bucket = r[1], r[2]
        b = norm(bucket).lower()
        if not nome or b not in PASSO:   # cancelados, "tarefas pendentes", modelos: não adiantam etapa
            continue
        k = chave_tarefa(nome)
        if len(k) < 6:
            continue
        reg = {"n": PASSO[b], "bucket": str(bucket), "fat": b == "aguardando faturamento"}
        if k not in tarefas or reg["n"] > tarefas[k]["n"]:
            tarefas[k] = reg
    return codigo, plano, tarefas


def main():
    arqs = [Path(a) for a in sys.argv[1:] if a]
    if not arqs:
        raise SystemExit('Informe a(s) exportação(ões) do Planner: python scripts\\atualizar_planner.py "Plano.xlsx"')
    dados = json.loads(SAIDA.read_text(encoding="utf-8")) if SAIDA.exists() else {"planos": {}}
    for a in arqs:
        codigo, plano, tarefas = ler(a)
        dados["planos"][codigo] = {"nome": plano, "importado": date.today().isoformat(), "tarefas": tarefas}
        ab = sum(1 for t in tarefas.values() if t["n"] < 5)
        print(f"{plano or a.name}: {len(tarefas)} pedidos ({ab} em aberto no Planner)")
    SAIDA.write_text(json.dumps(dados, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"Gravado {SAIDA.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()
