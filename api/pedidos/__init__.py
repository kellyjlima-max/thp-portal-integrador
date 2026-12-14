import json
import os
import re
import unicodedata
from pathlib import Path

import azure.functions as func

from comum import Erro, crm, eh_thp, logado, resposta, tratar


PLANNER = Path(__file__).resolve().parent.parent / "dados" / "planner.json"  # scripts/atualizar_planner.py


def _norm(s) -> str:
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().upper()
    return re.sub(r"\s+", " ", re.sub(r"[^A-Z ]", " ", s)).strip()


def com_planner(pedidos: list) -> list:
    """Anexa a etapa do Planner (exportação importada) a cada pedido: o portal mostra a mais adiantada das duas."""
    if not PLANNER.exists():
        return pedidos
    tarefas = {}
    for pl in json.loads(PLANNER.read_text(encoding="utf-8")).get("planos", {}).values():
        for k, v in pl.get("tarefas", {}).items():
            if k not in tarefas or v["n"] > tarefas[k]["n"]:
                tarefas[k] = v
    for ped in pedidos:
        cli, tit = _norm(ped.get("cliente")), _norm(ped.get("titulo"))
        t = tarefas.get(cli) or next((v for k, v in tarefas.items() if len(k) >= 10 and k in tit), None)
        if t:
            ped["planner"] = t
    return pedidos


def acesso(p: dict) -> tuple:
    """(pode ver o Acompanhamento, é login da THP). Igual ao app do parceiro: liberado para todos só com
    PARCEIRO_PEDIDOS=1; antes disso só os logins da THP (PARCEIRO_PEDIDOS_TESTE), que podem 'ver como'."""
    if os.environ.get("PARCEIRO_PEDIDOS", "") == "1":
        return True, eh_thp(p)
    return (True, True) if eh_thp(p) else (False, False)


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    p = logado(req)
    ativo, thp = acesso(p)
    if not ativo:
        raise Erro(404, "Indisponível.")
    como = req.params.get("como")
    alvo = int(como) if (thp and como and como.isdigit()) else p["id"]
    d = crm({"acao": "pedidos", "integradorId": alvo})
    return resposta({"pedidos": com_planner(d.get("pedidos", []))})
