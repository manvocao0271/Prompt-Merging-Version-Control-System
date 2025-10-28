import React from 'react';

type Props = React.InputHTMLAttributes<HTMLInputElement> & { riveted?: boolean };

export function Input({ className, riveted = true, ...props }: Props) {
  return <input {...props} className={`input ${riveted ? 'riveted' : ''} ${className ?? ''}`} />;
}

type TAProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & { riveted?: boolean };
export function Textarea({ className, riveted = true, ...props }: TAProps) {
  return <textarea {...props} className={`input ${riveted ? 'riveted' : ''} ${className ?? ''}`} />;
}

type SelProps = React.SelectHTMLAttributes<HTMLSelectElement> & { riveted?: boolean };
export function Select({ className, riveted = true, ...props }: SelProps) {
  return <select {...props} className={`input ${riveted ? 'riveted' : ''} ${className ?? ''}`} />;
}

