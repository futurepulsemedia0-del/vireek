/* Desktop side panel for the sign-in and sign-up screens (AuthShell already hides it below lg). */
import { VireekMark } from '@/components/brand/VireekMark';
const STEPS = [
  { time: '9:40 PM', title: 'A customer calls', body: '“My AC stopped cooling.”' },
  { time: '9:41 PM', title: 'Sarah answers', body: 'She takes the name, address and problem.' },
  { time: '9:43 PM', title: 'The job is booked', body: 'Tomorrow, 9:00 AM, on your calendar.' },
];

const SETUP = ['Create your account', 'Connect your phone number', 'Take your first call'];

export function AuthShowcase({ variant }: { variant: 'login' | 'signup' }) {
  if (variant === 'login') {
    return (
      <div className="sticky top-0 h-screen p-3">
        <div className="relative h-full overflow-hidden rounded-2xl">
          <img src="/images/spotlight/night.webp" alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{ background: 'linear-gradient(to top, rgb(var(--static-black) / 0.75), rgb(var(--static-black) / 0) 55%)' }}
          />
          <p
            className="absolute bottom-10 start-10 max-w-md font-display text-4xl font-semibold leading-tight"
            style={{ color: 'rgb(var(--static-white))' }}
          >
            The office is closed. The phone still gets answered.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="sticky top-0 flex h-screen flex-col justify-center overflow-y-auto border-s border-border bg-bg-tertiary px-12 py-8 xl:px-20">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-4 flex justify-center [@media(max-height:620px)]:hidden">
          <VireekMark
            size={160}
            className="h-auto w-[clamp(72px,calc(100vh_-_580px),160px)]"
            animated
            intro="once"
            decorative
          />
        </div>       
        <h2 className="font-display text-3xl font-semibold leading-tight text-text-primary">From a missed call to a booked job</h2>
        <p className="mt-2 text-xs text-text-secondary">Example with sample data</p>
        <ol className="mt-6 space-y-3">
          {STEPS.map((s) => (
            <li key={s.time} className="flex gap-4 rounded-xl border border-border bg-bg-secondary p-4">
              <span className="w-16 shrink-0 pt-0.5 text-xs tabular-nums text-text-secondary" dir="ltr">{s.time}</span>
              <span>
                <span className="block text-sm font-semibold text-text-primary">{s.title}</span>
                <span className="block text-sm text-text-secondary">{s.body}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-sm font-semibold text-text-primary">Getting started</p>
        <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-text-secondary">
          {SETUP.map((s) => <li key={s}>{s}</li>)}
        </ol>
      </div>
    </div>
  );
}
