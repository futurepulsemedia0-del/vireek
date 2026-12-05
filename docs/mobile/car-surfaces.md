# Car surfaces (CarPlay / Android Auto): feasibility

Status: **research notes + a phone-side feature. No car-screen app exists, and nothing here claims an entitlement or store approval.**
Everything marked [VERIFY] comes from general knowledge and was NOT checked against current Apple or Google documents in this repo's authoring session (no network). Check before deciding.

## 1. What ships now (verified in code, not on a device)
- `HandsFreeBrief` (src/components/technician/HandsFreeBrief.tsx) reads the key points of a job aloud, built from the same facts as the pre-job brief (`buildBriefItems`). Default length 45 s (`HANDS_FREE_SECONDS`, owner decision).
- Starts only after a tap, never by itself. Pause keeps the current part (resume repeats it). Back / Next move one part.
- Audio comes from the phone's normal speech output, so whatever audio route the phone already uses (speaker, Bluetooth, car) is used. [VERIFY on a real phone + car]
- The Media Session hooks (lock-screen / headset buttons) are registered when the browser exposes them. Speech synthesis alone may not create an audio session, so these buttons may do nothing. [VERIFY on device]
- No text input, no typing, and the on-screen text tells the technician not to use the screen while driving.

## 2. CarPlay
| Question | Answer | Owner action |
|---|---|---|
| Can a Capacitor/web app appear on the car screen? | No. A CarPlay UI needs native code using Apple's CarPlay framework templates; the web view cannot be shown. | none |
| Entitlement | A CarPlay entitlement per app category must be requested from Apple and granted; it is added to the provisioning profile. [VERIFY current process] | TODO(owner): decide whether to apply, and from which Apple developer account |
| Categories | Apple lists a fixed set of categories (for example audio, communication, navigation, driving task, EV charging, parking, fueling, quick food ordering). A field-service job summary may not fit any of them. [VERIFY the current list] | TODO(owner): confirm a category fits before spending effort |
| Review | Apple reviews CarPlay use separately. Distraction rules limit what templates may show. | TODO(owner) |

## 3. Android Auto
| Question | Answer | Owner action |
|---|---|---|
| Car screen UI | Built with Google's Car App Library (native, template-based), not a web view. [VERIFY] | none |
| Categories | Google supports a limited set of app categories (for example navigation, points of interest, messaging, media, IoT-style). A job summary may not fit. [VERIFY the current list] | TODO(owner) |
| Play review | Car apps are reviewed against Google's driver-distraction quality rules. [VERIFY] | TODO(owner) |

## 4. Options, cheapest first
1. **Keep the phone-side hands-free summary** (done). Test it with the phone connected to a real car.
2. **Ask the phone's own assistant** (Siri / Google Assistant) to open the job: needs shortcuts/intents work in the native shells. Not started. See docs/SETUP_MOBILE_SURFACES.md for the existing Siri/widget plumbing.
3. **A native CarPlay / Android Auto app**: only if a category fits. Needs native developers, entitlements and separate review. Not started.

## 5. Test on a device (nothing below has been run)
- [ ] Start the summary on an iPhone and an Android phone with the car connected: audio plays through the car.
- [ ] Pause, Back, Next work; a call or navigation prompt does not leave the summary stuck.
- [ ] Persian, Spanish and English voices exist on the test phones (a missing voice falls back to the default voice).
- [ ] Headset / steering-wheel buttons: note whether they control the summary.

## 6. Open decisions
- Spoken length (45 s default). TODO(owner)
- Wording of the "do not use the screen while driving" line. TODO(counsel)
- Whether to pursue a native car app at all. TODO(owner)
