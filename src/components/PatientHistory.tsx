import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Clock, FileText, AlertCircle, AlertTriangle, CheckCircle, X, History } from 'lucide-react';
import { AnalysisResults } from './LandingPage';

interface PatientHistoryProps {
  userEmail: string;
}

interface HistoryReport {
  id: string;
  report_type: string;
  file_name: string;
  analysis_data: AnalysisResults;
  created_at: string;
}

export default function PatientHistory({ userEmail }: PatientHistoryProps) {
  const [reports, setReports] = useState<HistoryReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedReport, setSelectedReport] = useState<HistoryReport | null>(null);

  useEffect(() => {
    const fetchReports = async () => {
      try {
        const res = await fetch(`/api/reports?email=${encodeURIComponent(userEmail)}`);
        if (res.ok) setReports(await res.json());
      } catch {
      } finally {
        setLoading(false);
      }
    };
    if (userEmail) fetchReports();
  }, [userEmail]);

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
    } catch { return dateStr; }
  };

  const getCounts = (report: HistoryReport) => {
    const findings = report.analysis_data?.findings || [];
    return {
      normal: findings.filter(f => f.status === 'normal').length,
      warning: findings.filter(f => f.status === 'warning').length,
      critical: findings.filter(f => f.status === 'critical').length,
    };
  };

  return (
    <aside className="flex flex-col h-full bg-white border-r border-gray-100">
      <div className="flex items-center gap-2 px-4 py-4 border-b border-gray-100">
        <History className="w-4 h-4 text-purple-600" />
        <h2 className="text-sm font-semibold text-gray-800">Patient History</h2>
        {reports.length > 0 && (
          <span className="ml-auto text-xs font-medium text-purple-600 bg-purple-50 px-2 py-0.5 rounded-full">
            {reports.length}
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {loading && (
          <div className="flex items-center gap-2 text-gray-400 p-2">
            <Clock className="w-4 h-4 animate-pulse" />
            <span className="text-xs">Loading...</span>
          </div>
        )}

        {!loading && reports.length === 0 && (
          <div className="text-center py-8 text-gray-400">
            <FileText className="w-7 h-7 mx-auto mb-2 opacity-40" />
            <p className="text-xs">No reports yet</p>
          </div>
        )}

        {reports.map((report, idx) => {
          const counts = getCounts(report);
          const isLatest = idx === 0;
          return (
            <button
              key={report.id}
              data-testid={`card-history-${report.id}`}
              onClick={() => setSelectedReport(report)}
              className={`w-full text-left rounded-xl border p-3 transition-all hover:shadow-sm ${
                isLatest
                  ? 'bg-purple-50 border-purple-200'
                  : 'bg-white border-gray-100 hover:border-gray-200 hover:bg-gray-50'
              }`}
            >
              <div className="flex items-start justify-between gap-1 mb-1.5">
                <p className="text-xs font-semibold text-gray-800 leading-tight line-clamp-2">
                  {report.report_type}
                </p>
                {isLatest && (
                  <span className="text-[10px] font-bold text-purple-600 bg-purple-100 px-1.5 py-0.5 rounded-full whitespace-nowrap flex-shrink-0">
                    LATEST
                  </span>
                )}
              </div>
              <p className="text-[10px] text-gray-400 mb-2 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatDate(report.created_at)}
              </p>
              <div className="flex items-center gap-1.5">
                {counts.critical > 0 && (
                  <span className="flex items-center gap-0.5 text-[10px] text-red-600 bg-red-50 px-1.5 py-0.5 rounded-full">
                    <AlertTriangle className="w-2.5 h-2.5" />{counts.critical}
                  </span>
                )}
                {counts.warning > 0 && (
                  <span className="flex items-center gap-0.5 text-[10px] text-yellow-600 bg-yellow-50 px-1.5 py-0.5 rounded-full">
                    <AlertCircle className="w-2.5 h-2.5" />{counts.warning}
                  </span>
                )}
                {counts.normal > 0 && (
                  <span className="flex items-center gap-0.5 text-[10px] text-green-600 bg-green-50 px-1.5 py-0.5 rounded-full">
                    <CheckCircle className="w-2.5 h-2.5" />{counts.normal}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {selectedReport && createPortal(
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <div>
                <h3 className="text-base font-semibold text-gray-900">{selectedReport.report_type}</h3>
                <p className="text-xs text-gray-500 mt-0.5">{formatDate(selectedReport.created_at)} · {selectedReport.file_name}</p>
              </div>
              <button
                onClick={() => setSelectedReport(null)}
                className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 p-5">
              {(() => { const c = getCounts(selectedReport); return (
                <div className="grid grid-cols-3 gap-3 mb-5">
                  <div className="bg-green-50 rounded-lg p-3 text-center border border-green-100">
                    <p className="text-2xl font-bold text-green-700">{c.normal}</p>
                    <p className="text-xs text-green-600 mt-0.5">Normal</p>
                  </div>
                  <div className="bg-yellow-50 rounded-lg p-3 text-center border border-yellow-100">
                    <p className="text-2xl font-bold text-yellow-700">{c.warning}</p>
                    <p className="text-xs text-yellow-600 mt-0.5">Attention</p>
                  </div>
                  <div className="bg-red-50 rounded-lg p-3 text-center border border-red-100">
                    <p className="text-2xl font-bold text-red-700">{c.critical}</p>
                    <p className="text-xs text-red-600 mt-0.5">Critical</p>
                  </div>
                </div>
              ); })()}
              <div className="space-y-2">
                {(selectedReport.analysis_data?.findings || []).map((finding, idx) => (
                  <div key={idx} className={`p-3 rounded-lg border-l-4 ${
                    finding.status === 'critical' ? 'border-red-400 bg-red-50' :
                    finding.status === 'warning' ? 'border-yellow-400 bg-yellow-50' :
                    'border-green-400 bg-green-50'
                  }`}>
                    <div className="flex items-center justify-between mb-1">
                      <p className="font-semibold text-gray-900 text-sm">{finding.parameter}</p>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        finding.status === 'critical' ? 'bg-red-100 text-red-700' :
                        finding.status === 'warning' ? 'bg-yellow-100 text-yellow-700' :
                        'bg-green-100 text-green-700'
                      }`}>{finding.status}</span>
                    </div>
                    <p className="text-xs text-gray-600">Value: <strong>{finding.value}</strong> · Expected: {finding.normalRange}</p>
                    {finding.explanation && <p className="text-xs text-gray-500 mt-1 line-clamp-2">{finding.explanation}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </aside>
  );
}
