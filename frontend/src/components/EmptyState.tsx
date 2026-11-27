import React from 'react';
import { Inbox } from 'lucide-react';
import { Link } from 'react-router-dom';

interface EmptyStateProps {
  message: string;
  actionLabel?: string;
  actionTo?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ message, actionLabel, actionTo }) => {
  return (
    <div
      style={{
        padding: '28px 20px',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '10px',
        color: 'var(--text-muted)',
      }}
    >
      <Inbox size={20} aria-hidden="true" />
      <span style={{ fontSize: '13.5px', color: 'var(--text-secondary)' }}>{message}</span>
      {actionLabel && actionTo && (
        <div style={{ marginTop: '4px' }}>
          <Link to={actionTo} className="btn btn-primary">
            {actionLabel}
          </Link>
        </div>
      )}
    </div>
  );
};
