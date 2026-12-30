import spec from './specContent.json';

/** Design notes carried over from the prototype. They describe the prototype, not the live implementation. */
export function SpecTab({ fa }: { fa: boolean }) {
  return (
    <div className="space-y-2 overflow-x-auto text-sm text-text-primary">
      <p className="text-text-secondary">{fa ? 'یادداشت‌های طراحی نمونه‌ی اولیه؛ وضعیت فعلی کد را توصیف نمی‌کند.' : 'Prototype design notes; they do not describe the current code.'}</p>
      {(fa ? spec.fa : spec.en).map((b, i) =>
        'row' in b && b.row ? (
          <div key={i} className={`flex min-w-[560px] gap-3 border-b border-border py-1 ${b.head ? 'font-semibold' : ''}`}>
            {b.row.map((c, j) => <span key={j} className="flex-1">{c}</span>)}
          </div>
        ) : (
          <p key={i} className={'heading' in b && b.heading ? 'pt-3 font-semibold' : ''}>{'text' in b ? b.text : null}</p>
        ),
      )}
    </div>
  );
}
