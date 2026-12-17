// Media URLs that reach the public site are typed or pasted by admins (uploads,
// pasted links, imports from the old panel) and some of them are still on
// `http://`. The site itself is HTTPS, so an `http` image is either blocked as
// mixed content or silently downgraded - both show up as "missing" pictures and
// as an "insecure content" flag in Search Console.
//
// Upgrading the scheme on the way out is safe: these hosts serve the same object
// over both schemes. Anything that is not a plain http(s) URL (`blob:` and
// `data:` previews, relative paths) and localhost (dev uploads) are left alone.
const LOCAL_HOST = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i;

export const toHttpsUrl = (value) => {
  const url = String(value ?? "").trim();

  if (!url || LOCAL_HOST.test(url)) return url;

  return url.replace(/^http:\/\//i, "https://");
};

export default toHttpsUrl;