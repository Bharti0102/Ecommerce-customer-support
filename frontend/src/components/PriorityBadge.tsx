import React from 'react';
import { Priority } from '../lib/types';

export const PriorityBadge: React.FC<{ priority: Priority }> = ({ priority }) => {
  const cls =
    priority === 'URGENT' || priority === 'HIGH'
      ? 'badge-red'
      : priority === 'MEDIUM'
        ? 'badge-amber'
        : 'badge-muted';

  return (
    <span className={`badge ${cls}`}>
      <span className="badge-dot" aria-hidden="true" />
      <span>{priority}</span>
    </span>
  );
};
