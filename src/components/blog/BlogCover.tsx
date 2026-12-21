import { FileText } from 'lucide-react';
import { Img } from '@/components/ui/Img';
import { getCategoryBySlug } from '@/lib/blogContent';
import type { BlogPostMeta } from '@/lib/blogTypes';

/** Article cover in a fixed ratio box (no layout shift). Falls back to a quiet category plate. */
export function BlogCover({ post, className, priority }: { post: BlogPostMeta; className: string; priority?: boolean }) {
  const Icon = getCategoryBySlug(post.category)?.icon ?? FileText;
  return (
    <div className={`overflow-hidden rounded-inset border border-border bg-bg-secondary ${className}`}>
      {post.cover ? (
        <Img src={post.cover.src} alt={post.cover.alt} width={post.cover.width} height={post.cover.height} priority={priority} className="h-full w-full object-cover" />
      ) : (
        <div aria-hidden="true" className="flex h-full w-full items-center justify-center bg-accent/10 text-accent">
          <Icon className="h-10 w-10" strokeWidth={1.25} />
        </div>
      )}
    </div>
  );
}
