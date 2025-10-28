import React from 'react';

type Props = React.PropsWithChildren<{ className?: string; title?: string; }>

export default function Card({ className, title, children }: Props) {
  return (
    <section className={`card ${className ?? ''}`}>
      {title ? (
        <div className="mb-3 flex items-center gap-2">
          <span className="plaque">{title}</span>
        </div>
      ) : null}
      {children}
    </section>
  );
}

