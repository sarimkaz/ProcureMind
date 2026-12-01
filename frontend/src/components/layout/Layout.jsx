import React from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Package, TrendingUp, AlertTriangle, Zap, MessageSquare, FileText, Globe, Brain, LogOut, Bell, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const NAV = [
  { section: 'Overview' },
  { to: '/dashboard',     icon: LayoutDashboard, label: 'Executive Dashboard' },
  { to: '/country-risk',   icon: Globe,           label: 'Country Risk' },
  { section: 'Suppliers' },
  { to: '/suppliers',      icon: Package,         label: 'Supplier Intelligence' },
  { to: '/risk-trends',    icon: TrendingUp,      label: 'Risk Trends' },
  { to: '/explainability', icon: Brain,           label: 'Explainability' },
  { section: 'Operations' },
  { to: '/alerts',         icon: AlertTriangle,   label: 'Early Warnings' },
  { to: '/simulator',      icon: Zap,             label: 'What-If Simulator' },
  { to: '/live-rescore',   icon: Zap,             label: 'Live Re-Score' },
  { to: '/upload-data',    icon: Upload,          label: 'Data Ingestion' }, // Added Data Ingestion nav link
  { section: 'Intelligence' },
  { to: '/copilot',        icon: MessageSquare,   label: 'AI Copilot' },
  { to: '/reports',        icon: FileText,        label: 'Executive Reports' },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-brand">
          <div className="brand-dot" />
          ProcureMind AI
        </div>
        <div className="topbar-right">
          <button className="btn btn-ghost btn-sm"><Bell size={15} /></button>
          <span className="text-sm text-secondary">{user?.fullName || user?.email}</span>
          <span style={{ fontSize: 'var(--text-xs)', padding: '2px 8px', background: 'var(--accent-bg)', color: 'var(--accent)', border: '1px solid var(--accent-dim)', borderRadius: 'var(--radius-full)' }}>
            {user?.role}
          </span>
          <button className="btn btn-ghost btn-sm" onClick={() => { logout(); navigate('/login'); }}>
            <LogOut size={14} />
          </button>
        </div>
      </header>

      <nav className="sidebar">
        {NAV.map((item, i) => {
          if (item.section) return <div key={i} className="nav-section-label">{item.section}</div>;
          const Icon = item.icon;
          return (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
              <Icon size={16} />{item.label}
            </NavLink>
          );
        })}
        <div style={{ marginTop: 'auto', borderTop: '1px solid var(--border)', paddingTop: 12 }}>
          <button className="nav-item" onClick={() => { logout(); navigate('/login'); }}>
            <LogOut size={16} />Sign Out
          </button>
        </div>
      </nav>

      <main className="main-content"><Outlet /></main>
    </div>
  );
}