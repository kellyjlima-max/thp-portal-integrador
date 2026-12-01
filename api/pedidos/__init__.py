import os

import azure.functions as func

from comum import Erro, crm, eh_thp, logado, resposta, tratar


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
    return resposta({"pedidos": d.get("pedidos", [])})
