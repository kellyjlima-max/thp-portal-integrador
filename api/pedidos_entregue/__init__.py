import azure.functions as func

from comum import Erro, crm, eh_thp, logado, resposta, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """THP confirma a entrega de um pedido que não tem NF nem e-mail de recebimento no CRM (ex.: pedidos antigos)."""
    p = logado(req)
    if not eh_thp(p):
        raise Erro(403, "Só a THP pode marcar o pedido como entregue.")
    try:
        b = req.get_json()
    except ValueError:
        b = {}
    d = crm({"acao": "pedidoEntregue", "dealId": int(req.route_params.get("id")),
             "data": str(b.get("data") or "")[:10], "por": p.get("email") or p.get("nome") or "THP"})
    return resposta(d)
