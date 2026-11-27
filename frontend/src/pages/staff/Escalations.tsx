import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Pagination } from '../../components/Pagination';
import { PriorityBadge } from '../../components/PriorityBadge';
import { StatusBadge } from '../../components/StatusBadge';
import { api, folioId, getErrorMessage } from '../../lib/api';
import { Escalation, PaginatedResponse } from '../../lib/types';

export const Escalations: React.FC = () => {
  const [decision, setDecision] = useState('');
  const [page, setPage] = useState(1);

  const queryStr = new URLSearchParams({
    ...(decision ? { decision } : {}),
    page: String(page),
  }).toString();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['escalations', decision, page],
    queryFn: async () =>
      (await api.get<PaginatedResponse<Escalation>>(`/escalations?${queryStr}`)).data,
  });

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Escalations</h1>
          <p className="page-subtitle">
            Review high-value refunds and escalated customer requests.
          </p>
        </div>
      </div>

      <div className="panel">
        <div className="filter-bar">
          <select
            className="select"
            value={decision}
            onChange={(e) => {
              setDecision(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by decision"
          >
            <option value="">All decisions</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="NEEDS_INFO">Needs info</option>
          </select>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />
        ) : data!.data.length === 0 ? (
          <EmptyState message="No escalations found" />
        ) : (
          <>
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Escalation</th>
                  <th>Customer</th>
                  <th>Summary</th>
                  <th>Priority</th>
                  <th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {data!.data.map((esc) => (
                  <tr key={esc.id}>
                    <td data-label="Escalation">
                      <Link to={`/staff/escalations/${esc.id}`} className="folio">
                        {folioId('ESC', esc.id)}
                      </Link>
                    </td>
                    <td data-label="Customer">{esc.ticket?.customer?.name ?? '—'}</td>
                    <td data-label="Summary">{esc.summary}</td>
                    <td data-label="Priority">
                      <PriorityBadge priority={esc.priority} />
                    </td>
                    <td data-label="Decision">
                      <StatusBadge status={esc.decision} />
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
      </div>
    </div>
  );
};
