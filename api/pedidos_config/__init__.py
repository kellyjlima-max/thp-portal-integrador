import azure.functions as func

from comum import crm, eh_thp, logado, resposta, tratar
from pedidos import acesso


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    p = logado(req)
    ativo, thp = acesso(p)
    integradores = []
    if thp:
        d = crm({"acao": "acessos"})
        integradores = [{"id": x["id"], "nome": x.get("nome") or x.get("name") or str(x["id"])}
                        for x in d.get("parceiros", []) if x.get("acesso")]
    return resposta({"ativo": ativo, "teste": thp, "integradores": integradores, "podeCancelar": eh_thp(p)})
