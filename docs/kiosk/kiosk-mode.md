# Kiosk mode (`/kiosk`)

Shared-tablet check-in for technicians: pick a name, enter a PIN, clock in/out, take a break, start a job, see today's jobs. Owner setup lives at **Dashboard → Team kiosk** (`/dashboard/kiosk`).

## How it works
1. Owner adds a tablet → gets an 8-character pairing code (shown once, single use, 15 min).
2. On the tablet open `/kiosk`, type the code. The tablet stores only a revocable device token (`localStorage`, key `vireek.kiosk.device.v1`). **No user login ever lives on the device.**
3. Owner sets a 4–8 digit PIN per team member (must be linked to an active payroll employee).
4. Technician: name → PIN → actions. The screen auto-locks (device setting, 15–600 s), when the tab is hidden, and 5 s after clock in/out.

## Security properties (enforced in SQL: `20290312000101_kiosk_mode.sql`)
- Tablet can call only `kiosk_*` RPCs; no table access. Tokens/PINs/sessions are stored hashed (SHA-256 / bcrypt).
- Lockout: per person 5 wrong PINs → 5 min (doubling, max 60); per device 15 failures/10 min → 10 min; global pairing throttle.
- Every call re-checks: device not revoked, person still a live team member with active employee row and PIN.
- Server time only; job ids accepted only for jobs assigned to that person (or crew helper/apprentice) in the same account.
- PII-light: short customer names, no addresses or coordinates. No GPS captured (`in_gps_error = 'kiosk_device'` marks provenance).
- Audit events in `audit_log`: `kiosk_device_created|paired|revoked`, `kiosk_pin_set|cleared`, `kiosk_unlock|unlock_failed`, `kiosk_clock_in|clock_out|break_start|break_end|start_job|clear_job`.
- Hours go through the existing `_tc_apply_event`, so payroll timesheets behave exactly like the app's time clock.

## Operating it
- Lost/stolen tablet: **Remove tablet** (all sessions end immediately), then add a new one.
- Forgot PIN / locked out: owner sets a new PIN (clears the lockout and ends sessions).
- Offline: the kiosk needs a connection (no offline queue). It shows a retry screen; clocking never happens silently offline.

## Tests
`npm run test -- src/lib/kiosk.test.ts src/components/kiosk src/pages/KioskPage.test.tsx src/i18n/kioskKeys.test.ts` and `node scripts/db-tests/kiosk.pglite.mjs` (needs `npm i -D @electric-sql/pglite`).

## Open decisions (owner)
- TODO(owner): approve the lockout numbers and 15-min pairing code life.
- TODO(owner): translations for de/es/fr/ar (en + fa shipped; others fall back to English).
- TODO(owner): tighten `Permissions-Policy` for `/kiosk` (`geolocation=()`, camera/mic off) in `vercel.json`: the global header currently allows `geolocation=(self)`, camera and microphone for `self`/daily.co. The page itself never requests them.
- TODO(counsel): are technician PINs employee personal data in your jurisdictions; works-council/labor rules on shared-device time capture.
