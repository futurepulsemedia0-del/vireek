import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, CalendarCheck, MessageSquareReply, PhoneCall, Plug, Siren, type LucideIcon } from 'lucide-react';
import { asRecords, useHomeT } from '@/i18n/homeNamespace';
import { BLOCKS, container, eyebrow, h2, lead, sectionY, textLinkOnBlock, type Block } from './sectionStyles';

/** Visual slice of each card that stays visible under the next one, in px. */
const PEEK = 14;

interface CardMeta {
  id: string;
  block: Block;
  icon: LucideIcon;
  to: '/platform' | '/pricing';
}

/** Order must match `stack.items` in locales/en/home.json. Images live in public/images/home-stack/<id>.webp */
export const STACK_CARDS: readonly CardMeta[] = [
  { id: 'answering', block: 'clay', icon: PhoneCall, to: '/platform' },
  { id: 'emergency', block: 'orange', icon: Siren, to: '/pricing' },
  { id: 'booking', block: 'sky', icon: CalendarCheck, to: '/platform' },
  { id: 'follow-up', block: 'sage', icon: MessageSquareReply, to: '/platform' },
  { id: 'integrations', block: 'blurple', icon: Plug, to: '/pricing' },
  { id: 'insights', block: 'ink', icon: BarChart3, to: '/pricing' },
];

export const stackImage = (id: string) => `/images/home-stack/${id}.webp`;

/** Shows the photo, or a calm icon tile until the file has been uploaded (never a broken image). */
function CardImage({ meta, alt }: { meta: CardMeta; alt: string }) {
  const [failed, setFailed] = useState(false);
  const Icon = meta.icon;
  return (
    <div className={`relative aspect-[16/9] w-full overflow-hidden rounded-xl lg:aspect-[4/3] ${BLOCKS[meta.block].tile}`}>
      {failed ? (
        <div aria-hidden="true" data-testid="stack-placeholder" className="grid h-full place-items-center">
          <Icon className="h-14 w-14" strokeWidth={1.5} />
        </div>
      ) : (
        <img
          src={stackImage(meta.id)}
          alt={alt}
          width={1600}
          height={1200}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      )}
    </div>
  );
}

/**
 * Makes every card as tall as the tallest one, so the finished stack leaves the screen as one block,
 * and reports that height: a card taller than the screen then sticks by its bottom edge, not its top,
 * so none of its text is ever hidden under the next card.
 */
function useEqualCardHeight(count: number) {
  const list = useRef<HTMLOListElement>(null);
  const [size, setSize] = useState({ content: 0, card: 0 });

  useEffect(() => {
    const root = list.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const contents = Array.from(root.querySelectorAll<HTMLElement>('[data-stack-content]'));
    const measure = () => {
      const content = Math.max(0, ...contents.map((el) => el.offsetHeight));
      const frame = contents[0]?.parentElement;
      const article = frame?.parentElement;
      const padding = frame && article ? article.offsetHeight - frame.offsetHeight : 0;
      setSize((s) => (s.content === content && s.card === content + padding ? s : { content, card: content + padding }));
    };
    const observer = new ResizeObserver(measure);
    contents.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [count]);

  return { list, size };
}

export function StackingShowcase() {
  const { t } = useHomeT();
  const items = asRecords(t('stack.items', { returnObjects: true }), [
    'label', 'title', 'body', 'point1', 'point2', 'point3', 'plan', 'link', 'alt',
  ] as const);
  const cards = STACK_CARDS.slice(0, items.length);
  const { list, size } = useEqualCardHeight(cards.length);

  if (cards.length === 0) return null;

  return (
    <section aria-labelledby="stack-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <p className={eyebrow}>{t('stack.eyebrow')}</p>
        <h2 id="stack-heading" className={h2}>{t('stack.title')}</h2>
        <p className={lead}>{t('stack.lead')}</p>

        {/* Flex, not grid: a sticky grid item is confined to its own cell and would never stick. */}
        <ol
          ref={list}
          className="mt-10 flex flex-col gap-6 [--stack-bottom:6rem] [--stack-top:5rem] md:[--stack-bottom:1rem] md:[--stack-top:5.5rem]"
        >
          {cards.map((meta, i) => {
            const item = items[i];
            const style: CSSProperties = {
              top: size.card
                ? `min(calc(var(--stack-top) + ${i * PEEK}px), calc(100dvh - var(--stack-bottom) - ${size.card}px))`
                : `calc(var(--stack-top) + ${i * PEEK}px)`,
              marginBottom: (cards.length - 1 - i) * PEEK,
            };
            return (
              // focus-within lifts a covered card so keyboard focus is never hidden behind another one.
              <li key={meta.id} className="sticky focus-within:z-10" style={style}>
                <article
                  aria-labelledby={`stack-${meta.id}`}
                  className={`rounded-2xl border border-border p-5 shadow-elevation-4 sm:p-8 ${BLOCKS[meta.block].box}`}
                >
                  <div style={{ minHeight: size.content || undefined }}>
                    <div data-stack-content className="grid items-center gap-5 lg:grid-cols-2 lg:gap-10">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.16em]">{item.label}</p>
                        <h3 id={`stack-${meta.id}`} className="mt-2 font-display text-2xl font-semibold leading-tight sm:text-3xl">
                          {item.title}
                        </h3>
                        <p className="mt-3 text-sm leading-relaxed sm:text-base">{item.body}</p>
                        <ul className="mt-4 list-disc space-y-1 ps-5 text-sm">
                          <li>{item.point1}</li>
                          <li>{item.point2}</li>
                          <li>{item.point3}</li>
                        </ul>
                        <p className="mt-4 text-xs font-semibold">{item.plan}</p>
                        <Link to={meta.to} className={`mt-1 ${textLinkOnBlock}`}>{item.link}</Link>
                      </div>
                      <CardImage meta={meta} alt={item.alt} />
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
