import React, { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import Layouts from "../../src/layout/Layouts";
import PageBanner from "../../src/layout/PageBanner";
import { api } from "../../src/constant";
import {
  getPublicBlogPost,
  listPublicBlogSlugs,
  serializeBlogPost,
} from "../../src/lib/blogServer";

// One prerendered page per published post; a post added later is rendered on
// demand and cached. `fallback: true` rather than `blocking` because the page
// already knows how to show its own "not available" / loading state.
export const getStaticPaths = async () => ({
  paths: (await listPublicBlogSlugs()).map((slug) => ({ params: { slug } })),
  fallback: true,
});

export const getStaticProps = async ({ params }) => {
  const post = await getPublicBlogPost(params?.slug);

  return {
    props: { initialPost: serializeBlogPost(post) },
    // 404 for a slug that does not exist, and refresh a live post hourly.
    notFound: !post,
    revalidate: 60,
  };
};

// Shown when a post has no cover image, or the stored URL fails to load.
const DEFAULT_COVER = "/images/blog/post-1-img.jpg";

const formatDate = (value) => {
  if (!value) return "";

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(undefined, {
        day: "2-digit",
        month: "long",
        year: "numeric",
      });
};

/**
 * Public blog detail view for a post created in the marketing panel.
 *
 * `initialPost` comes from getStaticProps (ISR, 60s) so the title, the cover and
 * the body are part of the HTML: the page used to be a client-only fetch, which
 * meant a search engine saw an empty document and a visitor saw a spinner. The
 * client fetch below stays as a fallback for a link to a post that was created
 * after the last revalidation.
 */
const BlogPostPage = ({ initialPost }) => {
  const router = useRouter();
  const slug = router.query?.slug;
  const [state, setState] = useState({
    loading: !initialPost,
    post: initialPost || null,
  });
  const [coverFailed, setCoverFailed] = useState(false);

  useEffect(() => {
    // The prerender already carries the post - no second request needed.
    if (initialPost) return undefined;
    if (!slug) return undefined;

    let alive = true;
    setCoverFailed(false);

    const loadPost = async () => {
      try {
        const response = await fetch(
          `${api.marketingBlogPublic}?slug=${encodeURIComponent(slug)}`,
          { cache: "no-store" }
        );
        const data = await response.json();

        if (alive) setState({ loading: false, post: data?.post || null });
      } catch (error) {
        if (alive) setState({ loading: false, post: null });
      }
    };

    loadPost();

    return () => {
      alive = false;
    };
  }, [slug, initialPost]);

  const { post, loading } = state;
  const paragraphs = String(post?.content || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <Layouts>
      <PageBanner
        pageTitle={post?.title || "Our Blog"}
        url="our-blog"
        motherTitle="Our Blog"
      />

      <section className="wide-60 blog-page-section division">
        <div className="container">
          {loading && <p className="text-center">Loading the post…</p>}

          {!loading && !post && (
            <div className="row">
              <div className="col-lg-8 offset-lg-2 text-center">
                <h3 className="h3-md text-dark">
                  This post is not available
                </h3>
                <p>
                  It may have been unpublished or the link is incorrect.
                </p>
                <Link legacyBehavior href="/our-blog">
                  <a className="btn btn-md btn-primary">
                    Back to the blog
                  </a>
                </Link>
              </div>
            </div>
          )}

          {!loading && post && (
            <div className="row">
              <div className="col-lg-8 offset-lg-2">
                {/* Cover image from the marketing panel (falls back to a local
                    placeholder when the post has none or the URL fails). */}
                <img
                  className="img-fluid mb-4"
                  src={coverFailed || !post.coverImage ? DEFAULT_COVER : post.coverImage}
                  alt={post.title}
                  onError={() => setCoverFailed(true)}
                />

                <h1 className="h1-lg text-dark">{post.title}</h1>

                <p className="post-meta mb-4">
                  {formatDate(post.publishedAt)}
                  {post.author ? ` · ${post.author}` : ""}
                </p>

                {post.excerpt && (
                  <p className="lead mb-4">
                    <strong>{post.excerpt}</strong>
                  </p>
                )}

                {paragraphs.map((paragraph, index) => (
                  // Content is rendered as plain text (never as raw HTML).
                  <p key={index}>{paragraph}</p>
                ))}

                <Link legacyBehavior href="/our-blog">
                  <a className="btn btn-sm btn-outline-secondary mt-4">
                    ← All posts
                  </a>
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </Layouts>
  );
};

export default BlogPostPage;

// Server-rendered (see pages/_app.js): without this the prerendered HTML above
// would be discarded and the route would go back to a client-only spinner.
BlogPostPage.allowSsr = true;
