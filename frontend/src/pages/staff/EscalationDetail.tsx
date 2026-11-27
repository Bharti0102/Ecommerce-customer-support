import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ChatThread } from '../../components/ChatThread';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { PriorityBadge } from '../../components/PriorityBadge';
import { RefundTimeline } from '../../components/RefundTimeline';
import { StatusBadge } from '../../components/StatusBadge';
import { api, folioId, formatINR, getErrorMessage } from '../../lib/api';
import { Escalation } from '../../lib/types';

export const EscalationDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [internalNote, setInternalNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const escQuery = useQuery({
    queryKey: ['escalation', id],
    queryFn: async () =>
      (await api.get<{ escalation: Escalation }>(`/escalations/${id}`)).data.escalation,
    enabled: Boolean(id),
  });

  const decideMutation = useMutation({
    mutationFn: async (decision: 'APPROVED' | 'REJECTED' | 'NEEDS_INFO') =>
      (
        await api.patch(`/escalations/${id}/decision`, {
          decision,
          ...(internalNote.trim() ? { internalNote: internalNote.trim() } : {}),
        })
      ).data,
    onSuccess: (_data, decision) => {
      setSuccessMsg(`Escalation marked as ${decision.replace(/_/g, ' ').toLowerCase()}`);
      setActionError(null);
      setInternalNote('');
      queryClient.invalidateQueries({ queryKey: ['escalation', id] });
      queryClient.invalidateQueries({ queryKey: ['escalations'] });
      queryClient.invalidateQueries({ queryKey: ['staff-refunds'] });
    },
    onError: (err) => setActionError(getErrorMessage(err)),
  });

  if (escQuery.isLoading) return <LoadingState />;
  if (escQuery.isError) {
    return (
      <ErrorState
        message={getErrorMessage(escQuery.error)}
        onRetry={() => escQuery.refetch()}
      />
    );
  }

  const esc = escQuery.data!;
  const isFinal = esc.decision === 'APPROVED' || esc.decision === 'REJECTED';

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <span className="folio">{folioId('ESC', esc.id)}</span>
          <h1 style={{ marginTop: '4px' }}>Escalation review</h1>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <PriorityBadge priority={esc.priority} />
          <StatusBadge status={esc.decision} />
        </div>
      </div>

      {actionError && <ErrorState message={actionError} />}
      {successMsg && <div className="alert-success">{successMsg}</div>}

      <div className="detail-grid">
        <div className="stack">
          <section className="panel stack" style={{ gap: '14px' }}>
            <h2>Summary</h2>
            <p style={{ fontSize: '14px' }}>{esc.summary}</p>
            {esc.internalNote && (
              <div className="muted" style={{ fontSize: '13px' }}>
                Recorded note: {esc.internalNote}
              </div>
            )}

            {!isFinal && (
              <div
                style={{
                  borderTop: '1px solid var(--border-subtle)',
                  paddingTop: '16px',
                }}
              >
                <div className="field">
                  <label className="label" htmlFor="esc-note">
                    Decision note (optional)
                  </label>
                  <textarea
                    id="esc-note"
                    className="textarea"
                    value={internalNote}
                    onChange={(e) => setInternalNote(e.target.value)}
                    placeholder="Add review notes or questions for the customer…"
                  />
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={decideMutation.isPending}
                    onClick={() => decideMutation.mutate('APPROVED')}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={decideMutation.isPending}
                    onClick={() => decideMutation.mutate('REJECTED')}
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    className="btn btn-amber"
                    disabled={decideMutation.isPending}
                    onClick={() => decideMutation.mutate('NEEDS_INFO')}
                  >
                    Request info
                  </button>
                </div>
              </div>
            )}
          </section>

          {esc.ticket && (
            <section className="panel stack" style={{ gap: '14px' }}>
              <div className="panel-header" style={{ marginBottom: 0 }}>
                <h2>Ticket conversation</h2>
                <Link to={`/staff/tickets/${esc.ticket.id}`} className="folio">
                  {folioId('TKT', esc.ticket.id)}
                </Link>
              </div>
              <ChatThread messages={esc.ticket.messages ?? []} />
            </section>
          )}
        </div>

        <aside className="stack">
          {esc.ticket?.order && (
            <section className="panel stack" style={{ gap: '10px' }}>
              <h2>Order context</h2>
              <div className="row-between">
                <span className="folio">{esc.ticket.order.displayId}</span>
                <StatusBadge status={esc.ticket.order.status} />
              </div>
              <div className="row-between" style={{ fontSize: '13.5px' }}>
                <span className="muted">Total</span>
                <span className="amount">{formatINR(esc.ticket.order.totalAmount)}</span>
              </div>
            </section>
          )}

          {esc.ticket?.refunds && esc.ticket.refunds.length > 0 && (
            <section className="panel stack" style={{ gap: '12px' }}>
              <h2>Linked refunds</h2>
              {esc.ticket.refunds.map((r) => (
                <RefundTimeline key={r.id} refund={r} />
              ))}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
};
