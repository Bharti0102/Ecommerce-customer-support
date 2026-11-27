import React, { useState } from 'react';
import { Headset } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { getErrorMessage } from '../lib/api';

export const Register: React.FC = () => {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState({ name: false, email: false, password: false });
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const nameError =
    touched.name && name.trim().length < 2 ? 'Name must be at least 2 characters' : '';
  const emailError =
    touched.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      ? 'Enter a valid email address'
      : '';
  const passwordError =
    touched.password && password.length < 8
      ? 'Password must be at least 8 characters'
      : '';

  const isValid =
    name.trim().length >= 2 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) &&
    password.length >= 8;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, email: true, password: true });
    if (!isValid) return;

    setSubmitting(true);
    setServerError(null);
    try {
      await register(name.trim(), email.trim(), password);
      navigate('/');
    } catch (err) {
      setServerError(getErrorMessage(err, 'Registration failed'));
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
          <h1>Create account</h1>
          <p className="page-subtitle">
            Register to track orders, chat with support, and request refunds.
          </p>
        </div>

        {serverError && (
          <div className="alert-error" role="alert" style={{ marginBottom: '16px' }}>
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label className="label" htmlFor="reg-name">
              Full name
            </label>
            <input
              id="reg-name"
              type="text"
              className="input"
              placeholder="Priya Sharma"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, name: true }))}
              required
            />
            {nameError && <div className="field-error">{nameError}</div>}
          </div>

          <div className="field">
            <label className="label" htmlFor="reg-email">
              Email
            </label>
            <input
              id="reg-email"
              type="email"
              className="input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, email: true }))}
              required
            />
            {emailError && <div className="field-error">{emailError}</div>}
          </div>

          <div className="field">
            <label className="label" htmlFor="reg-password">
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              className="input"
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, password: true }))}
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
            {submitting ? 'Loading…' : 'Create account'}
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
          Already have an account? <Link to="/login">Sign in</Link>
        </div>
      </div>
    </div>
  );
};
