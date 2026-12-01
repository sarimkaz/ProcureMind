import React, { useState } from 'react';
import { Upload, FileText, CheckCircle, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../utils/api';

export default function UploadDataPage() {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleUpload = async () => {
    if (!file) return toast.error("Please select a file first");
    
    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      // Send the file to your backend via the existing api utility
      const res = await api.post('/risk/upload-csv', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      
      setResult(res.data);
      toast.success("File uploaded and analyzed successfully!");
      setFile(null); // Reset the input
    } catch (error) {
      toast.error(error.response?.data?.error || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Data Ingestion</div>
        <div className="page-subtitle">Upload bulk supplier performance records for instant ML analysis.</div>
      </div>

      <div className="card" style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="card-title">Upload New Dataset</div>
        
        <div 
          style={{ 
            border: '2px dashed var(--border)', 
            borderRadius: 8, 
            padding: 40, 
            textAlign: 'center',
            marginBottom: 20
          }}
        >
          <Upload size={32} style={{ color: 'var(--text-muted)', marginBottom: 12, margin: '0 auto' }} />
          <h3 style={{ marginBottom: 8 }}>Select a CSV File</h3>
          <p className="text-sm text-secondary" style={{ marginBottom: 16 }}>
            Upload Company B's supplier list and performance metrics.
          </p>
          <input 
            type="file" 
            accept=".csv" 
            onChange={handleFileChange} 
            style={{ display: 'block', margin: '0 auto' }}
          />
        </div>

        <button 
          className="btn btn-primary w-full" 
          onClick={handleUpload} 
          disabled={!file || uploading}
          style={{ justifyContent: 'center' }}
        >
          {uploading ? 'Analyzing Dataset with ML...' : 'Upload & Analyze'}
        </button>

        {result && (
          <div className="mt-4" style={{ padding: 16, background: 'var(--low-bg)', borderRadius: 8, border: '1px solid var(--low-dim)' }}>
            <div className="flex items-center gap-2" style={{ color: 'var(--low)' }}>
              <CheckCircle size={18} />
              <span className="font-mono" style={{ fontWeight: 600 }}>Success!</span>
            </div>
            <p className="text-sm text-secondary mt-2">
              Successfully processed and scored {result.records_processed} suppliers. The new data is now live in the system.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}