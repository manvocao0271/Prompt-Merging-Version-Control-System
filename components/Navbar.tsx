"use client";
import Link from 'next/link';
import React from 'react';

export default function Navbar() {
  return (
    <header className="navbar">
      <div className="mx-auto w-full max-w-none px-1 py-2">
        <div className="grid grid-cols-3 items-center gap-2">
          <Link href="/" className="group flex items-center gap-2">
            <svg className="gear h-5 w-5 text-brass-ink group-hover:animate-gear-hover" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M10.9 2.2c.4-1 1.8-1 2.2 0l.4 1c.2.4.6.7 1 .8l1.1.3c1 .3 1.3 1.5.6 2.2l-.8.8c-.3.3-.4.8-.3 1.2l.2 1.1c.1.4.4.8.8 1l1 .4c1 .4 1 1.8 0 2.2l-1 .4c-.4.2-.7.6-.8 1l-.2 1.1c-.1.4 0 .9.3 1.2l.8.8c.7.7.4 1.9-.6 2.2l-1.1.3c-.4.1-.8.4-1 .8l-.4 1c-.4 1.1-1.8 1.1-2.2 0l-.4-1c-.2-.4-.6-.7-1-.8l-1.1-.3c-1-.3-1.3-1.5-.6-2.2l.8-.8c.3-.3.4-.8.3-1.2l-.2-1.1c-.1-.4-.4-.8-.8-1l-1-.4c-1-.4-1-1.8 0-2.2l1-.4c.4-.2.7-.6.8-1l.2-1.1c.1-.4 0-.9-.3-1.2l-.8-.8c-.7-.7-.4-1.9.6-2.2l1.1-.3c.4-.1.8-.4 1-.8l.4-1zM12 9a3 3 0 100 6 3 3 0 000-6z"/>
            </svg>
            <span className="font-display text-base text-teal-sky">Prompt Branches</span>
          </Link>
          {/* Center search for conversations */}
          <div className="flex items-center justify-center">
            <input
              aria-label="Search conversations"
              placeholder="Search conversations"
              className="input riveted w-full max-w-md h-8 px-2 py-1"
              onChange={(e) => {
                if (typeof window !== 'undefined') {
                  const ev = new CustomEvent('pb:conversation-search', { detail: e.target.value });
                  window.dispatchEvent(ev);
                }
              }}
            />
          </div>
          <nav className="flex items-center justify-end gap-2">
            <Link href="/" className="pill">Home</Link>
            <Link href="/runs" className="pill">Runs</Link>
          </nav>
        </div>
      </div>
      <div className="h-px w-full" style={{ background: 'linear-gradient(90deg, transparent, var(--color-brass), transparent)' }} />
    </header>
  );
}
