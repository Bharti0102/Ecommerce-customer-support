import React from 'react';
import {
  AlertTriangle,
  Headset,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Package,
  PlusCircle,
  RotateCcw,
} from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const isStaff = user?.role === 'SUPPORT' || user?.role === 'ADMIN';

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = isStaff
    ? [
        { to: '/staff', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/staff/tickets', label: 'Tickets', icon: MessageSquare },
        { to: '/staff/escalations', label: 'Escalations', icon: AlertTriangle },
        { to: '/staff/refunds', label: 'Refunds', icon: RotateCcw },
        { to: '/staff/orders', label: 'Orders', icon: Package },
      ]
    : [
        { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/orders', label: 'Orders', icon: Package },
        { to: '/tickets', label: 'Tickets', icon: MessageSquare },
        { to: '/refunds', label: 'Refunds', icon: RotateCcw },
        { to: '/tickets/new', label: 'Create ticket', icon: PlusCircle },
      ];

  const roleLabel =
    user?.role === 'ADMIN'
      ? 'Administrator'
      : user?.role === 'SUPPORT'
        ? 'Support specialist'
        : 'Customer account';

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="Sidebar navigation">
        <div className="sidebar-brand">
          <NavLink to={isStaff ? '/staff' : '/'} className="brand-mark">
            <span className="brand-icon" aria-hidden="true">
              <Headset size={15} />
            </span>
            <span>ShopSupport</span>
          </NavLink>
        </div>

        {user && (
          <nav className="sidebar-nav" aria-label="Primary navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        )}

        {user && (
          <div className="sidebar-footer">
            <div className="sidebar-user">
              <div className="sidebar-user-name">{user.name}</div>
              <div className="sidebar-user-role">{roleLabel}</div>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleLogout}
              style={{ justifyContent: 'flex-start', width: '100%' }}
            >
              <LogOut size={15} aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        )}
      </aside>

      {/* Mobile Header */}
      <header className="mobile-header">
        <div className="mobile-header-top">
          <NavLink to={isStaff ? '/staff' : '/'} className="brand-mark">
            <span className="brand-icon" aria-hidden="true">
              <Headset size={15} />
            </span>
            <span>ShopSupport</span>
          </NavLink>

          {user && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="muted" style={{ fontSize: '12px' }}>
                {user.name}
              </span>
              <button
                type="button"
                className="btn"
                onClick={handleLogout}
                style={{ minHeight: '34px', padding: '5px 10px', fontSize: '12px' }}
              >
                <LogOut size={13} aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}
        </div>

        {user && (
          <nav className="mobile-nav" aria-label="Mobile navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        )}
      </header>

      <div className="app-content">
        <main className="app-main">{children}</main>
      </div>
    </div>
  );
};
