import React from 'react';
import { useNavigate } from 'react-router-dom';
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { useDashboard } from '../hooks';
import { RiskBadge, CardSkeleton, TrendIcon, Tooltip2 } from '../components/common';

const RISK_COLORS = { Critical: '#EF4444', High: '#F97316', Medium: '#F59E0B', Low: '#10B981' };
const fmt$ = n => n >= 1e9 ? `$${(n/1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n/1e6).toFixed(1)}M` : `$${(n/1e3).toFixed(0)}K`;

export default function DashboardPage() {
  const { summary, trend, clusters, loading } = useDashboard();
  const navigate = useNavigate();

  if (loading) return (
    <div>
      <div className="page-header"><div className="page-title">Executive Dashboard</div></div>
      <div className="grid-4 mb-6">{[...Array(4)].map((_,i) => <CardSkeleton key={i} />)}</div>
      <div className="grid-2">{[...Array(2)].map((_,i) => <CardSkeleton key={i} />)}</div>
    </div>
  );

  const kpis = summary?.kpis || {};
  const trendData = trend.map(t => ({
    month: `${t.period_year}-${String(t.period_month).padStart(2,'0')}`,
    'Delay Rate':  parseFloat(t.avg_delay_rate),
    'Defect Rate': parseFloat(t.avg_defect_rate),
    'Performance': parseFloat(t.avg_performance_score),
  }));
  const pieData = (summary?.spend_by_risk || []).map(r => ({ name: r.risk_category, value: parseInt(r.supplier_count) }));

  return (
    <div>
      <div className="page-header flex justify-between items-center">
        <div>
          <div className="page-title">Executive Dashboard</div>
          <div className="page-subtitle">Portfolio risk intelligence — live</div>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => navigate('/reports')}>Generate Report</button>
      </div>

      <div className="grid-4 mb-6">
        <div className="kpi-card critical">
          <div className="kpi-label">Critical Suppliers</div>
          <div className="kpi-value text-critical">{kpis.critical_suppliers ?? '—'}</div>
          <div className="kpi-sub">Require immediate action</div>
        </div>
        <div className="kpi-card warning">
          <div className="kpi-label">High Risk</div>
          <div className="kpi-value text-high">{kpis.high_risk_suppliers ?? '—'}</div>
          <div className="kpi-sub">Close monitoring required</div>
        </div>
        <div className="kpi-card accent">
          <div className="kpi-label">Spend at Risk</div>
          <div className="kpi-value">{kpis.spend_at_risk_usd ? fmt$(kpis.spend_at_risk_usd) : '—'}</div>
          <div className="kpi-sub">Critical + High suppliers</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Portfolio Risk Score</div>
          <div className="kpi-value">{kpis.avg_portfolio_risk ? (kpis.avg_portfolio_risk*100).toFixed(1) : '—'}</div>
          <div className="kpi-sub">Across {kpis.total_active_suppliers} suppliers</div>
        </div>
      </div>

      <div className="grid-4 mb-6">
        <div className="kpi-card"><div className="kpi-label">Open Alerts</div><div className="kpi-value" style={{fontSize:'var(--text-2xl)'}}>{summary?.alerts?.open_alerts ?? '—'}</div></div>
        <div className="kpi-card"><div className="kpi-label">Single Source at Risk</div><div className="kpi-value text-high" style={{fontSize:'var(--text-2xl)'}}>{kpis.single_source_at_risk ?? '—'}</div></div>
        <div className="kpi-card"><div className="kpi-label">Actively Worsening</div><div className="kpi-value" style={{fontSize:'var(--text-2xl)'}}>{kpis.suppliers_worsening ?? '—'}</div></div>
        <div className="kpi-card success"><div className="kpi-label">Low Risk</div><div className="kpi-value text-low" style={{fontSize:'var(--text-2xl)'}}>{kpis.low_risk_suppliers ?? '—'}</div></div>
      </div>

      <div className="grid-2 mb-6">
        <div className="card">
          <div className="card-title">Portfolio Risk Trend — 2023–2024</div>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={trendData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="month" tick={{fontSize:10,fill:'var(--text-muted)'}} tickLine={false} interval={3} />
              <YAxis tick={{fontSize:10,fill:'var(--text-muted)'}} tickLine={false} tickFormatter={v=>`${(v*100).toFixed(0)}%`} />
              <Tooltip content={<Tooltip2 />} />
              <Line type="monotone" dataKey="Delay Rate"  stroke="#F97316" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="Defect Rate" stroke="#EF4444" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="Performance" stroke="#10B981" strokeWidth={2} dot={false} strokeDasharray="4 2" />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="card">
          <div className="card-title">Risk Distribution</div>
          <div className="flex items-center gap-4" style={{height:220}}>
            <ResponsiveContainer width="55%" height={220}>
              <PieChart>
                <Pie data={pieData} cx="50%" cy="50%" innerRadius={52} outerRadius={78} dataKey="value" paddingAngle={3}>
                  {pieData.map(e => <Cell key={e.name} fill={RISK_COLORS[e.name]||'#0EA5E9'} />)}
                </Pie>
                <Tooltip contentStyle={{background:'var(--bg-elevated)',border:'1px solid var(--border)',fontSize:11}} />
              </PieChart>
            </ResponsiveContainer>
            <div style={{flex:1,display:'flex',flexDirection:'column',gap:8}}>
              {pieData.map(d => (
                <div key={d.name} className="flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <div style={{width:8,height:8,borderRadius:'50%',background:RISK_COLORS[d.name]}} />
                    <span className="text-xs text-secondary">{d.name}</span>
                  </div>
                  <span className="text-xs font-mono">{d.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid-2-1">
        <div className="card">
          <div className="card-title">Risk by Industry</div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={summary?.industry_breakdown||[]} layout="vertical" margin={{left:110}}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
              <XAxis type="number" tick={{fontSize:9,fill:'var(--text-muted)'}} tickLine={false} tickFormatter={v=>`${(v*100).toFixed(0)}%`} domain={[0,0.8]} />
              <YAxis type="category" dataKey="industry" tick={{fontSize:9,fill:'var(--text-secondary)'}} tickLine={false} width={110} />
              <Tooltip contentStyle={{background:'var(--bg-elevated)',border:'1px solid var(--border)',fontSize:11}} formatter={v=>[`${(v*100).toFixed(1)}%`,'Avg Risk']} />
              <Bar dataKey="avg_risk_score" fill="var(--accent)" radius={[0,3,3,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="card">
          <div className="card-title">Top Worsening</div>
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            {(summary?.top_worsening||[]).map(s => (
              <div key={s.supplier_id} className="flex justify-between items-center"
                style={{padding:'8px 10px',background:'var(--bg-elevated)',borderRadius:8,cursor:'pointer'}}
                onClick={() => navigate(`/suppliers/${s.supplier_id}`)}>
                <div>
                  <div className="text-sm" style={{fontWeight:500}}>{s.supplier_name}</div>
                  <div className="text-xs text-muted">{s.country_code} · {s.industry}</div>
                </div>
                <div className="flex items-center gap-2"><RiskBadge category={s.risk_category} /><TrendIcon direction="Worsening" /></div>
              </div>
            ))}
            {!(summary?.top_worsening?.length) && <p className="text-sm text-muted">No worsening suppliers</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
