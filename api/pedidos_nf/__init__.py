import azure.functions as func

from comum import Erro, crm, eh_thp, logado, resposta, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """THP informa a NF de um pedido que não aparece no Easy da THP (ex.: implantado pela AV Tech)."""
    p = logado(req)
    if not eh_thp(p):
        raise Erro(403, "Só a THP pode informar a nota fiscal do pedido.")
    try:
        b = req.get_json()
    except ValueError:
        b = {}
    d = crm({"acao": "pedidoNf", "dealId": int(req.route_params.get("id")),
             "nf": str(b.get("nf") or "")[:20], "emissao": str(b.get("emissao") or "")[:10],
             "ov": str(b.get("ov") or "")[:10], "valor": str(b.get("valor") or "")[:20],
             "codigoCliente": str(b.get("codigoCliente") or "")[:12],
             "por": p.get("email") or p.get("nome") or "THP"})
    return resposta(d)
