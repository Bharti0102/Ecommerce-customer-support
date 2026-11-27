import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Pagination } from '../../components/Pagination';
import { StatusBadge } from '../../components/StatusBadge';
import { api, formatINR, getErrorMessage } from '../../lib/api';
import { Order, PaginatedResponse } from '../../lib/types';

export const StaffOrders: React.FC = () => {
  const [customerSearch, setCustomerSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const queryStr = new URLSearchParams({
    ...(customerSearch.trim() ? { customerSearch: customerSearch.trim() } : {}),
    ...(status ? { status } : {}),
    page: String(page),
  }).toString();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['staff-orders', customerSearch, status, page],
    queryFn: async () => (await api.get<PaginatedResponse<Order>>(`/orders?${queryStr}`)).data,
  });

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Orders</h1>
          <p className="page-subtitle">Inspect customer order records and delivery statuses.</p>
        </div>
      </div>

      <div className="panel">
        <div className="filter-bar">
          <input
            type="text"
            className="input"
            placeholder="Search order ID, customer name, or email…"
            value={customerSearch}
            onChange={(e) => {
              setCustomerSearch(e.target.value);
              setPage(1);
            }}
            aria-label="Search orders"
          />
          <select
            className="select"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter orders by status"
          >
            <option value="">All statuses</option>
            <option value="PLACED">Placed</option>
            <option value="SHIPPED">Shipped</option>
            <option value="DELIVERED">Delivered</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="RETURNED">Returned</option>
          </select>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />
        ) : data!.data.length === 0 ? (
          <EmptyState message="No orders found" />
        ) : (
          <>
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Status</th>
                  <th>Delivered</th>
                  <th className="amount">Total</th>
                </tr>
              </thead>
              <tbody>
                {data!.data.map((o) => (
                  <tr key={o.id}>
                    <td data-label="Order ID" className="folio">
                      {o.displayId}
                    </td>
                    <td data-label="Customer">
                      <div>{o.customer?.name ?? '—'}</div>
                      {o.customer?.email && (
                        <div className="muted" style={{ fontSize: '12px' }}>
                          {o.customer.email}
                        </div>
                      )}
                    </td>
                    <td data-label="Items">{o.items.map((i) => i.name).join(', ')}</td>
                    <td data-label="Status">
                      <StatusBadge status={o.status} />
                    </td>
                    <td data-label="Delivered" className="tabular muted">
                      {o.deliveryDate ? new Date(o.deliveryDate).toLocaleDateString() : '—'}
                    </td>
                    <td data-label="Total" className="amount">
                      {formatINR(o.totalAmount)}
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
