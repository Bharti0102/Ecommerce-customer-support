import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ChatThread } from '../../components/ChatThread';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { PriorityBadge } from '../../components/PriorityBadge';
import { RefundTimeline } from '../../components/RefundTimeline';
import { StatusBadge } from '../../components/StatusBadge';
import { api, folioId, formatINR, getErrorMessage } from '../../lib/api';
import { Priority, Ticket, TicketStatus } from '../../lib/types';

export const StaffTicketDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const [reply, setReply] = useState('');
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const ticketQuery = useQuery({
    queryKey: ['staff-ticket', id],
    queryFn: async () => (await api.get<{ ticket: Ticket }>(`/tickets/${id}`)).data.ticket,
    enabled: Boolean(id),
  });

  const replyMutation = useMutation({
    mutationFn: async (content: string) =>
      (await api.post(`/tickets/${id}/messages`, { content })).data,
    onSuccess: () => {
      setReply('');
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['staff-ticket', id] });
    },
    onError: (err) => setActionError(getErrorMessage(err)),
  });

  const noteMutation = useMutation({
    mutationFn: async (content: string) =>
      (await api.post(`/tickets/${id}/notes`, { content })).data,
    onSuccess: () => {
      setNote('');
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['staff-ticket', id] });
    },
    onError: (err) => setActionError(getErrorMessage(err)),
  });

  const statusMutation = useMutation({
    mutationFn: async (payload: { status?: TicketStatus; priority?: Priority }) =>
      (await api.patch(`/tickets/${id}/status`, payload)).data,
    onSuccess: () => {
      setFeedback('Ticket updated');
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['staff-ticket', id] });
      queryClient.invalidateQueries({ queryKey: ['staff-tickets'] });
    },
    onError: (err) => setActionError(getErrorMessage(err)),
  });

  if (ticketQuery.isLoading) return <LoadingState />;
  if (ticketQuery.isError) {
    return (
      <ErrorState
        message={getErrorMessage(ticketQuery.error)}
        onRetry={() => ticketQuery.refetch()}
      />
    );
  }

  const ticket = ticketQuery.data!;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <div className="folio">{folioId('TKT', ticket.id)}</div>
          <h1 style={{ marginTop: '4px' }}>{ticket.subject}</h1>
          <p className="page-subtitle">
            {ticket.customer?.name} ({ticket.customer?.email})
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <StatusBadge status={ticket.status} />
          <PriorityBadge priority={ticket.priority} />
        </div>
      </div>

      {actionError && <ErrorState message={actionError} />}
      {feedback && <div className="alert-success">{feedback}</div>}

      <div className="detail-grid">
        <div className="stack">
          <section className="panel stack" style={{ gap: '14px' }}>
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <h2>Conversation thread</h2>
            </div>
            <ChatThread messages={ticket.messages ?? []} />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (reply.trim()) replyMutation.mutate(reply.trim());
              }}
              style={{
                display: 'flex',
                gap: '8px',
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: '14px',
                flexWrap: 'wrap',
              }}
            >
              <input
                type="text"
                className="input"
                style={{ flex: '1 1 220px' }}
                placeholder="Write a customer-visible reply…"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                aria-label="Staff reply"
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={replyMutation.isPending || !reply.trim()}
              >
                <Send size={14} aria-hidden="true" />
                Reply
              </button>
            </form>
          </section>

          <section className="panel stack" style={{ gap: '14px' }}>
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <h2>Internal notes (staff only)</h2>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (note.trim()) noteMutation.mutate(note.trim());
              }}
              style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}
            >
              <input
                type="text"
                className="input"
                style={{ flex: '1 1 220px' }}
                placeholder="Add an internal note…"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                aria-label="Internal note"
              />
              <button
                type="submit"
                className="btn"
                disabled={noteMutation.isPending || !note.trim()}
              >
                Add note
              </button>
            </form>
            {ticket.notes && ticket.notes.length > 0 ? (
              ticket.notes.map((n) => (
                <div
                  key={n.id}
                  style={{
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-canvas)',
                    padding: '10px 12px',
                  }}
                >
                  <div className="chat-meta">
                    <span>{n.author?.name ?? 'Staff'}</span>
                    <span className="tabular">{new Date(n.createdAt).toLocaleString()}</span>
                  </div>
                  <div style={{ fontSize: '13.5px' }}>{n.content}</div>
                </div>
              ))
            ) : (
              <div className="muted" style={{ fontSize: '13px' }}>
                No internal notes recorded.
              </div>
            )}
          </section>
        </div>

        <aside className="stack">
          <section className="panel stack" style={{ gap: '14px' }}>
            <h2>Ticket controls</h2>
            <div className="field" style={{ marginBottom: 0 }}>
              <label className="label" htmlFor="staff-status">
                Status
              </label>
              <select
                id="staff-status"
                className="select"
                value={ticket.status}
                onChange={(e) =>
                  statusMutation.mutate({ status: e.target.value as TicketStatus })
                }
                disabled={statusMutation.isPending}
              >
                <option value="OPEN">Open</option>
                <option value="IN_PROGRESS">In progress</option>
                <option value="ESCALATED">Escalated</option>
                <option value="RESOLVED">Resolved</option>
                <option value="CLOSED">Closed</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label className="label" htmlFor="staff-priority">
                Priority
              </label>
              <select
                id="staff-priority"
                className="select"
                value={ticket.priority}
                onChange={(e) =>
                  statusMutation.mutate({ priority: e.target.value as Priority })
                }
                disabled={statusMutation.isPending}
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
          </section>

          {ticket.order && (
            <section className="panel stack" style={{ gap: '10px' }}>
              <h2>Order context</h2>
              <div className="row-between">
                <span className="folio">{ticket.order.displayId}</span>
                <StatusBadge status={ticket.order.status} />
              </div>
              <div className="row-between" style={{ fontSize: '13.5px' }}>
                <span className="muted">Total</span>
                <span className="amount">{formatINR(ticket.order.totalAmount)}</span>
              </div>
            </section>
          )}

          {ticket.escalations && ticket.escalations.length > 0 && (
            <section className="panel stack" style={{ gap: '10px' }}>
              <h2>Escalations</h2>
              {ticket.escalations.map((esc) => (
                <div key={esc.id} className="row-between">
                  <Link to={`/staff/escalations/${esc.id}`} className="folio">
                    {folioId('ESC', esc.id)}
                  </Link>
                  <StatusBadge status={esc.decision} />
                </div>
              ))}
            </section>
          )}

          {ticket.refunds && ticket.refunds.length > 0 && (
            <section className="panel stack" style={{ gap: '12px' }}>
              <h2>Refunds</h2>
              {ticket.refunds.map((r) => (
                <RefundTimeline key={r.id} refund={r} />
              ))}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
};
