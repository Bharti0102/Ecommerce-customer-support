import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { PriorityBadge } from '../../components/PriorityBadge';
import { StatusBadge } from '../../components/StatusBadge';
import { api, folioId, getErrorMessage } from '../../lib/api';
import { Escalation, PaginatedResponse, Refund, Ticket } from '../../lib/types';

export const StaffDashboard: React.FC = () => {
  const openTickets = useQuery({
    queryKey: ['staff-count-open'],
    queryFn: async () => (await api.get<PaginatedResponse<Ticket>>('/tickets?status=OPEN&limit=1')).data,
  });

  const escalatedTickets = useQuery({
    queryKey: ['staff-count-escalated'],
    queryFn: async () =>
      (await api.get<PaginatedResponse<Ticket>>('/tickets?status=ESCALATED&limit=5')).data,
  });

  const pendingRefunds = useQuery({
    queryKey: ['staff-count-refunds'],
    queryFn: async () =>
      (await api.get<PaginatedResponse<Refund>>('/refunds?status=ESCALATED&limit=1')).data,
  });

  const pendingEscalations = useQuery({
    queryKey: ['staff-count-escalations'],
    queryFn: async () =>
      (await api.get<PaginatedResponse<Escalation>>('/escalations?decision=PENDING&limit=5')).data,
  });

  const isLoading =
    openTickets.isLoading ||
    escalatedTickets.isLoading ||
    pendingRefunds.isLoading ||
    pendingEscalations.isLoading;

  const firstError =
    openTickets.error ||
    escalatedTickets.error ||
    pendingRefunds.error ||
    pendingEscalations.error;

  if (isLoading) return <LoadingState />;
  if (firstError) {
    return (
      <ErrorState
        message={getErrorMessage(firstError)}
        onRetry={() => {
          openTickets.refetch();
          escalatedTickets.refetch();
          pendingRefunds.refetch();
          pendingEscalations.refetch();
        }}
      />
    );
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Support operations</h1>
          <p className="page-subtitle">
            Monitor open queues, escalated refund approvals, and customer tickets.
          </p>
        </div>
      </div>

      <div className="stats-grid">
        <Link to="/staff/tickets?status=OPEN" className="stat-card">
          <span className="label">Open tickets</span>
          <div className="stat-value">{openTickets.data!.total}</div>
        </Link>
        <Link to="/staff/tickets?status=ESCALATED" className="stat-card">
          <span className="label">Escalated tickets</span>
          <div className="stat-value" style={{ color: 'var(--warning)' }}>
            {escalatedTickets.data!.total}
          </div>
        </Link>
        <Link to="/staff/escalations" className="stat-card">
          <span className="label">Pending escalations</span>
          <div className="stat-value" style={{ color: 'var(--warning)' }}>
            {pendingEscalations.data!.total}
          </div>
        </Link>
        <Link to="/staff/refunds" className="stat-card">
          <span className="label">Escalated refunds</span>
          <div className="stat-value">{pendingRefunds.data!.total}</div>
        </Link>
      </div>

      <section className="panel">
        <div className="panel-header">
          <h2>Pending escalations</h2>
          <Link to="/staff/escalations" style={{ fontSize: '13px', fontWeight: 500 }}>
            Open queue
          </Link>
        </div>
        {pendingEscalations.data!.data.length === 0 ? (
          <EmptyState message="No pending escalations" />
        ) : (
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Escalation</th>
                <th>Summary</th>
                <th>Priority</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {pendingEscalations.data!.data.map((esc) => (
                <tr key={esc.id}>
                  <td data-label="Escalation">
                    <Link to={`/staff/escalations/${esc.id}`} className="folio">
                      {folioId('ESC', esc.id)}
                    </Link>
                  </td>
                  <td data-label="Summary">{esc.summary}</td>
                  <td data-label="Priority">
                    <PriorityBadge priority={esc.priority} />
                  </td>
                  <td data-label="Decision">
                    <StatusBadge status={esc.decision} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
};
