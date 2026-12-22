"""Consolida entradas autorizadas no CRM. Nao envia emails nem coleta dados sem fonte."""
import csv
from pathlib import Path
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1] / "crm"
ROOT.mkdir(exist_ok=True)
INBOX = ROOT / "entradas.csv"
CRM = ROOT / "leads.csv"
FIELDS = ["empresa","site","email","telefone","segmento","servico_indicado","fonte","status","data_captacao","observacoes"]
def read(path):
    if not path.exists():
        return []
    with path.open(encoding="utf-8-sig",newline="") as f:
        return list(csv.DictReader(f))
def key(row):
    return (row.get("site","").strip().lower().rstrip("/") or row.get("email","").strip().lower() or row.get("empresa","").strip().casefold())
existing = read(CRM)
known = {key(row) for row in existing if key(row)}
added = 0
for row in read(INBOX):
    k = key(row)
    if not k or k in known or not row.get("fonte","").strip():
        continue
    item = {field: row.get(field,"").strip() for field in FIELDS}
    item["status"] = item["status"] or "Pendente de aprovacao"
    item["data_captacao"] = item["data_captacao"] or datetime.now(timezone.utc).date().isoformat()
    existing.append(item)
    known.add(k)
    added += 1
with CRM.open("w",encoding="utf-8",newline="") as f:
    w = csv.DictWriter(f,fieldnames=FIELDS)
    w.writeheader()
    w.writerows({field:row.get(field,"") for field in FIELDS} for row in existing)
print(f"CRM consolidado: {len(existing)} leads, {added} novos. Nenhum email enviado.")
