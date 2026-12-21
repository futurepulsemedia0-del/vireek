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

export function ArticleRow({ post }: { post: BlogPostMeta }) {
  return (
    <li className="border-t border-border">
      <Link to={`/blog/${post.slug}`} className="focus-ring group grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 py-5 text-sm md:grid-cols-[1fr_14rem_8rem]">
        <span className="col-span-2 text-base font-semibold text-text-primary group-hover:underline md:col-span-1">{post.title}</span>
        <span className="text-text-secondary">{categoryName(post)}</span>
        <time dateTime={post.publishedAt} className="text-text-secondary">{formatDate(post.publishedAt)}</time>
      </Link>
    </li>
  );
}
