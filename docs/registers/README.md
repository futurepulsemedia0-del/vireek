---
owner: TBD
kind: reference
area: compliance
last_tested: n/a
next_test: n/a
---

# Registers

## commitments.json: customer commitments (decision D-10)

Records what Vireek has promised specific customers in **signed** documents: SLA terms, DPA clauses, data residency, breach-notice windows, renewal notice. It exists so an incident, an SLA breach or a renewal can be checked against what was actually signed.

**It is empty of real commitments on purpose.** Nothing in the code can tell us what a customer signed. The owner transcribes each commitment from the signed document. Legal interpretation is `TODO(counsel)`.

### Rules

1. One row per customer agreement. Copy terms exactly; do not summarise away a number.
2. `source.link` is an `https://` link to the signed document (contract vault or drive). `source.signedOn` is the signature date.
3. A real row contains **no** `TODO`, `TBD`, `EXAMPLE`, `[VERIFY]` or `[COUNSEL]` text and does not link to `example.com`. If you cannot fill a field from the document, ask the owner; do not guess and do not leave a half-filled row in the register.
4. Rows with `"example": true` are documentation only. They never count as coverage and must be ignored by any breach-notice or SLA logic.
5. Do not commit signed contracts or personal data to the repository. If you want the coverage check to scan a contract, put a **redacted text or Markdown copy** in `docs/registers/contracts/` and list its path in `contractFiles`. Contracts stored elsewhere are outside the check (the script says how many files it scanned).

### The check

```
npm run registers:commitments          # validate the register + coverage of docs/registers/contracts/
npm run test:scripts:commitments       # unit tests of the check
node scripts/registers/check-commitments.mjs --json
node scripts/registers/check-commitments.mjs --dir path/to/contract-copies
```

It fails when:

| Case | Meaning |
|---|---|
| register error | malformed JSON shape, duplicate id, bad date or link, placeholder text in a real row, example row without `exampleNote` |
| `no-entry` | a contract file mentions SLA / DPA / data residency and no real entry lists it in `contractFiles` |
| `topic-missing` | a real entry covers the file but its `types` omit a topic the file mentions |

What it proves: the register is well formed and nobody can pass off an example row as a commitment. What it does not prove: that a row matches the signed document, or that contracts kept outside the folder were entered. A person must do that.

### What the owner must provide (from signed documents)

For every customer with a signed agreement, per row:

- Customer legal name and the signed document's title, link and signature date (and end date if fixed).
- SLA: uptime percentage, credit schedule and cap, exclusions, claim window. Only if the customer's terms differ from the public `/sla` page, or the customer has its own.
- DPA: that one was signed, its date, and any clause that differs from the standard text (sub-processor notice period, audit rights, deletion deadline).
- Residency: the exact region promised and whether it is a promise to host, to process, or both. Note: the public Trust Center states that data is hosted in a single US region and EU/Canada data planes are not yet available. Any signed residency promise outside the US needs counsel attention **[COUNSEL]**.
- Breach notification: window in hours, when the clock starts, notice channel and named contact.
- Renewal: term, auto-renew yes/no, non-renewal notice days.
- Owner (the person accountable) and the review date.
