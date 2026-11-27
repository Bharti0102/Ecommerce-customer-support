import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Pagination } from '../../components/Pagination';
import { StatusBadge } from '../../components/StatusBadge';
import { api, formatINR, getErrorMessage } from '../../lib/api';
import { Order, PaginatedResponse } from '../../lib/types';

export const Orders: React.FC = () => {
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['orders', page],
    queryFn: async () => (await api.get<PaginatedResponse<Order>>(`/orders?page=${page}`)).data,
  });

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Orders</h1>
          <p className="page-subtitle">View your order history, delivery dates, and refund eligibility.</p>
        </div>
      </div>

      <section className="panel">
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
                  <th>Items</th>
                  <th>Status</th>
                  <th>Delivery date</th>
                  <th className="amount">Total</th>
                </tr>
              </thead>
              <tbody>
                {data!.data.map((order) => (
                  <tr key={order.id}>
                    <td data-label="Order ID">
                      <Link to={`/orders/${order.id}`} className="folio">
                        {order.displayId}
                      </Link>
                    </td>
                    <td data-label="Items">
                      {order.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}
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
