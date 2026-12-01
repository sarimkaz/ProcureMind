import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

export const RiskBadge = ({ category }) => (
  <span className={`risk-badge ${category}`}>{category || '—'}</span>
);

export const RiskGauge = ({ score = 0, size = 120, category }) => {
  const r = 44, cx = 60, cy = 60;
  const endAngle = -210 + 240 * Math.min(1, Math.max(0, score));
  const toRad = d => (d * Math.PI) / 180;
  const pt = a => ({ x: cx + r * Math.cos(toRad(a)), y: cy + r * Math.sin(toRad(a)) });
  const arc = (s, e) => {
    const a = pt(s), b = pt(e);
    return `M ${a.x} ${a.y} A ${r} ${r} 0 ${Math.abs(e - s) > 180 ? 1 : 0} 1 ${b.x} ${b.y}`;
  };
  const colors = { Critical: '#EF4444', High: '#F97316', Medium: '#F59E0B', Low: '#10B981' };
  const color = colors[category] || '#0EA5E9';
  return (
    <svg width={size} height={size} viewBox="0 0 120 120">
      <path d={arc(-210, 30)} fill="none" stroke="var(--bg-elevated)" strokeWidth={8} strokeLinecap="round" />
      {score > 0 && <path d={arc(-210, endAngle)} fill="none" stroke={color} strokeWidth={8} strokeLinecap="round" style={{ filter: `drop-shadow(0 0 4px ${color}60)` }} />}
      <text x={cx} y={cy - 2} textAnchor="middle" fill="var(--text-primary)" style={{ fontFamily: 'var(--font-mono)', fontSize: 18, fontWeight: 500 }}>
        {(score * 100).toFixed(0)}
      </text>
      <text x={cx} y={cy + 14} textAnchor="middle" fill="var(--text-muted)" style={{ fontSize: 9, fontFamily: 'var(--font-body)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
        Risk Score
      </text>
    </svg>
  );
};

export const TrendIcon = ({ direction, size = 14 }) => {
  if (direction === 'Worsening') return <TrendingUp size={size} style={{ color: 'var(--critical)' }} />;
  if (direction === 'Improving') return <TrendingDown size={size} style={{ color: 'var(--low)' }} />;
  return <Minus size={size} style={{ color: 'var(--text-muted)' }} />;
};

export const SHAPPanel = ({ drivers = [] }) => {
  if (!drivers.length) return <p className="text-muted text-sm">No SHAP data available</p>;
  return (
    <div>
      {drivers.map((d, i) => (
        <div key={i} className="shap-row">
          <div className="shap-label" title={d.feature_label}>{d.feature_label}</div>
          <div className="shap-track">
            <div className={`shap-fill ${d.direction === 'risk_increasing' ? 'up' : 'down'}`} style={{ width: `${Math.min(100, d.contribution_pct * 2)}%` }} />
          </div>
          <div className="shap-pct">{d.contribution_pct}%</div>
        </div>
      ))}
    </div>
  );
};

export const Skeleton = ({ height = 20, width = '100%', style = {} }) => (
  <div className="skeleton" style={{ height, width, ...style }} />
);

export const CardSkeleton = () => (
  <div className="card">
    <Skeleton height={12} width="40%" style={{ marginBottom: 12 }} />
    <Skeleton height={36} width="60%" style={{ marginBottom: 8 }} />
    <Skeleton height={10} width="50%" />
  </div>
);

export const StatRow = ({ label, value, mono = false }) => (
  <div className="flex justify-between items-center" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
    <span className="text-xs text-muted">{label}</span>
    <span className={`text-sm${mono ? ' font-mono' : ''}`} style={{ fontWeight: 500 }}>{value ?? '—'}</span>
  </div>
);

export const EmptyState = ({ icon: Icon, title, subtitle }) => (
  <div style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--text-muted)' }}>
    {Icon && <Icon size={36} style={{ marginBottom: 12, opacity: 0.4 }} />}
    <div style={{ fontSize: 'var(--text-base)', fontWeight: 500, color: 'var(--text-secondary)', marginBottom: 4 }}>{title}</div>
    {subtitle && <div className="text-sm">{subtitle}</div>}
  </div>
);

export const Tooltip2 = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 14px', fontSize: 'var(--text-xs)' }}>
      <div style={{ color: 'var(--text-secondary)', marginBottom: 4 }}>{label}</div>
      {payload.map((p, i) => <div key={i} style={{ color: p.color }}>{p.name}: {typeof p.value === 'number' ? (p.value < 2 ? `${(p.value * 100).toFixed(1)}%` : p.value) : p.value}</div>)}
    </div>
  );
};
