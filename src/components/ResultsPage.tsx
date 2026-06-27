import { useState, useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle, AlertCircle, ArrowLeft, Building2, User, Sparkles, Loader2, BarChart3, Calendar, FileText, UserCheck, TrendingUp, HelpCircle, X, ChefHat, Globe, ChevronDown, Upload } from 'lucide-react';
import { AnalysisResults, Finding } from './LandingPage';
import DoctorRecommendations from './DoctorRecommendations';
import PatientHistory from './PatientHistory';
import DietChartModal from './DietChartModal';
import ConditionExplainerModal from './ConditionExplainerModal';
import GraphVisualization from './GraphVisualization';
import Badge from './Badge';
import ReferenceRangeBar from './ReferenceRangeBar';
import Footer from './Footer';
import { SeverityTag } from '../services/reportService';

const INDIAN_LANGUAGES = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు' },
  { code: 'mr', label: 'Marathi', native: 'मराठी' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം' },
  { code: 'pa', label: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  { code: 'or', label: 'Odia', native: 'ଓଡ଼ିଆ' },
  { code: 'ur', label: 'Urdu', native: 'اردو' },
  { code: 'as', label: 'Assamese', native: 'অসমীয়া' },
];

interface TranslatedUI {
  analysisOverview: string;
  keyInsightsTitle: string;
  summary: string;
  normal: string;
  needsAttention: string;
  critical: string;
  clickToFilter: string;
  clearFilter: string;
  detailedAnalysis: string;
  noResults: string;
  yourValue: string;
  normalRange: string;
  visualAnalysis: string;
  precautions: string;
  dietary: string;
  fullDietChart: string;
  risks: string;
  futureOutlook: string;
  generatingAnalysis: string;
  showMore: string;
  showLess: string;
  whyHappens: string;
  recommendedConsultation: string;
  referredByDoctor: string;
  signOut: string;
  patient: string;
  age: string;
  lab: string;
  reportDate: string;
  analysisDate: string;
  referredBy: string;
  aiAccuracy: string;
  accuracy: string;
  results: string;
  backToEnglish: string;
  reportNowIn: string;
}

interface TranslatedContent {
  overviewSubtitle: string;
  keyInsights: string[];
  ui?: TranslatedUI;
  findings: Array<{
    id: string;
    explanation: string;
    cause: string;
    precautions: string[];
    diet: string[];
    risks: string[];
    futureAnalysis: string;
  }>;
}

interface UserInfo {
  firstName: string;
  lastName: string;
  email: string;
}

interface ResultsPageProps {
  onUploadNew: () => void;
  results: AnalysisResults;
  user: UserInfo;
  onSignOut: () => void;
  onViewDashboard: () => void;
}

export default function ResultsPage({ results, user, onSignOut, onViewDashboard, onUploadNew }: ResultsPageProps) {
  const [expandedFinding, setExpandedFinding] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<{ [key: string]: string }>({});
  const [loadingAI, setLoadingAI] = useState<{ [key: string]: boolean }>({});
  const [openCauseId, setOpenCauseId] = useState<string | null>(null);
  const [showDietChart, setShowDietChart] = useState(false);
  const [explainerFinding, setExplainerFinding] = useState<Finding | null>(null);
  const [selectedLang, setSelectedLang] = useState<string>('en');
  const [translatedContent, setTranslatedContent] = useState<TranslatedContent | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translateError, setTranslateError] = useState('');
  const [showLangDropdown, setShowLangDropdown] = useState(false);
  const causePopoverRef = useRef<HTMLDivElement>(null);
  const langDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (langDropdownRef.current && !langDropdownRef.current.contains(e.target as Node)) {
        setShowLangDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const translateReport = async (langCode: string) => {
    if (langCode === 'en') {
      setSelectedLang('en');
      setTranslatedContent(null);
      setTranslateError('');
      return;
    }
    const lang = INDIAN_LANGUAGES.find(l => l.code === langCode);
    if (!lang) return;

    setSelectedLang(langCode);
    setIsTranslating(true);
    setTranslateError('');
    try {
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          findings: results.findings,
          keyInsights: results.keyInsights || [],
          overviewSubtitle: `We've analyzed your ${results.reportType.toLowerCase()} and explained everything in simple terms`,
          targetLanguage: lang.label,
        }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Server error ${response.status}`);
      }
      const data = await response.json();
      setTranslatedContent(data);
    } catch (err: any) {
      console.error('Translation error:', err);
      setTranslateError(err?.message || 'Translation failed. Please try again.');
      setSelectedLang('en');
      setTranslatedContent(null);
    } finally {
      setIsTranslating(false);
    }
  };

  const getTranslatedFinding = (finding: Finding) => {
    if (!translatedContent) return finding;
    const t = translatedContent.findings?.find(tf => tf.id === finding.id);
    if (!t) return finding;
    return {
      ...finding,
      explanation: t.explanation || finding.explanation,
      cause: t.cause || finding.cause,
      precautions: t.precautions?.length ? t.precautions : finding.precautions,
      diet: t.diet?.length ? t.diet : finding.diet,
      risks: t.risks?.length ? t.risks : finding.risks,
      futureAnalysis: t.futureAnalysis || finding.futureAnalysis,
    };
  };

  const currentLang = INDIAN_LANGUAGES.find(l => l.code === selectedLang) || INDIAN_LANGUAGES[0];

  const u = (key: keyof TranslatedUI, fallback: string): string =>
    translatedContent?.ui?.[key] || fallback;

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'normal':
        return <CheckCircle className="w-5 h-5 text-green-600" />;
      case 'warning':
        return <AlertCircle className="w-5 h-5 text-yellow-600" />;
      case 'critical':
        return <AlertTriangle className="w-5 h-5 text-red-600" />;
      default:
        return null;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'normal':
        return 'border-l-green-500 bg-green-50';
      case 'warning':
        return 'border-l-yellow-500 bg-yellow-50';
      case 'critical':
        return 'border-l-red-500 bg-red-50';
      default:
        return 'border-l-gray-500 bg-gray-50';
    }
  };

  const abnormalFindings = results.findings.filter(f => f.status !== 'normal');

  const filteredFindings = filterStatus
    ? results.findings.filter(f => f.status === filterStatus)
    : results.findings;

  const fetchAIAnalysis = async (finding: Finding) => {
    if (aiAnalysis[finding.id]) return;

    setLoadingAI(prev => ({ ...prev, [finding.id]: true }));

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extractedText: `Parameter: ${finding.parameter}, Value: ${finding.value}, Normal Range: ${finding.normalRange}, Status: ${finding.status}`,
          fileType: 'text',
          isImageBased: false,
          preferredLanguage: 'English'
        })
      });

      const data = await response.json();

      if (data.findings && data.findings[0]) {
        setAiAnalysis(prev => ({
          ...prev,
          [finding.id]: data.findings[0].futureAnalysis
        }));
      }
    } catch (error) {
      console.error('Error fetching AI analysis:', error);
      setAiAnalysis(prev => ({
        ...prev,
        [finding.id]: finding.futureAnalysis
      }));
    } finally {
      setLoadingAI(prev => ({ ...prev, [finding.id]: false }));
    }
  };

  useEffect(() => {
    if (expandedFinding) {
      const finding = results.findings.find(f => f.id === expandedFinding);
      if (finding) {
        fetchAIAnalysis(finding);
      }
    }
  }, [expandedFinding]);

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <div className="bg-white shadow-sm sticky top-0 z-20">
        <div className="px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/KB_ai_health_logo_with_plus-removebg-preview.png"
              alt="Kritrima Buddhimattā"
              className="w-8 h-8 object-contain"
            />
            <span className="text-base font-light text-gray-700 hidden sm:inline">
              Kritrima <span className="font-normal">Buddhimattā</span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div data-testid="text-account-name" className="flex items-center gap-2 px-3 py-1.5 bg-gray-100 rounded-full">
              <User className="w-4 h-4 text-gray-500" />
              <span className="text-sm text-gray-700 font-medium">{user.firstName} {user.lastName}</span>
            </div>
            <button
              data-testid="button-view-dashboard"
              onClick={onViewDashboard}
              className="flex items-center gap-2 px-4 py-1.5 border border-indigo-200 rounded-full text-sm text-indigo-600 hover:bg-indigo-50 hover:text-indigo-800 transition-colors"
            >
              <TrendingUp className="w-4 h-4" />
              Dashboard
            </button>
            <button
              data-testid="button-upload-new"
              onClick={onUploadNew}
              className="flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-semibold text-white transition-all hover:scale-[1.02] shadow-sm"
              style={{ background: 'linear-gradient(135deg, #06b6d4, #3b82f6)' }}
            >
              <Upload className="w-4 h-4" />
              Upload New Report
            </button>
            <button
              data-testid="button-sign-out"
              onClick={onSignOut}
              className="flex items-center gap-2 px-4 py-1.5 border border-gray-200 rounded-full text-sm text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              {u('signOut', 'Sign Out')}
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div className="w-64 flex-shrink-0 h-[calc(100vh-3.5rem)] sticky top-14 hidden md:block">
          <PatientHistory userEmail={user.email} />
        </div>

        <div className="flex-1 min-w-0 overflow-y-auto h-[calc(100vh-3.5rem)] px-4 lg:px-6 py-6">
        <div className="max-w-4xl mx-auto">
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <div className="flex items-start justify-between gap-4 mb-2">
            <h1 className="text-3xl font-semibold text-gray-900">
              {u('analysisOverview', 'Analysis Overview')}
            </h1>
            <div className="relative flex-shrink-0" ref={langDropdownRef}>
              <button
                data-testid="button-language-select"
                onClick={() => setShowLangDropdown(v => !v)}
                className="flex items-center gap-2 px-3 py-2 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl text-sm font-medium text-indigo-700 transition-colors"
              >
                <Globe className="w-4 h-4" />
                <span>{currentLang.native}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showLangDropdown ? 'rotate-180' : ''}`} />
              </button>
              {showLangDropdown && (
                <div className="absolute right-0 top-11 z-50 w-56 bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden">
                  <div className="px-3 py-2 bg-gray-50 border-b border-gray-100">
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Choose Language</p>
                  </div>
                  <div className="max-h-64 overflow-y-auto py-1">
                    {INDIAN_LANGUAGES.map(lang => (
                      <button
                        key={lang.code}
                        data-testid={`lang-option-${lang.code}`}
                        onClick={() => {
                          setShowLangDropdown(false);
                          translateReport(lang.code);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-indigo-50 transition-colors ${
                          selectedLang === lang.code ? 'bg-indigo-50 text-indigo-700 font-medium' : 'text-gray-700'
                        }`}
                      >
                        <span>{lang.native}</span>
                        <span className="text-xs text-gray-400">{lang.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {isTranslating && (
            <div className="flex items-center gap-2 text-sm text-indigo-600 bg-indigo-50 border border-indigo-100 rounded-lg px-4 py-2.5 mb-3">
              <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />
              <span>Translating report to <strong>{currentLang.native}</strong>... this may take a moment</span>
            </div>
          )}

          {translateError && (
            <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 mb-3">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{translateError}</span>
            </div>
          )}

          {translatedContent && !isTranslating && (
            <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-4 py-2.5 mb-3">
              <Globe className="w-4 h-4 flex-shrink-0" />
              <span>{u('reportNowIn', 'Report is now displayed in')} <strong>{currentLang.native} ({currentLang.label})</strong></span>
              <button
                onClick={() => translateReport('en')}
                className="ml-auto text-xs text-green-600 underline hover:text-green-800"
              >
                {u('backToEnglish', 'Back to English')}
              </button>
            </div>
          )}

          <p className="text-gray-600 mb-4">
            {translatedContent?.overviewSubtitle || `We've analyzed your ${results.reportType.toLowerCase()} and explained everything in simple terms`}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 border-t pt-4">
            <div className="flex items-center gap-2 text-sm">
              <User className="w-4 h-4 text-gray-500" />
              <span className="text-gray-600">{u('patient', 'Patient')}:</span>
              <span className="font-medium text-gray-900">{results.patientName || 'Not specified'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <User className="w-4 h-4 text-gray-500" />
              <span className="text-gray-600">{u('age', 'Age')}:</span>
              <span className="font-medium text-gray-900">{results.patientAge || 'Not specified'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Building2 className="w-4 h-4 text-gray-500" />
              <span className="text-gray-600">{u('lab', 'Lab')}:</span>
              <span className="font-medium text-gray-900">{results.labProvider || 'Not specified'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Calendar className="w-4 h-4 text-gray-500" />
              <span className="text-gray-600">{u('reportDate', 'Report Date')}:</span>
              <span className="font-medium text-gray-900">{results.reportDate || 'Not specified'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <FileText className="w-4 h-4 text-gray-500" />
              <span className="text-gray-600">{u('analysisDate', 'Analysis Date')}:</span>
              <span className="font-medium text-gray-900">{results.patientInfo?.date || new Date().toLocaleDateString()}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <UserCheck className="w-4 h-4 text-gray-500" />
              <span className="text-gray-600">{u('referredBy', 'Referred By')}:</span>
              <span className="font-medium text-gray-900">{results.referredByDoctor || 'Not specified'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Sparkles className="w-4 h-4 text-gray-500" />
              <span className="text-gray-600">{u('aiAccuracy', 'AI Accuracy')}:</span>
              <span className="font-semibold text-blue-600">{results.aiAccuracy || 85}%</span>
            </div>
          </div>
        </div>

        {results.keyInsights && results.keyInsights.length > 0 && (
          <div className="bg-gradient-to-r from-blue-50 to-cyan-50 rounded-lg shadow-sm p-6 mb-6 border border-blue-200">
            <h2 className="text-xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-blue-600" />
              {u('keyInsightsTitle', 'Key Insights')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {(translatedContent?.keyInsights?.length ? translatedContent.keyInsights : results.keyInsights).map((insight, idx) => (
                <div key={idx} className="bg-white rounded-lg p-3 shadow-sm border border-blue-100">
                  <p className="text-sm text-gray-700">{insight}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-gray-900">{u('summary', 'Summary')}</h2>
            {filterStatus && (
              <button
                onClick={() => setFilterStatus(null)}
                className="text-sm text-blue-600 hover:text-blue-700 font-medium"
              >
                {u('clearFilter', 'Clear Filter')}
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              onClick={() => setFilterStatus(filterStatus === 'normal' ? null : 'normal')}
              className={`rounded-lg p-4 transition-all text-left ${
                filterStatus === 'normal'
                  ? 'bg-green-100 border-2 border-green-500 shadow-md scale-105'
                  : 'bg-green-50 border border-green-200 hover:shadow-md hover:border-green-300 hover:scale-102'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <CheckCircle className="w-5 h-5 text-green-600" />
                <span className="font-medium text-green-900">{u('normal', 'Normal')}</span>
              </div>
              <p className="text-2xl font-bold text-green-700">
                {results.findings.filter(f => f.status === 'normal').length}
              </p>
              <p className="text-xs text-green-600 mt-1">{u('clickToFilter', 'Click to filter')}</p>
            </button>
            <button
              onClick={() => setFilterStatus(filterStatus === 'warning' ? null : 'warning')}
              className={`rounded-lg p-4 transition-all text-left ${
                filterStatus === 'warning'
                  ? 'bg-yellow-100 border-2 border-yellow-500 shadow-md scale-105'
                  : 'bg-yellow-50 border border-yellow-200 hover:shadow-md hover:border-yellow-300 hover:scale-102'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <AlertCircle className="w-5 h-5 text-yellow-600" />
                <span className="font-medium text-yellow-900">{u('needsAttention', 'Needs Attention')}</span>
              </div>
              <p className="text-2xl font-bold text-yellow-700">
                {results.findings.filter(f => f.status === 'warning').length}
              </p>
              <p className="text-xs text-yellow-600 mt-1">{u('clickToFilter', 'Click to filter')}</p>
            </button>
            <button
              onClick={() => setFilterStatus(filterStatus === 'critical' ? null : 'critical')}
              className={`rounded-lg p-4 transition-all text-left ${
                filterStatus === 'critical'
                  ? 'bg-red-100 border-2 border-red-500 shadow-md scale-105'
                  : 'bg-red-50 border border-red-200 hover:shadow-md hover:border-red-300 hover:scale-102'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="w-5 h-5 text-red-600" />
                <span className="font-medium text-red-900">{u('critical', 'Critical')}</span>
              </div>
              <p className="text-2xl font-bold text-red-700">
                {results.findings.filter(f => f.status === 'critical').length}
              </p>
              <p className="text-xs text-red-600 mt-1">{u('clickToFilter', 'Click to filter')}</p>
            </button>
          </div>
        </div>

        <div className="space-y-6">
          <h2 className="text-2xl font-semibold text-gray-900">
            {filterStatus
              ? `${filterStatus.charAt(0).toUpperCase() + filterStatus.slice(1)} ${u('results', 'Results')}`
              : u('detailedAnalysis', 'Detailed Analysis')}
          </h2>

          {filteredFindings.length === 0 && (
            <div className="bg-white rounded-lg shadow-sm p-8 text-center">
              <p className="text-gray-600">{u('noResults', 'No results found for this filter.')}</p>
            </div>
          )}

          {filteredFindings.map((rawFinding) => {
            const finding = getTranslatedFinding(rawFinding);
            return (
            <div
              key={finding.id}
              className={`bg-white rounded-lg shadow-sm border-l-4 ${getStatusColor(finding.status)} overflow-hidden transition-all`}
            >
              <div className="p-6">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-start gap-3 flex-1">
                    {getStatusIcon(finding.status)}
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-1 flex-wrap">
                        <h3 className="text-xl font-semibold text-gray-900">
                          {finding.parameter}
                        </h3>
                        {finding.severityTag && (
                          <Badge variant={finding.severityTag as SeverityTag} />
                        )}
                        <button
                          data-testid={`button-what-is-${finding.id}`}
                          onClick={() => setExplainerFinding(rawFinding)}
                          className="flex items-center gap-1 text-xs font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2.5 py-1 rounded-full transition-colors"
                        >
                          <HelpCircle className="w-3 h-3" />
                          What is this?
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-4 text-sm mb-3">
                        <span className="text-gray-700">
                          <strong>{u('yourValue', 'Your Value')}:</strong> {finding.value}
                        </span>
                        <span className="text-gray-700">
                          <strong>{u('normalRange', 'Normal Range')}:</strong> {finding.normalRange}
                        </span>
                      </div>

                      <div className="mb-4 bg-gradient-to-r from-gray-50 to-blue-50 rounded-lg p-4 border border-gray-200">
                        <ReferenceRangeBar
                          parameter={finding.parameter}
                          value={finding.value}
                          normalRange={finding.normalRange}
                          status={finding.status}
                        />
                      </div>

                      <div className="flex items-start gap-2">
                        <p className="text-gray-700 leading-relaxed flex-1">{finding.explanation}</p>
                        {finding.cause && (
                          <div className="relative flex-shrink-0" ref={openCauseId === finding.id ? causePopoverRef : null}>
                            <button
                              data-testid={`button-cause-${finding.id}`}
                              onClick={() => setOpenCauseId(openCauseId === finding.id ? null : finding.id)}
                              className="mt-0.5 p-1 text-blue-400 hover:text-blue-600 hover:bg-blue-50 rounded-full transition-colors"
                              title="Why did this happen?"
                            >
                              <HelpCircle className="w-4 h-4" />
                            </button>
                            {openCauseId === finding.id && (
                              <div className="absolute right-0 bottom-full mb-2 z-30 w-72 bg-white border border-blue-100 rounded-xl shadow-xl p-4">
                                <div className="flex items-center justify-between mb-2">
                                  <span className="text-sm font-semibold text-blue-700 flex items-center gap-1.5">
                                    <HelpCircle className="w-4 h-4" />
                                    {u('whyHappens', 'Why does this happen?')}
                                  </span>
                                  <button
                                    onClick={() => setOpenCauseId(null)}
                                    className="text-gray-400 hover:text-gray-600"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <p className="text-sm text-gray-600 leading-relaxed">{finding.cause}</p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      setExpandedFinding(expandedFinding === finding.id ? null : finding.id)
                    }
                    className="ml-4 text-blue-600 hover:text-blue-700 text-sm font-medium whitespace-nowrap"
                  >
                    {expandedFinding === finding.id ? u('showLess', 'Show Less') : u('showMore', 'Show More')}
                  </button>
                </div>

                {expandedFinding === finding.id && (
                  <div className="mt-6 space-y-6 border-t pt-6">
                    <div>
                      <h4 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                        <span className="w-8 h-8 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-600 text-sm">
                          <BarChart3 className="w-4 h-4" />
                        </span>
                        {u('visualAnalysis', 'Visual Analysis')}
                      </h4>
                      <GraphVisualization finding={finding} />
                    </div>

                    <div>
                      <h4 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                        <span className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 text-sm">
                          1
                        </span>
                        {u('precautions', 'Precautions to Take')}
                      </h4>
                      <ul className="space-y-2 ml-10">
                        {finding.precautions.map((precaution, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-gray-700">
                            <span className="text-blue-600 mt-1">•</span>
                            <span>{precaution}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="font-semibold text-gray-900 flex items-center gap-2">
                          <span className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center text-green-600 text-sm">
                            2
                          </span>
                          {u('dietary', 'Dietary Recommendations')}
                        </h4>
                        <button
                          data-testid="button-open-diet-chart"
                          onClick={() => setShowDietChart(true)}
                          className="flex items-center gap-1.5 text-xs font-semibold text-white bg-green-500 hover:bg-green-600 px-3 py-1.5 rounded-full transition-colors shadow-sm"
                        >
                          <ChefHat className="w-3.5 h-3.5" />
                          {u('fullDietChart', 'Full Diet Chart')}
                        </button>
                      </div>
                      <ul className="space-y-2 ml-10">
                        {finding.diet.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-gray-700">
                            <span className="text-green-600 mt-1">•</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <h4 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                        <span className="w-8 h-8 bg-red-100 rounded-full flex items-center justify-center text-red-600 text-sm">
                          3
                        </span>
                        {u('risks', 'Potential Risks if Untreated')}
                      </h4>
                      <ul className="space-y-2 ml-10">
                        {finding.risks.map((risk, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-gray-700">
                            <span className="text-red-600 mt-1">•</span>
                            <span>{risk}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="bg-gradient-to-r from-purple-50 to-blue-50 rounded-lg p-4 border border-purple-200">
                      <h4 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                        <span className="w-8 h-8 bg-purple-100 rounded-full flex items-center justify-center text-purple-600 text-sm">
                          <Sparkles className="w-4 h-4" />
                        </span>
                        {u('futureOutlook', 'AI-Powered Future Outlook')}
                        {results.aiAccuracy && (
                          <span className="ml-auto text-xs font-medium text-blue-600 bg-blue-100 px-2 py-1 rounded-full">
                            {results.aiAccuracy}% {u('accuracy', 'Accuracy')}
                          </span>
                        )}
                      </h4>
                      <div className="ml-10">
                        {loadingAI[finding.id] ? (
                          <div className="flex items-center gap-2 text-gray-600">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>{u('generatingAnalysis', 'Generating personalized analysis...')}</span>
                          </div>
                        ) : (
                          <p className="text-gray-700 leading-relaxed">
                            {aiAnalysis[finding.id] || finding.futureAnalysis}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
          })}
        </div>

        <div className="mt-8">
          <div className="relative rounded-2xl border-2 border-dashed border-blue-200 bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 overflow-hidden">
            <div className="absolute top-3 right-3">
              <span className="flex items-center gap-1.5 bg-amber-100 border border-amber-300 text-amber-700 text-xs font-semibold px-3 py-1 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse inline-block" />
                Coming Soon
              </span>
            </div>

            <div className="px-8 py-10 flex flex-col md:flex-row items-center gap-8">
              <div className="flex-shrink-0 w-20 h-20 rounded-2xl bg-white border border-blue-100 shadow-sm flex items-center justify-center">
                <Building2 className="w-10 h-10 text-blue-400" />
              </div>

              <div className="flex-1 text-center md:text-left">
                <h3 className="text-xl font-semibold text-gray-800 mb-1">
                  {u('recommendedConsultation', 'Recommended Medical Consultation')}
                </h3>
                <p className="text-gray-500 text-sm leading-relaxed mb-4">
                  We're building a smart doctor recommendation engine that will suggest the right specialists
                  based on your report findings and locate certified clinics near you.
                </p>

                <div className="flex flex-wrap gap-3 justify-center md:justify-start">
                  {['Specialist Matching', 'Nearby Clinics', 'Appointment Booking', 'Video Consultation'].map((feature) => (
                    <span
                      key={feature}
                      className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 bg-white border border-indigo-100 px-3 py-1.5 rounded-full shadow-sm"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-300 inline-block" />
                      {feature}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-8 pb-6">
              <div className="bg-white/70 border border-blue-100 rounded-xl px-4 py-3 flex items-center gap-3">
                <Sparkles className="w-4 h-4 text-blue-400 flex-shrink-0" />
                <p className="text-xs text-gray-500">
                  <span className="font-medium text-gray-700">In the meantime:</span> Share this report with your doctor or visit your nearest diagnostic centre for a follow-up consultation based on the findings above.
                </p>
              </div>
            </div>
          </div>
        </div>

        <Footer />
        </div>
        </div>
      </div>

      {showDietChart && (
        <DietChartModal results={results} onClose={() => setShowDietChart(false)} />
      )}

      {explainerFinding && (
        <ConditionExplainerModal
          parameterName={explainerFinding.parameter}
          value={explainerFinding.value}
          explanation={explainerFinding.explanation}
          onClose={() => setExplainerFinding(null)}
        />
      )}
    </div>
  );
}
