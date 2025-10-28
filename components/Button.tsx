import React from 'react';

type Variant = 'primary' | 'secondary' | 'destructive';

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
};

export default function Button({ variant = 'primary', className, ...props }: Props) {
  const base =
    variant === 'primary'
      ? 'btn'
      : variant === 'secondary'
      ? 'btn-secondary'
      : 'btn-destructive';
  return <button {...props} className={`${base} ${className || ''}`} />;
}

