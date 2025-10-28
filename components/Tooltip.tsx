"use client";
import React, { useState } from 'react';

type Props = React.PropsWithChildren<{ content: string }>

export default function Tooltip({ content, children }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      {children}
      {open && (
        <span role="tooltip" className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 rounded-md bg-slate-900/95 px-2 py-1 text-xs text-slate-100 shadow-lg outline-teal-sky">
          {content}
        </span>
      )}
    </span>
  );
}

