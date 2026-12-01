import { useState, useEffect, useCallback } from 'react';
import api from '../utils/api';

/* ── useDashboard ──────────────────────────────────────────── */
export const useDashboard = () => {
  const [summary,  setSummary]  = useState(null);
  const [trend,    setTrend]    = useState([]);
  const [clusters, setClusters] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const [s, t, c] = await Promise.all([
          api.get('/dashboard/summary'),
          api.get('/dashboard/trend'),
          api.get('/dashboard/clusters'),
        ]);
        setSummary(s.data);
        setTrend(t.data.trend || []);
        setClusters(c.data || []);
      } catch (e) {
        setError(e.response?.data?.error || 'Failed to load dashboard');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return { summary, trend, clusters, loading, error };
};

/* ── useSuppliers ──────────────────────────────────────────── */
export const useSuppliers = (initialFilters = {}) => {
  const [suppliers,  setSuppliers]  = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState(null);
  const [filters,    setFilters]    = useState({
    page: 1, limit: 50, sortBy: 'risk_score', sortOrder: 'desc',
    ...initialFilters,
  });

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => { if (v !== '' && v !== null && v !== undefined) params.append(k, v); });
      const res = await api.get(`/suppliers?${params}`);
      setSuppliers(res.data.suppliers || []);
      setPagination(res.data.pagination || null);
      setError(null);
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to load suppliers');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);

  const updateFilter = (key, value) =>
    setFilters(prev => ({ ...prev, [key]: value, page: key === 'page' ? value : 1 }));

  return { suppliers, pagination, loading, error, filters, updateFilter, reload: load };
};

/* ── useSupplierDetail ─────────────────────────────────────── */
export const useSupplierDetail = (supplierId) => {
  const [supplier,     setSupplier]  = useState(null);
  const [history,      setHistory]   = useState([]);
  const [events,       setEvents]    = useState([]);
  const [alternatives, setAlts]      = useState([]);
  const [shap,         setShap]      = useState(null);
  const [deps,         setDeps]      = useState(null);
  const [loading,      setLoading]   = useState(true);
  const [error,        setError]     = useState(null);

  useEffect(() => {
    if (!supplierId) return;
    (async () => {
      try {
        setLoading(true);
        const [sup, hist, evts, alts, sh] = await Promise.all([
          api.get(`/suppliers/${supplierId}`),
          api.get(`/suppliers/${supplierId}/history?months=24`),
          api.get(`/suppliers/${supplierId}/events`),
          api.get(`/suppliers/${supplierId}/alternatives`),
          api.get(`/suppliers/${supplierId}/shap`).catch(() => ({ data: null })),
        ]);
        setSupplier(sup.data);
        setHistory(hist.data.history || []);
        setEvents(evts.data.events || []);
        setAlts(alts.data.alternatives || []);
        setShap(sh.data);
        setError(null);
      } catch (e) {
        setError(e.response?.data?.error || 'Failed to load supplier');
      } finally {
        setLoading(false);
      }
    })();
  }, [supplierId]);

  const loadDeps = useCallback(async () => {
    if (deps) return;
    try {
      const res = await api.get(`/suppliers/${supplierId}/dependencies`);
      setDeps(res.data);
    } catch {
      setDeps({ downstream: [], upstream: [] });
    }
  }, [supplierId, deps]);

  return { supplier, history, events, alternatives, shap, deps, loading, error, loadDeps };
};

/* ── useAlerts ─────────────────────────────────────────────── */
export const useAlerts = (status = 'Open') => {
  const [alerts,  setAlerts]  = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get(`/alerts?status=${status}&limit=100`);
      setAlerts(res.data.alerts || []);
      setError(null);
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to load alerts');
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { load(); }, [load]);

  const acknowledge = async (id, notes = '') => {
    await api.patch(`/alerts/${id}/acknowledge`, { notes });
    setAlerts(prev => prev.filter(a => a.warning_id !== id));
  };

  const resolve = async (id, notes = '') => {
    await api.patch(`/alerts/${id}/resolve`, { notes });
    setAlerts(prev => prev.filter(a => a.warning_id !== id));
  };

  return { alerts, loading, error, reload: load, acknowledge, resolve };
};
