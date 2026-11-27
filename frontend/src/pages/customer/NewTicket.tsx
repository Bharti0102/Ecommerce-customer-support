import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ErrorState } from '../../components/ErrorState';
import { api, formatINR, getErrorMessage } from '../../lib/api';
import { Order, PaginatedResponse, Ticket, TicketCategory } from '../../lib/types';

const CATEGORIES: Array<{ value: TicketCategory; label: string }> = [
  { value: 'ORDER_ISSUE', label: 'Order issue' },
  { value: 'RETURN_REFUND', label: 'Return & refund' },
  { value: 'PAYMENT', label: 'Payment' },
  { value: 'PRODUCT_QUESTION', label: 'Product question' },
  { value: 'OTHER', label: 'Other' },
];

export const NewTicket: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [category, setCategory] = useState<TicketCategory>('RETURN_REFUND');
  const [orderId, setOrderId] = useState(searchParams.get('orderId') ?? '');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [touched, setTouched] = useState({ subject: false, description: false });
  const [serverError, setServerError] = useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ['orders', { limit: 50 }],
    queryFn: async () => (await api.get<PaginatedResponse<Order>>('/orders?limit=50')).data,
  });

  const createMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post<{ ticket: Ticket }>('/tickets', {
          category,
          subject: subject.trim(),
          description: description.trim(),
          ...(orderId ? { orderId } : {}),
        })
      ).data,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
      navigate(`/tickets/${data.ticket.id}`);
    },
    onError: (err) => setServerError(getErrorMessage(err)),
  });

  const subjectError =
    touched.subject && (subject.trim().length < 5 || subject.trim().length > 120)
      ? 'Subject must be 5–120 characters'
      : '';
  const descriptionError =
    touched.description && (description.trim().length < 20 || description.trim().length > 2000)
      ? 'Description must be 20–2000 characters'
      : '';

  const isValid =
    subject.trim().length >= 5 &&
    subject.trim().length <= 120 &&
    description.trim().length >= 20 &&
    description.trim().length <= 2000;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ subject: true, description: true });
    if (!isValid) return;
    setServerError(null);
    createMutation.mutate();
  };

  return (
    <div style={{ maxWidth: '640px' }} className="stack">
      <div className="page-header">
        <div>
          <h1>Create ticket</h1>
          <p className="page-subtitle">
            Describe your issue and optionally link an order for faster resolution.
          </p>
        </div>
      </div>

      <section className="panel">
        {serverError && (
          <div style={{ marginBottom: '16px' }}>
            <ErrorState message={serverError} />
          </div>
        )}
        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label className="label" htmlFor="ticket-category">
              Category
            </label>
            <select
              id="ticket-category"
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value as TicketCategory)}
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="label" htmlFor="ticket-order">
              Related order (optional)
            </label>
            <select
              id="ticket-order"
              className="select"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
            >
              <option value="">No specific order</option>
              {ordersQuery.data?.data.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.displayId} — {formatINR(o.totalAmount)} ({o.status})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="label" htmlFor="ticket-subject">
              Subject (5–120 characters)
            </label>
            <input
              id="ticket-subject"
              type="text"
              className="input"
              placeholder="Brief summary of the issue"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, subject: true }))}
              required
            />
            {subjectError && <div className="field-error">{subjectError}</div>}
          </div>

          <div className="field">
            <label className="label" htmlFor="ticket-description">
              Description (20–2000 characters)
            </label>
            <textarea
              id="ticket-description"
              className="textarea"
              placeholder="Provide details so our AI assistant and support team can help…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, description: true }))}
              required
            />
            {descriptionError && <div className="field-error">{descriptionError}</div>}
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={createMutation.isPending || !isValid}
          >
            {createMutation.isPending ? 'Creating…' : 'Create ticket'}
          </button>
        </form>
      </section>
    </div>
  );
};
