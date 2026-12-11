"""
Atualiza o estoque mostrado no Portal do Integrador a partir do PDF semanal da WEG
"INFORMATIVO DE ESTOQUE dd.mm.aaaa.pdf".

Uso (na pasta do repositório):
    python scripts\\atualizar_estoque.py "D:\\Downloads\\INFORMATIVO DE ESTOQUE 11.12.2026.pdf"

Gera api/dados/estoque.json. O portal mostra, em cada item do pedido, se está em pronta entrega
ou indisponível (com a previsão de chegada), para o integrador escolher o que não atrasa o faturamento.
Requer: pip install pypdf
"""
import json
import re
import sys
from pathlib import Path

from pypdf import PdfReader

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "api" / "dados" / "estoque.json"

LINHA = re.compile(
    r"^(\d{7,8})\s+(.+?)\s*(?:🟢|🔴)?\s*(Pronta Entrega|Indisponível)\s*(\*{1,2})?\s*(?:📅\s*(\d{2}/\d{2}/\d{4}))?\s*(\*{1,2})?\s*$")


def ler(pdf: Path) -> dict:
    texto = "\n".join(p.extract_text() or "" for p in PdfReader(str(pdf)).pages)
    m = re.search(r"(\d{2})[._/-](\d{2})[._/-](\d{4})", pdf.name)
    data = f"{m.group(1)}/{m.group(2)}/{m.group(3)}" if m else ""
    notas = {}
    for n in re.finditer(r"^(\*{1,2})\s*(.+)$", texto, re.M):
        t = n.group(2).strip().rstrip(".")
        if t.startswith("(") and t.endswith(")"):
            t = t[1:-1]
        t += ")" * (t.count("(") - t.count(")"))
        notas[n.group(1)] = t
    itens = {}
    for bruta in texto.splitlines():
        lin = LINHA.match(bruta.strip())
        if not lin:
            continue
        sap, nome, status, ast1, prev, ast2 = lin.groups()
        ast = ast1 or ast2 or ""
        reg = {"nome": nome.strip(), "ok": status == "Pronta Entrega"}
        if prev:
            reg["previsao"] = prev
        if ast and notas.get(ast):
            reg["obs"] = notas[ast]
        # mesmo código listado duas vezes (ex.: CD PE e CD padrão): pronta entrega prevalece, obs juntas
        if sap in itens:
            ant = itens[sap]
            ant["ok"] = ant["ok"] or reg["ok"]
            if reg.get("obs") and not ant.get("obs"):
                ant["obs"] = "também em " + reg["obs"].replace("Estoque ", "")
            continue
        itens[sap] = reg
    if not itens:
        raise SystemExit("Nenhum item encontrado no PDF — confira se é o informativo de estoque da WEG.")
    return {"data": data, "itens": itens}


def main():
    if len(sys.argv) < 2 or not sys.argv[1]:
        raise SystemExit("Informe o PDF: python scripts\\atualizar_estoque.py \"INFORMATIVO DE ESTOQUE dd.mm.aaaa.pdf\"")
    dados = ler(Path(sys.argv[1]))
    SAIDA.write_text(json.dumps(dados, ensure_ascii=False, indent=1), encoding="utf-8")
    indisp = [f"  {s} {v['nome']} — previsão {v.get('previsao') or v.get('obs') or 'sem data'}"
              for s, v in dados["itens"].items() if not v["ok"]]
    print(f"Estoque de {dados['data'] or '(data não encontrada no nome do arquivo)'}: {len(dados['itens'])} itens, "
          f"{len(indisp)} indisponíveis")
    print("\n".join(indisp))


if __name__ == "__main__":
    main()
