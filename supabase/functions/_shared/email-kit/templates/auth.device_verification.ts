import skeleton from "../skeletons/auth.device_verification.ts";
import { defineEmail } from "./define.ts";
import type { SkeletonData } from "../renderSkeleton.ts";

export default defineEmail<SkeletonData>({
  key: "auth.device_verification",
  stream: "notify",
  category: "security",
  skeleton,
  dedupeKey: (d) => {
    const id = d.event_id ?? d.reference_id;
    if (!id) throw new Error("Missing variable: event_id or reference_id");
    return String(id);
  },
  copy: {
    en: () => ({
      "subject": "Confirm a new device",
      "preheader": "Enter this code to trust the device you are using.",
      "status_label": "Verify device",
      "title": "Is this your new device?",
      "intro": "A sign-in came from a device we do not recognize. Confirm it only if it is yours. Check the device and location below.",
      "cta_label": "Review activity",
      "steps": [
        {
          "title": "Not your device? Do not share the code. Change your password now."
        },
        {
          "title": "Location looks wrong? Mobile networks and VPNs can show a different city."
        }
      ]
    }),
  },
  sample: {
    "subject": "Sample subject",
    "asset_url": "https://app.vireek.com/sample",
    "preheader": "Sample preheader",
    "status_label": "Sample status label",
    "event_time": "Sample event time",
    "title": "Sample title",
    "first_name": "Sample first name",
    "intro": "Sample intro",
    "code": "Sample code",
    "expiry_minutes": "Sample expiry minutes",
    "device": "Sample device",
    "location": "Sample location",
    "ip_address": "Sample ip address",
    "reference_id": "Sample reference id",
    "help_url": "https://app.vireek.com/sample",
    "feedback_yes_url": "https://app.vireek.com/sample",
    "feedback_no_url": "https://app.vireek.com/sample",
    "app_store_url": "https://app.vireek.com/sample",
    "play_store_url": "https://app.vireek.com/sample",
    "company_legal_name": "Sample company legal name",
    "company_postal_address": "Sample company postal address",
    "email": "Sample email",
    "preferences_url": "https://app.vireek.com/sample",
    "terms_url": "https://app.vireek.com/sample",
    "privacy_url": "https://app.vireek.com/sample"
  },
});
