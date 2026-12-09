import azure.functions as func

from comum import Erro, crm, eh_thp, ler_json, logado, resposta, tratar


def emails_do_pedido(p: dict):
    """Destinatários do e-mail do pedido do lado do integrador (descontos.json › emailsPedido, por crmId):
    'para' (padrão: e-mail do login) e 'cc'. O e-mail do login sempre entra (em cópia, se não estiver na lista)."""
    login = (p.get("email") or "").strip().lower()
    cfg = next((x.get("emailsPedido") for x in ler_json("descontos.json").get("integradores", [])
                if str(x.get("crmId") or "") == str(p.get("id")) and x.get("emailsPedido")), None) or {}
    para = [e.lower() for e in cfg.get("para") or []] or ([login] if login else [])
    cc = [e.lower() for e in cfg.get("cc") or [] if e.lower() not in para]
    if login and login not in para and login not in cc:
        cc.append(login)
    return para, cc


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
        # equipe THP: não registra; manda o e-mail de teste só para quem está logado
        email = {"ok": False}
        if p.get("email"):
            try:
                d = crm({"acao": "folha_teste", "para": p["email"], "integradorNome": corpo.get("comoNome") or p.get("nome") or "",
                         "pedido": corpo.get("pedido"), "anexos": corpo.get("anexos") or []})
                email = {"ok": bool(d.get("ok")), "para": d.get("para") or [], "erro": d.get("detail")}
            except Erro as e:
                email = {"ok": False, "erro": e.detail}
        return resposta({"teste": True, "email": email})
    para, cc = emails_do_pedido(p)
    d = crm({"acao": "folha", "integradorId": p["id"], "integradorNome": p.get("nome") or "", "integradorEmail": ", ".join(para), "integradorCc": ", ".join(cc),
             "tag": corpo.get("tag"), "pedido": corpo.get("pedido"), "anexos": corpo.get("anexos") or []})
    if d.get("detail") or not d.get("tag"):
        raise Erro(400, d.get("detail") or "Não foi possível registrar o pedido na THP.")
    return resposta(d)
