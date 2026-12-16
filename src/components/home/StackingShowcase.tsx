import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, CalendarCheck, ChevronRight, MessageSquareReply, PhoneCall, Plug, Siren, UserRound, type LucideIcon } from 'lucide-react';
import { asRecords, useHomeT } from '@/i18n/homeNamespace';
import { BLOCKS, container, eyebrow, h2, lead, sectionY, type Block } from './sectionStyles';

/** Visual slice of each card that stays visible under the next one, in px. */
const PEEK = 28;

interface CardMeta {
  id: string;
  block: Block;
  icon: LucideIcon;
  to: '/platform' | '/pricing' | '/founder';
}

/** Order must match `stack.items` in locales/en/home.json. Images live in public/images/home-stack/<id>.webp */
export const STACK_CARDS: readonly CardMeta[] = [
  { id: 'answering', block: 'clay', icon: PhoneCall, to: '/platform' },
  { id: 'founder', block: 'orange', icon: UserRound, to: '/founder' },
  { id: 'emergency', block: 'sky', icon: Siren, to: '/pricing' },
  { id: 'booking', block: 'orange', icon: CalendarCheck, to: '/platform' },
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
    <div className={`relative aspect-[7/3] w-full overflow-hidden rounded-md lg:aspect-[16/9] ${BLOCKS[meta.block].tile}`}>
      {failed ? (
        <div aria-hidden="true" data-testid="stack-placeholder" className="grid h-full place-items-center">
          <Icon className="h-10 w-10" strokeWidth={1.5} />
        </div>
      ) : (
        <img
          src={stackImage(meta.id)}
          alt={alt}
          width={1600}
          height={900}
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
    'title', 'stat1', 'label1', 'stat2', 'label2', 'features', 'link', 'alt',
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
          className="mt-10 flex flex-col [--stack-bottom:6rem] [--stack-top:5rem] md:[--stack-bottom:1rem] md:[--stack-top:5.5rem]"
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
                  className="border-t border-border bg-bg-primary py-5 sm:py-8"
                >
                  <div style={{ minHeight: size.content || undefined }}>
                    {/* Mobile reads title, photo, figures, button. Desktop puts the photo in its own column. */}
                    <div data-stack-content className="grid gap-y-4 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-12">
                      <div className="flex items-start gap-3">
                        <span aria-hidden="true" className={`grid h-10 w-10 shrink-0 place-items-center rounded-md ${BLOCKS[meta.block].box}`}>
                          <meta.icon className="h-5 w-5" />
                        </span>
                        <h3 id={`stack-${meta.id}`} className="text-base leading-snug text-text-primary sm:text-xl lg:text-2xl">
                          {item.title}
                        </h3>
                      </div>
                      <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
                        <CardImage meta={meta} alt={item.alt} />
                      </div>
                      <div className="text-sm text-text-secondary">
                        <p><strong className="font-semibold text-text-primary">{item.stat1}</strong> {item.label1}</p>
                        <p className="mt-2"><strong className="font-semibold text-text-primary">{item.stat2}</strong> {item.label2}</p>
                        <p className="mt-3">
                          <strong className="font-semibold text-text-primary">{t('stack.featuresUsed')}</strong> {item.features}
                        </p>
                        <Link
                          to={meta.to}
                          className="focus-ring mt-4 inline-flex min-h-[44px] items-center gap-1 rounded-md border border-border px-4 text-sm font-semibold text-text-primary hover:border-text-primary"
                        >
                          {item.link}
                          <ChevronRight aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
                        </Link>
                      </div>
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
