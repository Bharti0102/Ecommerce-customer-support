import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, ShieldAlert } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ChatThread } from '../../components/ChatThread';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { PriorityBadge } from '../../components/PriorityBadge';
import { RefundTimeline } from '../../components/RefundTimeline';
import { StatusBadge } from '../../components/StatusBadge';
import { api, folioId, formatINR, getErrorMessage } from '../../lib/api';
import { Ticket } from '../../lib/types';

export const TicketDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const ticketQuery = useQuery({
    queryKey: ['ticket', id],
    queryFn: async () => (await api.get<{ ticket: Ticket }>(`/tickets/${id}`)).data.ticket,
    enabled: Boolean(id),
  });

  const chatMutation = useMutation({
    mutationFn: async (text: string) =>
      (
        await api.post<{
          reply: string;
          ticketId: string;
          actions: Array<{ type: string; summary: string }>;
        }>('/chat', { ticketId: id, message: text })
      ).data,
    onSuccess: (data) => {
      setMessage('');
      setChatError(null);
      if (data.actions.length > 0) {
        setActionBanner(data.actions.map((a) => a.summary).join(' '));
      } else {
        setActionBanner(null);
      }
      queryClient.invalidateQueries({ queryKey: ['ticket', id] });
      queryClient.invalidateQueries({ queryKey: ['refunds'] });
    },
    onError: (err) => setChatError(getErrorMessage(err)),
  });

  const escalateMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/tickets/${id}/escalate`, {
          summary: 'Customer requested human support review',
          priority: 'MEDIUM',
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ticket', id] });
    },
    onError: (err) => setChatError(getErrorMessage(err)),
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
  const isClosed = ticket.status === 'RESOLVED' || ticket.status === 'CLOSED';

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    chatMutation.mutate(message.trim());
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <span className="folio">{folioId('TKT', ticket.id)}</span>
          <h1 style={{ marginTop: '4px' }}>{ticket.subject}</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <StatusBadge status={ticket.status} />
          <PriorityBadge priority={ticket.priority} />
          {!isClosed && ticket.status !== 'ESCALATED' && (
            <button
              type="button"
              className="btn btn-amber"
              disabled={escalateMutation.isPending}
              onClick={() => escalateMutation.mutate()}
            >
              <ShieldAlert size={14} aria-hidden="true" />
              Request human review
            </button>
          )}
        </div>
      </div>

      <div className="detail-grid">
        <section className="panel stack" style={{ gap: '14px' }}>
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <h2>Support conversation</h2>
            <span className="muted" style={{ fontSize: '12px', textTransform: 'capitalize' }}>
              {ticket.category.replace(/_/g, ' ').toLowerCase()}
            </span>
          </div>

          <ChatThread messages={ticket.messages ?? []} />

          {actionBanner && (
            <div className="alert-success" role="status">
              {actionBanner}
            </div>
          )}

          {chatError && (
            <div className="alert-error" role="alert">
              <span>{chatError}</span>
            </div>
          )}

          {isClosed ? (
            <div
              className="muted"
              style={{
                fontSize: '13px',
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: '12px',
              }}
            >
              This ticket is {ticket.status.toLowerCase()}. Create a new ticket if you need further assistance.
            </div>
          ) : (
            <form
              onSubmit={handleSend}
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
                placeholder="Ask AI support or provide your order ID (e.g., ORD-1001)…"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                aria-label="Message input"
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={chatMutation.isPending || !message.trim()}
              >
                <Send size={14} aria-hidden="true" />
                {chatMutation.isPending ? 'Sending…' : 'Send'}
              </button>
            </form>
          )}
        </section>

        <aside className="stack">
          {ticket.order && (
            <section className="panel stack" style={{ gap: '10px' }}>
              <h2>Order context</h2>
              <div className="row-between">
                <Link to={`/orders/${ticket.order.id}`} className="folio">
                  {ticket.order.displayId}
                </Link>
                <StatusBadge status={ticket.order.status} />
              </div>
              <div className="row-between" style={{ fontSize: '13.5px' }}>
                <span className="muted">Total</span>
                <span className="amount">{formatINR(ticket.order.totalAmount)}</span>
              </div>
              {ticket.order.deliveryDate && (
                <div className="row-between" style={{ fontSize: '13.5px' }}>
                  <span className="muted">Delivered</span>
                  <span className="tabular">
                    {new Date(ticket.order.deliveryDate).toLocaleDateString()}
                  </span>
                </div>
              )}
            </section>
          )}

          <section className="panel stack" style={{ gap: '12px' }}>
            <h2>Refund status</h2>
            {ticket.refunds && ticket.refunds.length > 0 ? (
              ticket.refunds.map((refund) => (
                <div
                  key={refund.id}
                  style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '10px' }}
                >
                  <RefundTimeline refund={refund} />
                </div>
              ))
            ) : (
              <div className="muted" style={{ fontSize: '13px' }}>
                No refund attached to this ticket.
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};
