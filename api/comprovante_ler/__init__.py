import hmac
import json
import os
import urllib.error
import urllib.request

import azure.functions as func

from comum import Erro, resposta, tratar

MODELO = "claude-haiku-5-5"
TIPOS = {"image/jpeg": "image", "image/jpg": "image", "image/png": "image", "image/webp": "image", "application/pdf": "document"}
PEDIDO = ("Transcreva este comprovante bancário como texto simples, linha a linha, exatamente como está "
          "(valor com R$, data, pagador, CNPJ/CPF do pagador, recebedor, CNPJ do recebedor, banco/instituição, tipo de pagamento). "
          "Só o texto, sem comentários.")


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Servidor→servidor (CRM): transcreve a foto/PDF de um comprovante de pagamento para a extensão do WBS.
    Header X-THP-Key = THP_API_KEY. POST { tipo, base64 } → { texto }"""
    chave_thp = os.environ.get("THP_API_KEY", "")
    if not chave_thp or not hmac.compare_digest(req.headers.get("X-THP-Key", ""), chave_thp):
        raise Erro(401, "Não autorizado.")
    chave = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if not chave:
        raise Erro(503, "Leitura automática indisponível.")
    try:
        b = req.get_json()
    except ValueError:
        raise Erro(400, "Envio inválido.")
    tipo = str(b.get("tipo") or "image/jpeg").lower()
    if tipo in ("application/octet-stream", ""):
        tipo = "image/jpeg"
    bloco = TIPOS.get(tipo)
    dados = str(b.get("base64") or "")
    if not bloco or not dados:
        raise Erro(400, "Envie PDF, PNG ou JPG.")
    if len(dados) > 11_000_000:
        raise Erro(413, "Arquivo grande demais.")
    corpo = json.dumps({"model": MODELO, "max_tokens": 900, "messages": [{"role": "user", "content": [
        {"type": bloco, "source": {"type": "base64", "media_type": "image/jpeg" if tipo == "image/jpg" else tipo, "data": dados}},
        {"type": "text", "text": PEDIDO}]}]}).encode()
    r = urllib.request.Request("https://api.anthropic.com/v1/messages", data=corpo, method="POST", headers={
        "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=50) as f:
            d = json.loads(f.read())
    except urllib.error.HTTPError as e:
        raise Erro(502, f"Falha na leitura ({e.code}).")
    except (urllib.error.URLError, TimeoutError):
        raise Erro(504, "A leitura demorou demais.")
    txt = "".join(c.get("text", "") for c in d.get("content", []) if c.get("type") == "text")
    return resposta({"texto": txt[:4000]})
