import './globals.css';
import type { Metadata } from 'next';
import Navbar from '@/components/Navbar';
import Providers from './providers';
import React from 'react';

export const metadata: Metadata = {
  title: 'Prompt Branches',
  description: 'Manage prompt variants like branches and run them on a pinned LLM.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-gradient-to-br from-slate-100 via-slate-100 to-teal-sky/40 text-slate-900 antialiased font-sans">
        <Providers>
          <Navbar />
          <div className="mx-auto max-w-none w-full px-1 sm:px-1 py-2">
            <main>{children}</main>
          </div>
        </Providers>
      </body>
    </html>
  );
}
