import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Pagination } from '../../components/Pagination';
import { StatusBadge } from '../../components/StatusBadge';
import { api, folioId, formatINR, getErrorMessage } from '../../lib/api';
import { PaginatedResponse, Refund } from '../../lib/types';

export const Refunds: React.FC = () => {
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['refunds', page],
    queryFn: async () => (await api.get<PaginatedResponse<Refund>>(`/refunds?page=${page}`)).data,
  });

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Refunds</h1>
          <p className="page-subtitle">Track refund status, reviews, and payment references.</p>
        </div>
      </div>

      <section className="panel">
        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />
        ) : data!.data.length === 0 ? (
          <EmptyState message="No refunds yet" actionLabel="View orders" actionTo="/orders" />
        ) : (
          <>
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Refund</th>
                  <th>Order</th>
                  <th>Status</th>
                  <th>Reference</th>
                  <th className="amount">Amount</th>
                </tr>
              </thead>
              <tbody>
                {data!.data.map((r) => (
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
                    <td data-label="Reference" className="muted folio" style={{ color: 'var(--text-muted)' }}>
                      {r.paymentRef ?? '—'}
                    </td>
                    <td data-label="Amount" className="amount">
                      {formatINR(r.amount)}
                    </td>
                  </tr>
                ))}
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
      </section>
    </div>
  );
};
