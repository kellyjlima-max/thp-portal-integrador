import azure.functions as func

from comum import Erro, crm, logado, resposta, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Layout da estrutura de solo do pedido [#tag]: o CRM envia por e-mail à THP (com o [#tag] no assunto).
    POST { tag, arquivos: [{ nome, tipo, base64 }], obs }"""
    p = logado(req)
    try:
        b = req.get_json()
    except ValueError:
        raise Erro(400, "Envio inválido.")
    return resposta(crm({"acao": "layout_solo", "integradorId": p["id"], "integradorNome": p.get("nome") or "",
                         "tag": b.get("tag"), "arquivos": b.get("arquivos") or [], "obs": b.get("obs") or ""}))
