import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Img } from '@/components/ui/Img';
import { coverFor } from '@/lib/blogCovers';
import { formatDate, getCategoryBySlug } from '@/lib/blogContent';
import type { BlogPostMeta } from '@/lib/blogTypes';

const categoryName = (post: BlogPostMeta) => getCategoryBySlug(post.category)?.name ?? 'Resources';

export function Cover({ post, className, priority }: { post: BlogPostMeta; className: string; priority?: boolean }) {
  const { src, alt } = coverFor(post);
  const a11y = alt ? { alt } : { decorative: true as const };
  return (
    <div className={`overflow-hidden rounded-inset bg-bg-secondary ${className}`}>
      <Img src={src} {...a11y} width={1344} height={756} priority={priority} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" />
    </div>
  );
}

export function Meta({ post }: { post: BlogPostMeta }) {
  return (
    <p className="mt-2 flex flex-wrap gap-x-3 text-sm text-text-secondary">
      <span className="font-semibold text-text-primary">{categoryName(post)}</span>
      <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
    </p>
  );
}

export function MagazineCard({ post }: { post: BlogPostMeta }) {
  return (
    <Link to={`/blog/${post.slug}`} className="focus-ring group block rounded-inset">
      <Cover post={post} className="aspect-square" />
      <h3 className="mt-4 font-heading text-lg font-semibold leading-snug tracking-tight text-text-primary group-hover:underline">{post.title}</h3>
      <Meta post={post} />
    </Link>
  );
}

export function MagazineRow({ post }: { post: BlogPostMeta }) {
  return (
    <li className="border-b border-border">
      <Link to={`/blog/${post.slug}`} className="focus-ring group grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-4 px-2 py-5 transition-colors hover:bg-bg-secondary lg:grid-cols-[6.5rem_minmax(0,1.15fr)_minmax(0,1fr)_9rem_10rem_1.5rem] lg:gap-6">
        <Cover post={post} className="h-16 lg:h-20" />
        <h3 className="font-heading text-lg font-semibold leading-snug tracking-tight text-text-primary group-hover:underline lg:text-xl">{post.title}</h3>
        <p className="line-clamp-2 hidden text-sm leading-6 text-text-secondary lg:block">{post.description}</p>
        <span className="hidden text-sm font-semibold text-text-primary lg:block">{categoryName(post)}</span>
        <time dateTime={post.publishedAt} className="hidden whitespace-nowrap text-sm tabular-nums text-text-secondary lg:block">{formatDate(post.publishedAt)}</time>
        <ArrowUpRight aria-hidden="true" className="hidden h-4 w-4 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 lg:block" />
      </Link>
    </li>
  );
}
