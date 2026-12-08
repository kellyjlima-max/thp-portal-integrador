import azure.functions as func

from comum import crm, eh_thp, logado, resposta, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Propostas BESS em aberto no CRM dos clientes deste integrador (para o Novo pedido BESS).
    Login da equipe THP vê todas (teste)."""
    p = logado(req)
    d = crm({"acao": "propostas_bess", "integradorId": 0 if eh_thp(p) else p["id"]})
    return resposta({"propostas": d.get("propostas", [])})
