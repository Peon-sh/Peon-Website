import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteHeader } from '@/components/marketing/site-header';
import { SiteFooter } from '@/components/marketing/site-footer';
import {
  buildBlogJsonLd,
  getPublishedPost,
  relatedPublishedPosts,
} from '@/lib/blog';
import { AppCtaLink } from '@/components/marketing/app-cta-link';
import { BlogHeroImage } from '@/components/marketing/blog-image';
import { publicEnv } from '@/lib/env';
import { defaultOgImage } from '@/lib/og';

export const revalidate = 300;
export const dynamicParams = true;

export function generateStaticParams() {
  return [];
}

const ABSOLUTE_TITLE_SLUGS = new Set([
  'docker-networking-explained',
  'environment-variables-docker-compose',
  'dns-propagation-explained',
  'self-host-uptime-kuma',
  'hetzner-vs-digitalocean',
  'deploy-go-app',
  'self-host-n8n-automation',
  'self-host-minio-object-storage',
  'digitalocean-app-platform-vs-peon',
  'deploy-laravel-on-peon-with-git-ci-cd-a-queue-worker-and-a-scheduler',
]);

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) return {};

  const title = post.seoTitle?.trim() || post.title;
  const description =
    post.seoDescription?.trim() || post.excerpt?.trim() || undefined;
  const keywords = post.seoKeywords
    ?.split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  const canonical = post.canonicalUrl?.trim() || `/blogs/${post.slug}`;
  const ogImage = post.ogImage ?? post.featuredImage;
  const robots = post.robotsMeta?.trim();

  return {
    title: ABSOLUTE_TITLE_SLUGS.has(slug) ? { absolute: title } : title,
    description,
    keywords: keywords?.length ? keywords : undefined,
    alternates: { canonical },
    robots: robots || undefined,
    openGraph: {
      type: 'article',
      title: post.ogTitle?.trim() || title,
      description: post.ogDescription?.trim() || description,
      url: canonical,
      publishedTime: post.publishedAt ?? undefined,
      modifiedTime: post.updatedAt,
      siteName: 'Peon',
      images: ogImage?.url
        ? [{ url: ogImage.url, alt: ogImage.alt || title }]
        : [defaultOgImage],
    },
    twitter: {
      card:
        (post.twitterCard?.trim() as 'summary' | 'summary_large_image' | undefined) ||
        'summary_large_image',
      title: post.twitterTitle?.trim() || title,
      description: post.twitterDescription?.trim() || description,
      images: ogImage?.url ? [ogImage.url] : [defaultOgImage],
    },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) notFound();

  const related = await relatedPublishedPosts(post);
  const jsonLd = buildBlogJsonLd(post, publicEnv.siteUrl);
  const primaryTag = post.tags[0];
  const author =
    post.jsonLdAuthorName?.trim() || post.authorName?.trim() || null;
  const publishedLabel = post.publishedAt
    ? new Date(post.publishedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : null;
  const byline = [
    author,
    publishedLabel,
    `${post.readingMinutes} min read`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <SiteHeader active="blog" />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-14">
        <nav className="text-xs text-faint">
          <a href="/blogs" className="hover:text-foreground">
            blog
          </a>
          {primaryTag ? (
            <>
              {' / '}
              <span className="text-foreground">{primaryTag.name}</span>
            </>
          ) : null}
        </nav>

        <h1 className="mt-4 text-3xl font-semibold leading-tight sm:text-4xl">{post.title}</h1>
        {post.excerpt ? (
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            {post.excerpt}
          </p>
        ) : null}
        {byline ? (
          <p className="mt-4 text-xs text-faint">
            {byline}
          </p>
        ) : null}

        {post.featuredImage?.url ? (
          <BlogHeroImage
            src={post.featuredImage.url}
            alt={post.featuredImage.alt || post.title}
          />
        ) : null}

        <article
          className="prose-blog mt-10"
          dangerouslySetInnerHTML={{ __html: post.bodyHtml }}
        />

        <aside className="mt-14 rounded-xl border border-border bg-card p-8 text-center">
          <h2 className="text-xl font-semibold">Deploy it on your own server</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Peon is the open-source deployment platform: git push to deploy, automatic HTTPS,
            managed databases with backups - $3 per project, unlimited team members.
          </p>
          <AppCtaLink
            path="/register"
            className="mt-5 inline-block rounded-md bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Start deploying for $3
          </AppCtaLink>
        </aside>

        {related.length > 0 ? (
          <section className="mt-14">
            <h2 className="text-sm font-medium text-phosphor">
              Related articles
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              {related.map((r) => (
                <a
                  key={r.slug}
                  href={`/blogs/${r.slug}`}
                  className="group rounded-lg border border-border bg-card p-4 transition-colors hover:border-border-bright"
                >
                  <h3 className="text-sm font-medium leading-snug">
                    {r.title}
                  </h3>
                </a>
              ))}
            </div>
          </section>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
