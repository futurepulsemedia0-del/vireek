import { Link } from 'react-router-dom';
import { BlogCover } from '@/components/blog/BlogCover';
import { formatDate, getCategoryBySlug } from '@/lib/blogContent';
import type { BlogPostMeta } from '@/lib/blogTypes';

const categoryName = (post: BlogPostMeta) => getCategoryBySlug(post.category)?.name ?? 'Resources';

function Meta({ post }: { post: BlogPostMeta }) {
  return (
    <p className="flex flex-wrap gap-x-3 text-[13px] text-text-secondary">
      <span className="font-medium text-text-primary">{categoryName(post)}</span>
      <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
    </p>
  );
}

const SIZES = {
  lead: { ratio: 'aspect-[4/3]', title: 'text-2xl sm:text-4xl' },
  side: { ratio: 'aspect-[16/10]', title: 'text-lg' },
  tile: { ratio: 'aspect-square', title: 'text-lg' },
} as const;

export function StoryCard({ post, size }: { post: BlogPostMeta; size: keyof typeof SIZES }) {
  const s = SIZES[size];
  return (
    <Link to={`/blog/${post.slug}`} className="focus-ring group flex flex-col gap-3 rounded-inset">
      <BlogCover post={post} className={s.ratio} priority={size === 'lead'} />
      <Meta post={post} />
      <h3 className={`text-balance font-heading font-semibold leading-snug tracking-tight text-text-primary group-hover:underline ${s.title}`}>{post.title}</h3>
      {size === 'lead' && <p className="max-w-xl text-base leading-7 text-text-secondary">{post.description}</p>}
    </Link>
  );
}

export const ROW_GRID = 'md:grid md:grid-cols-[minmax(0,408fr)_minmax(0,358fr)_minmax(0,296fr)_minmax(0,258fr)]';
const fade = 'md:overflow-hidden md:whitespace-nowrap md:pr-2 md:[mask-image:linear-gradient(to_right,black_85%,transparent)]';
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function ArticleRow({ post }: { post: BlogPostMeta }) {
  return (
    <li className="border-b border-border">
      <Link to={`/blog/${post.slug}`} className={`focus-ring group flex flex-col gap-1 py-3 text-[11px] leading-4 text-text-secondary md:h-10 md:items-center md:gap-0 md:py-0 ${ROW_GRID}`}>
        <span className={`text-sm font-semibold text-text-primary group-hover:underline md:text-[11px] ${fade}`}>{post.title}</span>
        <span className={`hidden md:block ${fade}`}>{post.description}</span>
        <span>{categoryName(post)}</span>
        <time dateTime={post.publishedAt}>{shortDate(post.publishedAt)}</time>
      </Link>
    </li>
  );
}
