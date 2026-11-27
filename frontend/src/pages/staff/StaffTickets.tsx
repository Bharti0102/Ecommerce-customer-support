import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Pagination } from '../../components/Pagination';
import { PriorityBadge } from '../../components/PriorityBadge';
import { StatusBadge } from '../../components/StatusBadge';
import { api, folioId, getErrorMessage } from '../../lib/api';
import { PaginatedResponse, Ticket } from '../../lib/types';

export const StaffTickets: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(searchParams.get('status') ?? '');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  const queryStr = new URLSearchParams({
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(status ? { status } : {}),
    ...(priority ? { priority } : {}),
    ...(category ? { category } : {}),
    sort,
    page: String(page),
  }).toString();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['staff-tickets', search, status, priority, category, sort, page],
    queryFn: async () => (await api.get<PaginatedResponse<Ticket>>(`/tickets?${queryStr}`)).data,
  });

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Tickets</h1>
          <p className="page-subtitle">
            Search, filter, and triage customer support conversations.
          </p>
        </div>
      </div>

      <div className="panel">
        <div className="filter-bar">
          <input
            type="text"
            className="input"
            placeholder="Search subject, description, or ID…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            aria-label="Search tickets"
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
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="ESCALATED">Escalated</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>
          <select
            className="select"
            value={priority}
            onChange={(e) => {
              setPriority(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by priority"
          >
            <option value="">All priorities</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </select>
          <select
            className="select"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
          >
            <option value="">All categories</option>
            <option value="ORDER_ISSUE">Order issue</option>
            <option value="RETURN_REFUND">Return &amp; refund</option>
            <option value="PAYMENT">Payment</option>
            <option value="PRODUCT_QUESTION">Product question</option>
            <option value="OTHER">Other</option>
          </select>
          <select
            className="select"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort tickets"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="priority">Highest priority</option>
          </select>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />
        ) : data!.data.length === 0 ? (
          <EmptyState message="No matching tickets" />
        ) : (
          <>
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Customer</th>
                  <th>Subject</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {data!.data.map((t) => (
                  <tr key={t.id}>
                    <td data-label="Ticket">
                      <Link to={`/staff/tickets/${t.id}`} className="folio">
                        {folioId('TKT', t.id)}
                      </Link>
                    </td>
                    <td data-label="Customer">{t.customer?.name ?? '—'}</td>
                    <td data-label="Subject">{t.subject}</td>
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
      </div>
    </div>
  );
};
