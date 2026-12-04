import './globals.css';
import type { Metadata, Viewport } from 'next';
import PwaRegistration from './pwa-registration';

export const metadata: Metadata = {
  title: 'VScan — Attendance',
  description: 'VScan attendance and payroll administration',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'VScan' },
  other: { 'apple-mobile-web-app-capable': 'yes' },
  icons: {
    icon: [
      { url: '/icons/vscan-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/vscan-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/vscan-180.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = { themeColor: '#4778f5' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><body><PwaRegistration />{children}</body></html>;
}
