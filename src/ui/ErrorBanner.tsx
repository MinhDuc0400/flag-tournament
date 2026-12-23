import type { ReactNode } from 'react';

/** Something went wrong and the scorer has to know. */
export function ErrorBanner({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <p
      role="alert"
      className={`rounded-md bg-[#b22a12] px-2 py-1 text-sm font-semibold text-white ${className}`.trim()}
    >
      {children}
    </p>
  );
}
