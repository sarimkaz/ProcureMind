import React, { useState, useEffect } from 'react';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import api from '../utils/api';
import { CardSkeleton, Tooltip2 } from '../components/common';

export default function RiskTrendPage() {
  const [trend,    setTrend]    = useState([]);
  const [clusters, setClusters] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [metric,   setMetric]   = useState('delay');

  useEffect(() => {
    Promise.all([api.get('/dashboard/trend'), api.get('/dashboard/clusters')])
      .then(([t, c]) => { setTrend(t.data.trend || []); setClusters(c.data || []); })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div>
      <div className="page-header"><div className="page-title">Risk Trend Analysis</div></div>
      <div className="grid-2">{[...Array(4)].map((_,i)=><CardSkeleton key={i}/>)}</div>
    </div>
  );

  const metrics = [
    { key: 'delay',       label: 'Delay Rate',        color: '#F97316' },
    { key: 'defect',      label: 'Defect Rate',        color: '#EF4444' },
    { key: 'performance', label: 'Performance Score',  color: '#10B981' },
    { key: 'capacity',    label: 'Capacity Util.',     color: '#0EA5E9' },
  ];

  const chartData = trend.map(t => ({
    month:       `${t.period_year}-${String(t.period_month).padStart(2,'0')}`,
    delay:       parseFloat(t.avg_delay_rate),
    defect:      parseFloat(t.avg_defect_rate),
    performance: parseFloat(t.avg_performance_score),
    capacity:    parseFloat(t.avg_capacity_util),
    suppliers:   parseInt(t.active_suppliers),
  }));

  const withMA = chartData.map((d, i, arr) => {
    const w = arr.slice(Math.max(0, i - 2), i + 1);
    return { ...d, ma: w.reduce((s, x) => s + x[metric], 0) / w.length };
  });

  const active = metrics.find(m => m.key === metric);
  const last = chartData[chartData.length - 1];
  const prev = chartData[chartData.length - 2];
  const mom = last && prev ? ((last[metric] - prev[metric]) / (prev[metric] + 1e-9) * 100).toFixed(1) : null;

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Risk Trend Analysis</div>
        <div className="page-subtitle">Portfolio-level performance — Jan 2023 to Dec 2024</div>
      </div>

      <div className="flex gap-2 mb-6">
        {metrics.map(m => (
          <button key={m.key} className="btn btn-ghost btn-sm"
            style={{ borderColor: metric===m.key?m.color:undefined, color: metric===m.key?m.color:undefined }}
            onClick={() => setMetric(m.key)}>{m.label}
          </button>
        ))}
      </div>

      <div className="card mb-6">
        <div className="flex justify-between items-center mb-4">
          <div className="card-title" style={{marginBottom:0}}>{active.label} — Portfolio Trend</div>
          {mom && (
            <div className="font-mono text-xs" style={{ color: metric==='performance' ? (parseFloat(mom)>0?'var(--low)':'var(--critical)') : (parseFloat(mom)>0?'var(--critical)':'var(--low)') }}>
              MoM: {parseFloat(mom)>0?'+':''}{mom}%
            </div>
          )}
        </div>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={withMA}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="month" tick={{fontSize:10,fill:'var(--text-muted)'}} tickLine={false} interval={1} />
            <YAxis tick={{fontSize:10,fill:'var(--text-muted)'}} tickLine={false} tickFormatter={v=>`${(v*100).toFixed(1)}%`} />
            <Tooltip content={<Tooltip2 />} />
            <Line type="monotone" dataKey={metric} stroke={active.color} strokeWidth={2} dot={{r:2,fill:active.color}} name={active.label} />
            <Line type="monotone" dataKey="ma" stroke={active.color} strokeWidth={1.5} dot={false} strokeDasharray="5 3" name="3M Moving Avg" opacity={0.55} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="grid-2 mb-6">
        <div className="card">
          <div className="card-title">All Metrics Overlay</div>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="month" tick={{fontSize:9,fill:'var(--text-muted)'}} tickLine={false} interval={2} />
              <YAxis tick={{fontSize:9,fill:'var(--text-muted)'}} tickLine={false} tickFormatter={v=>`${(v*100).toFixed(0)}%`} />
              <Tooltip content={<Tooltip2 />} />
              <Legend wrapperStyle={{fontSize:10,color:'var(--text-secondary)'}} />
              <Line type="monotone" dataKey="delay"       stroke="#F97316" strokeWidth={1.5} dot={false} name="Delay" />
              <Line type="monotone" dataKey="defect"      stroke="#EF4444" strokeWidth={1.5} dot={false} name="Defect" />
              <Line type="monotone" dataKey="performance" stroke="#10B981" strokeWidth={1.5} dot={false} name="Performance" />
              <Line type="monotone" dataKey="capacity"    stroke="#0EA5E9" strokeWidth={1.5} dot={false} name="Capacity" />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="card">
          <div className="card-title">Avg Risk by Segment</div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={clusters} layout="vertical" margin={{left:120}}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
              <XAxis type="number" tick={{fontSize:9,fill:'var(--text-muted)'}} tickLine={false} domain={[0,1]} tickFormatter={v=>`${(v*100).toFixed(0)}`} />
              <YAxis type="category" dataKey="cluster_label" tick={{fontSize:9,fill:'var(--text-secondary)'}} tickLine={false} width={120} />
              <Tooltip contentStyle={{background:'var(--bg-elevated)',border:'1px solid var(--border)',fontSize:11}} formatter={v=>[`${(v*100).toFixed(1)}%`,'Avg Risk']} />
              <Bar dataKey="avg_risk_score" fill="var(--accent)" radius={[0,3,3,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <div className="card-title">Monthly Summary Table</div>
        <div style={{overflowX:'auto'}}>
          <table className="data-table">
            <thead>
              <tr><th>Month</th><th>Delay Rate</th><th>Defect Rate</th><th>Performance</th><th>Capacity Util.</th><th>Active Suppliers</th></tr>
            </thead>
            <tbody>
              {[...chartData].reverse().slice(0,12).map(r=>(
                <tr key={r.month}>
                  <td className="font-mono text-xs">{r.month}</td>
                  <td className="font-mono" style={{color:r.delay>0.15?'var(--critical)':r.delay>0.10?'var(--high)':'var(--low)'}}>{(r.delay*100).toFixed(2)}%</td>
                  <td className="font-mono" style={{color:r.defect>0.06?'var(--critical)':r.defect>0.03?'var(--medium)':'var(--low)'}}>{(r.defect*100).toFixed(2)}%</td>
                  <td className="font-mono" style={{color:r.performance>0.75?'var(--low)':r.performance>0.55?'var(--medium)':'var(--critical)'}}>{(r.performance*100).toFixed(1)}%</td>
                  <td className="font-mono">{(r.capacity*100).toFixed(1)}%</td>
                  <td className="font-mono">{r.suppliers?.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
