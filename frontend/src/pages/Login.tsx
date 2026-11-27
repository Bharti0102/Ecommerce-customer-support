import React, { useState } from 'react';
import { Headset } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { getErrorMessage } from '../lib/api';

export const Login: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState({ email: false, password: false });
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const emailError =
    touched.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      ? 'Enter a valid email address'
      : '';
  const passwordError = touched.password && !password ? 'Password is required' : '';
  const isValid =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && password.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ email: true, password: true });
    if (!isValid) return;

    setSubmitting(true);
    setServerError(null);
    try {
      const user = await login(email.trim(), password);
      navigate(user.role === 'SUPPORT' || user.role === 'ADMIN' ? '/staff' : '/');
    } catch (err) {
      setServerError(getErrorMessage(err, 'Invalid email or password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div style={{ marginBottom: '22px' }}>
          <div className="brand-mark" style={{ marginBottom: '16px' }}>
            <span className="brand-icon" aria-hidden="true">
              <Headset size={15} />
            </span>
            <span>ShopSupport</span>
          </div>
          <h1>Sign in</h1>
          <p className="page-subtitle">
            Access your orders, support conversations, and refunds.
          </p>
        </div>

        {serverError && (
          <div className="alert-error" role="alert" style={{ marginBottom: '16px' }}>
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label className="label" htmlFor="login-email">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              className="input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, email: true }))}
              autoComplete="email"
              required
            />
            {emailError && <div className="field-error">{emailError}</div>}
          </div>

          <div className="field">
            <label className="label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              className="input"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, password: true }))}
              autoComplete="current-password"
              required
            />
            {passwordError && <div className="field-error">{passwordError}</div>}
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', minHeight: '42px' }}
            disabled={submitting || !isValid}
          >
            {submitting ? 'Loading…' : 'Sign in'}
          </button>
        </form>

        <div
          style={{
            marginTop: '18px',
            paddingTop: '16px',
            borderTop: '1px solid var(--border-subtle)',
            fontSize: '13px',
            color: 'var(--text-muted)',
            textAlign: 'center',
          }}
        >
          New customer? <Link to="/register">Create account</Link>
        </div>
      </div>
    </div>
  );
};
