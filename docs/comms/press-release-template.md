# Press release template

Status: DRAFT template. Process and approval chain: [press-process.md](press-process.md).

How to use: copy this file to the private comms folder and fill the copy. **Do not commit a filled copy, embargoed text or unreleased numbers to this repository.** Replace every `{{…}}`. Delete the guidance lines (in italics) before sending. Parts B and C stay with the release record; only part A is sent.

Rules for the text: plain English, active voice, short sentences, no filler (`docs/voice-and-tone.md`). Write "Vireek", with ™ on first prominent mention per `brandMark()` in `src/lib/brand/brandConfig.ts` (TODO(owner): confirm where ™ appears in releases); never ®. No absolutes ("never", "every", "always", "#1") and no number, comparison or certification unless it is mapped in part B.

---

## Part A: the release (this is what gets sent)

**EMBARGOED until {{date}}, {{time}} {{timezone}}**
*Delete this line if there is no written embargo agreement (press-process §3).*

# {{Headline: what happened, in plain words, under about 90 characters}}

{{Subhead: one sentence on why it matters to home-service businesses.}}

**{{City}}, {{Month D, YYYY}}**: {{Lead paragraph: who did what, for whom, and when it is available. One or two sentences. Nothing here that is not in part B.}}

{{What is new: two or three sentences describing what it does, in the words a plumber or HVAC owner would use. Describe behaviour you have verified, not goals.}}

{{Why now: one paragraph. Use a sourced fact from part B, or leave it out.}}

> "{{Quote, one to three sentences, in how the person actually speaks.}}"
> {{Full name}}, {{Title}}, {{Company}}

*Quotes: the speaker approves the exact words in writing (stage 7). A customer or partner quote needs dated consent for this use. Do not invent or "tidy" a quote.*

{{Availability: where, from when, for whom. Mention pricing only if it matches the live pricing page and part B lists the source. Otherwise omit.}}

**About Vireek**

{{BOILERPLATE: paste the current `BOILERPLATE` text from `src/pages/PressPage.tsx` verbatim at send time. Do not retype it and do not edit it here.}}

**Media contact**

{{Name}} · {{Role mailbox}} · {{Phone, optional}}
*TODO(owner): the contact in the page today is a personal address; use the mailbox the owner decides on.*

**Assets:** {{Link to /press or to the private asset folder. List only files that exist and are approved.}}

###

---

## Part B: claim sheet (stays internal)

One row per factual statement in part A: numbers, dates, comparisons, "first/only/best", capabilities, integrations, customers, quotes, forward-looking statements, boilerplate phrases. Procedure: press-process §5.

Detector (finds numeric and comparative claims only; read the text by hand too):

```bash
node -e "import('./scripts/claims-gate/detect.mjs').then(m=>{const t=require('fs').readFileSync(process.argv[1],'utf8');for(const h of m.scanText(t,'.md'))console.log(h.line,h.kind,h.token)})" path/to/part-a.md
```

Detector run by / date: TODO · Hits resolved: TODO

| # | Statement (exact words in part A) | Type | Primary source (link or file) | Register id / exemption / internal source | Source owner | Evidence date | Checked by (Trust owner) | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | {{…}} | number / comparison / certification / capability / customer / quote / forward-looking | {{…}} | {{claims-register id, exemption id, or "technical reviewer: <name>"}} | {{…}} | {{YYYY-MM-DD}} | {{…}} | open / ok / reworded / removed |

Release is blocked while any row is `open`. An empty register (the state of `docs/claims-register.json` in the snapshot reviewed) means no row can use a register id yet.

## Part C: approval record (stays internal)

Fill in order. An edit after the final approval sends the changed sentence back to stage 3.

| # | Stage | Name | Decision (ok / changes) | Date and time | Evidence (message or file) |
| --- | --- | --- | --- | --- | --- |
| 1 | Brief | | | | |
| 2 | Draft (author) | | | | |
| 3 | Fact-check (Trust owner) | | | | |
| 4 | Technical check | | | | |
| 5 | Brand and voice | | | | |
| 6 | Counsel, if required | TODO(counsel) | | | |
| 7 | Third-party text (one row per person or company) | | | | |
| 8 | Final approval (Spokesperson; not the author alone) | | | | |
| 9 | Released by / exact time / where | | | | |

Counsel required? (tick any): ☐ regulatory/legal/privacy/security ☐ certification ☐ competitor comparison ☐ named customer, partner or vendor ☐ financing, valuation, revenue or headcount ☐ forward-looking ☐ trademark status ☐ incident

Embargo list (press-process §3): outlet · journalist · date agreed · agreement saved at.

Pre-send checks:

- [ ] Part A matches the approved text byte for byte; nothing added after stage 8
- [ ] Every statement in part B is `ok`, `reworded` or `removed`
- [ ] Boilerplate pasted from the live press page on the send date
- [ ] Persona, if named, is described as AI
- [ ] ™ used, ® absent
- [ ] Links and attachments open; no customer data visible in any image
- [ ] Press-page change (if any) is a reviewed PR, merged at or after the embargo time (press-process §6)
- [ ] Log entry created (press-process §7)
