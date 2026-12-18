import type { Metadata, Viewport } from 'next';
import { Fraunces, Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });
const fraunces = Fraunces({ variable: '--font-fraunces', subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'BriefLoop - Messy notes in, decision-ready brief out',
  description: 'BriefLoop turns meeting notes, chats and messy inputs into decision-ready briefs in seconds, kept alive in a loop.',
};

export const viewport: Viewport = { themeColor: '#f4ecdd', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const fontClasses = [geistSans.variable, geistMono.variable, fraunces.variable, 'h-full', 'antialiased'].join(' ');
  return (
    <html lang='en' className={fontClasses}>
      <body className='flex min-h-full flex-col bg-ink font-sans text-fg'>{children}</body>
    </html>
  );
}
