# Key management: current hierarchy, KMS/HSM-backed wrapping design, escrow procedure

Status: **design + interface + local test double only. No HSM or production KMS wrapping exists for platform keys. Nothing below is a production claim.**
Tags: `[CODE]` read from this repo's files; `[VERIFY]` not confirmed; `TODO(owner)` a decision or fact only the owner can supply.

## 1. Current key hierarchy

| Layer | What it protects | Key | Where the key lives | Source |
|---|---|---|---|---|
| A. Customer-managed key (BYOK/CMEK) | `calls.transcript` (only entry in `SEALABLE_FIELDS`) and archived objects | Customer's AWS KMS key; one fresh 256-bit DEK per item, wrapped by KMS with context `vireek_tenant` + `vireek_purpose` | Customer's AWS account. Vireek holds only `key_arn` (`tenant_encryption_keys`, one `active` key per tenant) and each item's `wrapped_dek` (`sealed_values`, `sealed_objects`) | `src/lib/trustPack/kms.ts`, `envelope.ts`, migration `20271021000000_enterprise_trust_pack.sql` [CODE] |
| A-access | Vireek's call into the customer's KMS | AWS access key pair (+ optional session token) | Edge-function env `TRUST_AWS_*` | `awsCredentialsFromEnv` [CODE] |
| B. Per-feature platform master keys | Third-party tokens and secrets: bank, data platform, direct mail, punchout, telematics, chat, ads, SIEM, accounting, CRM, Sage Intacct | One flat AES-256 key per feature | Edge-function secrets `BANK_TOKEN_KEY`, `DATA_PLATFORM_ENCRYPTION_KEY`, `DIRECT_MAIL_KEY`, `PUNCHOUT_ENCRYPTION_KEY`, `TELEMATICS_ENCRYPTION_KEY`, `CHAT_TOKEN_ENCRYPTION_KEY`, `ADS_TOKEN_ENCRYPTION_KEY`, `SIEM_ENCRYPTION_KEY`, `ACCT_TOKEN_ENCRYPTION_KEY`, `CRM_TOKEN_ENCRYPTION_KEY`, `INTACCT_ENCRYPTION_KEY` | `supabase/functions/_shared/*`, `ENVIRONMENT.md` [CODE] |
| C. Provider credential vault | Jobber, ServiceTitan, Housecall Pro, HubSpot, Google credentials | AES-256-GCM, AAD = user + provider; `current` + `previous` key list for rotation | Edge-function secret (name: [VERIFY]); service-role-only table | `_shared/secrets/credentialVault.ts`, migration `20280402000000_provider_credentials.sql` [CODE] |
| D. On-device vault | Technician field data | Random key per device | Keychain/Keystore via `KeyStore` | `src/lib/native/vaultCrypto.ts` [CODE] |

Facts that matter:
- Customer revocation (disable the CMK, remove the grant) makes layer-A data unreadable. That is crypto-shredding by design and **Vireek cannot recover it** (escrow does not apply to layer A).
- Layers B and C are not per tenant: one key per feature, held as a plain secret. Tenant isolation there comes from AAD and RLS, not from separate keys (B: AAD use not checked per file, [VERIFY]).
- Only layer C has a documented two-key rotation. Rotation for B: [VERIFY].
- No central inventory of platform keys, owners, creation dates or rotation dates exists in the repo. `docs/security/crypto-inventory.md` inventories algorithms, not keys [CODE].
- Layer A supports AWS KMS only (`provider CHECK IN ('aws_kms')`).

## 2. Target design: KMS/HSM-backed wrapping for platform keys

```
Root KEK   non-exportable, in KMS/HSM          TODO(owner): provider, region, account/project
  └─ Purpose KEK  one per feature (bank, ads, ...), wrapped by / held in the same KMS
       └─ DEK     random 256-bit per secret/row, stored as wrapped_dek + kek_ref + kek_version
```

Rules:
1. Plaintext KEKs never leave the KMS/HSM. Code only calls `wrap` / `unwrap` / `generateDataKey` / `rewrap` (interface `KeyProtectionProvider`, `src/lib/trustPack/keyProtection.ts`).
2. Every wrap binds an encryption context: tenant id (or `platform`), purpose, table/column. Unwrapping with another context must fail.
3. Every stored wrapped DEK records `kek_ref` and `kek_version` so rotation is a re-wrap, not a re-encrypt.
4. Fail closed: if the KMS is unreachable or the key is disabled, the feature returns an error. No fallback to env keys once a feature is migrated.
5. Cache policy for unwrapped DEKs (TTL, size): TODO(owner).
6. Access: one IAM role/service principal per purpose with `Decrypt`/`GenerateDataKey` on that purpose KEK only; administrators of the KMS ≠ operators of the app: TODO(owner).
7. Rotation: new KEK version → `rewrap` in batches (idempotent, resumable) → disable old version after the retention window TODO(owner). Annual minimum and on suspected compromise: TODO(owner).

Migration order per feature (each is its own change, not delivered here): add nullable `kek_ref`/`kek_version`/`wrapped_dek` columns → dual-read (new, else env key) → backfill by re-wrapping → switch writes → remove the env secret. Rollback until the last step: keep the env key.

What is implemented now: `KeyProtectionProvider`, `LocalTestKeyProvider` (in-memory AES-GCM KEKs, context-bound, state: enabled/disabled/pending_deletion, rewrap) and `LocalTestEscrow`. Tests: `src/lib/trustPack/keyProtection.test.ts`. A production provider (AWS KMS, GCP KMS, or HSM) is **not** implemented: TODO(owner) provider decision.

## 3. Key escrow procedure (platform keys only)

Purpose: recover platform KEK material if the primary KMS/HSM account or its administrators are lost. Not for layer A.

Template, fill the TODOs:
- Escrow material: root KEK backup, **sealed under a separate escrow key in a different account/provider**. Never plaintext, never in this repo or env. Storage location: TODO(owner).
- Custodians: N named roles (not shared accounts): TODO(owner). Quorum M-of-N, M ≥ 2: TODO(owner). The requester may not approve (same rule as `docs/security/maker-checker.md`).
- Recovery steps: (1) requester files a request with reason and incident id; (2) M distinct custodians approve within the TTL (TODO(owner), the double uses a short TTL); (3) material is released once, to a controlled workstation; (4) restore into a new KMS/HSM key; (5) **rotate every key the restored KEK protected** and rotate the escrow; (6) post-incident review.
- Audit: every deposit/request/approval/denial/release/expiry is logged with actor and time (the double emits `events`; production sink: TODO(owner), e.g. `audit_log`).
- Drill: restore test at least TODO(owner) per year, with a record of RTO measured.
- Legal/regulatory constraints on holding key material or on custodians in other jurisdictions: TODO(counsel).

## 4. Open decisions
1. KMS/HSM provider and account structure for the Root KEK.
2. Custodian roles, quorum, escrow storage and sealing key.
3. Order of feature migration (suggested: layer C first, it already has rotation and AAD).
4. Replace static `TRUST_AWS_*` keys with a short-lived credential mechanism (provider-dependent).
5. Where the key inventory lives (a table or a generated file) and who owns it.
6. Rotation periods and the drill cadence.
