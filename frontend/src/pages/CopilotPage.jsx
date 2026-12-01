import React, { useState, useRef, useEffect } from 'react';
import { Send, MessageSquare, Plus, Loader } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../utils/api';

const STARTERS = [
  'Give me a summary of our most critical suppliers right now.',
  'Which suppliers are showing early warning signals?',
  'What is the geopolitical risk exposure in our portfolio?',
  'Which single-source suppliers are at highest risk?',
  'Explain the risk score for supplier SUP-00001.',
  'What regions have the highest supply chain concentration risk?',
];

export default function CopilotPage() {
  const [messages,    setMessages]    = useState([]);
  const [input,       setInput]       = useState('');
  const [loading,     setLoading]     = useState(false);
  const [convId,      setConvId]      = useState(null);
  const [convHistory, setConvHistory] = useState([]);
  const bottomRef = useRef(null);
  const inputRef  = useRef(null);

  useEffect(() => {
    api.get('/copilot/conversations')
      .then(r => setConvHistory(r.data.conversations || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const send = async (text) => {
    const msg = (text || input).trim();
    if (!msg || loading) return;
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: msg }]);
    setLoading(true);
    try {
      const res = await api.post('/copilot/chat', { message: msg, conversation_id: convId });
      if (!convId) {
        setConvId(res.data.conversation_id);
        api.get('/copilot/conversations').then(r => setConvHistory(r.data.conversations || [])).catch(() => {});
      }
      setMessages(prev => [...prev, { role: 'assistant', content: res.data.reply }]);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Copilot unavailable. Check OPENAI_API_KEY in .env');
      setMessages(prev => [...prev, { role: 'assistant', content: '⚠️ Sorry, I encountered an error. Please check your OpenAI API key configuration.' }]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  };

  const newConv = () => {
    setMessages([]);
    setConvId(null);
    setInput('');
    inputRef.current?.focus();
  };

  const loadConv = async (id) => {
    try {
      const res = await api.get(`/copilot/conversations/${id}`);
      setMessages(res.data.messages || []);
      setConvId(id);
    } catch { toast.error('Failed to load conversation'); }
  };

  const handleKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr', gap: 16, height: 'calc(100vh - var(--topbar-height) - 48px)' }}>
      {/* Sidebar: conversation list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button className="btn btn-primary btn-sm w-full" style={{ justifyContent: 'center' }} onClick={newConv}>
          <Plus size={13} /> New Chat
        </button>
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {convHistory.map(c => (
            <button key={c.conversation_id}
              className="btn btn-ghost btn-sm"
              style={{ justifyContent: 'flex-start', textAlign: 'left', fontSize: 'var(--text-xs)', padding: '6px 10px',
                background: convId===c.conversation_id?'var(--accent-bg)':'transparent',
                color: convId===c.conversation_id?'var(--accent)':'var(--text-secondary)',
                borderColor: convId===c.conversation_id?'var(--accent-dim)':'transparent' }}
              onClick={() => loadConv(c.conversation_id)}>
              <span className="truncate">{c.session_title || 'Untitled'}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main chat area */}
      <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Header */}
        <div style={{ padding: '0 0 16px', borderBottom: '1px solid var(--border)', marginBottom: 16 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-lg)', fontWeight: 700 }}>Procurement Copilot</div>
          <div className="text-xs text-muted">AI analyst powered by real-time portfolio data</div>
        </div>

        {/* Messages */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 16 }}>
          {messages.length === 0 && (
            <div style={{ padding: '24px 0' }}>
              <div className="flex items-center gap-3 mb-6">
                <MessageSquare size={20} style={{ color: 'var(--accent)' }} />
                <div>
                  <div className="text-sm" style={{ fontWeight: 600 }}>Ask me anything about your supplier portfolio</div>
                  <div className="text-xs text-muted">I have access to all risk scores, SHAP explanations, alerts, and performance data</div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {STARTERS.map((s, i) => (
                  <button key={i}
                    onClick={() => send(s)}
                    style={{ textAlign: 'left', padding: '10px 12px', background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', cursor: 'pointer', lineHeight: 1.5, transition: 'all .15s ease' }}
                    onMouseEnter={e => { e.target.style.borderColor='var(--accent-dim)'; e.target.style.color='var(--text-primary)'; }}
                    onMouseLeave={e => { e.target.style.borderColor='var(--border)'; e.target.style.color='var(--text-secondary)'; }}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <div key={i} className={`chat-bubble ${m.role}`}>
              {m.role === 'assistant' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <div style={{ width: 18, height: 18, background: 'var(--accent-bg)', border: '1px solid var(--accent-dim)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <MessageSquare size={9} style={{ color: 'var(--accent)' }} />
                  </div>
                  <span style={{ fontSize: 10, color: 'var(--accent)', fontWeight: 600 }}>ProcureMind Copilot</span>
                </div>
              )}
              <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>
            </div>
          ))}

          {loading && (
            <div className="chat-bubble assistant" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Loader size={13} style={{ color: 'var(--accent)', animation: 'spin 1s linear infinite' }} />
              <span className="text-xs text-muted">Analyzing portfolio data…</span>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="chat-input-row">
          <textarea
            ref={inputRef}
            className="input"
            style={{ resize: 'none', height: 44, lineHeight: 1.5, paddingTop: 10 }}
            placeholder="Ask about suppliers, risks, alerts, simulations…  (Enter to send)"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKey}
            rows={1}
          />
          <button className="btn btn-primary" style={{ padding: '10px 16px', flexShrink: 0 }} onClick={() => send()} disabled={loading || !input.trim()}>
            <Send size={14} />
          </button>
        </div>
      </div>

      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
