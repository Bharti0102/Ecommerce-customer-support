import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { EmptyState } from '../components/EmptyState';
import { StatusBadge } from '../components/StatusBadge';
import { AuthProvider } from '../context/AuthContext';
import { Login } from '../pages/Login';

describe('Frontend smoke tests', () => {
  it('renders StatusBadge with status text', () => {
    render(<StatusBadge status="PROCESSED" />);
    expect(screen.getByText('PROCESSED')).toBeInTheDocument();

    render(<StatusBadge status="PENDING_REVIEW" />);
    expect(screen.getByText('PENDING REVIEW')).toBeInTheDocument();
  });

  it('renders EmptyState with message and optional action link', () => {
    render(
      <MemoryRouter>
        <EmptyState message="No open tickets" actionLabel="Create ticket" actionTo="/tickets/new" />
      </MemoryRouter>,
    );
    expect(screen.getByText('No open tickets')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create ticket' })).toHaveAttribute(
      'href',
      '/tickets/new',
    );
  });

  it('renders Login page with standard Sign in copy', () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <Login />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
  });
});
