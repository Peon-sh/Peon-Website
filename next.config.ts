import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  productionBrowserSourceMaps: true,
  experimental: {
    // Inline route CSS into the HTML so the stylesheet is not a render-blocking request.
    inlineCss: true,
  },
  // Keep canonical/robots/description in <head> for all UAs (Ahrefs, Chrome, etc.).
  htmlLimitedBots: /.*/,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "peon-sh-public.peon.sh",
        pathname: "/blog/**",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/self-host-wordpress-docker-vps",
        destination: "/blogs/self-host-wordpress-docker-vps",
        permanent: true,
      },
      {
        source: "/deploy-next-js-on-peon-with-git-ci-cd-and-nixpacks",
        destination: "/blogs/deploy-next-js-on-peon-with-git-ci-cd-and-nixpacks",
        permanent: true,
      },
      {
        source: "/tempo-vs-framer-website-deployment-seo-comparison",
        destination: "/blogs/tempo-vs-framer-website-deployment-seo-comparison",
        permanent: true,
      },
      {
        source: "/blogs/create-digitalocean-droplet-connect-peon",
        destination: "/blogs/create-a-digitalocean-droplet-and-connect-it-to-peon",
        permanent: true,
      },
      {
        source: "/blogs/handle-docker-logs-production",
        destination: "/blogs/docker-logs-best-practices",
        permanent: true,
      },
      {
        source: "/blogs/open-source-vercel-alternatives",
        destination: "/blogs/vercel-alternative-self-hosted",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
