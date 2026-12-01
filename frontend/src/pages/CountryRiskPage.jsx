import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, CartesianGrid } from 'recharts';
import { Globe, AlertTriangle, ShieldAlert } from 'lucide-react';
import api from '../utils/api';
import { RiskBadge, Skeleton, StatRow } from '../components/common';

const riskColor = r =>
  r >= 0.7 ? 'var(--critical)' :
  r >= 0.5 ? 'var(--high)' :
  r >= 0.3 ? 'var(--medium)' : 'var(--low)';

export default function CountryRiskPage() {
  const navigate = useNavigate();
  const [countries, setCountries]   = useState([]);
  const [geoEvents, setGeoEvents]   = useState([]);
  const [selected,  setSelected]    = useState(null);
  const [detail,    setDetail]      = useState(null);
  const [loading,   setLoading]     = useState(true);
  const [detailLoading, setDL]      = useState(false);

  useEffect(() => {
    Promise.all([
      api.get('/dashboard/country-risk'),
      api.get('/geo/events'),
    ]).then(([c, g]) => {
      setCountries(c.data.countries || []);
      setGeoEvents(g.data.events || []);
    }).finally(() => setLoading(false));
  }, []);

  const selectCountry = async (code) => {
    setSelected(code);
    setDetail(null);
    setDL(true);
    try {
      const res = await api.get(`/geo/country/${code}`);
      setDetail(res.data);
    } catch { setDetail(null); }
    finally { setDL(false); }
  };

  const fmt$ = n => n >= 1e9 ? `$${(n/1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n/1e6).toFixed(1)}M` : `$${(n/1e3).toFixed(0)}K`;

  // Top 20 countries by composite risk for the bar chart
  const chartData = [...countries]
    .sort((a, b) => parseFloat(b.composite_country_risk) - parseFloat(a.composite_country_risk))
    .slice(0, 20)
    .map(c => ({
      code:    c.country_code,
      risk:    parseFloat(c.composite_country_risk),
      suppliers: parseInt(c.supplier_count) || 0,
    }));

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Country Risk Intelligence</div>
        <div className="page-subtitle">Geopolitical risk exposure across {countries.length} countries in your supply base</div>
      </div>

      {/* Active geopolitical events banner */}
      {geoEvents.length > 0 && (
        <div style={{ marginBottom: 24, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 4 }}>
            Active Geopolitical Events
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {geoEvents.map(e => (
              <div key={e.geo_event_id} style={{ padding: '8px 14px', background: 'var(--critical-bg)', border: '1px solid var(--critical-dim)', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldAlert size={12} style={{ color: 'var(--critical)', flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--critical)' }}>{e.event_name}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    {e.event_type} · +{(e.risk_score_delta * 100).toFixed(0)} risk pts ·
                    {e.affected_supplier_count} suppliers · {fmt$(e.spend_exposure_usd)} exposure
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid-2-1 gap-6">
        {/* Left: chart + country table */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Bar chart */}
          <div className="card">
            <div className="card-title">Composite Country Risk Score — Top 20</div>
            {loading ? <Skeleton height={220} /> : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={chartData} margin={{ left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="code" tick={{ fontSize: 9, fill: 'var(--text-muted)' }} tickLine={false} />
                  <YAxis domain={[0, 1]} tick={{ fontSize: 9, fill: 'var(--text-muted)' }} tickLine={false} tickFormatter={v => `${(v*100).toFixed(0)}`} />
                  <Tooltip
                    contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', fontSize: 11 }}
                    formatter={(v, n) => [`${(v*100).toFixed(1)}`, n === 'risk' ? 'Risk Score' : n]}
                  />
                  <Bar dataKey="risk" radius={[3,3,0,0]} onClick={d => selectCountry(d.code)}
                    fill="var(--accent)"
                    label={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
            <div className="text-xs text-muted mt-2" style={{ textAlign: 'center' }}>Click a bar to view country details</div>
          </div>

          {/* Country table */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <div className="card-title" style={{ marginBottom: 0 }}>All Countries in Supply Base</div>
            </div>
            <div style={{ overflowX: 'auto', maxHeight: 400, overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Country</th>
                    <th>Region</th>
                    <th>Risk Score</th>
                    <th>Suppliers</th>
                    <th>Spend Exposure</th>
                    <th>Critical</th>
                    <th>Sanctions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && [...Array(8)].map((_,i) => (
                    <tr key={i}><td colSpan={7}><Skeleton height={14} /></td></tr>
                  ))}
                  {!loading && [...countries]
                    .sort((a,b) => parseFloat(b.composite_country_risk) - parseFloat(a.composite_country_risk))
                    .map(c => (
                      <tr key={c.country_code} onClick={() => selectCountry(c.country_code)}
                        style={{ background: selected === c.country_code ? 'var(--accent-bg)' : undefined }}>
                        <td>
                          <div style={{ fontWeight: 500, fontSize: 'var(--text-sm)' }}>{c.country_name}</div>
                          <div className="text-xs text-muted font-mono">{c.country_code}</div>
                        </td>
                        <td className="text-xs text-secondary">{c.region}</td>
                        <td>
                          <div className="flex items-center gap-2">
                            <div style={{ width: 50, height: 4, background: 'var(--bg-elevated)', borderRadius: 2, overflow: 'hidden' }}>
                              <div style={{ width: `${parseFloat(c.composite_country_risk)*100}%`, height: '100%', background: riskColor(parseFloat(c.composite_country_risk)), borderRadius: 2 }} />
                            </div>
                            <span className="font-mono text-xs" style={{ color: riskColor(parseFloat(c.composite_country_risk)) }}>
                              {(parseFloat(c.composite_country_risk)*100).toFixed(0)}
                            </span>
                          </div>
                        </td>
                        <td className="font-mono text-xs">{c.supplier_count || 0}</td>
                        <td className="font-mono text-xs">{c.total_spend_usd ? fmt$(c.total_spend_usd) : '—'}</td>
                        <td className="font-mono text-xs" style={{ color: c.critical_suppliers > 0 ? 'var(--critical)' : 'var(--text-muted)' }}>
                          {c.critical_suppliers || 0}
                        </td>
                        <td>
                          {c.active_sanctions && (
                            <span style={{ fontSize: 10, padding: '1px 6px', background: 'var(--critical-bg)', color: 'var(--critical)', borderRadius: 4 }}>Sanctioned</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right: country detail panel */}
        <div>
          {!selected && (
            <div className="card" style={{ textAlign: 'center', padding: 48 }}>
              <Globe size={32} style={{ color: 'var(--text-muted)', marginBottom: 12, opacity: 0.4 }} />
              <div className="text-sm text-secondary">Click a country in the chart or table to view detailed risk analysis</div>
            </div>
          )}

          {selected && detailLoading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Skeleton height={200} />
              <Skeleton height={150} />
            </div>
          )}

          {selected && detail && !detailLoading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Country header */}
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                  <div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-xl)', fontWeight: 700 }}>{detail.country.country_name}</div>
                    <div className="text-xs text-muted">{detail.country.region} · {detail.country.sub_region}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 'var(--text-2xl)', fontWeight: 700, fontFamily: 'var(--font-mono)', color: riskColor(parseFloat(detail.country.base_risk_score)) }}>
                      {(parseFloat(detail.country.base_risk_score)*100).toFixed(0)}
                    </div>
                    <div className="text-xs text-muted">Base Risk</div>
                  </div>
                </div>
                <StatRow label="Political Stability"  value={`${(parseFloat(detail.country.political_stability)*100).toFixed(0)}%`} mono />
                <StatRow label="Logistics Index"      value={`${(parseFloat(detail.country.logistics_index)*100).toFixed(0)}%`} mono />
                <StatRow label="Currency Volatility"  value={`${(parseFloat(detail.country.currency_volatility)*100).toFixed(0)}%`} mono />
                <StatRow label="Active Sanctions"     value={detail.country.active_sanctions ? 'YES' : 'No'} />
                <StatRow label="Active Tariff Flag"   value={detail.country.active_tariff_flag ? 'YES' : 'No'} />
                <StatRow label="Suppliers in Base"    value={detail.suppliers?.length || 0} mono />
              </div>

              {/* Risk history sparkline */}
              {detail.risk_history?.length > 0 && (
                <div className="card">
                  <div className="card-title">Country Risk History</div>
                  <ResponsiveContainer width="100%" height={120}>
                    <LineChart data={detail.risk_history}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="record_date" tick={{ fontSize: 9, fill: 'var(--text-muted)' }} tickLine={false} interval={2} tickFormatter={d => d?.slice(0,7)} />
                      <YAxis domain={[0,1]} tick={{ fontSize: 9, fill: 'var(--text-muted)' }} tickLine={false} tickFormatter={v=>`${(v*100).toFixed(0)}`} />
                      <Tooltip contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', fontSize: 10 }} formatter={v=>[`${(v*100).toFixed(1)}%`,'Risk']} />
                      <Line type="monotone" dataKey="risk_score" stroke="var(--critical)" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* Geo events for this country */}
              {detail.geopolitical_events?.length > 0 && (
                <div className="card">
                  <div className="card-title">Geopolitical Events</div>
                  {detail.geopolitical_events.slice(0,4).map((e,i) => (
                    <div key={i} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <div className="text-xs" style={{ fontWeight: 500 }}>{e.event_name}</div>
                        <div className="text-xs text-muted">{e.event_type} · {e.start_date}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="font-mono text-xs" style={{ color: 'var(--critical)' }}>+{(e.risk_score_delta*100).toFixed(0)} pts</div>
                        <div style={{ fontSize: 10, color: e.is_active ? 'var(--critical)' : 'var(--text-muted)' }}>{e.is_active ? 'Active' : 'Resolved'}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Top suppliers in this country */}
              <div className="card">
                <div className="card-title">Top Suppliers ({detail.suppliers?.length || 0} total)</div>
                {(detail.suppliers || []).slice(0, 6).map(s => (
                  <div key={s.supplier_id} className="flex justify-between items-center"
                    style={{ padding: '7px 0', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                    onClick={() => navigate(`/suppliers/${s.supplier_id}`)}>
                    <div>
                      <div className="text-xs" style={{ fontWeight: 500 }}>{s.supplier_name}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{s.tier} · {s.industry}</div>
                    </div>
                    <RiskBadge category={s.risk_category || 'Low'} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
