import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'VScan Attendance',
    short_name: 'VScan',
    description: 'VScan staff attendance and payroll',
    start_url: '/staff',
    scope: '/',
    display: 'standalone',
    background_color: '#f4f7fb',
    theme_color: '#4778f5',
    icons: [
      { src: '/icons/vscan-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/vscan-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
