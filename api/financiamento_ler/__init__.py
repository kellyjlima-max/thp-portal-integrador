import json
import os
import re
import urllib.error
import urllib.request

import azure.functions as func

from comum import Erro, logado, resposta, tratar

# Modelo mais econômico com leitura de PDF/imagem (regra da organização: usar o que consome menos créditos)
MODELO = os.environ.get("ASSISTENTE_MODELO", "claude-haiku-5-5")
TIPOS = {"application/pdf": "document", "image/png": "image", "image/jpeg": "image"}
PEDIDO = """Esta é uma carta de autorização de um agente financeiro (banco) para a compra de um gerador solar financiado.
Extraia, sem inventar nada:
- "banco": nome do agente financeiro (razão social, como está na carta);
- "texto": o texto que o banco pede para constar nas OBSERVAÇÕES / DADOS ADICIONAIS da nota fiscal (ex.: alienação fiduciária,
  nº do contrato/cédula, CNPJ do banco, "pagamento por conta e ordem"…). Copie exatamente como está na carta, sem resumir.
  Se a carta não trouxer um texto explícito para a NF, monte-o só com os dados que estão na carta (banco, CNPJ, nº do
  contrato/operação, beneficiário) em uma frase objetiva.
- "cep": o CEP do endereço do cliente/imóvel que consta na carta (só os 8 dígitos);
- "endereco": esse endereço como está na carta (rua, número, bairro, cidade - UF).
Responda APENAS com JSON: {"banco": "...", "texto": "...", "cep": "...", "endereco": "..."} (use "" no que não existir na carta)."""


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Lê a carta de autorização do banco (financiamento) e devolve o texto para as observações da NF.
    POST { nome, tipo, base64 } → { banco, texto }"""
    logado(req)
    chave = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if not chave:
        raise Erro(503, "Leitura automática indisponível.")
    try:
        b = req.get_json()
    except ValueError:
        raise Erro(400, "Envio inválido.")
    tipo = str(b.get("tipo") or "").lower()
    if not tipo and str(b.get("nome") or "").lower().endswith(".pdf"):
        tipo = "application/pdf"
    bloco = TIPOS.get(tipo)
    dados = str(b.get("base64") or "")
    if not bloco or not dados:
        raise Erro(400, "Envie a carta em PDF, PNG ou JPG.")
    if len(dados) > 11_000_000:
        raise Erro(413, "Arquivo grande demais (máx. 8 MB).")
    corpo = json.dumps({"model": MODELO, "max_tokens": 800, "messages": [{"role": "user", "content": [
        {"type": bloco, "source": {"type": "base64", "media_type": tipo, "data": dados}},
        {"type": "text", "text": PEDIDO}]}]}).encode()
    r = urllib.request.Request("https://api.anthropic.com/v1/messages", data=corpo, method="POST", headers={
        "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=50) as f:
            d = json.loads(f.read())
    except urllib.error.HTTPError as e:
        raise Erro(502, f"Não consegui ler a carta agora ({e.code}).")
    except (urllib.error.URLError, TimeoutError):
        raise Erro(504, "A leitura da carta demorou demais.")
    txt = "".join(c.get("text", "") for c in d.get("content", []) if c.get("type") == "text")
    m = re.search(r"\{.*\}", txt, re.S)
    try:
        out = json.loads(m.group(0)) if m else {}
    except ValueError:
        out = {}
    cep = re.sub(r"\D", "", str(out.get("cep") or ""))
    return resposta({"banco": str(out.get("banco") or "").strip()[:200], "texto": str(out.get("texto") or "").strip()[:1500],
                     "cep": cep if len(cep) == 8 else "", "endereco": str(out.get("endereco") or "").strip()[:300]})
