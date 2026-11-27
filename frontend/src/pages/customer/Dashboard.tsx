import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { PriorityBadge } from '../../components/PriorityBadge';
import { StatusBadge } from '../../components/StatusBadge';
import { api, folioId, formatINR, getErrorMessage } from '../../lib/api';
import { Order, PaginatedResponse, Refund, Ticket } from '../../lib/types';

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [quickChat, setQuickChat] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ['orders', { limit: 5 }],
    queryFn: async () => (await api.get<PaginatedResponse<Order>>('/orders?limit=5')).data,
  });

  const ticketsQuery = useQuery({
    queryKey: ['tickets', { limit: 5 }],
    queryFn: async () => (await api.get<PaginatedResponse<Ticket>>('/tickets?limit=5')).data,
  });

  const refundsQuery = useQuery({
    queryKey: ['refunds', { limit: 5 }],
    queryFn: async () => (await api.get<PaginatedResponse<Refund>>('/refunds?limit=5')).data,
  });

  const startChatMutation = useMutation({
    mutationFn: async (message: string) =>
      (await api.post<{ ticketId: string }>('/chat', { message })).data,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
      navigate(`/tickets/${data.ticketId}`);
    },
    onError: (err) => setChatError(getErrorMessage(err)),
  });

  const handleQuickChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickChat.trim()) return;
    setChatError(null);
    startChatMutation.mutate(quickChat.trim());
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Overview</h1>
          <p className="page-subtitle">
            Track recent orders, active support conversations, and refund progress.
          </p>
        </div>
        <Link to="/tickets/new" className="btn btn-primary">
          <Plus size={15} aria-hidden="true" />
          Create ticket
        </Link>
      </div>

      {/* Quick AI Support Chat Starter */}
      <section className="panel" aria-label="AI support assistant">
        <div className="panel-header">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MessageSquare size={16} aria-hidden="true" style={{ color: 'var(--accent)' }} />
            Ask AI support
          </h2>
          <span className="muted" style={{ fontSize: '12.5px' }}>
            Creates a saved support conversation
          </span>
        </div>
        {chatError && (
          <div className="alert-error" style={{ marginBottom: '12px' }}>
            <span>{chatError}</span>
          </div>
        )}
        <form onSubmit={handleQuickChat} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="input"
            style={{ flex: '1 1 260px' }}
            placeholder="Ask about an order, return policy, or refund (e.g., I want a refund for ORD-1001)"
            value={quickChat}
            onChange={(e) => setQuickChat(e.target.value)}
            aria-label="Message AI support"
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={startChatMutation.isPending || !quickChat.trim()}
          >
            {startChatMutation.isPending ? 'Starting…' : 'Start chat'}
          </button>
        </form>
      </section>

      {/* Recent Orders */}
      <section className="panel">
        <div className="panel-header">
          <h2>Recent orders</h2>
          <Link to="/orders" style={{ fontSize: '13px', fontWeight: 500 }}>
            View all
          </Link>
        </div>
        {ordersQuery.isLoading ? (
          <LoadingState />
        ) : ordersQuery.isError ? (
          <ErrorState
            message={getErrorMessage(ordersQuery.error)}
            onRetry={() => ordersQuery.refetch()}
          />
        ) : ordersQuery.data!.data.length === 0 ? (
          <EmptyState message="No orders found" />
        ) : (
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Status</th>
                <th>Delivery date</th>
                <th className="amount">Total</th>
              </tr>
            </thead>
            <tbody>
              {ordersQuery.data!.data.map((order) => (
                <tr key={order.id}>
                  <td data-label="Order ID">
                    <Link to={`/orders/${order.id}`} className="folio">
                      {order.displayId}
                    </Link>
                  </td>
                  <td data-label="Status">
                    <StatusBadge status={order.status} />
                  </td>
                  <td data-label="Delivery date" className="tabular muted">
                    {order.deliveryDate ? new Date(order.deliveryDate).toLocaleDateString() : '—'}
                  </td>
                  <td data-label="Total" className="amount">
                    {formatINR(order.totalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Recent Tickets */}
      <section className="panel">
        <div className="panel-header">
          <h2>Open and recent tickets</h2>
          <Link to="/tickets" style={{ fontSize: '13px', fontWeight: 500 }}>
            View all
          </Link>
        </div>
        {ticketsQuery.isLoading ? (
          <LoadingState />
        ) : ticketsQuery.isError ? (
          <ErrorState
            message={getErrorMessage(ticketsQuery.error)}
            onRetry={() => ticketsQuery.refetch()}
          />
        ) : ticketsQuery.data!.data.length === 0 ? (
          <EmptyState
            message="No open tickets"
            actionLabel="Create ticket"
            actionTo="/tickets/new"
          />
        ) : (
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Subject</th>
                <th>Status</th>
                <th>Priority</th>
              </tr>
            </thead>
            <tbody>
              {ticketsQuery.data!.data.map((t) => (
                <tr key={t.id}>
                  <td data-label="Ticket">
                    <Link to={`/tickets/${t.id}`} className="folio">
                      {folioId('TKT', t.id)}
                    </Link>
                  </td>
                  <td data-label="Subject">{t.subject}</td>
                  <td data-label="Status">
                    <StatusBadge status={t.status} />
                  </td>
                  <td data-label="Priority">
                    <PriorityBadge priority={t.priority} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Refunds */}
      <section className="panel">
        <div className="panel-header">
          <h2>Refunds</h2>
          <Link to="/refunds" style={{ fontSize: '13px', fontWeight: 500 }}>
            View all
          </Link>
        </div>
        {refundsQuery.isLoading ? (
          <LoadingState />
        ) : refundsQuery.isError ? (
          <ErrorState
            message={getErrorMessage(refundsQuery.error)}
            onRetry={() => refundsQuery.refetch()}
          />
        ) : refundsQuery.data!.data.length === 0 ? (
          <EmptyState message="No refunds yet" />
        ) : (
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Refund</th>
                <th>Order</th>
                <th>Status</th>
                <th className="amount">Amount</th>
              </tr>
            </thead>
            <tbody>
              {refundsQuery.data!.data.map((r) => (
                <tr key={r.id}>
                  <td data-label="Refund">
                    <Link to={`/refunds/${r.id}`} className="folio">
                      {folioId('RFD', r.id)}
                    </Link>
                  </td>
                  <td data-label="Order" className="folio" style={{ color: 'var(--text-secondary)' }}>
                    {r.order?.displayId ?? '—'}
                  </td>
                  <td data-label="Status">
                    <StatusBadge status={r.status} />
                  </td>
                  <td data-label="Amount" className="amount">
                    {formatINR(r.amount)}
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
