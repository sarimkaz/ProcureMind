import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate  = useNavigate();
  const [email,    setEmail]    = useState('analyst@procuremind.ai');
  const [password, setPassword] = useState('ProcureMind2024!');
  const [loading,  setLoading]  = useState(false);

  const handleSubmit = async () => {
    if (!email || !password) return toast.error('Enter email and password');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Login failed. Check credentials.');
      setLoading(false);
    }
  };

  const handleKey = (e) => { if (e.key === 'Enter') handleSubmit(); };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-base)' }}>
      <div style={{ position: 'fixed', top: '20%', left: '50%', transform: 'translateX(-50%)', width: 600, height: 300, borderRadius: '50%', background: 'radial-gradient(ellipse, rgba(14,165,233,0.06) 0%, transparent 70%)', pointerEvents: 'none' }} />

      <div style={{ width: 420, padding: 40, background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16 }}>
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 8 }}>
            <div className="brand-dot" />
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-xl)', fontWeight: 700, letterSpacing: '-.02em' }}>ProcureMind AI</span>
          </div>
          <p className="text-sm text-muted">Procurement Risk Intelligence Platform</p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginBottom: 6, fontWeight: 500 }}>
              Email Address
            </label>
            <input
              className="input"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              onKeyDown={handleKey}
              placeholder="you@company.com"
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginBottom: 6, fontWeight: 500 }}>
              Password
            </label>
            <input
              className="input"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              onKeyDown={handleKey}
              placeholder="••••••••"
            />
          </div>
          <button
            className="btn btn-primary w-full"
            disabled={loading}
            onClick={handleSubmit}
            style={{ justifyContent: 'center', padding: '12px 0', marginTop: 8 }}
          >
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </div>

        <div style={{ marginTop: 24, padding: 12, background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
          <div style={{ marginBottom: 4, color: 'var(--text-secondary)', fontWeight: 500 }}>Demo credentials</div>
          <div>analyst@procuremind.ai / ProcureMind2024!</div>
          <div>executive@procuremind.ai / ProcureMind2024!</div>
        </div>
      </div>
    </div>
  );
}
