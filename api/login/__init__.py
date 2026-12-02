import json
import time

import azure.functions as func

from comum import Erro, crm, nova_sessao, resposta, tratar

_tentativas: dict = {}


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    try:
        b = req.get_json()
    except ValueError:
        b = {}
    email, senha = str(b.get("email") or "").strip(), str(b.get("senha") or "")
    if not email or not senha:
        raise Erro(400, "Informe e-mail e senha.")
    ip = (req.headers.get("x-forwarded-for") or "?").split(",")[0].strip()
    agora = time.time()
    for chave in (f"ip:{ip}", f"em:{email.lower()}"):
        lst = [t for t in _tentativas.get(chave, []) if agora - t < 900]
        if len(lst) >= 10:
            raise Erro(429, "Muitas tentativas. Aguarde 15 minutos.")
        lst.append(agora)
        _tentativas[chave] = lst
    d = crm({"acao": "login", "email": email, "senha": senha})
    token = nova_sessao(d)
    return resposta({"ok": True, "nome": d["nome"], "sessao": token}, cookie=token)
