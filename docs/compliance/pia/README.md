# Privacy impact assessments (PIA) - Quebec Law 25

Owner: TODO(owner). Status: DRAFT process. Not legal advice. TODO(counsel): confirm every trigger and content requirement below against the Private Sector Act as amended by Law 25.

## When to run one **[COUNSEL] [VERIFY]**

1. Before acquiring, developing or overhauling an information system or electronic service that involves personal information.
2. Before communicating personal information outside Quebec (the repo already notes this in `docs/compliance/transfers-and-contracts.md` and `docs/compliance/regulatory-calendar.md`).
3. Before entrusting personal information to a service provider outside Quebec or for a new purpose.

## How

1. Copy `docs/compliance/pia/template.md` to `docs/compliance/pia/<yyyy>-<slug>.md`.
2. Fill every field. Unknown facts stay as `TODO(owner)`; legal conclusions stay as `TODO(counsel)`.
3. Add one row to `docs/compliance/pia/register.md`. Status moves draft -> reviewed -> approved only with a named approver and date.
4. Re-open the PIA when the purpose, vendor, data categories or hosting region change.

Related existing records: `docs/compliance/dpia-voice-ai.md` (a GDPR-style DPIA; a useful starting point, not a Law 25 PIA), `docs/compliance/data-map.md`, `docs/compliance/transfers-and-contracts.md`.
