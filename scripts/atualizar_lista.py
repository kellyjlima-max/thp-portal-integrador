"""
Atualiza o catálogo do Portal do Integrador a partir da planilha mensal da WEG
"Montagem de kits representantes-integradores AAAA-MM R0.xlsx".

Uso (na pasta do repositório):
    python scripts\\atualizar_lista.py "D:\\Downloads\\weg-leads\\Preços solar\\Montagem de kits representantes-integradores 2026-11 R0.xlsx"

Gera api/dados/listas/AAAA-MM.json (preços de lista, frete, estruturas, cidades/isopleta).
A lista mais nova é a vigente no portal; as anteriores ficam disponíveis no botão de troca de lista.
As seções são achadas pelo título (coluna A) — não dependem do número da linha.
"""
import json
import re
import sys
import warnings
from datetime import date
from pathlib import Path

import openpyxl

warnings.filterwarnings("ignore")

SECOES = {
    "Módulos": "modulo",
    "Inversores e Acessórios": "inversor",
    "Inversores de Bombeamento": "bombeamento",
    "Baterias": "bateria",
    "Par de Conectores MC4 e Cabo CC": "conector",
    "Estrutura Metálica": "estrutura",
    "Avulsos (estrutura)": "avulso",
    "Proteções": "protecao",
    "Garantia Inversores": "garantia",
}


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def txt(v):
    return "" if v is None else str(v).strip()


def main(caminho: str):
    wb = openpyxl.load_workbook(caminho, data_only=True)
    ws = wb["Composição Preços"]
    lista = txt(ws["M1"].value) or Path(caminho).stem
    itens, frete, secao = [], [], None
    for r in range(1, ws.max_row + 1):
        a = ws.cell(r, 1).value
        cols = [ws.cell(r, c).value for c in range(1, 12)]
        if a is None:
            continue
        a_txt = txt(a)
        if a_txt in SECOES and txt(cols[2]) == "Item SAP":
            secao = SECOES[a_txt]
            continue
        if a_txt == "Modalidade de frete":
            secao = "frete"
            continue
        if secao == "frete":
            f = num(cols[4])
            if f:
                frete.append({"nome": a_txt, "fator": f})
            continue
        if secao is None or secao == "bombeamento":
            continue
        preco = num(cols[3])
        if preco is None:
            continue
        it = {"nome": a_txt, "tipo": txt(cols[1]), "sap": txt(cols[2]), "preco": round(preco, 6), "sec": secao}
        if secao == "modulo":
            it.update(wp=num(cols[5]), fabricante=txt(cols[7]), area=num(cols[8]), largura=num(cols[9]), modelo=txt(cols[10]))
        elif secao == "inversor":
            it.update(kw=num(cols[5]), disjuntor=txt(cols[6]), entradas=num(cols[7]) or 0,
                      garantia=txt(cols[8]), stringbox=txt(cols[9]), pmax=num(cols[10]))
        elif secao == "conector":
            it.update(compat=txt(cols[5]), modelo=txt(cols[6]))
        elif secao == "estrutura":
            it.update(modulos=txt(cols[5]), fabricante=txt(cols[6]), regiao=txt(cols[7]), perfil=txt(cols[8]),
                      isopleta=txt(cols[9]))
            if it["tipo"] == "Estrutura para solo fixo":
                it["modulo"] = it.pop("perfil")  # nesta faixa a coluna I traz o módulo
        elif secao == "avulso":
            it.update(fabricante=txt(cols[5]))
        elif secao == "protecao":
            it.update(rede=txt(cols[5]), potencia=txt(cols[6]))
        itens.append(it)

    # Estrutura de solo: a tabela vem em duas faixas (até 20 módulos / acima de 20)
    faixa = "ate20"
    for it in itens:
        if it["tipo"] == "Estrutura para solo fixo":
            if it.get("modulos", "").lower().startswith("acima"):
                faixa = "acima20"
            it["faixa"] = faixa
            it.pop("modulos", None)

    wc = wb["Cadastro cidades"]
    cidades = []
    for r in range(2, wc.max_row + 1):
        nome, uf, iso = wc.cell(r, 2).value, wc.cell(r, 3).value, wc.cell(r, 5).value
        if nome and uf and iso:
            cidades.append([txt(uf), txt(nome), int(iso)])
    ufs = {}
    for r in range(2, 40):
        sig, nome = wc.cell(r, 7).value, wc.cell(r, 8).value
        if sig and nome:
            ufs[txt(sig)] = txt(nome)

    wm = wb["Montar Kit - Microinversor"]
    cartao = []
    for r in range(1, wm.max_row + 1):
        k = txt(wm.cell(r, 11).value)
        if re.fullmatch(r"CC\d+", k):
            cartao.append({"codigo": k, "prazo": txt(wm.cell(r, 12).value), "custo": num(wm.cell(r, 14).value)})

    out = {
        "lista": lista,
        "arquivo": Path(caminho).name,
        "geradoEm": date.today().isoformat(),
        "frete": frete,
        "cartao": cartao,
        "ufs": ufs,
        "itens": itens,
        "cidades": cidades,
    }
    m = re.search(r"(\d{1,2})[-/](\d{4})", lista) or re.search(r"(\d{4})-(\d{2})", Path(caminho).name)
    if not m:
        sys.exit(f"Não achei o mês/ano da lista em '{lista}'.")
    a, b = m.groups()
    ident = f"{b}-{int(a):02d}" if len(b) == 4 else f"{a}-{int(b):02d}"
    out["id"] = ident
    destino = Path(__file__).resolve().parent.parent / "api" / "dados" / "listas" / f"{ident}.json"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    por = {}
    for it in itens:
        por[it["sec"]] = por.get(it["sec"], 0) + 1
    print(f"{lista}: {len(itens)} itens {por}, {len(frete)} fretes, {len(cidades)} cidades, {len(cartao)} prazos de cartão")
    print(f"Gravado em {destino}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit('Uso: python scripts\\atualizar_lista.py "caminho\\Montagem de kits ... .xlsx"')
    main(sys.argv[1])
