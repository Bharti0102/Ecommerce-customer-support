import React from 'react';
import { Loader2 } from 'lucide-react';

export const LoadingState: React.FC<{ message?: string }> = ({ message = 'Loading…' }) => {
  return (
    <div
      className="panel"
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        color: 'var(--text-muted)',
        padding: '24px 20px',
      }}
    >
      <Loader2 size={16} aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
};
