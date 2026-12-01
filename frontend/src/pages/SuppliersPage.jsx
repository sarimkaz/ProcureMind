import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { useSuppliers } from '../hooks';
import { RiskBadge, TrendIcon, Skeleton } from '../components/common';

const INDUSTRIES = ['Electronics','Automotive','Pharmaceuticals','Textiles','Food & Beverage','Chemicals','Machinery','Logistics','Raw Materials','Software & IT'];
const COUNTRIES  = ['CN','IN','US','DE','JP','KR','TW','VN','TH','MY','PK','BD','MX','BR','GB','FR','RU','UA','TR','ZA'];
const fmt$ = n => n >= 1e6 ? `$${(n/1e6).toFixed(1)}M` : `$${(n/1e3).toFixed(0)}K`;

export default function SuppliersPage() {
  const navigate = useNavigate();
  const { suppliers, pagination, loading, filters, updateFilter } = useSuppliers();

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Supplier Intelligence</div>
        <div className="page-subtitle">{pagination ? `${pagination.total.toLocaleString()} suppliers` : 'Loading…'}</div>
      </div>

      <div className="card mb-4">
        <div className="flex gap-3 items-center" style={{flexWrap:'wrap'}}>
          <div style={{position:'relative',flex:'1 1 200px'}}>
            <Search size={13} style={{position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',color:'var(--text-muted)'}} />
            <input className="input" style={{paddingLeft:30}} placeholder="Search name or code…"
              value={filters.search||''} onChange={e=>updateFilter('search',e.target.value)} />
          </div>
          <select className="select" style={{width:130}} value={filters.riskCategory||''} onChange={e=>updateFilter('riskCategory',e.target.value)}>
            <option value="">All Risk Levels</option>
            {['Critical','High','Medium','Low'].map(c=><option key={c}>{c}</option>)}
          </select>
          <select className="select" style={{width:150}} value={filters.industry||''} onChange={e=>updateFilter('industry',e.target.value)}>
            <option value="">All Industries</option>
            {INDUSTRIES.map(i=><option key={i}>{i}</option>)}
          </select>
          <select className="select" style={{width:100}} value={filters.tier||''} onChange={e=>updateFilter('tier',e.target.value)}>
            <option value="">All Tiers</option>
            {['Tier1','Tier2','Tier3'].map(t=><option key={t}>{t}</option>)}
          </select>
          <select className="select" style={{width:95}} value={filters.countryCode||''} onChange={e=>updateFilter('countryCode',e.target.value)}>
            <option value="">All Countries</option>
            {COUNTRIES.map(c=><option key={c}>{c}</option>)}
          </select>
          <button className="btn btn-ghost btn-sm"
            style={{borderColor:filters.isSingleSource?'var(--medium)':undefined,color:filters.isSingleSource?'var(--medium)':undefined}}
            onClick={()=>updateFilter('isSingleSource',filters.isSingleSource?'':'true')}>
            Single Source
          </button>
          <button className="btn btn-ghost btn-sm"
            style={{borderColor:filters.isStrategic?'var(--accent)':undefined,color:filters.isStrategic?'var(--accent)':undefined}}
            onClick={()=>updateFilter('isStrategic',filters.isStrategic?'':'true')}>
            Strategic
          </button>
          <select className="select" style={{width:160,marginLeft:'auto'}} value={filters.sortBy} onChange={e=>updateFilter('sortBy',e.target.value)}>
            <option value="risk_score">Sort: Risk Score</option>
            <option value="annual_spend_usd">Sort: Spend</option>
            <option value="supplier_name">Sort: Name</option>
            <option value="failure_probability_30d">Sort: Fail Prob.</option>
          </select>
          <button className="btn btn-ghost btn-sm" onClick={()=>updateFilter('sortOrder',filters.sortOrder==='desc'?'asc':'desc')}>
            {filters.sortOrder==='desc'?'↓':'↑'}
          </button>
        </div>
      </div>

      <div className="card" style={{padding:0,overflow:'hidden'}}>
        <div style={{overflowX:'auto'}}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Supplier</th><th>Country</th><th>Industry</th><th>Tier</th>
                <th>Risk Score</th><th>Category</th><th>Fail Prob 30d</th>
                <th>Trend</th><th>Annual Spend</th><th>Alerts</th>
              </tr>
            </thead>
            <tbody>
              {loading && [...Array(10)].map((_,i)=>(
                <tr key={i}><td colSpan={10}><Skeleton height={14} /></td></tr>
              ))}
              {!loading && suppliers.map(s => (
                <tr key={s.supplier_id} onClick={()=>navigate(`/suppliers/${s.supplier_id}`)}>
                  <td>
                    <div style={{fontWeight:500,fontSize:'var(--text-sm)'}}>{s.supplier_name}</div>
                    <div className="text-xs text-muted">{s.supplier_code}</div>
                  </td>
                  <td className="font-mono text-xs">{s.country_code}</td>
                  <td className="text-xs text-secondary">{s.industry}</td>
                  <td>
                    <span style={{fontSize:'var(--text-xs)',padding:'2px 8px',background:s.tier==='Tier1'?'var(--accent-bg)':'var(--bg-elevated)',color:s.tier==='Tier1'?'var(--accent)':'var(--text-secondary)',border:'1px solid var(--border)',borderRadius:'var(--radius-full)'}}>
                      {s.tier}
                    </span>
                  </td>
                  <td className="font-mono text-sm" style={{fontWeight:500,color:s.risk_score>0.75?'var(--critical)':s.risk_score>0.5?'var(--high)':s.risk_score>0.25?'var(--medium)':'var(--low)'}}>
                    {s.risk_score?(s.risk_score*100).toFixed(0):'—'}
                  </td>
                  <td><RiskBadge category={s.risk_category||'Low'} /></td>
                  <td className="font-mono text-xs">{s.failure_probability_30d?`${(s.failure_probability_30d*100).toFixed(0)}%`:'—'}</td>
                  <td><TrendIcon direction={s.trend_direction} /></td>
                  <td className="font-mono text-xs">{fmt$(s.annual_spend_usd||0)}</td>
                  <td>
                    {s.open_alert_count>0 && (
                      <span style={{background:'var(--critical-bg)',color:'var(--critical)',padding:'2px 8px',borderRadius:'var(--radius-full)',fontSize:'var(--text-xs)',fontWeight:600}}>
                        {s.open_alert_count}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && !suppliers.length && (
                <tr><td colSpan={10} style={{textAlign:'center',padding:40,color:'var(--text-muted)'}}>No suppliers match your filters</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {pagination && (
          <div className="flex justify-between items-center" style={{padding:'12px 16px',borderTop:'1px solid var(--border)'}}>
            <span className="text-xs text-muted">Page {pagination.page} of {pagination.totalPages} · {pagination.total.toLocaleString()} total</span>
            <div className="flex gap-2">
              <button className="btn btn-ghost btn-sm" disabled={!pagination.hasPrev} onClick={()=>updateFilter('page',filters.page-1)}>
                <ChevronLeft size={13} />Prev
              </button>
              <button className="btn btn-ghost btn-sm" disabled={!pagination.hasNext} onClick={()=>updateFilter('page',filters.page+1)}>
                Next<ChevronRight size={13} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
