import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CalendarClock, CheckCircle2, AlertCircle, Tag } from 'lucide-react';
import { Header } from '@/components/Header';
import { validateBookingPromo, promoReasonMessage, type BookingPromoResult } from '@/lib/promoCodes';
import { Footer } from '@/components/Footer';
import { onSitesHost } from '@/lib/sitesHost';
import { SitesFooter } from '@/sites/SitesFooter';
import { recordRescueLinkClick } from '@/lib/rescueLinkTracking';
import { fetchBookingBusiness, fetchBookedWindow, submitPublicBooking, generateAvailableSlots, fetchBookingServiceDurations, BookingBusinessInfo } from '@/lib/onlineBooking';
import { fetchCapacitySlots } from '@/lib/capacityBookingApi';
import { useGoogleStructuredData } from '@/hooks/useGoogleStructuredData';
import { ArrivalWindowPicker } from '@/components/booking/ArrivalWindowPicker';
import { loadArrivalWindowOffers, submitBookingWithArrivalWindow, type ArrivalWindowOffers } from '@/lib/arrivalWindowsApi';
import { formatWindowDay, formatWindowRange, type OfferedWindow } from '@/lib/arrivalWindows';

function formatSlot(date: Date): string {
  return date.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function BookingPage() {
  const { slug } = useParams<{ slug: string }>();
  useGoogleStructuredData(slug);
  const [searchParams] = useSearchParams();
  const embed = searchParams.get('embed') === '1';
  const channel = searchParams.get('src') || 'direct_link';
  const refCode = searchParams.get('ref') || undefined;
  const [business, setBusiness] = useState<BookingBusinessInfo | null | undefined>(undefined);
  const [slots, setSlots] = useState<Date[]>([]);
  const [bookedIso, setBookedIso] = useState<string[]>([]);
  const [learned, setLearned] = useState<Record<string, number> | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<Date | null>(null);
  const [windowOffers, setWindowOffers] = useState<ArrivalWindowOffers | null>(null);
  const [selectedWindow, setSelectedWindow] = useState<OfferedWindow | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [service, setService] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState<BookingPromoResult | null>(null);
  const [promoChecking, setPromoChecking] = useState(false);

  useEffect(() => {
    if (!slug) return;
    (async () => {
      const info = await fetchBookingBusiness(slug);
      setBusiness(info);
      if (info?.booking_enabled) {
        const now = new Date();
        const later = new Date(now.getTime() + info.window_days * 24 * 60 * 60 * 1000);
        const booked = await fetchBookedWindow(slug, now, later);
        setBookedIso(booked);
        setLearned(await fetchBookingServiceDurations(slug));
        loadArrivalWindowOffers(slug, info).then(setWindowOffers).catch(() => setWindowOffers(null));
        setService(info.services_offered?.[0] ?? '');
      }
    })();
  }, [slug]);
  useEffect(() => {
    if (!business?.booking_enabled) return;
    const key = service.toLowerCase().replace(/\s+/g, ' ').trim();
    setSlots(generateAvailableSlots(business, bookedIso, new Date(), learned?.[key]));
    setSelectedSlot(null);
  }, [business, bookedIso, learned, service]);

  const rescueToken = searchParams.get('rl');
  useEffect(() => {
    void recordRescueLinkClick(rescueToken);
  }, [rescueToken]);
  // Smart capacity booking: when the customer changes the service, re-fetch the times a qualified technician can take.
  // Does nothing (keeps the standard times) when smart booking is off.
  useEffect(() => {
    if (!slug || !service) return;
    let cancelled = false;
    void fetchCapacitySlots(slug, service).then((r) => {
      if (cancelled || !r) return;
      setSlots(r.slots);
      setSelectedSlot(null);
    });
    return () => { cancelled = true; };
  }, [slug, service]);
const canSubmit = useMemo(
  () => Boolean((windowOffers ? selectedWindow : selectedSlot) && name.trim().length > 1),
  [windowOffers, selectedWindow, selectedSlot, name]
);
  const checkPromo = async () => {
    if (!slug || !promoInput.trim()) return;
    setPromoChecking(true);
    setPromo(await validateBookingPromo({ slug, code: promoInput, service, phone, email }));
    setPromoChecking(false);
  };

  
   const handleSubmit = async () => {
    if (!slug) return;
    if (windowOffers ? !selectedWindow : !selectedSlot) return;
    setSubmitting(true);
    setError(null);
    const result =
      windowOffers && selectedWindow
        ? await submitBookingWithArrivalWindow({
            slug, customerName: name, customerPhone: phone, customerEmail: email, serviceType: service,
            notes, channel, refCode, intakeAnswers: {},
            window: selectedWindow,
          })
        : await submitPublicBooking({ slug, customerName: name, customerPhone: phone, customerEmail: email, serviceType: service, scheduledDatetime: selectedSlot as Date, notes, channel, refCode });
    if (result.ok) setDone(true);
    else if (result.reason === 'slot_taken') { setError('That time was just taken — please pick another.'); setSelectedSlot(null); }
    else setError('Could not book that appointment. Please call the business directly.');
    setSubmitting(false);
  };

  const content = (
    <div className="w-full max-w-lg rounded-2xl border border-border bg-bg-secondary p-8 shadow-card dark:shadow-card-dark">
      {business === undefined && <p className="text-center text-sm text-text-secondary">Loading…</p>}
      {business === null && (
        <div className="text-center">
          <AlertCircle size={28} className="mx-auto mb-3 text-text-secondary" />
          <h1 className="text-lg font-semibold text-text-primary">Booking link not found</h1>
        </div>
      )}
      {business && !business.booking_enabled && (
        <div className="text-center">
          <AlertCircle size={28} className="mx-auto mb-3 text-text-secondary" />
          <h1 className="text-lg font-semibold text-text-primary">Online booking isn't available</h1>
          <p className="mt-2 text-sm text-text-secondary">Please call {business.business_name ?? 'us'} directly.</p>
        </div>
      )}
      {business && business.booking_enabled && !done && (
        <>
          <div className="mb-6 flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent"><CalendarClock size={20} /></span>
            <div>
              <h1 className="text-lg font-semibold text-text-primary">Book an appointment</h1>
              <p className="text-xs text-text-secondary">with {business.business_name ?? 'us'}</p>
            </div>
          </div>
          {(business.services_offered?.length ?? 0) > 0 && (
            <div className="mb-4">
              <label className="mb-1.5 block text-xs font-medium text-text-secondary">Service</label>
              <select value={service} onChange={(e) => setService(e.target.value)} className="focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary">
                {business.services_offered!.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          )}
          <p className="mb-3 text-sm font-medium text-text-primary">Pick a time</p>
          {slots.length === 0 ? (
            <p className="text-sm text-text-secondary">No open times in the next {business.window_days} days — please call to find a time together.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {slots.map((slot) => (
                <button key={slot.toISOString()} type="button" onClick={() => setSelectedSlot(slot)}
                  className={`focus-ring rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${selectedSlot?.getTime() === slot.getTime() ? 'border-accent bg-accent/10 text-accent' : 'border-border bg-bg-primary text-text-primary hover:border-accent/40 hover:text-accent'}`}>
                  {formatSlot(slot)}
                </button>
              ))}
            </div>
          )}
          {selectedSlot && (
            <div className="mt-5 space-y-3">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className="focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary" />
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" type="tel" className="focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary" />
              <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (optional)" type="email" className="focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary" />
              <div>
  <div className="flex gap-2">
    <input value={promoInput} onChange={(e) => { setPromoInput(e.target.value.toUpperCase()); setPromo(null); }}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void checkPromo(); } }}
      placeholder="Promo code (optional)" aria-label="Promo code" autoCapitalize="characters" autoComplete="off"
      className="focus-ring w-full rounded-xl border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary" />
    <button type="button" disabled={promoChecking || !promoInput.trim()} onClick={checkPromo}
      className="focus-ring shrink-0 rounded-xl border border-border px-4 py-2.5 text-sm font-medium text-text-primary disabled:opacity-50">
      {promoChecking ? 'Checking…' : 'Apply'}
    </button>
  </div>
  <div aria-live="polite" className="mt-1.5 min-h-[1rem] text-xs">
    {promo?.valid && <p className="flex items-center gap-1 text-success"><Tag size={12} aria-hidden /> {promo.code} applied — {promo.label}{promo.estimated_discount_cents ? ` (about $${(promo.estimated_discount_cents / 100).toFixed(2)} off)` : ''}. Final pricing is confirmed on your estimate.</p>}
    {promo && !promo.valid && <p className="text-danger">{promoReasonMessage(promo.reason)}</p>}
  </div>
</div>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything we should know? (optional)" rows={2} className="focus-ring w-full resize-none rounded-xl border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary" />
              <button type="button" disabled={!canSubmit || submitting} onClick={handleSubmit} className="focus-ring w-full rounded-xl bg-cta px-4 py-2.5 text-sm font-medium text-on-cta transition-all hover:brightness-110 disabled:opacity-50">
                {submitting ? 'Booking…' : `Confirm ${formatSlot(selectedSlot)}`}
              </button>
            </div>
          )}
          {error && <p className="mt-3 text-xs text-danger">{error}</p>}
        </>
      )}
      {done && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="text-center">
          <CheckCircle2 size={28} className="mx-auto mb-3 text-success" />
          <h1 className="text-lg font-semibold text-text-primary">You're booked!</h1>
          <p className="mt-2 text-sm text-text-secondary">{business?.business_name ?? 'The business'} will see you {selectedSlot ? formatSlot(selectedSlot) : ''}.</p>
        </motion.div>
      )}
    </div>
  );

  if (embed) return <div className="flex min-h-screen items-center justify-center bg-transparent p-4">{content}</div>;
  // No product header or footer on the customer domain: their links lead to sign-in and marketing pages.
  if (onSitesHost()) {
    return (
      <div className="flex min-h-screen flex-col bg-bg-primary">
        <main className="flex flex-1 items-center justify-center px-4 py-16">{content}</main>
        <SitesFooter />
      </div>
    );
  }
  return (
    <div className="flex min-h-screen flex-col bg-bg-primary">
      <Header />
      <main className="flex flex-1 items-center justify-center px-4 py-16">{content}</main>
      <Footer />
    </div>
  );
}
