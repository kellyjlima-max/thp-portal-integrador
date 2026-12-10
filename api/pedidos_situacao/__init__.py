import azure.functions as func

from comum import Erro, crm, eh_thp, logado, resposta, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    p = logado(req)
    if not eh_thp(p):
        raise Erro(403, "Só a THP pode alterar a situação do pedido.")
    try:
        b = req.get_json()
    except ValueError:
        b = {}
    d = crm({"acao": "pedidoSituacao", "dealId": int(req.route_params.get("id")), "cancelar": bool(b.get("cancelar")), "justificativa": str(b.get("justificativa") or "")[:500],
             "por": p.get("email") or p.get("nome") or "THP"})
    return resposta(d)
