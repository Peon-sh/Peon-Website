import type { Metadata } from 'next';
import { SiteHeader } from '@/components/marketing/site-header';
import { SiteFooter } from '@/components/marketing/site-footer';
import { BlogCardImage } from '@/components/marketing/blog-image';
import { groupPostsByTag, listPublishedPosts } from '@/lib/blog';
import { publicEnv } from '@/lib/env';
import { defaultOgImage } from '@/lib/og';

export const revalidate = 300;

export const metadata: Metadata = {
  title: { absolute: 'Self-Hosting Guides, Fixes & Comparisons | Peon Blog' },
  description:
    'Practical deployment guides, honest platform comparisons, and Docker troubleshooting for teams running self-hosted apps on their own servers.',
  alternates: { canonical: '/blogs' },
  openGraph: {
    title: 'Self-Hosting Guides, Fixes & Comparisons | Peon Blog',
    description:
      'Practical deployment guides, honest platform comparisons, and Docker troubleshooting for teams running self-hosted apps on their own servers.',
    url: '/blogs',
    siteName: 'Peon',
    type: 'website',
    images: [defaultOgImage],
  },
};

function formatDate(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function buildBlogIndexJsonLd(siteUrl: string) {
  const url = `${siteUrl}/blogs`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Blog',
        '@id': url,
        url,
        name: 'Blog - Guides, Comparisons & Tech Help for Self-Hosting | Peon',
        description:
          'Practical deployment guides, honest platform comparisons, and Docker troubleshooting for teams running self-hosted apps on their own servers.',
        publisher: { '@type': 'Organization', name: 'Peon', url: siteUrl },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Peon', item: siteUrl },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: url },
        ],
      },
    ],
  };
}

export default async function BlogIndexPage() {
  const posts = await listPublishedPosts();
  const groups = groupPostsByTag(posts);
  const jsonLd = buildBlogIndexJsonLd(publicEnv.siteUrl);
  const lcpSlug = groups
    .flatMap((group) => group.posts)
    .find((post) => post.featuredImage?.url)?.slug;

  return (
    <div className="flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <SiteHeader active="blog" />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-16">
        <h1 className="text-3xl font-semibold">The Peon Blog</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Practical guides, honest comparisons and troubleshooting help for teams deploying
          on their own servers.
        </p>

        {posts.length === 0 ? (
          <p className="mt-14 text-sm text-muted-foreground">No published posts yet.</p>
        ) : (
          groups.map(({ tag, posts: groupPosts }, groupIndex) => (
            <section
              key={tag?.slug ?? 'untagged'}
              className={
                groupIndex === 0
                  ? 'mt-14'
                  : 'mt-14 [content-visibility:auto] [contain-intrinsic-size:auto_1200px]'
              }
            >
              <h2 className="text-sm font-medium text-phosphor">
                {tag?.name ?? 'Articles'} · {groupPosts.length}
              </h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {groupPosts.map((post) => {
                  const isLcp = post.slug === lcpSlug;

                  return (
                    <a
                      key={post.slug}
                      href={`/blogs/${post.slug}`}
                      className="group overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-border-bright"
                    >
                      <div className="relative aspect-[16/10] overflow-hidden border-b border-border bg-[#050807]">
                        {post.featuredImage?.url ? (
                          <BlogCardImage
                            src={post.featuredImage.url}
                            alt={post.featuredImage.alt || post.title}
                            priority={isLcp}
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs text-faint">
                            peon
                          </div>
                        )}
                      </div>
                      <div className="p-5">
                        <h3 className="text-sm font-semibold leading-snug">
                          {post.title}
                        </h3>
                        {post.excerpt ? (
                          <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                            {post.excerpt}
                          </p>
                        ) : null}
                        <p className="mt-3 text-xs text-faint">
                          {formatDate(post.publishedAt)}
                          {post.publishedAt ? ' · ' : ''}
                          {post.readingMinutes} min read
                        </p>
                      </div>
                    </a>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
