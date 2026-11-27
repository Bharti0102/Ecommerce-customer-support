import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { RefundTimeline } from '../../components/RefundTimeline';
import { StatusBadge } from '../../components/StatusBadge';
import { api, folioId, formatINR, getErrorMessage } from '../../lib/api';
import { Refund } from '../../lib/types';

export const RefundDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['refund', id],
    queryFn: async () => (await api.get<{ refund: Refund }>(`/refunds/${id}`)).data.refund,
    enabled: Boolean(id),
  });

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />;

  const refund = data!;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <span className="folio">{folioId('RFD', refund.id)}</span>
          <h1 style={{ marginTop: '4px' }}>Refund details</h1>
        </div>
        <StatusBadge status={refund.status} />
      </div>

      <div className="detail-grid">
        <section className="panel stack" style={{ gap: '14px' }}>
          <RefundTimeline refund={refund} />
          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
            <span className="label">Reason</span>
            <p style={{ fontSize: '14px' }}>{refund.reason}</p>
          </div>
        </section>

        <aside className="panel stack" style={{ gap: '12px' }}>
          <h2>Linked records</h2>
          {refund.order && (
            <div className="row-between" style={{ fontSize: '13.5px' }}>
              <span className="muted">Order</span>
              <Link to={`/orders/${refund.order.id}`} className="folio">
                {refund.order.displayId} ({formatINR(refund.order.totalAmount)})
              </Link>
            </div>
          )}
          {refund.ticket && (
            <div className="row-between" style={{ fontSize: '13.5px' }}>
              <span className="muted">Ticket</span>
              <Link to={`/tickets/${refund.ticket.id}`} className="folio">
                {folioId('TKT', refund.ticket.id)}
              </Link>
            </div>
          )}
          <div className="row-between" style={{ fontSize: '13.5px' }}>
            <span className="muted">Created</span>
            <span className="tabular">{new Date(refund.createdAt).toLocaleString()}</span>
          </div>
        </aside>
      </div>
    </div>
  );
};
