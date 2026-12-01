import azure.functions as func

from comum import resposta


def main(req: func.HttpRequest) -> func.HttpResponse:
    return resposta({"ok": True}, apagar=True)
