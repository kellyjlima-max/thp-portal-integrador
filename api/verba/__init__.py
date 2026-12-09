import azure.functions as func

from comum import Erro, crm, eh_thp, logado, resposta, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Verba de marketing (saldo no CRM THP).
    GET                 integrador: extrato próprio (créditos aprovados pela WEG, usos nos pedidos, saldo)
    GET ?como=<id>      equipe THP: extrato de um integrador; sem 'como' devolve o resumo de todos
    POST (só THP)       { acao: 'lancar', integradorId, tipo: credito|uso_manual, valor, data, referencia, obs }
                        { acao: 'excluir', id }"""
    p = logado(req)
    thp = eh_thp(p)
    if req.method == "POST":
        if not thp:
            raise Erro(403, "Só a equipe THP lança verba de marketing.")
        try:
            b = req.get_json()
        except ValueError:
            raise Erro(400, "Envio inválido.")
        por = p.get("email") or p.get("nome") or "THP"
        if b.get("acao") == "lancar":
            return resposta(crm({"acao": "verba_lancar", "integradorId": b.get("integradorId"), "tipo": b.get("tipo"), "valor": b.get("valor"),
                                 "data": b.get("data"), "referencia": b.get("referencia"), "obs": b.get("obs"), "por": por}))
        if b.get("acao") == "excluir":
            return resposta(crm({"acao": "verba_excluir", "id": b.get("id"), "por": por}))
        raise Erro(400, "Ação desconhecida.")
    como = (req.params.get("como") or "").strip()
    ano = (req.params.get("ano") or "").strip()
    ano = int(ano) if ano.isdigit() else 0
    if thp and not como:
        d = crm({"acao": "verba_resumo", "ano": ano})
        return resposta({"thp": True, "resumo": d.get("integradores", [])})
    alvo = int(como) if (thp and como.isdigit()) else p["id"]
    d = crm({"acao": "verba_extrato", "integradorId": alvo, "ano": ano})
    return resposta({"thp": thp, "integradorId": alvo, **d})
