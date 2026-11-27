import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { LoadingState } from './components/LoadingState';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './hooks/useAuth';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Dashboard } from './pages/customer/Dashboard';
import { NewTicket } from './pages/customer/NewTicket';
import { OrderDetail } from './pages/customer/OrderDetail';
import { Orders } from './pages/customer/Orders';
import { RefundDetail } from './pages/customer/RefundDetail';
import { Refunds } from './pages/customer/Refunds';
import { TicketDetail } from './pages/customer/TicketDetail';
import { Tickets } from './pages/customer/Tickets';
import { EscalationDetail } from './pages/staff/EscalationDetail';
import { Escalations } from './pages/staff/Escalations';
import { StaffDashboard } from './pages/staff/StaffDashboard';
import { StaffOrders } from './pages/staff/StaffOrders';
import { StaffRefunds } from './pages/staff/StaffRefunds';
import { StaffTicketDetail } from './pages/staff/StaffTicketDetail';
import { StaffTickets } from './pages/staff/StaffTickets';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const PublicOnly: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState />;
  if (user) {
    return <Navigate to={user.role === 'SUPPORT' || user.role === 'ADMIN' ? '/staff' : '/'} replace />;
  }
  return children;
};

const ProtectedRoute: React.FC<{
  allowedRoles: Array<'CUSTOMER' | 'SUPPORT' | 'ADMIN'>;
  children: React.ReactElement;
}> = ({ allowedRoles, children }) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState />;
  if (!user) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(user.role)) {
    const home = user.role === 'SUPPORT' || user.role === 'ADMIN' ? '/staff' : '/';
    return <Navigate to={home} replace />;
  }
  return <Layout>{children}</Layout>;
};

export const AppRoutes: React.FC = () => (
  <Routes>
    <Route
      path="/login"
      element={
        <PublicOnly>
          <Login />
        </PublicOnly>
      }
    />
    <Route
      path="/register"
      element={
        <PublicOnly>
          <Register />
        </PublicOnly>
      }
    />

    {/* Customer routes */}
    <Route
      path="/"
      element={
        <ProtectedRoute allowedRoles={['CUSTOMER']}>
          <Dashboard />
        </ProtectedRoute>
      }
    />
    <Route
      path="/orders"
      element={
        <ProtectedRoute allowedRoles={['CUSTOMER']}>
          <Orders />
        </ProtectedRoute>
      }
    />
    <Route
      path="/orders/:id"
      element={
        <ProtectedRoute allowedRoles={['CUSTOMER']}>
          <OrderDetail />
        </ProtectedRoute>
      }
    />
    <Route
      path="/tickets/new"
      element={
        <ProtectedRoute allowedRoles={['CUSTOMER']}>
          <NewTicket />
        </ProtectedRoute>
      }
    />
    <Route
      path="/tickets"
      element={
        <ProtectedRoute allowedRoles={['CUSTOMER']}>
          <Tickets />
        </ProtectedRoute>
      }
    />
    <Route
      path="/tickets/:id"
      element={
        <ProtectedRoute allowedRoles={['CUSTOMER']}>
          <TicketDetail />
        </ProtectedRoute>
      }
    />
    <Route
      path="/refunds"
      element={
        <ProtectedRoute allowedRoles={['CUSTOMER']}>
          <Refunds />
        </ProtectedRoute>
      }
    />
    <Route
      path="/refunds/:id"
      element={
        <ProtectedRoute allowedRoles={['CUSTOMER']}>
          <RefundDetail />
        </ProtectedRoute>
      }
    />

    {/* Staff / Admin routes */}
    <Route
      path="/staff"
      element={
        <ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}>
          <StaffDashboard />
        </ProtectedRoute>
      }
    />
    <Route
      path="/staff/tickets"
      element={
        <ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}>
          <StaffTickets />
        </ProtectedRoute>
      }
    />
    <Route
      path="/staff/tickets/:id"
      element={
        <ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}>
          <StaffTicketDetail />
        </ProtectedRoute>
      }
    />
    <Route
      path="/staff/escalations"
      element={
        <ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}>
          <Escalations />
        </ProtectedRoute>
      }
    />
    <Route
      path="/staff/escalations/:id"
      element={
        <ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}>
          <EscalationDetail />
        </ProtectedRoute>
      }
    />
    <Route
      path="/staff/refunds"
      element={
        <ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}>
          <StaffRefunds />
        </ProtectedRoute>
      }
    />
    <Route
      path="/staff/orders"
      element={
        <ProtectedRoute allowedRoles={['SUPPORT', 'ADMIN']}>
          <StaffOrders />
        </ProtectedRoute>
      }
    />

    <Route path="*" element={<Navigate to="/login" replace />} />
  </Routes>
);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
