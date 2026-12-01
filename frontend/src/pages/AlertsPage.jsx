import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle, Clock, ExternalLink } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAlerts } from '../hooks';
import { RiskBadge, EmptyState, Skeleton } from '../components/common';

export default function AlertsPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('Open');
  const { alerts, loading, acknowledge, resolve } = useAlerts(status);

  const onAck = async (id, e) => {
    e.stopPropagation();
    try { await acknowledge(id); toast.success('Alert acknowledged'); }
    catch { toast.error('Failed to acknowledge'); }
  };
  const onResolve = async (id, e) => {
    e.stopPropagation();
    try { await resolve(id); toast.success('Alert resolved'); }
    catch { toast.error('Failed to resolve'); }
  };

  const probClass = p => p >= 0.8 ? 'prob-high' : p >= 0.6 ? 'prob-medium' : 'prob-low';

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Early Warning Alerts</div>
        <div className="page-subtitle">{alerts.length} {status.toLowerCase()} alerts from ML deterioration model</div>
      </div>

      <div className="flex gap-2 mb-6" style={{ borderBottom: '1px solid var(--border)' }}>
        {['Open','Acknowledged','Resolved'].map(s => (
          <button key={s} className="btn btn-ghost btn-sm"
            style={{ borderRadius: '6px 6px 0 0', borderBottom: 'none', background: status===s?'var(--bg-elevated)':'transparent', color: status===s?'var(--accent)':'var(--text-secondary)' }}
            onClick={() => setStatus(s)}>{s}
          </button>
        ))}
      </div>

      {loading && <div style={{display:'flex',flexDirection:'column',gap:12}}>{[...Array(5)].map((_,i)=><Skeleton key={i} height={90}/>)}</div>}

      {!loading && !alerts.length && <EmptyState icon={CheckCircle} title={`No ${status.toLowerCase()} alerts`} subtitle="The early warning model is monitoring all suppliers continuously." />}

      {!loading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {alerts.map(a => (
            <div key={a.warning_id} className={`alert-item ${probClass(a.deterioration_probability)}`} onClick={() => navigate(`/suppliers/${a.supplier_id}`)}>
              <div>
                <div className="flex items-center gap-3 mb-2">
                  <AlertTriangle size={14} style={{ color: a.deterioration_probability>=0.8?'var(--critical)':a.deterioration_probability>=0.6?'var(--medium)':'var(--low)', flexShrink:0 }} />
                  <span className="text-sm" style={{ fontWeight: 600 }}>{a.supplier_name}</span>
                  <span className="text-xs text-muted">{a.supplier_code}</span>
                  <RiskBadge category={a.risk_category || a.predicted_risk_category} />
                  {a.is_single_source && <span style={{ fontSize:10,padding:'1px 6px',background:'var(--medium-bg)',color:'var(--medium)',borderRadius:4 }}>Single Source</span>}
                </div>
                <div className="flex gap-4" style={{ flexWrap: 'wrap' }}>
                  <span className="text-xs text-secondary"><span className="text-muted">Signal: </span>{a.signal_type?.replace('+', ' + ')}</span>
                  <span className="text-xs text-secondary"><span className="text-muted">Country: </span>{a.country_name} ({a.country_code})</span>
                  <span className="text-xs text-secondary"><span className="text-muted">Industry: </span>{a.industry}</span>
                  <span className="text-xs text-secondary"><span className="text-muted">Detected: </span>{a.detected_date}</span>
                </div>
                {a.primary_signal && (
                  <div className="flex gap-2 mt-2" style={{ flexWrap: 'wrap' }}>
                    {[a.primary_signal, a.secondary_signal, a.tertiary_signal].filter(Boolean).map((sig,i) => (
                      <span key={i} style={{ fontSize:10,padding:'2px 8px',background:'var(--bg-elevated)',color:'var(--text-secondary)',border:'1px solid var(--border)',borderRadius:4 }}>
                        {sig.replace(/_/g,' ')}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div style={{ display:'flex',flexDirection:'column',alignItems:'flex-end',gap:8,flexShrink:0 }}>
                <div style={{ textAlign: 'right' }}>
                  <div className="font-mono" style={{ fontSize:'var(--text-xl)',fontWeight:700,color:a.deterioration_probability>=0.8?'var(--critical)':a.deterioration_probability>=0.6?'var(--medium)':'var(--low)' }}>
                    {(a.deterioration_probability*100).toFixed(0)}%
                  </div>
                  <div style={{ fontSize:10,color:'var(--text-muted)' }}>Deterioration Prob.</div>
                  <div style={{ fontSize:10,color:'var(--text-muted)',marginTop:2 }}>
                    <Clock size={9} style={{ verticalAlign:'middle',marginRight:2 }} />Within {a.predicted_timeframe_days}d
                  </div>
                </div>
                {status==='Open' && (
                  <div className="flex gap-2">
                    <button className="btn btn-ghost btn-sm" style={{fontSize:10}} onClick={e=>onAck(a.warning_id,e)}>Acknowledge</button>
                    <button className="btn btn-ghost btn-sm" style={{fontSize:10,color:'var(--low)',borderColor:'var(--low-dim)'}} onClick={e=>onResolve(a.warning_id,e)}>Resolve</button>
                  </div>
                )}
                <button className="btn btn-ghost btn-sm" style={{fontSize:10}} onClick={e=>{e.stopPropagation();navigate(`/suppliers/${a.supplier_id}`);}}>
                  View <ExternalLink size={10}/>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
