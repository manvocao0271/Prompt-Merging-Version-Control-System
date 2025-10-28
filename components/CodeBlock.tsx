"use client";
import React from 'react';

type Props = {
  content: string;
  className?: string;
};

export default function CodeBlock({ content, className }: Props) {
  return (
    <pre
      className={
        "scrollbar-thin max-h-96 overflow-auto rounded-md bg-slate-900 p-4 text-slate-100 whitespace-pre-wrap break-words " +
        (className ?? "")
      }
    >
      <code className="whitespace-pre-wrap break-words">{content}</code>
    </pre>
  );
}

