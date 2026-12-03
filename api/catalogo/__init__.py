import re

import azure.functions as func

from comum import DADOS, Erro, logado, tratar


def listas_disponiveis() -> list:
    """Listas de preço gravadas em api/dados/listas (AAAA-MM.json), da mais nova para a mais antiga."""
    return sorted((p.stem for p in (DADOS / "listas").glob("*.json") if re.fullmatch(r"\d{4}-\d{2}", p.stem)), reverse=True)


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    logado(req)  # preços de lista só para integradores logados
    ids = listas_disponiveis()
    if not ids:
        raise Erro(500, "Nenhuma lista de preços publicada.")
    pedido = req.params.get("lista") or ids[0]
    if pedido not in ids:
        raise Erro(404, f"Lista {pedido} não encontrada.")
    return func.HttpResponse((DADOS / "listas" / f"{pedido}.json").read_bytes(), status_code=200,
                             headers={"Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, max-age=3600"})
