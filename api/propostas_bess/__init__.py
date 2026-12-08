import azure.functions as func

from comum import crm, eh_thp, logado, resposta, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Propostas BESS em aberto no CRM dos clientes deste integrador (para o Novo pedido BESS).
    Login da equipe THP vê todas, ou as de um integrador com ?como=<id do CRM> (teste)."""
    p = logado(req)
    como = (req.params.get("como") or "").strip()
    if eh_thp(p):
        alvo = int(como) if como.isdigit() else 0   # equipe THP: "ver como" um integrador; sem escolha = todas
    else:
        alvo = p["id"]
    d = crm({"acao": "propostas_bess", "integradorId": alvo})
    return resposta({"propostas": d.get("propostas", [])})
