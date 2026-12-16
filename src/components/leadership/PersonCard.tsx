import { ArrowRight, Linkedin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Img } from '@/components/ui/Img';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { initialsOf, type LeadershipPerson } from '@/lib/leadershipPeople';

/**
 * Leadership card: portrait, role, short summary and a "Learn more" link to the full profile.
 * The portrait is a second link to the same page, hidden from keyboard and screen-reader users
 * (the "Learn more" button is the accessible target), so mouse users can click anywhere obvious.
 */
export function PersonCard({ person, priority = false }: { person: LeadershipPerson; priority?: boolean }) {
  const headingId = `person-${person.slug}`;
  return (
    <article
      aria-labelledby={headingId}
      className="grid overflow-hidden rounded-2xl border border-border bg-bg-secondary sm:grid-cols-[minmax(0,15rem)_1fr]"
    >
      <Link to={person.profileHref} tabIndex={-1} aria-hidden="true" className="block bg-bg-tertiary">
        {person.photo ? (
          <Img
            src={person.photo.src}
            width={person.photo.width}
            height={person.photo.height}
            alt={`${person.name}, ${person.title} of Vireek`}
            priority={priority}
            className="h-full max-h-80 w-full object-cover object-top sm:max-h-none"
          />
        ) : (
          <span className="flex aspect-[3/4] w-full items-center justify-center bg-bg-tertiary text-4xl font-semibold text-text-secondary">
            {initialsOf(person.name)}
          </span>
        )}
      </Link>

      <div className="flex flex-col p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-secondary">{person.title}</p>
        <h3 id={headingId} className="mt-2 font-display text-2xl font-semibold tracking-tight text-text-primary sm:text-3xl">
          {person.name}
        </h3>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-text-secondary">{person.summary}</p>

        {person.focus.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-2" aria-label={`Focus areas for ${person.name}`}>
            {person.focus.map((f) => (
              <li
                key={f}
                className="rounded-full border border-border bg-bg-tertiary px-3 py-1 text-xs font-medium text-text-secondary"
              >
                {f}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          <ButtonLink to={person.profileHref} variant="primary" size="md" aria-label={`Learn more about ${person.name}`}>
            Learn more
            <ArrowRight size={16} aria-hidden="true" />
          </ButtonLink>
          {person.linkedinUrl && (
            <a
              href={person.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-ring inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-text-secondary hover:text-text-primary"
            >
              <Linkedin size={15} aria-hidden="true" />
              LinkedIn
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
