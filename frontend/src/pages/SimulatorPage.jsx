import React, { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import { Zap, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { RiskBadge, Skeleton } from '../components/common';

const SCENARIOS = [
  { type:'SupplierFailure',     icon:'💥', label:'Supplier Failure',    desc:'3× delay rate, capacity collapse, compliance drop.' },
  { type:'PortClosure',         icon:'🚢', label:'Port Closure',        desc:'Shipping delays spike, lead times increase 80%.' },
  { type:'TradeRestriction',    icon:'⚖️', label:'Trade Restriction',   desc:'Tariffs or export restrictions on source country.' },
  { type:'CountryRiskIncrease', icon:'🌍', label:'Country Risk Spike',  desc:'Political instability raises country risk score +25%.' },
  { type:'LeadTimeIncrease',    icon:'⏱️', label:'Lead Time Surge',     desc:'Supply chain congestion — lead times increase 50%.' },
  { type:'CurrencyShock',       icon:'💱', label:'Currency Shock',      desc:'Currency collapse — price volatility spikes.' },
  { type:'NaturalDisaster',     icon:'🌊', label:'Natural Disaster',    desc:'Earthquake or flood disrupts production and logistics.' },
];

const REGIONS = [
  { label:'China (CN)',                    codes:['CN'] },
  { label:'South Asia (IN, PK, BD)',       codes:['IN','PK','BD'] },
  { label:'Southeast Asia (VN,TH,MY,ID)', codes:['VN','TH','MY','ID'] },
  { label:'Russia & Ukraine (RU, UA)',     codes:['RU','UA'] },
  { label:'Western Europe (DE,FR,GB,NL)', codes:['DE','FR','GB','NL'] },
  { label:'Middle East (SA, AE)',          codes:['SA','AE'] },
];

const fmt$ = n => n>=1e9?`$${(n/1e9).toFixed(1)}B`:n>=1e6?`$${(n/1e6).toFixed(1)}M`:`$${(n/1e3).toFixed(0)}K`;

export default function SimulatorPage() {
  const [scenario, setScenario] = useState(null);
  const [region,   setRegion]   = useState(null);
  const [name,     setName]     = useState('');
  const [running,  setRunning]  = useState(false);
  const [result,   setResult]   = useState(null);
  const [history,  setHistory]  = useState([]);

  useEffect(() => { api.get('/simulations').then(r=>setHistory(r.data.simulations||[])).catch(()=>{}); }, []);

  const run = async () => {
    if (!scenario) return toast.error('Select a scenario type');
    if (!region)   return toast.error('Select an affected region');
    setRunning(true); setResult(null);
    try {
      const res = await api.post('/simulations', {
        name: name || `${scenario} — ${region.label}`,
        type: scenario,
        affected_country_codes: region.codes,
      });
      setResult(res.data);
      toast.success(`Complete — ${res.data.suppliers_analyzed} suppliers analyzed`);
      api.get('/simulations').then(r=>setHistory(r.data.simulations||[])).catch(()=>{});
    } catch (e) { toast.error(e.response?.data?.error||'Simulation failed'); }
    finally { setRunning(false); }
  };

  const chartData = result?.supplier_results
    ?.filter(r=>r.risk_delta>0.01)
    .sort((a,b)=>b.risk_delta-a.risk_delta)
    .slice(0,15)
    .map(r=>({ name:r.supplier_id?.slice(0,8), delta:parseFloat(r.risk_delta), escalated:r.escalated_to_critical })) || [];

  return (
    <div>
      <div className="page-header">
        <div className="page-title">What-If Simulator</div>
        <div className="page-subtitle">Model supply chain disruption impact across your supplier portfolio</div>
      </div>

      <div className="grid-2-1 gap-6">
        <div style={{display:'flex',flexDirection:'column',gap:16}}>
          <div className="card">
            <div className="card-title">1. Select Scenario</div>
            <div className="grid-3" style={{gap:10}}>
              {SCENARIOS.map(s=>(
                <div key={s.type} className={`scenario-card${scenario===s.type?' selected':''}`} onClick={()=>setScenario(s.type)}>
                  <div style={{fontSize:22,marginBottom:6}}>{s.icon}</div>
                  <div className="text-xs" style={{fontWeight:600,marginBottom:4}}>{s.label}</div>
                  <div style={{fontSize:10,color:'var(--text-muted)',lineHeight:1.4}}>{s.desc}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-title">2. Select Region</div>
            <div style={{display:'flex',flexDirection:'column',gap:8}}>
              {REGIONS.map(r=>(
                <div key={r.label}
                  style={{padding:'10px 14px',borderRadius:8,cursor:'pointer',transition:'all .15s ease',
                    background:region?.label===r.label?'var(--accent-bg)':'var(--bg-elevated)',
                    border:`1px solid ${region?.label===r.label?'var(--accent)':'var(--border)'}`,
                    fontSize:'var(--text-sm)',color:region?.label===r.label?'var(--accent)':'var(--text-secondary)'}}
                  onClick={()=>setRegion(r)}>{r.label}
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-title">3. Name & Run</div>
            <input className="input mb-4" placeholder="Simulation name (optional)" value={name} onChange={e=>setName(e.target.value)} />
            <button className="btn btn-primary w-full" style={{justifyContent:'center',padding:12}} onClick={run} disabled={running}>
              <Zap size={15}/>{running?'Running…':'Run Simulation'}
            </button>
            {running && <div className="text-xs text-muted mt-2" style={{textAlign:'center'}}>Scoring suppliers via ML model (~10-20s)…</div>}
          </div>
        </div>

        <div style={{display:'flex',flexDirection:'column',gap:16}}>
          {!result && !running && (
            <div className="card" style={{textAlign:'center',padding:48}}>
              <Zap size={32} style={{color:'var(--text-muted)',marginBottom:12,opacity:.4}}/>
              <div className="text-sm text-secondary">Configure a scenario and click Run to see impact analysis</div>
            </div>
          )}
          {running && <Skeleton height={200}/>}

          {result && (
            <>
              <div className="grid-2" style={{gap:10}}>
                <div className="kpi-card critical">
                  <div className="kpi-label">Escalated to Critical</div>
                  <div className="kpi-value text-critical" style={{fontSize:'var(--text-2xl)'}}>{result.summary?.suppliers_escalated_to_critical??0}</div>
                </div>
                <div className="kpi-card warning">
                  <div className="kpi-label">Spend at Risk</div>
                  <div className="kpi-value" style={{fontSize:'var(--text-2xl)'}}>{fmt$(result.summary?.total_spend_at_risk_usd||0)}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Avg Risk Delta</div>
                  <div className="kpi-value text-high" style={{fontSize:'var(--text-2xl)'}}>+{((result.summary?.avg_risk_delta||0)*100).toFixed(1)}%</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Suppliers Analyzed</div>
                  <div className="kpi-value" style={{fontSize:'var(--text-2xl)'}}>{result.suppliers_analyzed}</div>
                </div>
              </div>

              {chartData.length>0 && (
                <div className="card">
                  <div className="card-title">Risk Delta — Top 15 Most Impacted</div>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={chartData} layout="vertical" margin={{left:60}}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false}/>
                      <XAxis type="number" tick={{fontSize:9,fill:'var(--text-muted)'}} tickLine={false}/>
                      <YAxis type="category" dataKey="name" tick={{fontSize:9,fill:'var(--text-secondary)'}} tickLine={false}/>
                      <Tooltip contentStyle={{background:'var(--bg-elevated)',border:'1px solid var(--border)',fontSize:11}} formatter={v=>[v.toFixed(3),'Risk Increase']}/>
                      <Bar dataKey="delta" radius={[0,3,3,0]}>
                        {chartData.map((e,i)=><Cell key={i} fill={e.escalated?'var(--critical)':'var(--high)'}/>)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {result.summary?.newly_critical_supplier_ids?.length>0 && (
                <div className="card" style={{borderColor:'var(--critical-dim)',background:'var(--critical-bg)'}}>
                  <div className="flex items-center gap-2 mb-2">
                    <AlertTriangle size={14} style={{color:'var(--critical)'}}/>
                    <div className="card-title" style={{color:'var(--critical)',marginBottom:0}}>{result.summary.newly_critical_supplier_ids.length} Suppliers Escalated to Critical</div>
                  </div>
                  <div className="flex gap-2 mt-2" style={{flexWrap:'wrap'}}>
                    {result.summary.newly_critical_supplier_ids.slice(0,8).map(id=>(
                      <span key={id} style={{fontSize:10,padding:'2px 8px',background:'var(--critical-bg)',color:'var(--critical)',border:'1px solid var(--critical-dim)',borderRadius:4,fontFamily:'var(--font-mono)'}}>
                        {id.slice(0,8)}…
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {history.length>0 && (
            <div className="card">
              <div className="card-title">Recent Simulations</div>
              {history.slice(0,5).map(h=>(
                <div key={h.simulation_id} style={{padding:'8px 0',borderBottom:'1px solid var(--border)'}}>
                  <div className="text-sm" style={{fontWeight:500}}>{h.simulation_name}</div>
                  <div className="text-xs text-muted">{h.simulation_type} · {h.num_suppliers_affected} suppliers{h.total_spend_at_risk_usd?` · ${fmt$(h.total_spend_at_risk_usd)} at risk`:''}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
