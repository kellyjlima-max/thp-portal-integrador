import azure.functions as func

from comum import desconto_de, eh_thp, ler_json, logado, resposta, tratar


def _fator(fator_a: float, d: dict | None) -> dict:
    if not d or d.get("desconto") is None:
        return {"cadastrado": False, "desconto": None, "extra": 0, "rotulo": "A (desconto não cadastrado)", "fator": fator_a}
    pct, extra = float(d["desconto"]), float(d.get("extra") or 0)
    f = fator_a * (1 - pct / 100) * (1 - extra / 100)
    rot = f"A+{pct:g}%" + (f" com {extra:g}% adicional" if extra else "")
    return {"cadastrado": True, "desconto": pct, "extra": extra, "rotulo": rot, "fator": round(f, 6)}


@tratar
def main(req: func.HttpRequest) -> func.HttpResponse:
    p = logado(req)
    cfg = ler_json("descontos.json")
    fator_a = float(cfg["fatorA"])
    thp = eh_thp(p)
    alvo = p
    como = req.params.get("como")
    simulacoes = []
    if thp:
        simulacoes = [{"chave": str(i), "nome": x["nome"], "crmId": x.get("crmId")} for i, x in enumerate(cfg.get("integradores", [])) if x.get("simular")]
        if como not in (None, "") and como.isdigit() and int(como) < len(cfg["integradores"]):
            d = cfg["integradores"][int(como)]
            return resposta({"id": p["id"], "nome": p["nome"], "email": p["email"], "thp": True, "ms": bool(p.get("ms")), "simulacoes": simulacoes,
                             "simulando": d["nome"], "integrador": d["nome"], "comoId": d.get("crmId"), "fatorA": fator_a, **_fator(fator_a, d), "obs": d.get("obs") or "",
                             "emailPedidos": cfg.get("emailPedidos")})
    d = desconto_de(alvo, cfg)
    return resposta({"id": p["id"], "nome": p["nome"], "email": p["email"], "thp": thp, "ms": bool(p.get("ms")), "simulacoes": simulacoes,
                     "simulando": None, "integrador": d["nome"] if (d and d is not cfg.get("padrao")) else None, "fatorA": fator_a, **_fator(fator_a, d),
                     "obs": (d.get("obs") or "") if (d and thp) else "",
                     "emailPedidos": cfg.get("emailPedidos")})
