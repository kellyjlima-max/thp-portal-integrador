import azure.functions as func

from comum import Erro, crm, eh_thp, logado, resposta, tratar
from pedido_folha import emails_do_pedido


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Carta de correção da NF (somente endereço, cliente pessoa física, pedido faturado): o CRM envia e-mail à THP.
    POST { tag, endereco: { cep, rua, numero, complemento, bairro, cidade, uf }, obs }"""
    p = logado(req)
    if eh_thp(p):
        return resposta({"teste": True})
    try:
        b = req.get_json()
    except ValueError:
        raise Erro(400, "Envio inválido.")
    para, cc = emails_do_pedido(p)
    d = crm({"acao": "carta_correcao", "integradorId": p["id"], "integradorNome": p.get("nome") or "", "integradorEmail": ", ".join(para),
             "integradorCc": ", ".join(cc), "tag": b.get("tag"), "endereco": b.get("endereco") or {}, "obs": b.get("obs") or ""})
    if d.get("detail") or not d.get("ok"):
        raise Erro(400, d.get("detail") or "Não foi possível enviar a solicitação.")
    return resposta(d)
