import React, { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Brain, Search } from 'lucide-react';
import api from '../utils/api';
import { useSuppliers } from '../hooks';
import { SHAPPanel, RiskGauge, RiskBadge, Skeleton, StatRow } from '../components/common';

export default function ExplainabilityPage() {
  const [globalShap, setGlobalShap]     = useState([]);
  const [globalLoading, setGL]          = useState(true);
  const [selectedId, setSelectedId]     = useState('');
  const [supplierShap, setSupplierShap] = useState(null);
  const [shapLoading, setSL]            = useState(false);
  const [search, setSearch]             = useState('');

  const { suppliers } = useSuppliers({ limit: 100, sortBy: 'risk_score', sortOrder: 'desc' });

  useEffect(() => {
    api.get('/dashboard/shap-global')
      .then(r => setGlobalShap(r.data.features || []))
      .finally(() => setGL(false));
  }, []);

  const loadSupplierShap = async (id) => {
    if (!id) return;
    setSelectedId(id);
    setSupplierShap(null);
    setSL(true);
    try {
      const res = await api.get(`/suppliers/${id}/shap`);
      setSupplierShap(res.data);
    } catch { setSupplierShap(null); }
    finally { setSL(false); }
  };

  const filtered = suppliers.filter(s =>
    !search || s.supplier_name.toLowerCase().includes(search.toLowerCase()) || s.supplier_code.toLowerCase().includes(search.toLowerCase())
  );

  // Global SHAP bar chart data
  const chartData = globalShap.slice(0, 15).map(f => ({
    name: f.feature_label,
    value: parseFloat(f.importance),
    short: f.feature.replace('_rate','').replace('_score','').replace('_avg','').replace('_3m','3m').replace('_6m','6m'),
  }));

  const maxImportance = chartData[0]?.value || 1;

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Explainability Panel</div>
        <div className="page-subtitle">Global SHAP feature importance and per-supplier risk driver analysis</div>
      </div>

      <div className="grid-2 gap-6 mb-6">
        {/* Global SHAP */}
        <div className="card">
          <div className="card-title">Global Feature Importance (SHAP — all suppliers)</div>
          {globalLoading ? <Skeleton height={280} /> : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartData} layout="vertical" margin={{ left: 140, right: 20 }}>
                <XAxis type="number" tick={{ fontSize: 9, fill: 'var(--text-muted)' }} tickLine={false} />
                <YAxis type="category" dataKey="short" tick={{ fontSize: 9, fill: 'var(--text-secondary)' }} tickLine={false} width={140} />
                <Tooltip
                  contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', fontSize: 11 }}
                  formatter={v => [v.toFixed(5), 'Mean |SHAP|']}
                  labelFormatter={l => chartData.find(d=>d.short===l)?.name || l}
                />
                <Bar dataKey="value" radius={[0,3,3,0]}>
                  {chartData.map((_, i) => (
                    <Cell key={i} fill={i < 3 ? 'var(--critical)' : i < 6 ? 'var(--high)' : i < 10 ? 'var(--accent)' : 'var(--border-strong)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
          <div className="text-xs text-muted mt-2">
            Features with the highest mean absolute SHAP value across the entire supplier portfolio. Red = top drivers of risk.
          </div>
        </div>

        {/* Explanation card */}
        <div className="card">
          <div className="card-title">How to Read SHAP Values</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            <div>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>What is SHAP?</div>
              SHAP (SHapley Additive exPlanations) measures how much each feature contributes to pushing a supplier's risk score higher or lower compared to the average prediction.
            </div>
            <div>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>Red bars (↑ risk)</div>
              The feature is pushing this supplier's risk score above average. Example: a delay_rate_3m_avg of 38% when the average is 12% significantly increases predicted risk.
            </div>
            <div>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>Green bars (↓ risk)</div>
              The feature is reducing predicted risk. Example: a high quality_score or low country_risk_score acts as a risk dampener.
            </div>
            <div>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>Contribution %</div>
              The percentage shown is each feature's share of the total absolute SHAP magnitude for that supplier — not the raw SHAP value.
            </div>
          </div>
          <div style={{ marginTop: 20 }}>
            <div className="card-title">Top Global Risk Drivers</div>
            {globalShap.slice(0,5).map((f,i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)', width: 16, color: 'var(--text-muted)', textAlign: 'right' }}>#{i+1}</span>
                  <span className="text-xs" style={{ fontWeight: i < 3 ? 600 : 400, color: i < 3 ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{f.feature_label}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 60, height: 4, background: 'var(--bg-elevated)', borderRadius: 2, overflow: 'hidden' }}>
                    <div style={{ width: `${(f.importance / maxImportance) * 100}%`, height: '100%', background: i < 3 ? 'var(--critical)' : 'var(--accent)', borderRadius: 2 }} />
                  </div>
                  <span className="font-mono text-xs text-muted">{f.importance.toFixed(4)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Per-supplier SHAP */}
      <div className="card">
        <div className="card-title">Per-Supplier SHAP Analysis</div>
        <div className="grid-2 gap-4 mb-4">
          <div style={{ position: 'relative' }}>
            <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input className="input" style={{ paddingLeft: 30 }} placeholder="Search supplier…" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="select" value={selectedId} onChange={e => loadSupplierShap(e.target.value)}>
            <option value="">— Select a supplier —</option>
            {filtered.slice(0,50).map(s => (
              <option key={s.supplier_id} value={s.supplier_id}>
                {s.supplier_code} · {s.supplier_name.slice(0,35)} · {s.risk_category}
              </option>
            ))}
          </select>
        </div>

        {!selectedId && (
          <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
            <Brain size={28} style={{ marginBottom: 10, opacity: 0.4 }} />
            <div className="text-sm text-secondary">Select a supplier above to see their individual SHAP risk driver breakdown</div>
          </div>
        )}

        {selectedId && shapLoading && <Skeleton height={200} />}

        {selectedId && supplierShap && !shapLoading && (
          <div className="grid-2 gap-6">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
                <RiskGauge score={parseFloat(supplierShap.risk_score || 0)} category={supplierShap.risk_category} size={110} />
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>{suppliers.find(s=>s.supplier_id===selectedId)?.supplier_name}</div>
                  <RiskBadge category={supplierShap.risk_category} />
                  <StatRow label="Model Confidence" value={`${((supplierShap.model_confidence||0)*100).toFixed(0)}%`} mono />
                  <StatRow label="Scoring Date"     value={supplierShap.scoring_date || '—'} />
                </div>
              </div>
              <div className="text-xs text-secondary" style={{ padding: 10, background: 'var(--bg-elevated)', borderRadius: 8, lineHeight: 1.7 }}>
                {supplierShap.explanation_text || 'No explanation available.'}
              </div>
            </div>
            <div>
              <div className="card-title">Risk Driver Breakdown</div>
              <SHAPPanel drivers={supplierShap.shap_drivers || []} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
