import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Modal } from '../../components/Modal';
import { RefundTimeline } from '../../components/RefundTimeline';
import { StatusBadge } from '../../components/StatusBadge';
import { api, formatINR, getErrorMessage } from '../../lib/api';
import { Order, OrderEligibility, Refund } from '../../lib/types';

export const OrderDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [formError, setFormError] = useState<string | null>(null);

  const orderQuery = useQuery({
    queryKey: ['order', id],
    queryFn: async () => (await api.get<{ order: Order }>(`/orders/${id}`)).data.order,
    enabled: Boolean(id),
  });

  const eligibilityQuery = useQuery({
    queryKey: ['order-eligibility', id],
    queryFn: async () =>
      (await api.get<OrderEligibility>(`/orders/${id}/eligibility`)).data,
    enabled: Boolean(id),
  });

  const refundMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post<{ refund: Refund }>('/refunds', {
          orderId: id,
          amount: Number(amount),
          reason: reason.trim(),
          idempotencyKey,
        })
      ).data,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['order', id] });
      queryClient.invalidateQueries({ queryKey: ['order-eligibility', id] });
      queryClient.invalidateQueries({ queryKey: ['refunds'] });
      setModalOpen(false);
      navigate(`/refunds/${data.refund.id}`);
    },
    onError: (err) => {
      setFormError(getErrorMessage(err));
    },
  });

  if (orderQuery.isLoading) return <LoadingState />;
  if (orderQuery.isError) {
    return (
      <ErrorState
        message={getErrorMessage(orderQuery.error)}
        onRetry={() => orderQuery.refetch()}
      />
    );
  }

  const order = orderQuery.data!;
  const eligibility = eligibilityQuery.data;

  const openModal = () => {
    setIdempotencyKey(crypto.randomUUID());
    setAmount(String(eligibility?.refundableAmount ?? order.totalAmount));
    setReason('');
    setFormError(null);
    setModalOpen(true);
  };

  const parsedAmount = Number(amount);
  const isFormValid =
    Number.isFinite(parsedAmount) && parsedAmount > 0 && reason.trim().length >= 10;

  const handleRefundSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) {
      setFormError('Enter a valid positive amount and a reason (min 10 characters).');
      return;
    }
    setFormError(null);
    refundMutation.mutate();
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <span className="folio">Order {order.displayId}</span>
          <h1 style={{ marginTop: '4px' }}>Order details</h1>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link to={`/tickets/new?orderId=${order.id}`} className="btn">
            Create ticket
          </Link>
          <button type="button" className="btn btn-primary" onClick={openModal}>
            Request refund
          </button>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <span className="label">Status</span>
          <div style={{ marginTop: '6px' }}>
            <StatusBadge status={order.status} />
          </div>
        </div>
        <div className="stat-card">
          <span className="label">Delivery date</span>
          <div className="stat-value" style={{ fontSize: '18px' }}>
            {order.deliveryDate ? new Date(order.deliveryDate).toLocaleDateString() : 'Not delivered'}
          </div>
        </div>
        <div className="stat-card">
          <span className="label">Order total</span>
          <div className="stat-value" style={{ fontSize: '18px' }}>
            {formatINR(order.totalAmount)}
          </div>
        </div>
        <div className="stat-card">
          <span className="label">Refundable balance</span>
          <div className="stat-value" style={{ fontSize: '18px', color: 'var(--success)' }}>
            {eligibility ? formatINR(eligibility.refundableAmount) : '—'}
          </div>
        </div>
      </div>

      {eligibility && !eligibility.eligible && (
        <div className="panel" style={{ background: 'var(--bg-subtle)', padding: '12px 16px' }}>
          <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            Return eligibility: {eligibility.reasons.join(' ')}
          </span>
        </div>
      )}

      <section className="panel">
        <div className="panel-header">
          <h2>Items</h2>
        </div>
        <table className="ledger-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Category</th>
              <th className="amount">Qty</th>
              <th className="amount">Unit price</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item, idx) => (
              <tr key={idx}>
                <td data-label="Item">{item.name}</td>
                <td data-label="Category" className="muted">
                  {item.category}
                </td>
                <td data-label="Qty" className="amount">
                  {item.qty}
                </td>
                <td data-label="Unit price" className="amount">
                  {formatINR(item.unitPrice)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {order.refunds && order.refunds.length > 0 && (
        <section className="panel">
          <div className="panel-header">
            <h2>Refund history</h2>
          </div>
          <div className="stack" style={{ gap: '12px' }}>
            {order.refunds.map((refund) => (
              <div
                key={refund.id}
                style={{
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '14px',
                }}
              >
                <RefundTimeline refund={refund} />
              </div>
            ))}
          </div>
        </section>
      )}

      <Modal title={`Request refund — ${order.displayId}`} open={modalOpen} onClose={() => setModalOpen(false)}>
        {formError && (
          <div className="alert-error" role="alert" style={{ marginBottom: '12px' }}>
            <span>{formError}</span>
          </div>
        )}
        <form onSubmit={handleRefundSubmit} noValidate>
          <div className="field">
            <label className="label" htmlFor="refund-amount">
              Amount (INR ₹)
            </label>
            <input
              id="refund-amount"
              type="number"
              step="0.01"
              className="input"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="refund-reason">
              Reason (min 10 characters)
            </label>
            <textarea
              id="refund-reason"
              className="textarea"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
            {reason.length > 0 && reason.trim().length < 10 && (
              <div className="field-error">Reason must be at least 10 characters</div>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={refundMutation.isPending || !isFormValid}
            >
              {refundMutation.isPending ? 'Loading…' : 'Request refund'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
