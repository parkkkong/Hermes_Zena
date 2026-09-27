/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  assetPrefix: process.env.BASE_PATH || "",
  basePath: process.env.BASE_PATH || "",
  trailingSlash: false,
  publicRuntimeConfig: {
    root: process.env.BASE_PATH || "",
  },
  optimizeFonts: false,
  async rewrites() {
    return [
      {
        source: "/hermes/:profile/v1/:path*",
        destination: "http://localhost:8643/p/:profile/v1/:path*",
      },
      {
        source: "/local_v1/:path*",
        destination: "http://localhost:8643/p/zena/v1/:path*",
      },
    ];
  },
};

module.exports = nextConfig;
