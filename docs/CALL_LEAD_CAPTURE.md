# Call lead capture

Inbound call → lead with name, phone, problem and service address.

## Two paths, one writer (`public.capture_call_lead`)
1. Live: the voice tool `capture_lead` (needs the Vapi tool below).
2. Safety net: the end-of-call report. Works without any Vapi change.

## Rules
- One lead per call. A repeat caller (same caller ID, open lead, last 30 days) updates that lead.
- Staff edits are never overwritten. Post-call data only fills blanks.
- Spam, outbound, reschedule, complaint and billing calls create nothing.
- A booked call marks the lead `won` and links the job.
- A lead deleted by a person is not recreated from the same call.

## Turn off
Marketplace → "AI Call Lead Capture" → pause. Per business, immediate, no deploy.

## Vapi tool (add to the receptionist assistant, server URL = the existing vapi-webhook)
```json
{
  "type": "function",
  "function": {
    "name": "capture_lead",
    "description": "Save the caller's details for the office. Call it as soon as you know the name or the problem, and again when you learn more. Send only what the caller actually said.",
    "parameters": {
      "type": "object",
      "properties": {
        "name": { "type": "string", "description": "Caller's name" },
        "phone": { "type": "string", "description": "Callback number, only if the caller gave one" },
        "address": { "type": "string", "description": "Service address including ZIP or postal code" },
        "problem": { "type": "string", "description": "One sentence describing what they need" }
      }
    }
  }
}
```

## Check after release
Edge logs, event `call_lead_capture` (status: created, updated, skipped, error). Errors log no personal data.
