import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Pagination } from '../../components/Pagination';
import { StatusBadge } from '../../components/StatusBadge';
import { api, folioId, formatINR, getErrorMessage } from '../../lib/api';
import { PaginatedResponse, Refund } from '../../lib/types';

export const StaffRefunds: React.FC = () => {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);

  const queryStr = new URLSearchParams({
    ...(status ? { status } : {}),
    ...(orderSearch.trim() ? { orderSearch: orderSearch.trim() } : {}),
    page: String(page),
  }).toString();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['staff-refunds', status, orderSearch, page],
    queryFn: async () => (await api.get<PaginatedResponse<Refund>>(`/refunds?${queryStr}`)).data,
  });

  const reviewMutation = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      (await api.patch(`/refunds/${id}/review`, { decision })).data,
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['staff-refunds'] });
      queryClient.invalidateQueries({ queryKey: ['escalations'] });
    },
    onError: (err) => setActionError(getErrorMessage(err)),
  });

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Refunds</h1>
          <p className="page-subtitle">
            Approve or reject escalated and pending refund requests.
          </p>
        </div>
      </div>

      {actionError && <ErrorState message={actionError} />}

      <div className="panel">
        <div className="filter-bar">
          <input
            type="text"
            className="input"
            placeholder="Search order ID or customer…"
            value={orderSearch}
            onChange={(e) => {
              setOrderSearch(e.target.value);
              setPage(1);
            }}
            aria-label="Search refunds"
          />
          <select
            className="select"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            <option value="ESCALATED">Escalated</option>
            <option value="PENDING_REVIEW">Pending review</option>
            <option value="PROCESSED">Processed</option>
            <option value="REJECTED">Rejected</option>
            <option value="FAILED">Failed</option>
          </select>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />
        ) : data!.data.length === 0 ? (
          <EmptyState message="No refunds found" />
        ) : (
          <>
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Refund</th>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th className="amount">Amount</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data!.data.map((r) => {
                  const canReview = r.status === 'ESCALATED' || r.status === 'PENDING_REVIEW';
                  return (
                    <tr key={r.id}>
                      <td data-label="Refund" className="folio">
                        {folioId('RFD', r.id)}
                      </td>
                      <td data-label="Order" className="folio" style={{ color: 'var(--text-secondary)' }}>
                        {r.order?.displayId ?? '—'}
                      </td>
                      <td data-label="Customer">{r.order?.customer?.name ?? '—'}</td>
                      <td data-label="Status">
                        <StatusBadge status={r.status} />
                      </td>
                      <td data-label="Amount" className="amount">
                        {formatINR(r.amount)}
                      </td>
                      <td data-label="Actions">
                        {canReview ? (
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ minHeight: '32px', padding: '4px 10px', fontSize: '12px' }}
                              disabled={reviewMutation.isPending}
                              onClick={() =>
                                reviewMutation.mutate({ id: r.id, decision: 'APPROVED' })
                              }
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger"
                              style={{ minHeight: '32px', padding: '4px 10px', fontSize: '12px' }}
                              disabled={reviewMutation.isPending}
                              onClick={() =>
                                reviewMutation.mutate({ id: r.id, decision: 'REJECTED' })
                              }
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="muted folio" style={{ color: 'var(--text-muted)' }}>
                            {r.paymentRef ?? '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pagination
              page={data!.page}
              limit={data!.limit}
              total={data!.total}
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
};
