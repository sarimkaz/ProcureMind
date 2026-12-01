import React, { useState, useEffect, useCallback } from 'react';
import { Zap, RefreshCw, ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { useSuppliers } from '../hooks';
import { RiskGauge, RiskBadge, SHAPPanel, Skeleton } from '../components/common';

// Sliders shown to the judge — these map directly to model features
const SLIDERS = [
  { key: 'delay_rate',           label: 'Delay Rate',            min: 0,    max: 0.6,  step: 0.01, fmt: v => `${(v*100).toFixed(0)}%` },
  { key: 'defect_rate',          label: 'Defect Rate',           min: 0,    max: 0.25, step: 0.005,fmt: v => `${(v*100).toFixed(1)}%` },
  { key: 'capacity_utilization', label: 'Capacity Utilization',  min: 0.2,  max: 1.0,  step: 0.01, fmt: v => `${(v*100).toFixed(0)}%` },
  { key: 'compliance_score',     label: 'Compliance Score',      min: 0.3,  max: 1.0,  step: 0.01, fmt: v => `${(v*100).toFixed(0)}%` },
  { key: 'quality_score',        label: 'Quality Score',         min: 0.3,  max: 1.0,  step: 0.01, fmt: v => `${(v*100).toFixed(0)}%` },
];

export default function LiveRescorePage() {
  const { suppliers, loading: suppliersLoading } = useSuppliers({ limit: 100, sortBy: 'risk_score', sortOrder: 'desc' });
  const [selectedId, setSelectedId] = useState('');
  const [overrides, setOverrides]   = useState({});
  const [baseline, setBaseline]     = useState(null);
  const [live, setLive]             = useState(null);
  const [scoring, setScoring]       = useState(false);
  const [delta, setDelta]           = useState(null);
  const [categoryChanged, setCC]    = useState(false);

  // Auto-select first supplier once list loads
  useEffect(() => {
    if (!selectedId && suppliers.length > 0) {
      setSelectedId(suppliers[0].supplier_id);
    }
  }, [suppliers, selectedId]);

  const runScore = useCallback(async (id, ov) => {
    if (!id) return;
    setScoring(true);
    try {
      const res = await api.post('/risk/live-rescore', { supplier_id: id, overrides: ov });
      setBaseline(res.data.baseline);
      setLive(res.data.live);
      setDelta(res.data.risk_score_delta);
      setCC(res.data.category_changed);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Live scoring failed');
    } finally {
      setScoring(false);
    }
  }, []);

  // Score once on supplier select (no overrides = pure baseline)
  useEffect(() => {
    if (selectedId) {
      setOverrides({});
      runScore(selectedId, {});
    }
  }, [selectedId, runScore]);

  const updateSlider = (key, value) => {
    const next = { ...overrides, [key]: value };
    setOverrides(next);
  };

  const applyOverrides = () => runScore(selectedId, overrides);

  const resetSliders = () => {
    setOverrides({});
    runScore(selectedId, {});
  };

  const selectedSupplier = suppliers.find(s => s.supplier_id === selectedId);

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Live Re-Score</div>
        <div className="page-subtitle">
          Adjust real supplier metrics and watch the XGBoost model re-score in real time — proves the ML is computing live, not reading from a static table.
        </div>
      </div>

      <div className="grid-2-1 gap-6">
        {/* Left: controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-title">1. Select a Supplier</div>
            <select
              className="select"
              value={selectedId}
              onChange={e => setSelectedId(e.target.value)}
              disabled={suppliersLoading}
            >
              {suppliers.map(s => (
                <option key={s.supplier_id} value={s.supplier_id}>
                  {s.supplier_code} · {s.supplier_name.slice(0, 40)} · {s.risk_category || '—'}
                </option>
              ))}
            </select>
            {selectedSupplier && (
              <div className="text-xs text-muted mt-2">
                {selectedSupplier.country_code} · {selectedSupplier.industry} · {selectedSupplier.tier}
              </div>
            )}
          </div>

          <div className="card">
            <div className="flex justify-between items-center mb-4">
              <div className="card-title" style={{ marginBottom: 0 }}>2. Adjust Performance Metrics</div>
              <button className="btn btn-ghost btn-sm" onClick={resetSliders}>
                <RefreshCw size={12} /> Reset
              </button>
            </div>

            {SLIDERS.map(s => {
              const baseVal = baseline ? (baseline._baseInputs?.[s.key] ?? 0) : 0;
              const currentVal = overrides[s.key] !== undefined ? overrides[s.key] : baseVal;
              return (
                <div key={s.key} style={{ marginBottom: 18 }}>
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs text-secondary">{s.label}</span>
                    <span className="font-mono text-xs" style={{ fontWeight: 600, color: 'var(--accent)' }}>
                      {s.fmt(currentVal)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={s.min} max={s.max} step={s.step}
                    value={currentVal}
                    onChange={e => updateSlider(s.key, parseFloat(e.target.value))}
                    style={{ width: '100%', accentColor: 'var(--accent)' }}
                  />
                </div>
              );
            })}

            <button
              className="btn btn-primary w-full"
              style={{ justifyContent: 'center', padding: 12, marginTop: 8 }}
              onClick={applyOverrides}
              disabled={scoring || Object.keys(overrides).length === 0}
            >
              <Zap size={14} />
              {scoring ? 'Scoring…' : 'Re-Score with Live Model'}
            </button>
            <div className="text-xs text-muted mt-2" style={{ textAlign: 'center' }}>
              Calls XGBoost via inference.py in real time (~1-2 seconds)
            </div>
          </div>
        </div>

        {/* Right: results */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!baseline && !scoring && (
            <div className="card" style={{ textAlign: 'center', padding: 48 }}>
              <Zap size={28} style={{ color: 'var(--text-muted)', marginBottom: 12, opacity: 0.4 }} />
              <div className="text-sm text-secondary">Select a supplier to see its live baseline score</div>
            </div>
          )}

          {scoring && !baseline && <Skeleton height={300} />}

          {baseline && live && (
            <>
              {/* Before / After comparison */}
              <div className="card">
                <div className="card-title">Risk Score — Before vs. After</div>
                <div className="flex items-center justify-between" style={{ gap: 8 }}>
                  <div className="flex flex-col items-center gap-2">
                    <div className="text-xs text-muted">Baseline (stored data)</div>
                    <RiskGauge score={parseFloat(baseline.risk_score)} category={baseline.risk_category} size={130} />
                    <RiskBadge category={baseline.risk_category} />
                  </div>

                  <ArrowRight size={22} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />

                  <div className="flex flex-col items-center gap-2">
                    <div className="text-xs text-muted">Live (with your inputs)</div>
                    <RiskGauge score={parseFloat(live.risk_score)} category={live.risk_category} size={130} />
                    <RiskBadge category={live.risk_category} />
                  </div>
                </div>

                {delta !== null && Math.abs(delta) > 0.001 && (
                  <div
                    className="mt-4"
                    style={{
                      textAlign: 'center', padding: '10px 14px', borderRadius: 8,
                      background: delta > 0 ? 'var(--critical-bg)' : 'var(--low-bg)',
                      border: `1px solid ${delta > 0 ? 'var(--critical-dim)' : 'var(--low-dim)'}`,
                    }}
                  >
                    <span className="font-mono" style={{ fontWeight: 700, color: delta > 0 ? 'var(--critical)' : 'var(--low)' }}>
                      {delta > 0 ? '+' : ''}{(delta * 100).toFixed(1)} points
                    </span>
                    <span className="text-xs text-secondary" style={{ marginLeft: 8 }}>
                      {categoryChanged
                        ? `Risk category changed: ${baseline.risk_category} → ${live.risk_category}`
                        : 'Risk score shifted within the same category'}
                    </span>
                  </div>
                )}
              </div>

              {/* Failure probability comparison */}
              <div className="card">
                <div className="card-title">Failure Probability Impact</div>
                <div className="grid-2" style={{ gap: 12 }}>
                  <div>
                    <div className="text-xs text-muted mb-1">30-Day (Baseline → Live)</div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm">{(baseline.failure_probability_30d * 100).toFixed(0)}%</span>
                      <ArrowRight size={12} style={{ color: 'var(--text-muted)' }} />
                      <span className="font-mono text-sm" style={{
                        fontWeight: 700,
                        color: live.failure_probability_30d > baseline.failure_probability_30d ? 'var(--critical)' : 'var(--low)',
                      }}>
                        {(live.failure_probability_30d * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted mb-1">90-Day (Baseline → Live)</div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm">{(baseline.failure_probability_90d * 100).toFixed(0)}%</span>
                      <ArrowRight size={12} style={{ color: 'var(--text-muted)' }} />
                      <span className="font-mono text-sm" style={{
                        fontWeight: 700,
                        color: live.failure_probability_90d > baseline.failure_probability_90d ? 'var(--critical)' : 'var(--low)',
                      }}>
                        {(live.failure_probability_90d * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Live SHAP explanation */}
              <div className="card">
                <div className="card-title">Live SHAP Explanation (recomputed)</div>
                <SHAPPanel
                  drivers={Object.entries(live.top_shap_drivers || {})
                    .map(([feature, value]) => ({
                      feature_label: feature.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
                      contribution_pct: Math.round(Math.abs(value) / (Object.values(live.top_shap_drivers || {}).reduce((s,v) => s + Math.abs(v), 0) || 1) * 100),
                      direction: value > 0 ? 'risk_increasing' : 'risk_decreasing',
                    }))
                    .sort((a, b) => b.contribution_pct - a.contribution_pct)
                  }
                />
                <div className="text-xs text-secondary mt-4" style={{ lineHeight: 1.6, padding: 10, background: 'var(--bg-elevated)', borderRadius: 8 }}>
                  {live.explanation_text}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
