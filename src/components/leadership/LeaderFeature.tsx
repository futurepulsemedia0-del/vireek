import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Img } from '@/components/ui/Img';
import { initialsOf, type LeadershipPerson } from '@/lib/leadershipPeople';

/**
 * Editorial leadership entry: large studio portrait, ruled text column, expandable full biography.
 * The biography stays in the DOM while collapsed so it remains indexable.
 */
export function LeaderFeature({ person, bio }: { person: LeadershipPerson; bio: readonly string[] }) {
  const [open, setOpen] = useState(false);
  const bioId = useId();
  const headingId = `person-${person.slug}`;

  return (
    <article
      aria-labelledby={headingId}
      className="grid gap-6 md:grid-cols-[18rem_1fr] md:gap-10 lg:grid-cols-[23rem_1fr]"
    >
      {person.photo ? (
        <Img
          src={person.photo.src}
          width={person.photo.width}
          height={person.photo.height}
          alt={`${person.name}, ${person.title} of Vireek`}
          priority
          className="aspect-[4/5] h-auto w-full max-w-md self-start rounded-md object-cover md:max-w-none"
        />
      ) : (
        <span className="flex aspect-[4/5] w-full max-w-md items-center justify-center rounded-md bg-bg-tertiary text-5xl font-semibold text-text-secondary">
          {initialsOf(person.name)}
        </span>
      )}

      <div className="flex flex-col border-y border-border py-6 md:py-8">
        <p className="text-base text-text-secondary">{person.title}</p>
        <h2
          id={headingId}
          className="mt-2 font-display text-3xl font-semibold tracking-tight text-text-primary sm:text-4xl"
        >
          {person.name}
        </h2>

        <div className="mt-10 md:mt-auto md:pt-10">
          <p className="max-w-xl text-lg leading-relaxed text-text-primary">{person.summary}</p>

          <div id={bioId} hidden={!open} className="mt-4 max-w-xl space-y-4 text-base leading-relaxed text-text-secondary">
            {bio.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-2">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={bioId}
              onClick={() => setOpen((value) => !value)}
              className="focus-ring inline-flex min-h-[44px] items-center gap-1.5 text-base font-medium text-text-secondary hover:text-text-primary"
            >
              {open ? 'Show less' : 'Read full bio'}
              <ChevronDown
                size={16}
                aria-hidden="true"
                className={`transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
              />
            </button>
            <Link
              to={person.profileHref}
              className="focus-ring inline-flex min-h-[44px] items-center text-base font-medium text-text-primary underline decoration-border underline-offset-4 hover:decoration-text-primary"
            >
              View {person.name.split(' ')[0]}&rsquo;s profile
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
