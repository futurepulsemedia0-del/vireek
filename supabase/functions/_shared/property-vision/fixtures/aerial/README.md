# Aerial fixtures (Property Vision)

Synthetic, deterministic, contain no personal data. Not real roofs.

| File | Purpose |
|---|---|
| `roof-clean-64x48.jpg` / `roof-damaged-64x48.jpg` | Tiny real JPEGs: used to check fingerprinting and format detection in `aerial.test.ts`. |
| `roof-clean.model-reply.json` | Hand-written stand-in for a vision-model reply: no findings. |
| `roof-damaged.model-reply.json` | Stand-in reply that is deliberately messy: unknown code, invalid severity, an `emergency`, plus ground-only fields (`area_hazards`, `equipment`) that aerial mode must ignore. |

The model replies are NOT recorded from a live model call. They exercise the sanitising code, not model quality.
