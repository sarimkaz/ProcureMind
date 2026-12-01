import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/layout/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import SuppliersPage from './pages/SuppliersPage';
import SupplierDetailPage from './pages/SupplierDetailPage';
import RiskTrendPage from './pages/RiskTrendPage';
import AlertsPage from './pages/AlertsPage';
import SimulatorPage from './pages/SimulatorPage';
import CopilotPage from './pages/CopilotPage';
import ReportsPage from './pages/ReportsPage';
import CountryRiskPage from './pages/CountryRiskPage';
import ExplainabilityPage from './pages/ExplainabilityPage';
import LiveRescorePage from './pages/LiveRescorePage'; // Added live re-score page
import UploadDataPage from './pages/UploadDataPage';

const ProtectedRoute = ({ children }) => {
  const { token } = useAuth();
  return token ? children : <Navigate to="/login" replace />;
};

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster position="top-right" toastOptions={{
          style: { background: 'var(--bg-elevated)', color: 'var(--text-primary)', border: '1px solid var(--border)', fontSize: 'var(--text-sm)' }
        }} />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard"      element={<DashboardPage />} />
            <Route path="suppliers"      element={<SuppliersPage />} />
            <Route path="suppliers/:id"  element={<SupplierDetailPage />} />
            <Route path="risk-trends"    element={<RiskTrendPage />} />
            <Route path="alerts"         element={<AlertsPage />} />
            <Route path="simulator"      element={<SimulatorPage />} />
            <Route path="copilot"        element={<CopilotPage />} />
            <Route path="reports"        element={<ReportsPage />} />
            <Route path="country-risk"   element={<CountryRiskPage />} />
            <Route path="explainability" element={<ExplainabilityPage />} />
            <Route path="live-rescore"   element={<LiveRescorePage />} /> {/* Registered route */}
            <Route path="upload-data" element={<UploadDataPage />} />
            <Route path="upload-data" element={<UploadDataPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}