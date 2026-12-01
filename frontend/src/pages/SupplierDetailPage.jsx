import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { ArrowLeft, AlertTriangle, ExternalLink } from 'lucide-react';
import ReactFlow, { Background, Controls } from 'reactflow';
import 'reactflow/dist/style.css';
import { useSupplierDetail } from '../hooks';
import { RiskBadge, RiskGauge, TrendIcon, SHAPPanel, StatRow, Skeleton, Tooltip2 } from '../components/common';

const TABS = ['Overview', 'Performance', 'Explainability', 'Alternatives', 'Dependencies'];
const RISK_COLORS = { Critical: '#EF4444', High: '#F97316', Medium: '#F59E0B', Low: '#10B981' };

export default function SupplierDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { supplier: s, history, events, alternatives, shap, deps, loading, error, loadDeps } = useSupplierDetail(id);
  const [tab, setTab] = useState('Overview');

  if (loading) return (
    <div>
      <button className="btn btn-ghost btn-sm mb-4" onClick={() => navigate(-1)}><ArrowLeft size={14} /> Back</button>
      <div className="grid-2 gap-4"><Skeleton height={300} /><Skeleton height={300} /></div>
    </div>
  );

  if (error || !s) return (
    <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
      <AlertTriangle size={32} style={{ marginBottom: 12 }} />
      <div>{error || 'Supplier not found'}</div>
      <button className="btn btn-ghost mt-4" onClick={() => navigate(-1)}>Go Back</button>
    </div>
  );

  const fmt$ = n => n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${(n / 1e3).toFixed(0)}K`;

  const chartData = history.map(h => ({
    month: `${h.period_year}-${String(h.period_month).padStart(2, '0')}`,
    delay: parseFloat(h.delay_rate),
    defect: parseFloat(h.defect_rate),
    performance: parseFloat(h.composite_performance_score),
  }));

  // React Flow graph
  const buildGraph = () => {
    if (!deps) return { nodes: [], edges: [] };
    const nodes = [
      {
        id: s.supplier_id,
        data: { label: <div style={{ fontSize: 10, fontWeight: 700 }}>{s.supplier_name}<br /><span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{s.supplier_code}</span></div> },
        position: { x: 280, y: 180 },
        style: { background: 'var(--accent-bg)', border: '2px solid var(--accent)', borderRadius: 8, padding: '8px 12px', color: 'var(--text-primary)', minWidth: 130 },
      },
      ...(deps.downstream || []).map((d, i) => ({
        id: d.connected_supplier_id,
        data: { label: <div style={{ fontSize: 9 }}><div style={{ fontWeight: 600 }}>{d.connected_name?.slice(0, 22)}</div><div style={{ color: 'var(--text-muted)' }}>{d.connected_country} · {d.connected_tier}</div></div> },
        position: { x: 580, y: 40 + i * 100 },
        style: { background: 'var(--bg-elevated)', border: `1px solid ${RISK_COLORS[d.connected_risk_category] || 'var(--border)'}`, borderRadius: 8, padding: '8px 12px', color: 'var(--text-primary)', minWidth: 120 },
      })),
      ...(deps.upstream || []).map((u, i) => ({
        id: u.connected_supplier_id,
        data: { label: <div style={{ fontSize: 9 }}><div style={{ fontWeight: 600 }}>{u.connected_name?.slice(0, 22)}</div><div style={{ color: 'var(--text-muted)' }}>{u.connected_country} · {u.connected_tier}</div></div> },
        position: { x: -20, y: 40 + i * 100 },
        style: { background: 'var(--bg-elevated)', border: `1px solid ${RISK_COLORS[u.connected_risk_category] || 'var(--border)'}`, borderRadius: 8, padding: '8px 12px', color: 'var(--text-primary)', minWidth: 120 },
      })),
    ];
    const edges = [
      ...(deps.downstream || []).map(d => ({
        id: `d-${d.connected_supplier_id}`, source: s.supplier_id, target: d.connected_supplier_id,
        style: { stroke: d.is_critical_path ? 'var(--critical)' : 'var(--border-strong)', strokeWidth: d.is_critical_path ? 2 : 1 },
        label: d.dependency_type, labelStyle: { fontSize: 8, fill: 'var(--text-muted)' },
      })),
      ...(deps.upstream || []).map(u => ({
        id: `u-${u.connected_supplier_id}`, source: u.connected_supplier_id, target: s.supplier_id,
        style: { stroke: 'var(--border-strong)' },
      })),
    ];
    return { nodes, edges };
  };

  const { nodes, edges } = buildGraph();

  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <button className="btn btn-ghost btn-sm" onClick={() => navigate(-1)}><ArrowLeft size={14} /></button>
        <div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-xl)', fontWeight: 700 }}>{s.supplier_name}</div>
          <div className="text-xs text-muted">{s.supplier_code} · {s.country_name} · {s.industry}</div>
        </div>
        <div className="flex items-center gap-2" style={{ marginLeft: 'auto' }}>
          <RiskBadge category={s.risk_category} />
          <TrendIcon direction={s.trend_direction} />
          {s.is_single_source && <span style={{ fontSize: 10, padding: '2px 8px', background: 'var(--medium-bg)', color: 'var(--medium)', border: '1px solid var(--medium-dim)', borderRadius: 'var(--radius-full)' }}>Single Source</span>}
          {s.is_strategic && <span style={{ fontSize: 10, padding: '2px 8px', background: 'var(--accent-bg)', color: 'var(--accent)', border: '1px solid var(--accent-dim)', borderRadius: 'var(--radius-full)' }}>Strategic</span>}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4" style={{ borderBottom: '1px solid var(--border)' }}>
        {TABS.map(t => (
          <button key={t} className="btn btn-ghost btn-sm"
            style={{ borderRadius: '6px 6px 0 0', borderBottom: 'none', background: tab === t ? 'var(--bg-elevated)' : 'transparent', color: tab === t ? 'var(--accent)' : 'var(--text-secondary)', borderColor: tab === t ? 'var(--border)' : 'transparent' }}
            onClick={() => { setTab(t); if (t === 'Dependencies') loadDeps(); }}>
            {t}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === 'Overview' && (
        <div className="grid-2 gap-4">
          <div className="card flex flex-col items-center gap-4">
            <RiskGauge score={parseFloat(s.risk_score || 0)} category={s.risk_category} size={150} />
            <div className="w-full">
              <StatRow label="Failure Prob (30d)" value={`${(s.failure_probability_30d * 100).toFixed(1)}%`} mono />
              <StatRow label="Failure Prob (90d)" value={`${(s.failure_probability_90d * 100).toFixed(1)}%`} mono />
              <StatRow label="Model Confidence"   value={`${((s.model_confidence || 0) * 100).toFixed(0)}%`} mono />
              <StatRow label="Trend"              value={s.trend_direction} />
              <StatRow label="Open Alerts"        value={s.open_alert_count} />
            </div>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', padding: 10, background: 'var(--bg-elevated)', borderRadius: 8, lineHeight: 1.6 }}>
              {s.explanation_text || 'No model explanation available.'}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="card">
              <div className="card-title">Supplier Profile</div>
              <StatRow label="Country"          value={`${s.country_name} (${s.country_code})`} />
              <StatRow label="Industry"         value={s.industry} />
              <StatRow label="Tier"             value={s.tier} />
              <StatRow label="Annual Spend"     value={fmt$(s.annual_spend_usd)} mono />
              <StatRow label="Dependency Score" value={`${(s.dependency_score * 100).toFixed(0)}%`} mono />
              <StatRow label="Lead Time (avg)"  value={`${parseFloat(s.lead_time_days_avg).toFixed(0)} days`} mono />
              <StatRow label="Country Risk"     value={(s.country_risk_score * 100).toFixed(0)} mono />
              <StatRow label="Cluster"          value={s.cluster_label || '—'} />
            </div>
            <div className="card">
              <div className="card-title">Recent Risk Events</div>
              {events.length === 0 && <p className="text-sm text-muted">No risk events recorded</p>}
              {events.slice(0, 4).map(e => (
                <div key={e.event_id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div className="text-xs" style={{ fontWeight: 500 }}>{e.event_type}</div>
                    <div className="text-xs text-muted">{e.event_date}</div>
                  </div>
                  <RiskBadge category={e.severity} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Performance */}
      {tab === 'Performance' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-title">Delay Rate & Defect Rate — 24 Months</div>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" tick={{ fontSize: 9, fill: 'var(--text-muted)' }} tickLine={false} interval={2} />
                <YAxis tick={{ fontSize: 9, fill: 'var(--text-muted)' }} tickLine={false} tickFormatter={v => `${(v * 100).toFixed(0)}%`} />
                <Tooltip content={<Tooltip2 />} />
                <Line type="monotone" dataKey="delay"  stroke="#F97316" strokeWidth={2} dot={false} name="Delay Rate" />
                <Line type="monotone" dataKey="defect" stroke="#EF4444" strokeWidth={2} dot={false} name="Defect Rate" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="card">
            <div className="card-title">Composite Performance Score</div>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" tick={{ fontSize: 9, fill: 'var(--text-muted)' }} tickLine={false} interval={2} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 9, fill: 'var(--text-muted)' }} tickLine={false} tickFormatter={v => `${(v * 100).toFixed(0)}%`} />
                <Tooltip content={<Tooltip2 />} />
                <Line type="monotone" dataKey="performance" stroke="#10B981" strokeWidth={2} dot={false} name="Performance" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Explainability */}
      {tab === 'Explainability' && (
        <div className="grid-2 gap-4">
          <div className="card">
            <div className="card-title">SHAP Risk Drivers (Top 10)</div>
            <SHAPPanel drivers={shap?.shap_drivers || []} />
          </div>
          <div className="card">
            <div className="card-title">Model Explanation</div>
            <div className="text-sm text-secondary" style={{ lineHeight: 1.8, marginBottom: 16 }}>{shap?.explanation_text || s.explanation_text || 'No explanation available.'}</div>
            <StatRow label="Risk Score"      value={(parseFloat(s.risk_score || 0) * 100).toFixed(1)} mono />
            <StatRow label="Risk Category"   value={s.risk_category} />
            <StatRow label="Model Version"   value="v1.0" mono />
            <StatRow label="Model Confidence" value={`${((shap?.model_confidence || s.model_confidence || 0) * 100).toFixed(0)}%`} mono />
            <StatRow label="Scoring Date"    value={shap?.scoring_date || '—'} />
          </div>
        </div>
      )}

      {/* Alternatives */}
      {tab === 'Alternatives' && (
        <div>
          <div className="card mb-4" style={{ background: 'var(--accent-bg)', border: '1px solid var(--accent-dim)' }}>
            <div className="text-sm text-secondary">Top recommended alternatives for <strong style={{ color: 'var(--text-primary)' }}>{s.supplier_name}</strong>. Ranked by similarity, risk advantage, and regional diversification.</div>
          </div>
          {alternatives.length === 0 && <p className="text-sm text-muted">No alternative suppliers found for this profile.</p>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {alternatives.map(alt => (
              <div key={alt.recommendation_id} className="card flex justify-between items-start gap-4">
                <div className="flex gap-3 items-start">
                  <div style={{ width: 28, height: 28, background: 'var(--bg-elevated)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--accent)', flexShrink: 0 }}>#{alt.rank}</div>
                  <div>
                    <div style={{ fontWeight: 600, cursor: 'pointer', marginBottom: 2 }} onClick={() => navigate(`/suppliers/${alt.alternative_supplier_id}`)}>
                      {alt.supplier_name} <ExternalLink size={11} style={{ verticalAlign: 'middle', color: 'var(--text-muted)' }} />
                    </div>
                    <div className="text-xs text-muted mb-2">{alt.country_name} · {alt.industry} · {alt.tier}</div>
                    <div className="text-xs text-secondary">{alt.recommendation_reason}</div>
                    <div className="flex gap-2 mt-2" style={{ flexWrap: 'wrap' }}>
                      {alt.industry_match && <span style={{ fontSize: 10, padding: '1px 6px', background: 'var(--low-bg)', color: 'var(--low)', borderRadius: 4 }}>Industry Match</span>}
                      {alt.risk_score_better && <span style={{ fontSize: 10, padding: '1px 6px', background: 'var(--low-bg)', color: 'var(--low)', borderRadius: 4 }}>Lower Risk</span>}
                      {!alt.region_match && <span style={{ fontSize: 10, padding: '1px 6px', background: 'var(--accent-bg)', color: 'var(--accent)', borderRadius: 4 }}>Regional Diversification</span>}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontSize: 'var(--text-xl)', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent)' }}>{(alt.overall_recommendation_score * 100).toFixed(0)}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>Match Score</div>
                  <RiskBadge category={alt.alt_risk_category || 'Low'} />
                  <div className="text-xs text-muted mt-2">~{alt.estimated_onboarding_weeks}w onboarding</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dependencies */}
      {tab === 'Dependencies' && (
        <div className="card" style={{ padding: 0, height: 500 }}>
          {!deps
            ? <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-muted)' }}>Loading dependency graph…</div>
            : (
              <ReactFlow nodes={nodes} edges={edges} fitView style={{ background: 'var(--bg-base)' }}>
                <Background color="var(--border)" gap={20} size={1} />
                <Controls style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }} />
              </ReactFlow>
            )
          }
        </div>
      )}
    </div>
  );
}
