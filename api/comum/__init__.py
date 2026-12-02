"""
Código comum da API do Portal do Integrador THP (Azure Static Web Apps + Functions Python).

Login, senhas e pedidos ficam no CRM THP (rota /api/prospect/parceiros, com X-THP-Key) —
o mesmo login que os integradores já usam no app do parceiro (weg-leads /parceiro).
Sessão = cookie assinado (HMAC), válido por 30 dias.

Configurações (Static Web App › Variáveis de ambiente):
  THP_API_KEY              chave do CRM (a mesma do weg-leads)          [obrigatória]
  CRM_THP_URL              padrão https://crm-thp.onrender.com/crm
  PARCEIRO_PEDIDOS         "1" libera a aba Acompanhamento para todos; senão só os logins de teste
  PARCEIRO_PEDIDOS_TESTE   ids de integrador da THP (padrão 1295), separados por vírgula
  THP_DOMINIOS             domínios da equipe THP que entram com a conta Microsoft (padrão thprep.com.br)

Equipe THP: "Entrar com Microsoft" usa o login embutido do Static Web App (/.auth/login/aad). O Azure manda
a conta no cabeçalho x-ms-client-principal; só contas dos domínios THP_DOMINIOS entram, sempre como THP.
"""
import base64
import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Optional

import azure.functions as func

COOKIE = "thp_portal"
DIAS = 30
DADOS = Path(__file__).resolve().parent.parent / "dados"


class Erro(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status, self.detail = status, detail


def resposta(dados, status: int = 200, cookie: Optional[str] = None, apagar: bool = False) -> func.HttpResponse:
    headers = {"Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8"}
    r = func.HttpResponse(json.dumps(dados, ensure_ascii=False), status_code=status, headers=headers)
    if cookie is not None:
        r.headers["Set-Cookie"] = f"{COOKIE}={cookie}; Max-Age={DIAS * 86400}; Path=/; HttpOnly; Secure; SameSite=Lax"
    if apagar:
        r.headers["Set-Cookie"] = f"{COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax"
    return r


def tratar(fn):
    """Converte Erro em JSON {detail} com o status certo (o front mostra a mensagem)."""
    def envolto(req: func.HttpRequest) -> func.HttpResponse:
        try:
            return fn(req)
        except Erro as e:
            return resposta({"detail": e.detail}, e.status)
        except Exception as e:  # nunca devolver página de erro do Azure
            return resposta({"detail": f"Erro interno: {e}"}, 500)
    return envolto


# ── Sessão ────────────────────────────────────────────────────────────────────
def _segredo() -> bytes:
    s = os.environ.get("THP_API_KEY", "")
    if not s:
        raise Erro(500, "THP_API_KEY não configurada no Azure.")
    return hashlib.sha256(("portal-integrador:" + s).encode()).digest()


def assinar(dados: dict) -> str:
    corpo = base64.urlsafe_b64encode(json.dumps(dados, separators=(",", ":")).encode()).decode().rstrip("=")
    sig = hmac.new(_segredo(), corpo.encode(), hashlib.sha256).hexdigest()
    return f"{corpo}.{sig}"


def _cookies(req: func.HttpRequest) -> dict:
    out = {}
    for parte in (req.headers.get("cookie") or "").split(";"):
        if "=" in parte:
            k, v = parte.strip().split("=", 1)
            out[k] = v
    return out


def _conta_microsoft(req: func.HttpRequest) -> Optional[dict]:
    """Conta Microsoft (login embutido do Static Web App). None = não entrou com Microsoft."""
    h = req.headers.get("x-ms-client-principal")
    if not h:
        return None
    try:
        d = json.loads(base64.b64decode(h + "=" * (-len(h) % 4)))
    except Exception:
        return None
    email = str(d.get("userDetails") or "").strip().lower()
    if not email:
        return None
    dominios = {x.strip().lower() for x in os.environ.get("THP_DOMINIOS", "thprep.com.br").split(",") if x.strip()}
    if email.split("@")[-1] not in dominios:
        raise Erro(403, f"A conta Microsoft {email} não tem acesso ao portal. Integradores entram com e-mail e senha.")
    nome = email.split("@")[0].replace(".", " ").title()
    return {"id": int(sorted(ids_thp())[0]) if ids_thp() else 0, "nome": nome, "email": email, "ms": True}


def logado(req: func.HttpRequest) -> dict:
    """Sessão do integrador (login com senha: cabeçalho X-THP-Sessao ou cookie) ou conta Microsoft da equipe THP.
    O cabeçalho existe porque o Static Web App nem sempre repassa o cookie da API ao navegador."""
    v = (req.headers.get("x-thp-sessao") or "").strip() or _cookies(req).get(COOKIE) or ""
    if "." in v:
        corpo, sig = v.rsplit(".", 1)
        if hmac.compare_digest(sig, hmac.new(_segredo(), corpo.encode(), hashlib.sha256).hexdigest()):
            try:
                d = json.loads(base64.urlsafe_b64decode(corpo + "=" * (-len(corpo) % 4)))
                if d.get("exp", 0) > time.time():
                    return d
            except Exception:
                pass
    ms = _conta_microsoft(req)
    if ms:
        return ms
    raise Erro(401, "Faça login.")


def nova_sessao(d: dict) -> str:
    return assinar({"id": d["id"], "nome": d["nome"], "email": d["email"], "exp": int(time.time() + DIAS * 86400)})


# ── CRM ───────────────────────────────────────────────────────────────────────
def crm(payload: dict) -> dict:
    url = os.environ.get("CRM_THP_URL", "https://crm-thp.onrender.com/crm").rstrip("/") + "/api/prospect/parceiros"
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "X-THP-Key": os.environ.get("THP_API_KEY", "")})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            d = json.loads(e.read().decode() or "{}")
        except Exception:
            d = {}
        raise Erro(e.code, d.get("detail") or "Erro no CRM")
    except urllib.error.URLError:
        raise Erro(502, "CRM indisponível. Tente de novo em 1 minuto (o servidor pode estar acordando).")


# ── Acesso e descontos ────────────────────────────────────────────────────────
def ids_thp() -> set:
    return {x.strip() for x in os.environ.get("PARCEIRO_PEDIDOS_TESTE", "1295").split(",") if x.strip()}


def eh_thp(p: dict) -> bool:
    return bool(p.get("ms")) or str(p.get("id")) in ids_thp()


def ler_json(nome: str) -> dict:
    return json.loads((DADOS / nome).read_text(encoding="utf-8"))


def desconto_de(p: dict, cfg: Optional[dict] = None) -> Optional[dict]:
    """Desconto do integrador (descontos.json): por id do CRM, depois e-mail, depois domínio do e-mail."""
    cfg = cfg or ler_json("descontos.json")
    email = (p.get("email") or "").strip().lower()
    dominio = email.split("@")[-1] if "@" in email else ""
    for chave in ("crmId", "emails", "dominios"):
        for x in cfg.get("integradores", []):
            if chave == "crmId" and x.get("crmId") is not None and str(x["crmId"]) == str(p.get("id")):
                return x
            if chave == "emails" and email and email in [e.lower() for e in x.get("emails", [])]:
                return x
            if chave == "dominios" and dominio and dominio in [d.lower() for d in x.get("dominios", [])]:
                return x
    return cfg.get("padrao")  # integrador não reconhecido: desconto padrão (multimarcas ocasionais)
