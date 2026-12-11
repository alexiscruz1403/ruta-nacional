import path from 'node:path';
import type { NextConfig } from 'next';

/**
 * In production Caddy sends /api/* and /socket.io to NestJS. In development Next forwards them to the
 * local API so web and API share the origin (and the refresh cookie behaves like in production).
 */
const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:4001';

/** Public domain of the R2 bucket (vehicle photos, company logo). Fixed at build time. */
const assetsUrl = process.env.NEXT_PUBLIC_ASSETS_URL;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Self-contained build for the Docker image (includes the monorepo packages it uses)
  output: 'standalone',
  outputFileTracingRoot: path.resolve(process.cwd(), '../..'),
  poweredByHeader: false,
  images: {
    remotePatterns: assetsUrl ? [new URL(`${assetsUrl.replace(/\/+$/, '')}/**`)] : [],
  },
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${apiProxyTarget}/api/:path*` },
      { source: '/socket.io', destination: `${apiProxyTarget}/socket.io` },
    ];
  },
};

export default nextConfig;
