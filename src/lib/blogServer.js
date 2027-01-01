// Server-only: the getStaticProps payload for a public blog post.
//
// It lives outside the page file on purpose - a page module is also a client
// module, so any mongoose-backed import at its top level is bundled into the
// browser (see src/lib/homePageServer.js for the same reasoning).
import { dbConnect } from "./db";
import { findPublishedBlogPostBySlug, listPublishedBlogPosts } from "../api/marketing/helpers/blogQueries";

/** One published post for /our-blog/<slug>, or null. Never throws. */
export const getPublicBlogPost = async (slug) => {
  if (typeof slug !== "string" || !slug.trim()) return null;

  try {
    await dbConnect();
    return await findPublishedBlogPostBySlug(slug.trim());
  } catch (error) {
    console.error("getPublicBlogPost:", error.message);
    return null;
  }
};

/** Every published slug, for getStaticPaths. Never throws. */
export const listPublicBlogSlugs = async () => {
  try {
    await dbConnect();
    const posts = await listPublishedBlogPosts();
    return (Array.isArray(posts) ? posts : [])
      .map((post) => post?.slug)
      .filter((slug) => typeof slug === "string" && slug);
  } catch (error) {
    console.error("listPublicBlogSlugs:", error.message);
    return [];
  }
};

// Next serialises getStaticProps output with JSON.stringify, which turns a Date
// into a string anyway; doing it here keeps the payload shape explicit.
export const serializeBlogPost = (post) => {
  if (!post) return null;
  const plain = JSON.parse(JSON.stringify(post));
  return plain;
};
