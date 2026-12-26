import { createClient } from '@supabase/supabase-js';
import type { PlanId } from '@/lib/pricing';
import type { WorkflowStatus } from '@/lib/jobWorkflow';
import { isNative } from '@/lib/native/platform';
import { nativeAuthStorage } from '@/lib/native/secureStorage';
import { resilientFetch } from '@/lib/net/resilientFetch';
import { createReauthFetch } from '@/lib/session/reauthFetch';
import { reauthGate } from '@/lib/session/reauthGate';
import { installSignOutIntent } from '@/lib/session/signOutIntent';
import { installFilesLinks } from '@/lib/filesHost';
import { parseEnabledHosts } from '@/lib/hosts';
import { onSitesHost } from '@/lib/sitesHost';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
// Late-bound: the client below needs a token provider that itself uses the client.
let tokenProvider: () => Promise<string | null> = async () => null;

if (!isSupabaseConfigured) {
  // eslint-disable-next-line no-console
  console.error('[Vireek] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are missing — set them in your hosting environment variables and redeploy.');
}

// The customer-page domain never signs anyone in: nothing is stored there and no token is read from the URL.
const publicOnly = onSitesHost();

export const supabase = createClient(
  supabaseUrl || 'https://missing-env.invalid',
  supabaseAnonKey || 'missing-env-key',
  {
    global: {
      fetch: createReauthFetch({
        baseFetch: (input, init) => fetch(input, init),
        requestReauth: () => reauthGate.request('expired'),
        getAccessToken: () => tokenProvider(),
      }),
    },
    auth: {
      ...(isNative() ? { storage: nativeAuthStorage } : {}),
      persistSession: !publicOnly,
      autoRefreshToken: !publicOnly,
      detectSessionInUrl: !publicOnly,
      experimental: { passkey: true },
    },
  },
);

// files.vireek.com: signed links move to the brand domain only when "files" is in VITE_ENABLED_HOSTS.
installFilesLinks(supabase.storage, {
  supabaseUrl,
  enabled: parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined).has('files'),
  hostname: typeof window === 'undefined' ? '' : window.location.hostname,
});
tokenProvider = async () => (await supabase.auth.getSession()).data.session?.access_token ?? null;
installSignOutIntent(supabase.auth);
export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  company_name: string | null;
  phone: string | null;
  avatar_url?: string | null;
  plan: PlanId;
  minutes_used_this_month: number;
  minutes_included: number;
  bonus_minutes?: number;
  /** Optional: extra minutes granted on top of the plan (promos, goodwill). Undefined/null = none. */
  bonus_minutes?: number | null;
  status: 'active' | 'suspended' | 'canceled';
  role: 'owner' | 'admin' | 'member';
  onboarding_completed: boolean;
  forwarding_number: string | null;
  toll_free_verification_status: 'not_applicable' | 'not_started' | 'pending' | 'verified' | 'rejected';
  toll_free_verification_requested_at: string | null;
    escalation_enabled: boolean;
  escalation_phone: string | null;
  escalation_mode: 'warm_transfer' | 'barge_in';
  agent_orchestration_enabled: boolean;
  external_id: string | null;
  inbound_email_token: string | null;
  customer_id: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  subscription_status: 'active' | 'past_due' | 'suspended';
  trial_state?: 'none' | 'trialing' | 'ended' | 'converted';
  trial_ends_at?: string | null;
  dunning_stage: number;
  payment_failed_at: string | null;
  payment_grace_period_ends_at: string | null;
  last_payment_error: string | null;
  business_country: string | null;
  business_vat_number: string | null;
  invoice_currency: string;
  notify_emergency_call?: boolean;
  notify_usage_alert?: boolean;
  notify_ai_insight?: boolean;
  notify_job_update?: boolean;
  notify_new_lead?: boolean;
  notify_comment_mention?: boolean;
  notify_comment_email?: boolean;
  notify_missed_call?: boolean;
  preferred_language?: string | null;
  created_at: string;
}

export interface Call {
  [key: string]: unknown;
  id: string;
  user_id: string;
  external_id: string | null;
  caller_phone: string | null;
  caller_name: string | null;
  call_datetime: string;
  duration_seconds: number | null;
  summary: string | null;
  transcript: string | null;
  interpreter_language?: string | null;
  interpretation_mode?: string | null;
  transcript_en?: string | null;
  recording_url: string | null;
  is_emergency: boolean;
  sentiment: 'positive' | 'neutral' | 'negative' | null;
  status: 'new_lead' | 'booked' | 'missed' | 'callback_requested' | 'spam';
    tags: string[];
  lead_source: string | null;
  is_voicemail: boolean;
  voicemail_listened_at: string | null;
  escalated_to: string | null;
  escalated_at: string | null;
  source_label: string | null;
  call_score: number | null;
  lead_score: number | null;
  intent: string | null;
  booking_outcome: 'booked' | 'not_booked' | 'already_scheduled' | 'not_applicable' | null;
  missed_opportunity_reason: string | null;
  recommended_follow_up: string | null;
  objections_raised: string[];
  objections_resolved: boolean | null;
  upsell_opportunities: string[];
  coaching_tip: string | null;
  score_status?: 'scoring' | 'pending_retry' | 'scored' | 'failed' | 'skipped' | null;
  scored_at?: string | null;
  score_rubric_version?: number | null;
  price_accuracy_status: 'verified' | 'mismatch' | 'unverified' | 'not_applicable' | null;
  price_accuracy_details: unknown[];
  price_lookups_performed: number;
  created_at: string;
}

export interface Customer {
  id: string;
  user_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  customer_type: 'residential' | 'commercial';
  lifecycle_stage: 'lead' | 'active' | 'vip' | 'inactive';
  tags: string[];
  notes: string | null;
  source: 'manual' | 'call' | 'lead' | 'job' | 'import';
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
  custom_data?: Record<string, unknown> | null;
  preferred_language?: string | null;
  preferred_language_source?: 'auto_detected' | 'staff' | 'customer' | null;
  preferred_language_updated_at?: string | null;
}

export interface CommercialContract {
  id: string;
  user_id: string;
  customer_id: string | null;
  job_id: string | null;
  contract_number: string | null;
  contract_name: string;
  contract_type: 'service_agreement' | 'maintenance_contract' | 'msa' | 'sla_only' | 'other';
  status: 'draft' | 'active' | 'expiring_soon' | 'expired' | 'terminated' | 'renewed';
  start_date: string | null;
  end_date: string | null;
  auto_renew: boolean;
  renewal_notice_days: number;
  billing_frequency: 'monthly' | 'quarterly' | 'annual' | 'one_time';
  contract_value_cents: number | null;
  sla_response_minutes_standard: number | null;
  sla_response_minutes_critical: number | null;
  sla_resolution_hours: number | null;
  penalty_percentage: number | null;
  penalty_cap_percentage: number | null;
  signed_by: string | null;
  signed_at: string | null;
  document_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContractSlaBreach {
  id: string;
  user_id: string;
  contract_id: string;
  job_id: string | null;
  breach_type: 'response_time' | 'resolution_time' | 'other';
  severity: 'minor' | 'major' | 'critical';
  expected_at: string | null;
  actual_at: string | null;
  minutes_over: number | null;
  penalty_amount_cents: number | null;
  resolved: boolean;
  notes: string | null;
  created_at: string;
}

export interface LaborMarketplaceListing {
  id: string;
  user_id: string;
  listing_type: 'offering' | 'requesting';
  trade_category: 'hvac' | 'plumbing' | 'electrical' | 'roofing' | 'restoration' | 'locksmith' | 'general';
  title: string;
  description: string | null;
  technicians_count: number;
  start_date: string | null;
  end_date: string | null;
  hourly_rate_cents: number | null;
  location_city: string | null;
  location_region: string | null;
  business_name: string;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  status: 'open' | 'matched' | 'closed' | 'expired';
  created_at: string;
  updated_at: string;
}

export interface LaborMarketplaceMatch {
  id: string;
  listing_id: string;
  user_id: string;
  business_name: string;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  agreed_technicians_count: number | null;
  agreed_rate_cents: number | null;
  message: string | null;
  status: 'proposed' | 'accepted' | 'declined' | 'completed' | 'cancelled';
  created_at: string;
  updated_at: string;
}

export interface Equipment {
  room_id: string | null;
  id: string;
  user_id: string;
  customer_id: string;
  equipment_type: string;
  make: string | null;
  model: string | null;
  serial_number: string | null;
  install_date: string | null;
  install_job_id: string | null;
  warranty_expires_at: string | null;
  warranty_notes: string | null;
  expected_lifespan_years: number;
  service_interval_months: number;
  last_service_date: string | null;
  notes: string | null;
  status: 'active' | 'replaced' | 'removed';
  created_at: string;
  updated_at: string;
}

export interface EquipmentMaintenanceAlert {
  id: string;
  user_id: string;
  equipment_id: string;
  risk_level: 'low' | 'medium' | 'high';
  predicted_issue: string;
  recommended_action: string | null;
  predicted_service_due: string | null;
  is_dismissed: boolean;
  metric_snapshot: Record<string, unknown> | null;
  created_at: string;
}
export interface Lead {
  id: string;
  user_id: string;
  call_id: string | null;
  customer_id: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  service_interested: string | null;
  notes: string | null;
   address?: string | null;
  stage: 'new' | 'contacted' | 'quoted' | 'won' | 'lost';
    tags: string[];
  quote_amount: number | null;
  quote_sent_at: string | null;
  follow_up_count: number;
  last_follow_up_at: string | null;
  created_at: string;
}

export interface Job {
  site_id: string | null;
  [key: string]: unknown;
  id: string;
  user_id: string;
  lead_id: string | null;
  call_id: string | null;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  service_type: string | null;
  address: string | null;
  scheduled_datetime: string | null;
  duration_minutes: number | null;
  assigned_technician_id: string | null;
  job_status: 'scheduled' | 'en_route' | 'in_progress' | 'completed' | 'cancelled' | 'no_show' | WorkflowStatus;
    tags: string[];
  invoice_amount: number | null;
  invoice_status: 'not_sent' | 'sent' | 'paid';
  customer_country: string | null;
  customer_vat_number: string | null;
  invoice_currency: string | null;
  invoice_vat_rate: number | null;
  invoice_vat_amount: number | null;
  invoice_reverse_charge: boolean;
  dispatch_note: string | null;
  reschedule_token: string;
  diagnosis_notes: string | null;
  work_performed_notes: string | null;
  before_photos: string[];
  after_photos: string[];
  quality_check_passed: boolean | null;
  next_maintenance_date: string | null;
  documents: { name: string; url: string }[];
  quote_id: string | null;
  rescheduled_by_customer_at: string | null;
  eta_minutes: number | null;
  eta_set_at: string | null;
  arrival_window_start: string | null;
  arrival_window_end: string | null;
  arrival_window_original_start: string | null;
  arrival_window_original_end: string | null;
  arrival_window_narrowed_at: string | null;
  arrival_confirmed_at: string | null;
  technician_lat: number | null;
  technician_lng: number | null;
  location_updated_at: string | null;
  customer_type: 'residential' | 'commercial';
  sla_response_hours: number | null;
  contract_reference: string | null;
  is_rework: boolean;
  rework_of_job_id: string | null;
  technician_diagnosis: string | null;
  completed_at: string | null;
  completion_notes: string | null;
  customer_signature_data_url: string | null;
  customer_signature_name: string | null;
  customer_signature_at: string | null;
  latitude: number | null;
  longitude: number | null;
  geocoded_at: string | null;
  created_at: string;
}
export interface OutboundCampaign {
  id: string;
  user_id: string;
  campaign_type: 'quote_followup' | 'appointment_reminder' | 'review_request_call';
  enabled: boolean;
  trigger_after_hours: number;
  created_at: string;
  updated_at: string;
}

export interface OutboundCall {
  id: string;
  user_id: string;
  campaign_type: 'quote_followup' | 'appointment_reminder' | 'review_request_call';
  lead_id: string | null;
  job_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  status: 'queued' | 'calling' | 'connected' | 'no_answer' | 'voicemail_left' | 'converted' | 'opted_out' | 'failed';
  scheduled_for: string;
  called_at: string | null;
  outcome_notes: string | null;
  created_at: string;
  enrollment_id: string | null;
  step_number: number | null;
}
export type FollowupAgentStepChannel = 'call' | 'sms';

export interface FollowupAgentStep {
  id: string;
  user_id: string;
  campaign_type: 'quote_followup' | 'appointment_reminder' | 'review_request_call';
  step_number: number;
  channel: FollowupAgentStepChannel;
  delay_hours: number;
  sms_body: string | null;
  call_context: string | null;
  created_at: string;
  updated_at: string;
}

export interface FollowupAgentEnrollment {
  id: string;
  user_id: string;
  campaign_type: 'quote_followup' | 'appointment_reminder' | 'review_request_call';
  lead_id: string | null;
  job_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  current_step: number;
  status: 'active' | 'completed' | 'stopped' | 'opted_out';
  stop_reason: string | null;
  attempt_count: number;
  next_action_at: string;
  created_at: string;
  updated_at: string;
}

export interface OutboundSms {
  id: string;
  user_id: string;
  campaign_type: 'quote_followup' | 'appointment_reminder' | 'review_request_call';
  enrollment_id: string | null;
  lead_id: string | null;
  job_id: string | null;
  step_number: number | null;
  customer_name: string;
  customer_phone: string | null;
  body: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'opted_out';
  twilio_sid: string | null;
  outcome_notes: string | null;
  sent_at: string | null;
  created_at: string;
}

export interface MutualAidRequest {
  id: string;
  user_id: string;
  industry: string | null;
  region_key: string;
  trade_note: string;
  need_type: 'overflow_calls' | 'technician_labor' | 'both';
  related_weather_event_id: string | null;
  status: 'open' | 'fulfilled' | 'cancelled' | 'expired';
  expires_at: string;
  created_at: string;
}

export interface MutualAidOffer {
  id: string;
  request_id: string;
  offering_user_id: string;
  offer_type: 'overflow_calls' | 'technician_labor' | 'both';
  note: string | null;
  status: 'offered' | 'accepted' | 'declined' | 'withdrawn';
  created_at: string;
  responded_at: string | null;
}

export interface OnCallSchedule {
  id: string;
  user_id: string;
  name: string;
  rotation_type: 'daily' | 'weekly';
  timezone: string;
  rotation_start_date: string;
  handoff_hour: number;
  is_active: boolean;
  created_at: string;
}

export interface OnCallScheduleMember {
  id: string;
  schedule_id: string;
  team_member_id: string;
  position: number;
  created_at: string;
}

export interface EscalationTier {
  id: string;
  schedule_id: string;
  tier_order: number;
  team_member_id: string | null;
  delay_minutes: number;
  notify_via: 'sms' | 'call' | 'both';
  created_at: string;
}

export interface EscalationEvent {
  id: string;
  user_id: string;
  call_id: string | null;
  schedule_id: string;
  current_tier: number;
  status: 'active' | 'acknowledged' | 'exhausted' | 'cancelled';
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  last_notified_at: string | null;
  ack_token: string;
  reason: string | null;
  created_at: string;
}

export interface MembershipPlan {
  id: string;
  user_id: string;
  name: string;
  price_cents: number;
  billing_interval: 'monthly' | 'yearly';
  benefits: string[];
  active: boolean;
  visits_included_per_period: number;
  service_type: string | null;
  created_at: string;
}

export interface Membership {
  id: string;
  user_id: string;
  plan_id: string | null;
  lead_id: string | null;
  job_id: string | null;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  status: 'offered' | 'active' | 'past_due' | 'cancelled' | 'churned';
  offered_at: string;
  started_at: string | null;
  cancelled_at: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  auto_renew: boolean;
  visits_included_current_period: number;
  visits_used_current_period: number;
  last_payment_request_id: string | null;
  dunning_stage: number;
  payment_failed_at: string | null;
  payment_grace_period_ends_at: string | null;
  churn_risk_score: number;
  churned_at: string | null;
  created_at: string;
}

export interface MembershipVisit {
  id: string;
  user_id: string;
  membership_id: string;
  job_id: string | null;
  period_start: string;
  period_end: string;
  status: 'scheduled' | 'completed' | 'missed';
  scheduled_at: string | null;
  completed_at: string | null;
  created_at: string;
}
export interface Quote {
  id: string;
  user_id: string;
  lead_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  ai_generated: boolean;
  ai_detected_issue: string | null;
  ai_confidence: number | null;
  ai_report: unknown | null;
  source_photo_paths: string[];
  line_items: { description: string; quantity: number; unit_price_cents: number }[];
    options: unknown[];
  photos: unknown[];
  recommended_option_id: string | null;
  selected_option_id: string | null;
  accepted_total_cents: number | null;
  optional_items: unknown[];
  presentation_note: string | null;
  deposit_percent: number;
  first_viewed_at: string | null;
  last_viewed_at: string | null;
  view_count: number;
  tax_percent: number;
  customer_id: string | null;
  service_address: import('@/lib/salesTax').ServiceAddress | null;
  tax_breakdown: import('@/lib/salesTax').TaxBreakdownLine[];
  tax_cents: number | null;
  tax_exempt: boolean;
  tax_calculated_at: string | null;
  status: 'draft' | 'sent' | 'accepted' | 'declined' | 'expired';
  quote_token: string;
  valid_until: string | null;
  sent_at: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}
export interface InsuranceClaim {
  id: string;
  user_id: string;
  lead_id: string | null;
  job_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  property_address: string | null;
  loss_type: 'water_damage' | 'fire_damage' | 'smoke_damage' | 'mold' | 'storm_wind' | 'other';
  date_of_loss: string | null;
  insurance_carrier: string | null;
  policy_number: string | null;
  claim_number: string | null;
  adjuster_name: string | null;
  adjuster_phone: string | null;
  adjuster_email: string | null;
  deductible_cents: number | null;
  estimated_damage_cents: number | null;
  status:
    | 'intake'
    | 'documentation'
    | 'submitted_to_carrier'
    | 'adjuster_scheduled'
    | 'approved'
    | 'denied'
    | 'in_repair'
    | 'closed';
  notes: string | null;
  created_at: string;
  updated_at: string;
}
export interface WarrantyClaim {
  id: string;
  user_id: string;
  job_id: string | null;
  equipment_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  property_address: string | null;
  manufacturer: string | null;
  distributor: string | null;
  model_number: string | null;
  serial_number: string | null;
  part_description: string | null;
  failure_description: string | null;
  install_date: string | null;
  ar_invoice_id?: string | null;
  ar_payment_id?: string | null;
  estimated_recovery_cents?: number | null;
  failure_date: string | null;
  warranty_expires_at: string | null;
  claim_deadline: string | null;
  status: 'eligible' | 'packet_pending' | 'submitted' | 'approved' | 'denied' | 'credit_received' | 'closed';
  part_cost_cents: number | null;
  labor_cost_cents: number | null;
  claimed_amount_cents: number | null;
  approved_amount_cents: number | null;
  credit_received_cents: number | null;
  credit_received_at: string | null;
  credit_method: 'account_credit' | 'check' | 'ach' | 'other' | null;
  rma_number: string | null;
  claim_number: string | null;
  submitted_at: string | null;
  denial_reason: string | null;
  packet_checklist: Record<string, boolean>;
  notes: string | null;
  created_at: string;
  updated_at: string;
}
export interface BusinessProfileHoliday {
  id: string;
  date: string;
  label: string;
  message?: string;
}

export interface ServiceRecoverySignal {
  id: string; user_id: string;
  job_id: string | null; call_id: string | null; lead_id: string | null;
  promise_id: string | null; review_request_id: string | null; customer_id: string | null;
  customer_name: string; customer_phone: string | null; customer_email: string | null;
  signal_type: 'eta_missed' | 'technician_delayed' | 'technician_delay' | 'negative_sentiment' | 'customer_dispute' | 'broken_promise' | 'negative_review' | 'payment_dispute' | 'other';
  source_table: 'jobs' | 'calls' | 'promises' | 'review_requests' | 'manual';
  source_id: string | null;
  severity: 'low' | 'medium' | 'high' | 'critical';
  severity_score: number;
  signal_excerpt: string | null; detail: string | null;
  recommended_channel: 'sms' | 'email' | 'call'; recommended_message: string | null;
  status: 'open' | 'playbook_enrolled' | 'escalated' | 'action_queued' | 'action_sent' | 'resolved' | 'ignored';
  outcome: 'recovered' | 'lost' | 'pending';
  executed_at: string | null; executed_channel: 'sms' | 'email' | 'call' | null;
  resolved_at: string | null; resolution_note: string | null; notes: string | null;
  detected_at: string; created_at: string; updated_at: string;
}
export interface BusinessImmuneSignal {
  id: string;
  user_id: string;
  category: 'revenue_shock' | 'reputation_threat' | 'operational_overload' | 'financial_irregularity' | 'integration_failure';
  detector: string;
  severity_score: number;
  title: string;
  detail: string | null;
  metric_snapshot: Record<string, unknown>;
  recommended_actions: string[];
  status: 'active' | 'acknowledged' | 'contained' | 'resolved' | 'dismissed';
  resolved_outcome: 'true_positive' | 'false_positive' | null;
  detected_at: string;
  acknowledged_at: string | null;
  contained_at: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface BusinessImmuneAction {
  id: string;
  user_id: string;
  signal_id: string;
  action_type: 'notified_owner' | 'paged_owner_sms' | 'automation_paused' | 'acknowledged' | 'contained' | 'resolved' | 'dismissed' | 'note_added';
  actor: 'system' | 'user';
  detail: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface BusinessImmuneSettings {
  user_id: string;
  enabled: boolean;
  sensitivity: 'low' | 'standard' | 'high';
  notify_critical_via_sms: boolean;
  muted_categories: string[];
  updated_at: string;
}
export interface FlywheelPromotion {
  id: string;
  user_id: string;
  source_type: 'org_memory_entry' | 'business_immune_detector';
  source_id: string | null;
  source_key: string | null;
  promoted_action: string;
  next_best_action_id: string | null;
  detail: string | null;
  created_at: string;
}

export interface FlywheelSnapshot {
  id: string;
  user_id: string;
  snapshot_date: string;
  total_actions_logged: number;
  total_active_lessons: number;
  avg_lesson_confidence: number;
  promotions_created: number;
  promotions_acted_on: number;
  compounding_score: number;
  created_at: string;
}
export interface BusinessProfileEscalationRule {
  id: string;
  trigger: 'emergency' | 'after_hours' | 'no_answer' | 'human_request';
  action: 'transfer' | 'sms' | 'email';
  target: string;
  note?: string;
}

export interface BusinessProfile {
  id: string;
  user_id: string;
  business_hours: Record<string, { open: string; close: string }> | null;
  holidays: BusinessProfileHoliday[] | null;
  escalation_rules: BusinessProfileEscalationRule[] | null;
  surge_mode_active: boolean;
  surge_mode_note: string | null;
  surge_mode_activated_at: string | null;
  financing_partner_name: string | null;
  financing_note: string | null;
  services_offered: string[] | null;
  greeting_script: string | null;
  faqs: { question: string; answer: string }[] | null;
  service_area: string | null;
  google_review_url: string | null;
  primary_industry: string | null;
  vertical_id?: string | null;
  team_size: string | null;
  current_call_handling: string | null;
  scheduling_tool: string | null;
  avg_job_value: number | null;
  handles_emergency_calls: string | null;
  assistant_name?: string | null;
  assistant_voice?: string | null;
  assistant_tone?: string | null;
  custom_voice_id?: string | null;
  booking_slug?: string | null;
  booking_enabled?: boolean;
  booking_default_duration_minutes?: number;
  booking_lead_time_hours?: number;
  booking_window_days?: number;
  custom_voice_status?: 'none' | 'processing' | 'ready' | 'failed';
  custom_voice_error?: string | null;
  use_custom_voice?: boolean;
  custom_voice_consent_at?: string | null;
  custom_voice_consent_by?: string | null;
  allow_customer_self_reschedule: boolean;
  commercial_sla_policy: string | null;
  onboarding_wizard_state?: {
  current_step: string;
  completed_steps: string[];
  calendar_provider: 'google' | 'outlook' | 'other' | 'none';
  test_call_completed: boolean;
  updated_at: string;
  } | null;
  created_at: string;
  updated_at: string;
}

export interface TeamMember {
  id: string;
  account_owner_id: string;
  member_email: string;
  member_name: string | null;
  role: 'owner' | 'admin' | 'technician' | 'member';
  permissions: {
    can_view_billing: boolean;
    can_manage_team: boolean;
    can_edit_business_profile: boolean;
    can_view_all_jobs: boolean;
  };
  invite_status: 'pending' | 'active';
  last_invited_at: string | null;
  skills: string[];
  languages: string[];
  service_area: string | null;
  max_jobs_per_day: number;
  dispatch_enabled: boolean;
  member_phone: string | null;
  photo_url?: string | null;
  /** What this technician costs the business per hour, in cents — internal only, never shown to customers. */
  hourly_cost_rate_cents: number | null;
  home_address: string | null;
  home_latitude: number | null;
  home_longitude: number | null;
  home_geocoded_at: string | null;
  current_latitude: number | null;
  current_longitude: number | null;
  location_updated_at: string | null;
  territory_id: string | null;
  created_at: string;
}
export interface TechnicianCredential {
  id: string;
  user_id: string;
  technician_id: string;
  credential_type: string;
  credential_name: string | null;
  issuing_authority: string | null;
  credential_number: string | null;
  issued_at: string | null;
  expires_at: string | null;
  status: 'active' | 'revoked' | 'pending_renewal';
  created_at: string;
  updated_at: string;
}

export interface ComplianceRequirement {
  id: string;
  user_id: string;
  service_type: string;
  credential_type: string;
  credential_label: string | null;
  is_blocking: boolean;
  notes: string | null;
  created_at: string;
}

export interface Territory {
  id: string;
  user_id: string;
  name: string;
  color: string;
  center_latitude: number;
  center_longitude: number;
  radius_miles: number;
  created_at: string;
}

export interface Integration {
  id: string;
  user_id: string;
  integration_type: string;
  status: 'connected' | 'disconnected' | 'error';
  config: Record<string, unknown> | null;
  created_at: string;
}

export interface CashFlowSettings {
  user_id: string;
  starting_cash_balance: number;
  default_cost_ratio: number;
  quote_win_rate: number;
  updated_at: string;
}

export interface CashFlowFixedExpense {
  id: string;
  user_id: string;
  name: string;
  amount: number;
  frequency: 'one_time' | 'weekly' | 'biweekly' | 'monthly';
  next_due_date: string;
  active: boolean;
  created_at: string;
}

export interface CashFlowWeekBucket {
  week_index: number;
  week_start: string;
  week_end: string;
  committed_inflow: number;
  pipeline_inflow: number;
  fixed_outflow: number;
  variable_outflow: number;
  net_committed: number;
  projected_balance_committed: number;
  projected_balance_optimistic: number;
}

export interface CashFlowSnapshot {
  id: string;
  user_id: string;
  starting_balance: number;
  weeks: CashFlowWeekBucket[];
  narrative: { severity: 'info' | 'warning' | 'critical'; week_index: number; message: string }[];
  cost_ratio_used: number | null;
  cost_ratio_source: 'actual' | 'default';
  created_at: string;
}

export interface CashFlowWarRoomAction {
  action_type: 'chase_invoice' | 'push_quote' | 'delay_expense';
  title: string;
  detail: string;
  ref_table: 'payment_requests' | 'quotes' | 'cash_flow_fixed_expenses';
  ref_id: string;
  impact_amount: number;
  priority: number;
}

export interface CashFlowWarRoomPlan {
  id: string;
  user_id: string;
  snapshot_id: string | null;
  severity: 'safe' | 'watch' | 'critical';
  runway_weeks: number | null;
  shortfall_amount: number;
  ai_summary: string;
  actions: CashFlowWarRoomAction[];
  created_at: string;
}

export interface CashFlowWarRoomActionLog {
  id: string;
  user_id: string;
  plan_id: string;
  action_index: number;
  status: 'pending' | 'done' | 'dismissed';
  updated_at: string;
}
export interface WorkforceAction {
action_type: 'cross_train' | 'hire' | 'reallocate_marketing' | 'rebalance_territory';
  title: string;
  detail: string;
  ref_table: 'team_members' | null;
  ref_id: string | null;
  impact_jobs_per_week: number;
  priority: number;
}

export interface SkillGap {
  skill: string;
  weekly_demand: number;
  weekly_supply: number;
  gap: number;
  status: 'shortage' | 'balanced' | 'surplus';
}

export interface WorkforceEquilibriumRun {
  id: string;
  user_id: string;
  horizon_weeks: number;
  skill_gaps: SkillGap[];
  actions: WorkforceAction[];
  ai_summary: string;
  created_at: string;
}

export interface WorkforceEquilibriumActionLog {
  id: string;
  user_id: string;
  run_id: string;
  action_index: number;
  status: 'pending' | 'done' | 'dismissed';
  updated_at: string;
}
export interface BusinessDecisionSettings {
  user_id: string;
  autonomy_enabled: boolean;
  surge_mode_auto_control: boolean;
  min_confidence_threshold: number;
  updated_at: string;
}

export interface BusinessDecision {
  id: string;
  user_id: string;
  category: 'pricing' | 'dispatch' | 'staffing' | 'marketing' | 'collections' | 'retention' | 'operations';
  title: string;
  reasoning: string;
  recommended_action: string;
  confidence_score: number;
  estimated_impact: number | null;
  status: 'pending' | 'approved' | 'rejected' | 'auto_executed' | 'expired';
  is_auto_executable: boolean;
  executed_at: string | null;
  metric_snapshot: Record<string, unknown>;
  created_at: string;
}

export interface IdentityDriftAlert {
  id: string;
  user_id: string;
  dimension: 'growth_vs_stability' | 'risk_tolerance' | 'price_position' | 'automation_trust' | 'speed_vs_quality';
  baseline_value: number;
  recent_value: number;
  shift_magnitude: number;
  title: string;
  summary: string;
  status: 'open' | 'acknowledged' | 'dismissed';
  created_at: string;
}
export interface CausalScenario {
  id: string;
  user_id: string;
  title: string;
  decision_category: 'pricing' | 'dispatch' | 'staffing' | 'marketing' | 'collections' | 'retention' | 'operations' | 'other';
  decision_description: string;
  status: 'simulating' | 'completed' | 'failed';
  created_at: string;
}

export interface CausalSimulation {
  id: string;
  scenario_id: string;
  user_id: string;
  baseline_metrics: Record<string, unknown>;
  cohort_available: boolean;
  cohort_sample_size: number;
  cohort_success_rate: number | null;
  cohort_avg_impact_pct: number | null;
  cohort_median_impact_pct: number | null;
  cohort_p25_impact_pct: number | null;
  cohort_p75_impact_pct: number | null;
  predicted_impact_pct: number;
  predicted_confidence: number;
  timeframe_days: number;
  causal_factors: { factor: string; direction: 'positive' | 'negative' | 'uncertain'; explanation: string }[];
  risk_factors: string[];
  counterfactual_narrative: string;
  created_at: string;
}

export interface CausalOutcomeTracking {
  id: string;
  scenario_id: string;
  simulation_id: string;
  user_id: string;
  decision_made: boolean;
  decision_made_at: string | null;
  baseline_revenue_30d: number | null;
  timeframe_days: number;
  outcome_recorded_at: string | null;
  actual_revenue_30d: number | null;
  actual_impact_pct: number | null;
  created_at: string;
}

export interface AiInsight {
  id: string;
  user_id: string;
  insight_type: 'pattern' | 'suggestion' | 'alert';
  title: string;
  description: string;
  is_dismissed: boolean;
  priority: number;
  recommended_action: string | null;
  metric_snapshot: Record<string, unknown> | null;
  created_at: string;
}

export interface ReviewRequest {
  technician_id?: string | null;
  technician_rating?: number | null;
  technician_tags?: string[] | null;
  technician_comment?: string | null;
  technician_rated_at?: string | null;
  id: string;
  user_id: string;
  job_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  status: 'sent' | 'completed' | 'declined';
  rating: number | null;
  sent_at: string;
  completed_at: string | null;
  created_at: string;
}
export interface WebhookLog {
  id: string;
  user_id: string | null;
  direction: 'incoming' | 'outgoing';
  event_type: string;
  status: 'success' | 'error';
  status_code: number | null;
  target_url: string | null;
  error_message: string | null;
  request_id: string | null;
  created_at: string;
  endpoint_id: string | null;
  attempt: number;
}
export interface Partner {
  id: string;
  user_id: string;
  company_name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string | null;
  channel: string | null;
  tier: 'affiliate' | 'agency';
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  referral_code: string;
  commission_rate: number;
  payout_method: string | null;
  payout_details: string | null;
  applied_at: string;
  approved_at: string | null;
  created_at: string;
}

export interface PartnerReferral {
  id: string;
  partner_id: string;
  referred_user_id: string | null;
  referred_email: string | null;
  status: 'signed_up' | 'converted' | 'churned' | 'rejected';
  mrr_cents: number;
  commission_cents: number;
  commission_status: 'pending' | 'approved' | 'paid' | 'void';
  created_at: string;
  converted_at: string | null;
}
