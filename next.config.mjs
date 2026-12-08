/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  // Logos are resized in the browser; this is headroom so an unresized upload still reaches the friendly size check.
  // inlineCss: the styles are written into each page instead of separate /_next/static/css files. Session recordings
  // (Microsoft Clarity) replay the page later and fetch its stylesheet at replay time; after a deploy the old file is gone,
  // so recordings made before it showed an unstyled page. Inlined styles are captured with the recording.
  experimental: { serverActions: { bodySizeLimit: '6mb' }, inlineCss: true },
  async redirects() {
    // Old test URLs → the new funnels (query strings / UTMs are kept).
    return [
      { source: '/wizard', destination: '/b/photo', permanent: false },
      { source: '/form', destination: '/c/photo', permanent: false },
      // Each funnel lives at /<funnel>/photo and /<funnel>/art (see PAGES.md). The bare letters forward to the photo version.
      { source: '/a', destination: '/a/photo', permanent: false },
      { source: '/b', destination: '/b/photo', permanent: false },
      { source: '/c', destination: '/c/photo', permanent: false },
      { source: '/d', destination: '/d/photo', permanent: false },
      { source: '/e', destination: '/e/photo', permanent: false },
      { source: '/g', destination: '/g/photo', permanent: false }, // G: photo design only
      { source: '/h', destination: '/h/photo', permanent: false }, // H (concierge): photo design only
      { source: '/i', destination: '/i/photo', permanent: false }, // I (H's twin, for tracking): photo design only
      { source: '/j', destination: '/j/photo', permanent: false }, // J (call us): photo design only; /j/<uuid> stays the crew job sheet
      // English site (/en): D and E exist in the photo design only.
      { source: '/en/:funnel(d|e)', destination: '/en/:funnel/photo', permanent: false },
      { source: '/en/:funnel(d|e)/art', destination: '/en/:funnel/photo', permanent: false },
      // Test area (see PAGES.md): /qa/<funnel> opens its photo version. Capital /QA is handled in middleware.ts.
      { source: '/qa/:funnel(a|b|c|d|e|g|h|i|j)', destination: '/qa/:funnel/photo', permanent: false },
      // Mover panel moved from /mover to /movers (links already sent keep working).
      { source: '/mover', destination: '/movers', permanent: true },
      { source: '/mover/:path*', destination: '/movers/:path*', permanent: true },
    ];
  },
};
