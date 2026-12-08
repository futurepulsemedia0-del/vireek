# SAM.gov registration and public-works readiness (fill-in checklist)

Owner: TODO(owner). Last reviewed: TODO(owner). Not legal advice. TODO(counsel): review before use.
Check every requirement on the official site (sam.gov, acquisition.gov, dol.gov/agencies/whd) at the time you apply; requirements and form revisions change.

## 1. Do you need it?
- [ ] Which agencies or primes are you bidding to? TODO(owner)
- [ ] Does the solicitation require an active SAM.gov registration (federal contracts and many federal grants do; state and local public works often do not)? TODO(owner)
- [ ] Which wage law applies (federal Davis-Bacon, state or local prevailing wage, or both)? TODO(counsel)

## 2. Information to gather before you start
| Item | Value |
| --- | --- |
| Legal business name, exactly as on tax records | TODO(owner) |
| Physical address and mailing address | TODO(owner) |
| Taxpayer ID (EIN) | TODO(owner) (keep out of this repo) |
| Entity type and state of formation | TODO(owner) |
| Unique Entity ID (UEI) | TODO(owner): assigned on SAM.gov |
| CAGE code | TODO(owner): issued after registration |
| NAICS codes | TODO(owner) |
| Bank details for electronic payment | TODO(owner) (keep out of this repo) |
| Points of contact (government business, accounts receivable) | TODO(owner) |
| Size status and any socioeconomic certifications claimed | TODO(counsel) |
| Representations and certifications (FAR/DFARS) | TODO(counsel) |

## 3. Steps
- [ ] Create a SAM.gov login (Login.gov account). TODO(owner): who holds the account
- [ ] Start a new entity registration and get the UEI
- [ ] Complete core data, assertions, representations and certifications, points of contact
- [ ] Submit; track the validation status
- [ ] Record the expiration date and set a renewal reminder: TODO(owner) (registrations expire and must be renewed)
- [ ] Add the date to `docs/compliance/regulatory-calendar.json` if you track dates there

## 4. Payroll readiness in Vireek
- [ ] Wage determination loaded: Dashboard > Prevailing wage > Wage tables (rates, effective dates, classifications). Source and revision number noted. TODO(owner)
- [ ] Overtime rule set chosen and reviewed. TODO(counsel)
- [ ] Job flagged as certified payroll: Prevailing wage > Job setup (project name, contract number, agency, prime contractor, location)
- [ ] Each worker has a classification on the job, last four digits of the ID and an address (Workers tab)
- [ ] Timesheets for the week are approved and carry the job
- [ ] Certified Payroll tab: compute, review warnings, enter deductions, certify
- [ ] Exports: PDF, Lines CSV, Workers CSV, and **WH-347 CSV** (S/O rows per worker and classification)
- [ ] Statement of compliance signed by the person authorized to sign. TODO(owner)
- [ ] Payroll provider export (Payroll connectors) reviewed: workers on public-works jobs must be paid at least the determination rate. Vireek shows a warning for the chosen period; it does not change provider rates.
- [ ] Submission route and frequency agreed with the agency or prime (weekly is common; confirm). TODO(owner)
- [ ] Records retention period confirmed. TODO(counsel)

## 5. Known limits of the WH-347 CSV
- It is a data export in the WH-347 row layout, not the signed government form. Many agencies want the official form or their own portal. TODO(counsel): confirm acceptance and current form revision.
- Double time and premium-day hours are shown on the "O" row; the "Vireek Hour Types" column lists what is inside it, and each row has one exact hourly rate.
- Fringe benefits paid to plans appear as a dollar column; the fringe statement section of the form is not generated.
