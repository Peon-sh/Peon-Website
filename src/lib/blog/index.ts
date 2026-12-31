import { unstable_cache } from 'next/cache';
import { analyticsQuery } from '@/lib/db/analytics';
import type { BlogMedia, BlogPostDetail, BlogPostListItem, BlogTag } from './types';

const BLOG_CACHE_TAG = 'blog';
const BLOG_REVALIDATE_SEC = 300;

type PostRow = {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  body_html?: string;
  reading_minutes?: number | string | null;
  published_at: Date | null;
  updated_at: Date;
  seo_title: string | null;
  seo_description: string | null;
  seo_keywords: string | null;
  canonical_url: string | null;
  robots_meta: string | null;
  og_title: string | null;
  og_description: string | null;
  twitter_card: string | null;
  twitter_title: string | null;
  twitter_description: string | null;
  json_ld_type: string | null;
  json_ld_headline: string | null;
  json_ld_author_name: string | null;
  json_ld_publisher_name: string | null;
  json_ld_publisher_logo_url: string | null;
  json_ld_main_entity_of_page: string | null;
  author_name: string | null;
  featured_url: string | null;
  featured_alt: string | null;
  og_url: string | null;
  og_alt: string | null;
};

type TagRow = {
  post_id: string;
  id: string;
  name: string;
  slug: string;
};

const LOCAL_HTTP_HOST = /^(localhost|127\.0\.0\.1)(?::|\/|$)/i;

/**
 * Upgrade http:// href/src/srcset to https:// so HTTPS pages do not load mixed content.
 * Leaves URLs inside `<pre>` and localhost/127.0.0.1 unchanged.
 */
export function upgradeHttpResourceUrls(html: string): string {
  const pres: string[] = [];
  const withoutPre = html.replace(/<pre\b[\s\S]*?<\/pre>/gi, (block) => {
    pres.push(block);
    return `%%PEON_PRE_${pres.length - 1}%%`;
  });

  const upgraded = withoutPre.replace(
    /\b(href|src|srcset)=(["'])([^"']*)\2/gi,
    (_full, attr: string, quote: string, value: string) => {
      const next = value.replace(/http:\/\//gi, (match, offset: number, str: string) => {
        const after = str.slice(offset + 'http://'.length);
        return LOCAL_HTTP_HOST.test(after) ? match : 'https://';
      });
      return `${attr}=${quote}${next}${quote}`;
    },
  );

  return upgraded.replace(/%%PEON_PRE_(\d+)%%/g, (_, n: string) => pres[Number(n)] ?? '');
}

/** CMS pretty-print leaves indent inside <pre>; left-align bash/code on the public blog. */
export function normalizeBlogBodyHtml(html: string): string {
  const repaired = html.replace(
    /<pre\b([^>]*)>([\s\S]*?)<\/pre>/gi,
    (_full, attrs: string, inner: string) =>
      `<pre${attrs}>${dedentPreInner(inner)}</pre>`,
  );
  return lazyLoadBodyImages(upgradeHttpResourceUrls(repaired));
}

/** Keep in-article screenshots off the LCP critical path. Leaves `<pre>` blocks untouched. */
function lazyLoadBodyImages(html: string): string {
  const pres: string[] = [];
  const withoutPre = html.replace(/<pre\b[\s\S]*?<\/pre>/gi, (block) => {
    pres.push(block);
    return `%%PEON_PRE_${pres.length - 1}%%`;
  });

  const lazy = withoutPre.replace(/<img\b([^>]*?)>/gi, (_full, attrs: string) => {
    let next = attrs;
    if (!/\bloading\s*=/i.test(next)) next += ' loading="lazy"';
    if (!/\bdecoding\s*=/i.test(next)) next += ' decoding="async"';
    return `<img${next}>`;
  });

  return lazy.replace(/%%PEON_PRE_(\d+)%%/g, (_, n: string) => pres[Number(n)] ?? '');
}

function indentOf(line: string): number {
  return line.match(/^[ \t]*/)?.[0].length ?? 0;
}

function dedentPreInner(inner: string): string {
  const wrapped = inner.match(/<code\b([^>]*)>([\s\S]*?)<\/code>/i);
  const codeAttrs = wrapped?.[1] ?? '';
  const body = wrapped ? wrapped[2] : inner;
  const lines = body.replace(/\r\n/g, '\n').split('\n');

  while (lines.length && lines[0].trim() === '') lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  if (!lines.length) {
    return wrapped ? `<code${codeAttrs}></code>` : '';
  }

  const nonempty = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => line.trim().length > 0);
  const min = Math.min(...nonempty.map(({ line }) => indentOf(line)));
  const dedented = lines.map((line) => line.slice(min));

  const rest = nonempty.slice(1);
  if (rest.length) {
    const firstIndent = indentOf(dedented[nonempty[0].index]);
    const restIndents = rest.map(({ index }) => indentOf(dedented[index]));
    const restIndent = restIndents[0];
    const uniform = restIndents.every((n) => n === restIndent);
    if (uniform && restIndent > firstIndent) {
      for (const { index } of rest) dedented[index] = dedented[index].slice(restIndent);
    }
  }

  if (dedented.length >= 2) {
    const firstIndent = indentOf(dedented[0]);
    const next = dedented.slice(1).find((line) => line.trim());
    const nextIndent = next ? indentOf(next) : 0;
    if (firstIndent > nextIndent) dedented[0] = dedented[0].slice(firstIndent - nextIndent);
  }

  const text = dedented.join('\n');
  return wrapped ? `<code${codeAttrs}>${text}</code>` : text;
}

function estimateReadingMinutes(html: string): number {
  const text = html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = text ? text.split(' ').length : 0;
  return Math.max(1, Math.round(words / 200));
}

function media(url: string | null, alt: string | null): BlogMedia | null {
  if (!url?.trim()) return null;
  return { url, alt: alt?.trim() || '' };
}

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

async function tagsByPostIds(postIds: string[]): Promise<Map<string, BlogTag[]>> {
  const map = new Map<string, BlogTag[]>();
  if (postIds.length === 0) return map;

  const rows = await analyticsQuery<TagRow>(
    `SELECT pt."postId" AS post_id, t.id, t.name, t.slug
     FROM "BlogPostTag" pt
     INNER JOIN "BlogTag" t ON t.id = pt."tagId"
     WHERE pt."postId" = ANY($1::text[])
     ORDER BY t.name ASC`,
    [postIds],
  );

  for (const row of rows) {
    const list = map.get(row.post_id) ?? [];
    list.push({ id: row.id, name: row.name, slug: row.slug });
    map.set(row.post_id, list);
  }
  return map;
}

function readingMinutesFromRow(row: PostRow, bodyHtml?: string): number {
  if (bodyHtml) return estimateReadingMinutes(bodyHtml);
  const fromSql = Number(row.reading_minutes);
  if (Number.isFinite(fromSql) && fromSql > 0) return Math.max(1, Math.round(fromSql));
  return estimateReadingMinutes(row.excerpt ?? row.title);
}

function toListItem(row: PostRow, tags: BlogTag[], bodyHtml?: string): BlogPostListItem {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    publishedAt: iso(row.published_at),
    updatedAt: row.updated_at.toISOString(),
    readingMinutes: readingMinutesFromRow(row, bodyHtml),
    tags,
    featuredImage: media(row.featured_url, row.featured_alt),
  };
}

const LIST_SELECT = `
  p.id,
  p.title,
  p.slug,
  p.excerpt,
  p."publishedAt" AS published_at,
  p."updatedAt" AS updated_at,
  fm.url AS featured_url,
  fm.alt AS featured_alt
`;

/** Word count from HTML without transferring the full body to the app. */
const READING_MINUTES_SQL = `
  GREATEST(
    1,
    ROUND(
      COALESCE(
        cardinality(
          regexp_split_to_array(
            btrim(regexp_replace(coalesce(p."bodyHtml", ''), '<[^>]+>', ' ', 'g')),
            '[[:space:]]+'
          )
        ),
        0
      )::numeric / 200
    )
  )::int AS reading_minutes
`;

async function listPublishedPostsUncached(): Promise<BlogPostListItem[]> {
  const rows = await analyticsQuery<PostRow>(
    `SELECT ${LIST_SELECT}, ${READING_MINUTES_SQL}
     FROM "BlogPost" p
     LEFT JOIN "MediaAsset" fm ON fm.id = p."featuredMediaId"
     WHERE p.status = 'PUBLISHED'
     ORDER BY p."publishedAt" DESC NULLS LAST, p."updatedAt" DESC`,
  );

  const tags = await tagsByPostIds(rows.map((r) => r.id));
  return rows.map((row) => toListItem(row, tags.get(row.id) ?? []));
}

/** Published posts only, newest first. */
export const listPublishedPosts = unstable_cache(
  listPublishedPostsUncached,
  ['blog-list-published'],
  { tags: [BLOG_CACHE_TAG], revalidate: BLOG_REVALIDATE_SEC },
);

/** Sitemap / lightweight listing: slug + dates only. */
export async function listPublishedPostSitemapEntries(): Promise<
  { slug: string; publishedAt: string | null; updatedAt: string }[]
> {
  const rows = await analyticsQuery<{
    slug: string;
    published_at: Date | null;
    updated_at: Date;
  }>(
    `SELECT slug, "publishedAt" AS published_at, "updatedAt" AS updated_at
     FROM "BlogPost"
     WHERE status = 'PUBLISHED'
     ORDER BY "publishedAt" DESC NULLS LAST`,
  );

  return rows.map((r) => ({
    slug: r.slug,
    publishedAt: iso(r.published_at),
    updatedAt: r.updated_at.toISOString(),
  }));
}

async function getPublishedPostUncached(slug: string): Promise<BlogPostDetail | null> {
  const rows = await analyticsQuery<PostRow>(
    `SELECT
       p.id,
       p.title,
       p.slug,
       p.excerpt,
       p."bodyHtml" AS body_html,
       p."publishedAt" AS published_at,
       p."updatedAt" AS updated_at,
       p."seoTitle" AS seo_title,
       p."seoDescription" AS seo_description,
       p."seoKeywords" AS seo_keywords,
       p."canonicalUrl" AS canonical_url,
       p."robotsMeta" AS robots_meta,
       p."ogTitle" AS og_title,
       p."ogDescription" AS og_description,
       p."twitterCard" AS twitter_card,
       p."twitterTitle" AS twitter_title,
       p."twitterDescription" AS twitter_description,
       p."jsonLdType" AS json_ld_type,
       p."jsonLdHeadline" AS json_ld_headline,
       p."jsonLdAuthorName" AS json_ld_author_name,
       p."jsonLdPublisherName" AS json_ld_publisher_name,
       p."jsonLdPublisherLogoUrl" AS json_ld_publisher_logo_url,
       p."jsonLdMainEntityOfPage" AS json_ld_main_entity_of_page,
       a.name AS author_name,
       fm.url AS featured_url,
       fm.alt AS featured_alt,
       og.url AS og_url,
       og.alt AS og_alt
     FROM "BlogPost" p
     INNER JOIN "StaffUser" a ON a.id = p."authorId"
     LEFT JOIN "MediaAsset" fm ON fm.id = p."featuredMediaId"
     LEFT JOIN "MediaAsset" og ON og.id = p."ogImageMediaId"
     WHERE p.slug = $1 AND p.status = 'PUBLISHED'
     LIMIT 1`,
    [slug],
  );

  const row = rows[0];
  if (!row || !row.body_html) return null;

  const tags = await tagsByPostIds([row.id]);
  const list = toListItem(row, tags.get(row.id) ?? [], row.body_html);

  return {
    ...list,
    bodyHtml: normalizeBlogBodyHtml(row.body_html),
    seoTitle: row.seo_title,
    seoDescription: row.seo_description,
    seoKeywords: row.seo_keywords,
    canonicalUrl: row.canonical_url,
    robotsMeta: row.robots_meta,
    ogTitle: row.og_title,
    ogDescription: row.og_description,
    twitterCard: row.twitter_card,
    twitterTitle: row.twitter_title,
    twitterDescription: row.twitter_description,
    jsonLdType: row.json_ld_type,
    jsonLdHeadline: row.json_ld_headline,
    jsonLdAuthorName: row.json_ld_author_name,
    jsonLdPublisherName: row.json_ld_publisher_name,
    jsonLdPublisherLogoUrl: row.json_ld_publisher_logo_url,
    jsonLdMainEntityOfPage: row.json_ld_main_entity_of_page,
    ogImage: media(row.og_url, row.og_alt),
    authorName: row.author_name,
  };
}

export async function getPublishedPost(slug: string): Promise<BlogPostDetail | null> {
  return unstable_cache(
    () => getPublishedPostUncached(slug),
    ['blog-post', slug],
    { tags: [BLOG_CACHE_TAG, `${BLOG_CACHE_TAG}-${slug}`], revalidate: BLOG_REVALIDATE_SEC },
  )();
}

async function relatedPublishedPostsUncached(
  postId: string,
  slug: string,
  tagIds: string[],
  count: number,
): Promise<BlogPostListItem[]> {
  if (tagIds.length === 0) {
    const all = await listPublishedPostsUncached();
    return all.filter((p) => p.slug !== slug).slice(0, count);
  }

  const rows = await analyticsQuery<PostRow>(
    `SELECT DISTINCT ON (p.id) ${LIST_SELECT}, ${READING_MINUTES_SQL}
     FROM "BlogPost" p
     INNER JOIN "BlogPostTag" pt ON pt."postId" = p.id
     LEFT JOIN "MediaAsset" fm ON fm.id = p."featuredMediaId"
     WHERE p.status = 'PUBLISHED'
       AND p.id <> $1
       AND pt."tagId" = ANY($2::text[])
     ORDER BY p.id, p."publishedAt" DESC NULLS LAST`,
    [postId, tagIds],
  );

  // Re-sort by publish date after DISTINCT ON
  rows.sort((a, b) => {
    const ta = a.published_at?.getTime() ?? 0;
    const tb = b.published_at?.getTime() ?? 0;
    return tb - ta;
  });

  const sliced = rows.slice(0, count);
  const tags = await tagsByPostIds(sliced.map((r) => r.id));
  return sliced.map((row) => toListItem(row, tags.get(row.id) ?? []));
}

export async function relatedPublishedPosts(
  post: BlogPostDetail,
  count = 3,
): Promise<BlogPostListItem[]> {
  const tagIds = post.tags.map((t) => t.id);
  return unstable_cache(
    () => relatedPublishedPostsUncached(post.id, post.slug, tagIds, count),
    ['blog-related', post.id, tagIds.slice().sort().join(','), String(count)],
    { tags: [BLOG_CACHE_TAG], revalidate: BLOG_REVALIDATE_SEC },
  )();
}

export function buildBlogJsonLd(
  post: BlogPostDetail,
  siteUrl: string,
): Record<string, unknown> {
  const pageUrl =
    post.jsonLdMainEntityOfPage?.trim() ||
    post.canonicalUrl?.trim() ||
    `${siteUrl}/blogs/${post.slug}`;
  const headline =
    post.jsonLdHeadline?.trim() ||
    post.seoTitle?.trim() ||
    post.title;
  const description =
    post.seoDescription?.trim() || post.excerpt?.trim() || undefined;
  const image = post.ogImage ?? post.featuredImage;
  const authorName =
    post.jsonLdAuthorName?.trim() || post.authorName?.trim() || 'Peon';
  const publisherName = post.jsonLdPublisherName?.trim() || 'Peon';
  const publisherLogo = post.jsonLdPublisherLogoUrl?.trim();

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': post.jsonLdType?.trim() || 'BlogPosting',
    headline,
    name: headline,
    description,
    datePublished: post.publishedAt ?? undefined,
    dateModified: post.updatedAt,
    keywords: post.seoKeywords?.trim() || undefined,
    inLanguage: 'en',
    mainEntityOfPage: { '@type': 'WebPage', '@id': pageUrl },
    url: pageUrl,
    author: { '@type': 'Person', name: authorName },
    publisher: {
      '@type': 'Organization',
      name: publisherName,
      ...(publisherLogo
        ? { logo: { '@type': 'ImageObject', url: publisherLogo } }
        : {}),
    },
  };

  if (image?.url) {
    jsonLd.image = [image.url];
  }
  if (post.tags.length) {
    jsonLd.articleSection = post.tags.map((t) => t.name);
  }

  for (const key of Object.keys(jsonLd)) {
    if (jsonLd[key] === undefined) delete jsonLd[key];
  }

  return jsonLd;
}

/** Group posts by primary tag (first tag), untagged last. */
export function groupPostsByTag(
  posts: BlogPostListItem[],
): { tag: BlogTag | null; posts: BlogPostListItem[] }[] {
  const groups = new Map<string, { tag: BlogTag | null; posts: BlogPostListItem[] }>();
  const untagged: BlogPostListItem[] = [];

  for (const post of posts) {
    const primary = post.tags[0];
    if (!primary) {
      untagged.push(post);
      continue;
    }
    const existing = groups.get(primary.slug);
    if (existing) {
      existing.posts.push(post);
    } else {
      groups.set(primary.slug, { tag: primary, posts: [post] });
    }
  }

  const ordered = [...groups.values()];
  if (untagged.length) {
    ordered.push({ tag: null, posts: untagged });
  }
  return ordered;
}
