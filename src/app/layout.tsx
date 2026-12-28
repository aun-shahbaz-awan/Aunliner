import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/archivo/wdth.css';
import './globals.css';
import WorldMount from '@/components/WorldMount';

export const metadata: Metadata = {
  title: 'Aunliner. Choose your seat from inside the aircraft',
  description:
    'Board the aircraft in 3D, walk the cabin, sit in any seat, see your meal on the tray table and book it. Aunliner is an immersive flight booking experience.',
};

export const viewport: Viewport = {
  themeColor: '#14161a',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <WorldMount />
        {children}
      </body>
    </html>
  );
}
