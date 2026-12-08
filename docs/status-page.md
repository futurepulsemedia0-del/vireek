# Public status page: data, honesty rules, post-incident summaries

Page: `src/pages/StatusPage.tsx`. Data: `status-api` (`/v1/summary`, `/v1/incidents`, computed from `status_incidents`, `status_maintenance_windows`,
`synthetic_sli_events`) plus the view `status_postmortems_public` (migration `20290313000100_status_postmortems.sql`).

- Uptime % is shown only when the API computed one (needs at least one full tracked day). It is derived from REPORTED incidents (major = downtime) and the page says so.
  Untracked days are grey, never green. Measured test-call availability is shown separately, with its sample count.
- If the API is unreachable the page falls back to the previous hand-edited blocks; it never invents data.
- Post-incident summaries: written in `/staff/reliability` (PostIncidentEditor). Draft → published. Editing unpublishes. Needs a resolved incident;
  major incidents must be published by someone other than the last editor. Text with emails, ids, long numbers or links cannot be published (table CHECK).
- Public reads of the view go through PostgREST (no custom rate limit); the API part is cached and rate limited by `status-api`.
