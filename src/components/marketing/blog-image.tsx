import Image from 'next/image';
import { cn } from '@/lib/utils';

const BLOG_CDN_HOST = 'peon-sh-public.peon.sh';

function canOptimizeBlogImage(src: string): boolean {
  try {
    const url = new URL(src);
    return (
      url.protocol === 'https:' &&
      url.hostname === BLOG_CDN_HOST &&
      url.pathname.startsWith('/blog/')
    );
  } catch {
    return src.startsWith('/');
  }
}

type BlogImagePriority = {
  /** LCP candidate: load immediately at high fetch priority. */
  priority?: boolean;
};

/**
 * Blog index card cover. Parent must be `relative` with a reserved aspect box.
 */
export function BlogCardImage({
  src,
  alt,
  priority = false,
}: {
  src: string;
  alt: string;
} & BlogImagePriority) {
  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
      className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding={priority ? 'sync' : 'async'}
      unoptimized={!canOptimizeBlogImage(src)}
    />
  );
}

/**
 * Blog post hero. Width/height reserve the cover aspect ratio before the file loads.
 */
export function BlogHeroImage({
  src,
  alt,
}: {
  src: string;
  alt: string;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      width={1200}
      height={720}
      sizes="(max-width: 1152px) 100vw, 1152px"
      className={cn(
        'mt-8 h-auto max-h-80 w-full rounded-lg border border-border object-cover',
      )}
      loading="eager"
      fetchPriority="high"
      decoding="sync"
      unoptimized={!canOptimizeBlogImage(src)}
    />
  );
}
