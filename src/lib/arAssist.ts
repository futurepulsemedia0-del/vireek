/**
 * AR assist prototype — pure state logic (no React, no network, no camera).
 *
 * A web camera view (getUserMedia, no native code, no WebXR session) where the technician captures the unit's data plate;
 * the existing `equipment-nameplate-scan` result is then shown as an overlay on the captured photo together with checklist
 * steps. The recognition result has NO bounding boxes, so the overlay is a fixed panel on the photo and is never anchored
 * to the plate's position.
 *
 * Everything here is unit-tested in arAssist.test.ts. The camera/DOM glue lives in components/technician/ArAssistCard.tsx.
 */

export const AR_ASSIST_FLAG_KEY = 'ar_assist_prototype';

// ─── Camera support ───────────────────────────────────────────────────────────────────────────

export type ArErrorCode = 'insecure_context' | 'unsupported' | 'permission_denied' | 'no_camera' | 'camera_error' | 'read_failed';

export const AR_ERROR_MESSAGES: Record<ArErrorCode, string> = {
  insecure_context: 'The camera only works on a secure (https) connection.',
  unsupported: 'This browser cannot open the camera. Use the Scan data plate button instead.',
  permission_denied: 'Camera access was blocked. Allow the camera for this site in your browser settings, then try again.',
  no_camera: 'No usable camera was found on this device.',
  camera_error: 'The camera could not be started. Close other apps that use it and try again.',
  read_failed: 'The data plate could not be read. Retake the photo with less glare and the whole label in frame.',
};

/** Returns why the camera cannot be used, or null when it can be attempted. */
export function cameraSupportProblem(env: { isSecureContext: boolean; hasMediaDevices: boolean }): ArErrorCode | null {
  if (!env.isSecureContext) return 'insecure_context';
  if (!env.hasMediaDevices) return 'unsupported';
  return null;
}

/** Maps a getUserMedia error name (DOMException.name) to a user-facing code. */
export function classifyCameraError(name: unknown): ArErrorCode {
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      return 'permission_denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'no_camera';
    default:
      return 'camera_error';
  }
}

// ─── Scan view (structural subset of NameplateScan, so this module has no app imports) ───────────

export interface ScanLike {
  fields: {
    plate_found: boolean;
    make: string | null;
    model: string | null;
    serial: string | null;
    serial_legibility: 'clear' | 'partial' | 'unreadable' | 'none';
    manufacture: { date: string | null; precision: 'day' | 'month' | 'year' | null; problem: 'future' | 'invalid' | 'ambiguous' | null };
  };
  warranty: { state: 'unknown' | 'active' | 'expiring' | 'expired' };
}

export type StepStatus = 'done' | 'review' | 'todo';

export interface ArStep { id: 'plate' | 'brand_model' | 'serial' | 'manufacture' | 'warranty'; label: string; status: StepStatus; hint: string | null }

/** Checklist steps derived deterministically from what was (or was not) read. No step is ever invented by a model. */
export function deriveSteps(scan: ScanLike): ArStep[] {
  const f = scan.fields;
  const steps: ArStep[] = [];

  steps.push({
    id: 'plate', label: 'Data plate in frame',
    status: f.plate_found ? 'done' : 'todo',
    hint: f.plate_found ? null : 'No plate was found. Get the whole label in the frame and retake.',
  });

  const brandModel: StepStatus = f.make && f.model ? 'done' : f.make || f.model ? 'review' : 'todo';
  steps.push({
    id: 'brand_model', label: 'Brand and model',
    status: f.plate_found ? brandModel : 'todo',
    hint: brandModel === 'done' ? null : 'Check the brand and model against the physical plate.',
  });

  const serial: StepStatus = f.serial && f.serial_legibility === 'clear' ? 'done' : f.serial || f.serial_legibility === 'unreadable' ? 'review' : 'todo';
  steps.push({
    id: 'serial', label: 'Serial number',
    status: f.plate_found ? serial : 'todo',
    hint: serial === 'done' ? null : 'Compare every character of the serial with the plate.',
  });

  const mfg: StepStatus = f.manufacture.date && !f.manufacture.problem ? 'done' : f.manufacture.date || f.manufacture.problem ? 'review' : 'todo';
  steps.push({
    id: 'manufacture', label: 'Manufacture date',
    status: f.plate_found ? mfg : 'todo',
    hint: mfg === 'done' ? null : 'Look for a date labelled MFG, manufactured or date of manufacture.',
  });

  steps.push({
    id: 'warranty', label: 'Warranty status checked',
    status: scan.warranty.state === 'unknown' ? 'todo' : 'done',
    hint: scan.warranty.state === 'unknown' ? 'Warranty cannot be estimated without a manufacture date.' : 'Estimated from the plate, not confirmed by the manufacturer.',
  });

  return steps;
}

export interface ArStepView extends ArStep { confirmed: boolean }

/** A step that needs review counts as done once the technician has confirmed it against the physical plate. */
export function stepViews(steps: ArStep[], confirmed: ReadonlySet<string>): ArStepView[] {
  return steps.map((s) => ({ ...s, confirmed: s.status === 'review' && confirmed.has(s.id) }));
}

export function stepProgress(views: ArStepView[]): { done: number; total: number } {
  return { total: views.length, done: views.filter((v) => v.status === 'done' || v.confirmed).length };
}

/** Only steps that need a human can be toggled. Returns a new set. */
export function toggleConfirmed(steps: ArStep[], confirmed: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(confirmed);
  const step = steps.find((s) => s.id === id);
  if (!step || step.status !== 'review') return next;
  if (next.has(id)) next.delete(id); else next.add(id);
  return next;
}

// ─── Overlay chips ────────────────────────────────────────────────────────────────────────────

export interface ArChip { id: 'make' | 'model' | 'serial' | 'manufactured'; label: string; value: string; uncertain: boolean }

function formatManufacture(date: string | null, precision: 'day' | 'month' | 'year' | null): string | null {
  if (!date) return null;
  const [y, m, d] = date.split('-');
  if (precision === 'year') return y;
  if (precision === 'month') return m ? `${m}/${y}` : y;
  return d && m ? `${d}/${m}/${y}` : date;
}

/** What was recognized, as short label/value pairs. Missing fields are omitted, never shown as guesses. */
export function overlayChips(scan: ScanLike): ArChip[] {
  const f = scan.fields;
  const chips: ArChip[] = [];
  if (f.make) chips.push({ id: 'make', label: 'Brand', value: f.make, uncertain: false });
  if (f.model) chips.push({ id: 'model', label: 'Model', value: f.model, uncertain: false });
  if (f.serial) chips.push({ id: 'serial', label: 'Serial', value: f.serial, uncertain: f.serial_legibility !== 'clear' });
  const mfg = formatManufacture(f.manufacture.date, f.manufacture.precision);
  if (mfg) chips.push({ id: 'manufactured', label: 'Manufactured', value: mfg, uncertain: !!f.manufacture.problem });
  return chips;
}

// ─── Session state machine ────────────────────────────────────────────────────────────────────

export type ArState =
  | { phase: 'idle' }
  | { phase: 'requesting' }
  | { phase: 'live' }
  | { phase: 'reading' }
  | { phase: 'result'; scan: ScanLike; confirmed: ReadonlySet<string> }
  | { phase: 'error'; code: ArErrorCode };

export type ArEvent =
  | { type: 'START' }
  | { type: 'CAMERA_READY' }
  | { type: 'CAMERA_FAILED'; code: ArErrorCode }
  | { type: 'CAPTURE' }
  | { type: 'READ_OK'; scan: ScanLike }
  | { type: 'READ_FAILED' }
  | { type: 'TOGGLE_STEP'; id: string }
  | { type: 'RETAKE' }
  | { type: 'STOP' };

export const AR_INITIAL: ArState = { phase: 'idle' };

/** Pure reducer. Events that make no sense in the current phase are ignored (the same state object is returned). */
export function arReducer(state: ArState, event: ArEvent): ArState {
  if (event.type === 'STOP') return state.phase === 'idle' ? state : AR_INITIAL;
  switch (state.phase) {
    case 'idle':
      return event.type === 'START' ? { phase: 'requesting' } : state;
    case 'requesting':
      if (event.type === 'CAMERA_READY') return { phase: 'live' };
      if (event.type === 'CAMERA_FAILED') return { phase: 'error', code: event.code };
      return state;
    case 'live':
      return event.type === 'CAPTURE' ? { phase: 'reading' } : state;
    case 'reading':
      if (event.type === 'READ_OK') return { phase: 'result', scan: event.scan, confirmed: new Set<string>() };
      if (event.type === 'READ_FAILED') return { phase: 'live' };
      return state;
    case 'result':
      if (event.type === 'RETAKE') return { phase: 'live' };
      if (event.type === 'TOGGLE_STEP') {
        return { ...state, confirmed: toggleConfirmed(deriveSteps(state.scan), state.confirmed, event.id) };
      }
      return state;
    case 'error':
      return event.type === 'START' ? { phase: 'requesting' } : state;
  }
}
