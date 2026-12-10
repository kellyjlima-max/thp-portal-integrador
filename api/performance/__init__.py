import azure.functions as func

from comum import crm, eh_thp, logado, resposta, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Aba Performance: pedidos do ano atual e do anterior. Integrador vê só os dele; a equipe THP vê todos
    ou os de um integrador com ?como=<id do CRM>."""
    p = logado(req)
    como = (req.params.get("como") or "").strip()
    alvo = (int(como) if como.isdigit() else 0) if eh_thp(p) else p["id"]
    d = crm({"acao": "performance", "integradorId": alvo})
    return resposta({"ano": d.get("ano"), "pedidos": d.get("pedidos", []), "verba": d.get("verba", []), "todos": alvo == 0})
