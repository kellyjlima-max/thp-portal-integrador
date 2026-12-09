import azure.functions as func

from comum import Erro, crm, eh_thp, logado, resposta, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Folha do pedido → CRM THP.
    POST { tag?, pedido }  registra o pedido (ou a alteração do [#tag]) e devolve { tag, revisao, situacao, mudancas }.
    GET  ?tag=3650         última folha registrada do pedido (para "Solicitar alteração").
    Login da equipe THP não registra (é teste/simulação): devolve { teste: true }."""
    p = logado(req)
    if req.method == "GET":
        tag = (req.params.get("tag") or "").strip().lstrip("#")
        if not tag.isdigit():
            raise Erro(400, "Informe o número do pedido.")
        d = crm({"acao": "folha_estado", "integradorId": 0 if eh_thp(p) else p["id"], "tag": int(tag)})
        if d.get("detail"):
            raise Erro(404, d["detail"])
        return resposta(d)
    try:
        corpo = req.get_json()
    except ValueError:
        raise Erro(400, "Envio inválido.")
    if eh_thp(p):
        return resposta({"teste": True})
    d = crm({"acao": "folha", "integradorId": p["id"], "integradorNome": p.get("nome") or "", "integradorEmail": p.get("email") or "",
             "tag": corpo.get("tag"), "pedido": corpo.get("pedido"), "anexos": corpo.get("anexos") or []})
    if d.get("detail") or not d.get("tag"):
        raise Erro(400, d.get("detail") or "Não foi possível registrar o pedido na THP.")
    return resposta(d)
