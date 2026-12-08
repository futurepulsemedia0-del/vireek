# Invention / IP assignment and confidentiality agreement: template (fields only)

**TODO(counsel):** this file is a skeleton of fields and clause headings. It contains no operative legal wording on purpose.
Counsel drafts every clause, decides governing law and jurisdiction, and confirms what is enforceable for each person's country or state.
Do not send this file to anyone as an agreement.

Use one agreement per person per engagement. Record the signed copy in the checklist table `contributor_agreements` (see section 6).

## 1. Parties

| Field | Value |
| --- | --- |
| Company legal name | TODO(owner) |
| Company registered address | TODO(owner) |
| Company signatory (name, title) | TODO(owner) |
| Individual full legal name | `{{person_name}}` |
| Individual address / country or state of residence | `{{person_residence}}` (decides which law and which clause set apply) TODO(counsel) |
| Engagement type | `{{employee, contractor or other}}` (use the matching clause set) TODO(counsel) |
| Role or title | `{{role_title}}` |
| Start date | `{{start_date}}` |

## 2. Clause headings for counsel to draft

Each heading is a placeholder. Wording, defaults and alternatives: TODO(counsel).

| # | Heading | Fields counsel must fix |
| --- | --- | --- |
| 2.1 | Definitions (work product, inventions, confidential information, prior inventions) | Definitions list |
| 2.2 | Assignment of work product and inventions to the Company | Scope, timing (present or future assignment), moral-rights handling where relevant |
| 2.3 | Prior inventions and excluded materials | Schedule A (the individual lists them; blank means none declared) |
| 2.4 | Licence to anything that cannot be assigned | Scope, territory, term |
| 2.5 | Open source and third-party materials | Approved-licence reference (`docs/compliance/oss-license-policy.md`), disclosure duty |
| 2.6 | Use of AI tools in producing work product | Whether and how allowed. TODO(owner) |
| 2.7 | Confidentiality | Definition, exclusions, term (during and after engagement), permitted disclosures |
| 2.8 | Return or deletion of materials | Timing, certification |
| 2.9 | Further assurance / power to sign documents | Whether used at all |
| 2.10 | Protected disclosures and whistleblowing carve-out | Required wording by jurisdiction |
| 2.11 | Employee-specific or contractor-specific terms (status, pay, notice) | Which apply; separate agreement if needed |
| 2.12 | Term, survival, governing law, disputes, entire agreement, amendments | Governing law, venue |
| 2.13 | Personal data of the individual (notice, retention of this agreement) | Retention period. TODO(counsel) |

## 3. Schedules

- **Schedule A: prior inventions.** Table: title, short non-confidential description, owner. Blank row means "none declared".
- **Schedule B: assets and credentials provided to the individual.** Do not list secrets in this document.

## 4. Signing block

| Field | Company | Individual |
| --- | --- | --- |
| Name | TODO(owner) | `{{person_name}}` |
| Title | TODO(owner) | `{{role_title}}` |
| Signature method | TODO(owner): e-signature product or wet ink (see `docs/ESIGNATURE_EVIDENCE.md` for how evidence is kept) | same |
| Date signed | `{{signed_on}}` | `{{signed_on}}` |

## 5. Before the person starts work

1. Counsel has approved the current text for the person's country or state. TODO(counsel)
2. Agreement signed by both sides **before** the person gets repository, production or customer-data access.
3. Signed copy stored in the place named in `doc_link` (not in this repository). Storage location and who may read it: TODO(owner)
4. Row added to `contributor_agreements` (section 6).
5. If the template changes, existing signers are not silently covered: counsel decides who must re-sign. TODO(counsel)

## 6. Checklist table: `contributor_agreements`

Staff only (RLS). Created by `supabase/migrations/20290314000002_contributor_agreements.sql`. It stores a link to the signed copy, never the agreement.

| Column | Meaning |
| --- | --- |
| `person_name` | Name as written in the agreement |
| `role_title` | Role at signing |
| `engagement_type` | `employee`, `contractor` or `other` |
| `status` | `pending` (no date, no link), `signed` (date and link required), `superseded` (history, cannot be reopened) |
| `signed_on` | Date of the last signature |
| `doc_link` | `https://` link to the signed copy (no credentials) |
| `template_version` | Which version of this template was used (commit or tag), optional |

Rows are never deleted. How long personal data in this table is kept, and what happens on an erasure request: TODO(counsel).

Example (SQL editor or staff tool):

```sql
insert into public.contributor_agreements (person_name, role_title, engagement_type)
values ('<name as in agreement>', '<role>', 'contractor');

update public.contributor_agreements
   set status = 'signed', signed_on = date '<YYYY-MM-DD>', doc_link = 'https://<storage link>', template_version = '<tag>'
 where id = '<row id>';
```

## 7. Open inputs

| Item | Owner |
| --- | --- |
| Clause wording, governing law, venue, jurisdictions served | TODO(counsel) |
| Company legal name, address, signatory | TODO(owner) |
| Where signed copies are stored and who may read them | TODO(owner) |
| E-signature tool or wet ink | TODO(owner) |
| Policy on AI tools in work product | TODO(owner) |
| Retention and erasure handling of this table | TODO(counsel) |
