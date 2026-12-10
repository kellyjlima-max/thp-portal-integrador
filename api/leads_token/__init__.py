import base64
import hashlib
import hmac
import json
import os
import time

import azure.functions as func

from comum import Erro, eh_thp, logado, resposta, tratar

HORAS = 12


def _token_weg_leads(dados: dict) -> str:
    """Mesmo formato da sessão do app do parceiro (weg-leads /parceiro), assinado com a mesma THP_API_KEY."""
    chave = os.environ.get("THP_API_KEY", "")
    if not chave:
        raise Erro(500, "THP_API_KEY não configurada no Azure.")
    segredo = hashlib.sha256(("parceiro:" + chave).encode()).digest()
    corpo = base64.urlsafe_b64encode(json.dumps(dados, separators=(",", ":")).encode()).decode().rstrip("=")
    return f"{corpo}.{hmac.new(segredo, corpo.encode(), hashlib.sha256).hexdigest()}"


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    """Login único: devolve o endereço da página de leads (weg-leads /parceiro) já autenticada para o integrador
    logado no portal. Equipe THP vê os leads do integrador escolhido em "Ver como integrador" (?como=<id>)."""
    p = logado(req)
    alvo = {"id": p["id"], "nome": p.get("nome") or "", "email": p.get("email") or ""}
    como = (req.params.get("como") or "").strip()
    if eh_thp(p):
        if not como.isdigit():
            raise Erro(400, "Escolha um integrador em \"Ver como integrador\" para ver os leads dele.")
        alvo = {"id": int(como), "nome": (req.params.get("nome") or "Integrador").strip()[:80], "email": ""}
    tok = _token_weg_leads({**alvo, "exp": int(time.time() + HORAS * 3600)})
    base = os.environ.get("LEADS_URL", "https://weg-leads.onrender.com").rstrip("/")
    return resposta({"url": f"{base}/parceiro?embed=1#t={tok}", "horas": HORAS})
