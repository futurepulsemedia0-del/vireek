import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Img } from '@/components/ui/Img';
import { initialsOf, type LeadershipPerson } from '@/lib/leadershipPeople';

/**
 * One row of the leadership list: round portrait, name, title, short biography, "Learn more".
 * The portrait links to the same profile but is hidden from keyboard/AT users; "Learn more" is the accessible target.
 */
export function PersonCard({ person }: { person: LeadershipPerson }) {
  const headingId = `person-${person.slug}`;
  return (
    <article aria-labelledby={headingId} className="flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-10">
      <Link to={person.profileHref} tabIndex={-1} aria-hidden="true" className="shrink-0">
        {person.photo ? (
          <Img
            src={person.photo.src}
            width={person.photo.width}
            height={person.photo.height}
            alt={`${person.name}, ${person.title} of Vireek`}
            className="h-36 w-36 rounded-full bg-bg-tertiary object-cover object-[50%_18%] sm:h-44 sm:w-44"
          />
        ) : (
          <span className="flex h-36 w-36 items-center justify-center rounded-full bg-bg-tertiary text-3xl font-semibold text-text-secondary sm:h-44 sm:w-44">
            {initialsOf(person.name)}
          </span>
        )}
      </Link>

      <div className="max-w-3xl">
        <h3 id={headingId} className="font-display text-2xl font-semibold tracking-tight text-text-primary sm:text-3xl">
          {person.name}
        </h3>
        <p className="mt-1 text-lg text-text-secondary">{person.title}</p>
        <p className="mt-4 text-base leading-relaxed text-text-secondary">{person.summary}</p>
        <Link
          to={person.profileHref}
          aria-label={`Learn more about ${person.name}`}
          className="focus-ring mt-5 inline-flex min-h-[44px] items-center gap-1.5 text-base font-semibold text-text-primary underline decoration-border underline-offset-4 hover:decoration-text-primary"
        >
          Learn more
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
