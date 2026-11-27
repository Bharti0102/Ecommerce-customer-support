import React from 'react';

interface StatusBadgeProps {
  status: string;
}

const STATUS_CLASS: Record<string, string> = {
  // Positive / processed
  DELIVERED: 'badge-signal',
  APPROVED: 'badge-signal',
  PROCESSED: 'badge-signal',
  RESOLVED: 'badge-signal',
  RETURNED: 'badge-signal',
  // Pending / escalated
  OPEN: 'badge-amber',
  IN_PROGRESS: 'badge-amber',
  ESCALATED: 'badge-amber',
  PENDING: 'badge-amber',
  PENDING_REVIEW: 'badge-amber',
  NEEDS_INFO: 'badge-amber',
  SHIPPED: 'badge-amber',
  PLACED: 'badge-muted',
  // Rejected / failed
  REJECTED: 'badge-red',
  FAILED: 'badge-red',
  CANCELLED: 'badge-red',
  CLOSED: 'badge-muted',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const cls = STATUS_CLASS[status] ?? 'badge-muted';
  return (
    <span className={`badge ${cls}`}>
      <span className="badge-dot" aria-hidden="true" />
      <span>{status.replace(/_/g, ' ')}</span>
    </span>
  );
};
