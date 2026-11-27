import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Pagination } from '../../components/Pagination';
import { PriorityBadge } from '../../components/PriorityBadge';
import { StatusBadge } from '../../components/StatusBadge';
import { api, folioId, getErrorMessage } from '../../lib/api';
import { PaginatedResponse, Ticket } from '../../lib/types';

export const Tickets: React.FC = () => {
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['tickets', page],
    queryFn: async () => (await api.get<PaginatedResponse<Ticket>>(`/tickets?page=${page}`)).data,
  });

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Tickets</h1>
          <p className="page-subtitle">Follow ongoing support threads and AI assistance.</p>
        </div>
        <Link to="/tickets/new" className="btn btn-primary">
          <Plus size={15} aria-hidden="true" />
          Create ticket
        </Link>
      </div>

      <section className="panel">
        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />
        ) : data!.data.length === 0 ? (
          <EmptyState
            message="No open tickets"
            actionLabel="Create ticket"
            actionTo="/tickets/new"
          />
        ) : (
          <>
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Subject</th>
                  <th>Order</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {data!.data.map((t) => (
                  <tr key={t.id}>
                    <td data-label="Ticket">
                      <Link to={`/tickets/${t.id}`} className="folio">
                        {folioId('TKT', t.id)}
                      </Link>
                    </td>
                    <td data-label="Subject">{t.subject}</td>
                    <td data-label="Order" className="folio" style={{ color: 'var(--text-secondary)' }}>
                      {t.order?.displayId ?? '—'}
                    </td>
                    <td data-label="Status">
                      <StatusBadge status={t.status} />
                    </td>
                    <td data-label="Priority">
                      <PriorityBadge priority={t.priority} />
                    </td>
                    <td data-label="Updated" className="tabular muted">
                      {new Date(t.updatedAt).toLocaleDateString()}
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
