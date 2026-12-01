import azure.functions as func

from comum import DADOS, logado, tratar


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    logado(req)  # preços de lista só para integradores logados
    return func.HttpResponse((DADOS / "catalogo.json").read_bytes(), status_code=200,
                             headers={"Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, max-age=3600"})
