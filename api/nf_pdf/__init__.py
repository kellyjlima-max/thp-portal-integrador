import base64

import azure.functions as func

from comum import Erro, crm, eh_thp, logado, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """PDF da NF (DANFE) anexado ao pedido no CRM. GET /api/nf/{id} — integrador só baixa NF dos próprios pedidos; THP baixa todas."""
    p = logado(req)
    d = crm({"acao": "nfArquivo", "attachmentId": int(req.route_params.get("id")), "integradorId": 0 if eh_thp(p) else int(p["id"])})
    if not d.get("base64"):
        raise Erro(404, "NF não encontrada.")
    nome = str(d.get("nome") or "NF.pdf").replace('"', "")
    return func.HttpResponse(base64.b64decode(d["base64"]), mimetype="application/pdf",
                             headers={"Content-Disposition": f'inline; filename="{nome}"', "Cache-Control": "private, max-age=3600"})
