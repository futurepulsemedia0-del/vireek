import { useEffect, useState } from 'react';
import { motion, useReducedMotion, useScroll } from 'framer-motion';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { DrawIcon } from '@/components/download/DrawIcon';
import { InstallPicker } from '@/components/download/InstallPicker';
import { useSEO } from '@/lib/seo';
import { COMPARE, DAY, DOWNLOAD_URL, FAQ, FEATURES, SECTIONS, TRADES } from '@/lib/downloadPageContent';

const WRAP = 'mx-auto w-full max-w-6xl px-6';
const SECTION = `${WRAP} scroll-mt-40 py-16 md:py-28`;
const H2 = 'font-display text-3xl text-text-primary md:text-5xl';
const LEAD = 'mt-4 max-w-2xl text-lg text-text-secondary';

const CALL = [
  ['caller', 'There’s water all over my garage floor.'],
  ['sarah', 'I’m sorry. Is it coming from the water heater?'],
  ['caller', 'Yes. 48 Maple Street.'],
  ['sarah', 'I can book 9:30 this morning. Does that work?'],
] as const;

/** Id of the last section whose top has passed the upper part of the screen. */
function useActiveSection() {
  const [active, setActive] = useState('');
  useEffect(() => {
    const update = () => {
      const passed = SECTIONS.filter((s) => (document.getElementById(s.id)?.getBoundingClientRect().top ?? Infinity) < window.innerHeight * 0.4);
      setActive(passed.length ? passed[passed.length - 1].id : '');
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  return active;
}

export function DownloadPage() {
  const reduce = useReducedMotion();
  const active = useActiveSection();
  const { scrollYProgress } = useScroll();
  const [trade, setTrade] = useState(0);

  useSEO({
    title: 'Download Vireek for phone and computer',
    description: 'Install Vireek on iPhone, Android, Mac, Windows or Linux straight from your browser.',
    canonical: DOWNLOAD_URL,
  });

  const rise = (delay: number) => ({
    initial: reduce ? false : { opacity: 0, y: 16 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true },
    transition: { duration: 0.5, delay },
  });

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <nav aria-label="On this page" style={{ top: 84 }} className="sticky z-raised border-b border-border bg-bg-primary">
          <ul className={`${WRAP} flex gap-1 overflow-x-auto py-2`}>
            {SECTIONS.map((s) => (
              <li key={s.id} className="shrink-0">
                <a href={`#${s.id}`} aria-current={active === s.id ? 'location' : undefined} className={`focus-ring inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium ${active === s.id ? 'bg-bg-tertiary text-text-primary' : 'text-text-secondary hover:text-text-primary'}`}>{s.label}</a>
              </li>
            ))}
          </ul>
          <motion.div aria-hidden="true" className="h-0.5 origin-left bg-accent" style={{ scaleX: scrollYProgress }} />
        </nav>

        <header className={`${WRAP} grid items-center gap-12 py-16 lg:grid-cols-[1.1fr_0.9fr] lg:py-24`}>
          <div>
            <h1 className="font-display text-4xl text-text-primary md:text-6xl">The phone rings while you’re under the sink. It still gets answered.</h1>
            <p className={LEAD}>Sarah answers while your hands are full. The Vireek app shows who called, what broke and when you’re due there.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#install" className="focus-ring inline-flex min-h-12 items-center rounded-full bg-accent px-7 font-semibold text-on-accent">Install Vireek</a>
              <a href="#day" className="focus-ring inline-flex min-h-12 items-center rounded-full border border-border px-7 font-semibold text-text-primary">See a working day</a>
            </div>
          </div>
          <div className="rounded-3xl border border-border bg-bg-secondary p-6 shadow-card dark:shadow-card-dark">
            <div className="flex items-center gap-3">
              <DrawIcon path={FEATURES[0].path} />
              <p className="font-display text-xl text-text-primary">Example call, 7:42 AM</p>
            </div>
            {CALL.map(([who, text], i) => (
              <motion.p key={text} {...rise(i * 0.7)} className={`mt-3 w-11/12 rounded-2xl px-4 py-3 ${who === 'sarah' ? 'ml-auto bg-accent text-on-accent' : 'bg-bg-tertiary text-text-primary'}`}>
                <span className="sr-only">{who === 'sarah' ? 'Sarah: ' : 'Caller: '}</span>{text}
              </motion.p>
            ))}
            <motion.p {...rise(2.9)} className="mt-4 rounded-2xl border-2 border-dashed border-accent p-4 font-semibold text-text-primary">Booked, 9:30 AM · Water heater leak</motion.p>
          </div>
        </header>

        <section id="install" className={SECTION}>
          <h2 className={H2}>Set up the office computer and every truck phone</h2>
          <p className={`${LEAD} mb-8`}>Vireek installs straight from the web, then opens from its own icon.</p>
          <InstallPicker />
        </section>

        <section id="trades" className={SECTION}>
          <h2 className={H2}>Your trade has its own kind of emergency</h2>
          <p className={LEAD}>Pick your trade to see an example call and the details worth capturing.</p>
          <div className="my-8 flex flex-wrap gap-2">
            {TRADES.map((t, i) => (
              <button key={t.name} type="button" aria-pressed={i === trade} onClick={() => setTrade(i)} className={`focus-ring min-h-11 rounded-full border px-5 text-sm font-semibold ${i === trade ? 'border-accent bg-accent text-on-accent' : 'border-border text-text-primary'}`}>{t.name}</button>
            ))}
          </div>
          <div aria-live="polite" className="rounded-3xl border border-border bg-bg-secondary p-6 md:p-10">
            <h3 className="font-display text-2xl text-text-primary">“{TRADES[trade].quote}”</h3>
            <ul className="mt-6 grid gap-x-8 sm:grid-cols-2">
              {TRADES[trade].capture.map((c) => (
                <li key={c} className="border-t border-border py-3 text-text-secondary">{c}</li>
              ))}
            </ul>
          </div>
        </section>

        <section id="day" className={SECTION}>
          <h2 className={H2}>From the first call to the last invoice</h2>
          <p className={LEAD}>Five example moments from a working day.</p>
          <ol className="mt-10">
            {DAY.map((d) => (
              <motion.li key={d.time} {...rise(0)} className="grid gap-6 border-t border-border py-10 md:grid-cols-2">
                <div>
                  <p className="font-display text-4xl text-accent">{d.time}</p>
                  <h3 className="mt-2 font-display text-2xl text-text-primary">{d.title}</h3>
                  <p className="mt-2 text-text-secondary">{d.body}</p>
                </div>
                <dl className="self-center rounded-2xl border border-border bg-bg-secondary px-5">
                  {d.rows.map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 border-b border-border py-4 text-sm last:border-0">
                      <dt className="text-text-secondary">{k}</dt>
                      <dd className="font-semibold text-text-primary">{v}</dd>
                    </div>
                  ))}
                </dl>
              </motion.li>
            ))}
          </ol>
        </section>

        <section id="inside" className={SECTION}>
          <h2 className={H2}>Built for the way service work goes</h2>
          <div className="mt-10 grid gap-px overflow-hidden rounded-3xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="bg-bg-primary p-8">
                <DrawIcon path={f.path} />
                <h3 className="mt-4 font-display text-xl text-text-primary">{f.title}</h3>
                <p className="mt-2 text-text-secondary">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="compare" className={SECTION}>
          <h2 className={H2}>Office desk or driveway?</h2>
          <p className={LEAD}>Our suggestion for which screen to reach for.</p>
          <div className="mt-8 overflow-x-auto">
            <table className="w-full min-w-96 text-left">
              <thead>
                <tr className="text-text-primary">
                  {['Task', 'Computer', 'Phone'].map((h) => <th key={h} scope="col" className="border-b border-border p-4">{h}</th>)}
                </tr>
              </thead>
              <tbody className="text-text-secondary">
                {COMPARE.map(([task, pc, phone]) => (
                  <tr key={task}>
                    <th scope="row" className="border-b border-border p-4 font-normal text-text-primary">{task}</th>
                    <td className="border-b border-border p-4">{pc}</td>
                    <td className="border-b border-border p-4">{phone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="faq" className={SECTION}>
          <h2 className={H2}>Before you hand it to your crew</h2>
          <div className="mt-8">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group border-b border-border">
                <summary className="focus-ring flex cursor-pointer list-none justify-between gap-4 py-5 font-display text-lg text-text-primary">
                  {q}<span aria-hidden="true" className="transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="pb-5 text-text-secondary">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-8 text-text-secondary">Still stuck? <a className="focus-ring font-semibold text-accent underline" href="mailto:support@vireek.com?subject=Mobile%20apps">Ask about mobile apps</a></p>
        </section>
      </main>
      <Footer />
    </>
  );
}

export default DownloadPage;
