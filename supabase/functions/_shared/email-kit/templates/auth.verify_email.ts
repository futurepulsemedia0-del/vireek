import skeleton from "../skeletons/auth.verify_email.ts";
import { defineEmail } from "./define.ts";

type Data = {
  first_name: string;
  email: string;
  action_url: string;
  expires_at: string;
  event_time: string;
  reference_id: string;
};

export default defineEmail<Data>({
  key: "auth.verify_email",
  stream: "notify",
  category: "security",
  skeleton,
  // reference_id identifies the issued link, so a resend with a new link is a new email.
  dedupeKey: (d) => d.reference_id,
  copy: {
    en: () => ({
      subject: "Confirm your email for Vireek",
      preheader: "One click finishes setting up your sign-in.",
      status_label: "Action needed",
      title: "Confirm your email address",
      intro: "Select the button below to confirm this address. Until you do, your Vireek account stays unverified.",
      cta_label: "Confirm email",
      steps: [
        { title: "Link expired? Return to the sign-in page and request a new confirmation email." },
        { title: "Button not working? Copy the full link above into your browser." },
        { title: "Did not sign up? Ignore this email. The address will not be confirmed." },
      ],
    }),
  },
  sample: {
    first_name: "Alex",
    email: "alex@example.com",
    action_url: "https://app.vireek.com/verify?sample=1",
    expires_at: "Jan 5, 2027, 14:00 UTC",
    event_time: "Jan 4, 2027, 14:00 UTC",
    reference_id: "VR-SAMPLE-1",
  },
});
