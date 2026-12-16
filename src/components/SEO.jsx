import { Helmet } from "react-helmet-async";
import { useLocation } from "react-router-dom";
import seoConfig, { absoluteUrl, buildLocalBusinessJsonLd } from "../config/Seo";

// Per-page <head> tags. Defaults come from seoConfig.pages[pathname], so a
// page only needs to pass props when it wants something dynamic (e.g. the
// currently open product). scripts/prerender.mjs writes the same tags into
// static HTML at build time; Helmet replaces them once the app loads.
export default function SEO({
  title,
  description,
  keywords,
  image,
  author,
  noindex = false,
  extraJsonLd = null, // e.g. Product structured data for an open product
}) {
  const location = useLocation();
  const pageDefaults = seoConfig.pages[location.pathname] || {};
  // Canonical drops query strings, except ?photo= on gallery item pages
  const photo = new URLSearchParams(location.search).get("photo");
  const canonicalPath = location.pathname + (location.pathname.startsWith("/gallery/") && photo && photo !== "0" ? `?photo=${photo}` : "");

  const t = title ?? pageDefaults.title ?? seoConfig.title;
  const d = description ?? pageDefaults.description ?? seoConfig.description;
  const k = keywords ?? seoConfig.keywords;
  const a = author ?? seoConfig.author;

  const canonicalUrl = absoluteUrl(canonicalPath);
  const fullImageUrl = absoluteUrl(image ?? seoConfig.ogImage);
  const jsonLd = noindex ? null : buildLocalBusinessJsonLd();
  const robots = noindex ? "noindex,nofollow" : "index,follow";

  return (
    <Helmet prioritizeSeoTags>
      <title>{t}</title>

      {/* For 404/noindex pages, it's typically cleaner to omit canonical */}
      {!noindex && <link rel="canonical" href={canonicalUrl} />}

      <meta name="robots" content={robots} />

      {d && <meta name="description" content={d} />}
      {k && <meta name="keywords" content={k} />}
      {a && <meta name="author" content={a} />}

      <meta property="og:title" content={t} />
      {d && <meta property="og:description" content={d} />}
      {fullImageUrl && <meta property="og:image" content={fullImageUrl} />}
      {!noindex && <meta property="og:url" content={canonicalUrl} />}
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content={seoConfig.siteName} />
      <meta property="og:locale" content="en_US" />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={t} />
      {d && <meta name="twitter:description" content={d} />}
      {fullImageUrl && <meta name="twitter:image" content={fullImageUrl} />}
      {seoConfig.twitterHandle && (
        <meta name="twitter:site" content={seoConfig.twitterHandle} />
      )}

      {jsonLd && (
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      )}
      {!noindex && extraJsonLd && (
        <script type="application/ld+json">{JSON.stringify(extraJsonLd)}</script>
      )}
    </Helmet>
  );
}
