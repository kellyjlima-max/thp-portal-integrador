import json

import azure.functions as func

from catalogo import listas_disponiveis
from comum import DADOS, logado, resposta, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Listas de preço disponíveis: [{id, lista}], a primeira é a vigente."""
    logado(req)
    out = []
    for i, ident in enumerate(listas_disponiveis()):
        with open(DADOS / "listas" / f"{ident}.json", encoding="utf-8") as f:
            nome = json.loads(f.read(4000).split(',"frete"')[0] + "}").get("lista", ident)
        out.append({"id": ident, "lista": nome, "vigente": i == 0})
    return resposta({"listas": out})
