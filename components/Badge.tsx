import React from 'react';

type Props = React.PropsWithChildren<{ className?: string }>

export default function Badge({ className, children }: Props) {
  return (
    <span className={`chip ${className ?? ''}`}>{children}</span>
  );
}

