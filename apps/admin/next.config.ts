import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: '/',
        destination: 'https://www.lifepartnerai.in/admin',
        permanent: false,
      },
      {
        source: '/:path+',
        destination: 'https://www.lifepartnerai.in/admin',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
