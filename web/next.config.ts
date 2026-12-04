import type { NextConfig } from 'next';
import os from 'node:os';

const lanIps = Object.values(os.networkInterfaces())
  .flat()
  .filter((item): item is os.NetworkInterfaceInfo => Boolean(item && item.family === 'IPv4' && !item.internal))
  .map((item) => item.address);

const apiTarget = (process.env.API_PROXY_TARGET || 'http://127.0.0.1:3002').replace(/\/$/, '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: Array.from(new Set(['localhost', '127.0.0.1', '192.168.18.249', ...lanIps])),
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${apiTarget}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
