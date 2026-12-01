import React, { useState, useEffect } from 'react';
import { FileText, Loader, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { Skeleton } from '../components/common';

const REPORT_TYPES = [
  { type: 'WeeklySummary', icon: '📊', label: 'Weekly Risk Summary',     desc: 'Top 3 risk concerns, suppliers requiring immediate action, recommended actions for next week.' },
  { type: 'RiskBrief',     icon: '🎯', label: 'Executive Risk Brief',    desc: 'Highest-risk suppliers, systemic portfolio patterns, geopolitical factors, mitigation recommendations.' },
  { type: 'SupplierAudit', icon: '🔍', label: 'Supplier Audit Report',   desc: 'Compliance and performance deep-dive across the portfolio. Best for board presentations.' },
];

export default function ReportsPage() {
  const [reports,    setReports]    = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [generating, setGenerating] = useState(false);
  const [selected,   setSelected]   = useState('WeeklySummary');
  const [activeRpt,  setActiveRpt]  = useState(null);

  const loadReports = () => {
    api.get('/reports')
      .then(r => setReports(r.data.reports || []))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadReports(); }, []);

  const generate = async () => {
    setGenerating(true);
    try {
      const res = await api.post('/reports/generate', { report_type: selected });
      toast.success('Report generated successfully');
      setActiveRpt(res.data);
      loadReports();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Report generation failed. Check OPENAI_API_KEY.');
    } finally {
      setGenerating(false);
    }
  };

  const loadReport = async (id) => {
    try {
      const res = await api.get(`/reports/${id}`);
      setActiveRpt(res.data);
    } catch { toast.error('Failed to load report'); }
  };

  const downloadReport = (report) => {
    if (!report?.report_content) return;
    const blob = new Blob([`# ${report.report_title || report.title}\n\nGenerated: ${report.generated_at}\n\n${report.report_content || report.content}`], { type: 'text/plain' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `${(report.report_title || report.title || 'report').replace(/[^a-z0-9]/gi,'_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Executive Reports</div>
        <div className="page-subtitle">AI-generated procurement risk intelligence reports</div>
      </div>

      <div className="grid-1-2 gap-6">
        {/* Left: generate + history */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Generator */}
          <div className="card">
            <div className="card-title">Generate New Report</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
              {REPORT_TYPES.map(r => (
                <div key={r.type}
                  onClick={() => setSelected(r.type)}
                  style={{
                    padding: '12px 14px', borderRadius: 8, cursor: 'pointer',
                    background: selected===r.type ? 'var(--accent-bg)' : 'var(--bg-elevated)',
                    border: `1px solid ${selected===r.type ? 'var(--accent)' : 'var(--border)'}`,
                    transition: 'all .15s ease',
                  }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span style={{ fontSize: 16 }}>{r.icon}</span>
                    <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: selected===r.type?'var(--accent)':'var(--text-primary)' }}>{r.label}</span>
                  </div>
                  <div className="text-xs text-muted" style={{ lineHeight: 1.5, paddingLeft: 24 }}>{r.desc}</div>
                </div>
              ))}
            </div>
            <button className="btn btn-primary w-full" style={{ justifyContent: 'center', padding: 12 }} onClick={generate} disabled={generating}>
              {generating ? <><Loader size={14} style={{ animation: 'spin 1s linear infinite' }} /> Generating…</> : <><FileText size={14} /> Generate Report</>}
            </button>
            {generating && (
              <div className="text-xs text-muted mt-2" style={{ textAlign: 'center' }}>
                OpenAI is drafting your executive report… (~10-20 seconds)
              </div>
            )}
          </div>

          {/* Report history */}
          <div className="card">
            <div className="card-title">Report History</div>
            {loading && <Skeleton height={120} />}
            {!loading && reports.length === 0 && (
              <p className="text-sm text-muted">No reports generated yet. Click Generate above to create your first report.</p>
            )}
            {!loading && reports.map(r => (
              <div key={r.report_id}
                style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', cursor: 'pointer', transition: 'background .1s' }}
                onClick={() => loadReport(r.report_id)}>
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-sm" style={{ fontWeight: 500 }}>{r.report_title}</div>
                    <div className="text-xs text-muted mt-1">
                      {new Date(r.generated_at).toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' })}
                      {r.tokens_used ? ` · ${r.tokens_used.toLocaleString()} tokens` : ''}
                    </div>
                  </div>
                  <span style={{ fontSize: 10, padding: '2px 8px', background: 'var(--accent-bg)', color: 'var(--accent)', border: '1px solid var(--accent-dim)', borderRadius: 'var(--radius-full)' }}>
                    {r.report_type}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: report viewer */}
        <div className="card" style={{ position: 'relative' }}>
          {!activeRpt && (
            <div style={{ textAlign: 'center', padding: '60px 24px', color: 'var(--text-muted)' }}>
              <FileText size={32} style={{ marginBottom: 12, opacity: 0.3 }} />
              <div className="text-sm text-secondary">Generate or select a report to view it here</div>
            </div>
          )}

          {activeRpt && (
            <>
              <div className="flex justify-between items-center mb-4">
                <div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-lg)', fontWeight: 700 }}>
                    {activeRpt.report_title || activeRpt.title}
                  </div>
                  <div className="text-xs text-muted mt-1">
                    {activeRpt.generated_at ? new Date(activeRpt.generated_at).toLocaleString() : 'Just now'}
                    {activeRpt.tokens_used ? ` · ${activeRpt.tokens_used.toLocaleString()} tokens used` : ''}
                  </div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => downloadReport(activeRpt)}>
                  <Download size={13} /> Download
                </button>
              </div>

              <div style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: 20,
                fontSize: 'var(--text-sm)',
                lineHeight: 1.85,
                color: 'var(--text-secondary)',
                whiteSpace: 'pre-wrap',
                maxHeight: 'calc(100vh - 320px)',
                overflowY: 'auto',
              }}>
                {activeRpt.report_content || activeRpt.content}
              </div>
            </>
          )}
        </div>
      </div>

      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
