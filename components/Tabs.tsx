"use client";
import React from 'react';

type Tab = { id: string; label: string };

type Props = {
  tabs: Tab[];
  value: string;
  onChange: (id: string) => void;
};

export default function Tabs({ tabs, value, onChange }: Props) {
  return (
    <div role="tablist" aria-label="Tabs" className="flex items-end gap-1">
      {tabs.map(t => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={active}
            className={`relative rounded-t-md px-3 py-1.5 text-sm font-medium transition ${active ? 'bg-brass text-slate-900 shadow-brass -mb-px' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
            onClick={() => onChange(t.id)}
          >
            {t.label}
            {active && <span className="absolute -bottom-0.5 left-0 right-0 h-0.5 bg-brass-ink/60" />}
          </button>
        );
      })}
    </div>
  );
}

