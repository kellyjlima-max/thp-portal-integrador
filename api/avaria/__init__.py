import azure.functions as func

from comum import Erro, crm, eh_thp, logado, resposta, tratar
from pedido_folha import emails_do_pedido


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Avaria na entrega (pedido faturado/entregue): relato + NF recebida (frente e verso com a anotação) +
    fotos do descarregamento. O CRM envia o e-mail à THP e registra no histórico do pedido.
    POST { tag, descricao, recebidoEm, nfs[], ovs[], fotosNf: [{nome, base64}], fotosDescarga: [{nome, base64}] }"""
    p = logado(req)
    if eh_thp(p):
        return resposta({"teste": True})
    try:
        b = req.get_json()
    except ValueError:
        raise Erro(400, "Envio inválido.")
    para, cc = emails_do_pedido(p)
    d = crm({"acao": "avaria", "integradorId": p["id"], "integradorNome": p.get("nome") or "", "integradorEmail": ", ".join(para),
             "integradorCc": ", ".join(cc), "tag": b.get("tag"), "descricao": b.get("descricao") or "", "recebidoEm": b.get("recebidoEm") or "",
             "nfs": b.get("nfs") or [], "ovs": b.get("ovs") or [], "nfEntrega": b.get("nfEntrega") or "", "fotosNf": b.get("fotosNf") or [], "fotosDescarga": b.get("fotosDescarga") or []})
    if d.get("detail") or not d.get("ok"):
        raise Erro(400, d.get("detail") or "Não foi possível enviar o relato de avaria.")
    return resposta(d)
