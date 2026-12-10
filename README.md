# Portal do Integrador THP

Site dos integradores solares da THP Representações (WEG, PI/MA).

- **Novo pedido**: configurador de kits fotovoltaicos (string, híbrido com bateria e microinversor, com estruturas de telhado, laje, solo e carport). Usa a mesma lógica da planilha WEG *Montagem de kits representantes-integradores* e gera a **folha do pedido em PDF**, que o integrador envia por e-mail à THP.
- **Acompanhamento**: pedidos do integrador no CRM THP (OV, liberação, pagamento, NF, entrega) — a mesma aba Pedidos do app do parceiro.

## Estrutura
| Pasta | O que é |
|---|---|
| `index.html`, `css/`, `js/` | site (Azure Static Web Apps) |
| `js/kit.js` | montagem do kit (porte da planilha WEG) |
| `api/` | API Python (Azure Functions gerenciadas do Static Web App) |
| `api/dados/listas/AAAA-MM.json` | listas de preço (a mais nova é a vigente; as anteriores aparecem no seletor de lista) |
| `api/dados/descontos.json` | fator A e desconto de cada integrador |
| `scripts/atualizar_lista.py` | lê a planilha mensal da WEG e gera o catálogo |
| `tests/teste_kit.js` | confere a montagem contra os exemplos da planilha WEG |

## Preço
`preço = lista WEG × frete × fator A × (1 − desconto do integrador) × (1 − negociação especial) × 0,93 (isenção de ICMS 7% do gerador fotovoltaico)`
- Fator A = 0,63 × 0,92 × 0,95 = 0,55062 (desconto A = 44,938%). Ex.: A+24%, CD Pernambuco: 0,55062 × 0,76 × 0,93 × 1,065 = 0,414475.
- Frete CIF Nordeste: 6,5% quando o kit tem item [CD Nordeste] (faturamento CD Pernambuco); 8,5% saindo de Itajaí.
- Descontos em `api/dados/descontos.json` (por id do CRM, e-mail ou domínio do e-mail).

## Atualização mensal da lista
1. Salvar a planilha *Montagem de kits representantes-integradores AAAA-MM R0.xlsx* do e-mail da WEG.
2. `atualizar_lista.bat "caminho\da\planilha.xlsx"` (gera o catálogo e roda os testes).
3. `git add api/dados/listas` · `git commit -m "Lista AAAA-MM"` · `git push`.

## Variáveis de ambiente (Azure › Static Web App › Variáveis de ambiente)
| Nome | Valor |
|---|---|
| `THP_API_KEY` | a mesma chave do weg-leads (acesso ao CRM) |
| `CRM_THP_URL` | `https://crm-thp.onrender.com/crm` |
| `PARCEIRO_PEDIDOS` | `1` libera o Acompanhamento para todos (vazio = só logins da THP) |
| `PARCEIRO_PEDIDOS_TESTE` | ids de integrador da THP (padrão `1295`) |
| `ANTHROPIC_API_KEY` | chave da API Anthropic do assistente de dúvidas (a mesma do weg-leads) |
| `ASSISTENTE_MODELO` | opcional; padrão `claude-haiku-5-5` (o mais econômico) |
| `LEADS_URL` | opcional: endereço do weg-leads para a aba Leads (padrão `https://weg-leads.onrender.com`). A aba usa o mesmo login do portal (token assinado com a `THP_API_KEY`, a mesma do weg-leads). |
