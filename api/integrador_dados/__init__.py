import azure.functions as func

from comum import Erro, crm, eh_thp, logado, resposta, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Dados de faturamento do próprio integrador (pedido faturado no CNPJ dele): cadastro no CRM
    + último pedido do portal no mesmo CNPJ. A equipe THP usa ?como=<id do CRM> quando está "vendo como"."""
    p = logado(req)
    como = req.params.get("como")
    if eh_thp(p):
        if not (como and como.isdigit()):
            raise Erro(400, "Escolha o integrador em \"Ver como\" para usar os dados dele.")
        alvo = int(como)
    else:
        alvo = p["id"]
    return resposta(crm({"acao": "integradorDados", "integradorId": alvo}))
