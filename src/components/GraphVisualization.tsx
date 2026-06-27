import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell, Line, LineChart } from 'recharts';
import { Finding } from './LandingPage';
import { TrendingUp, TrendingDown } from 'lucide-react';

interface GraphVisualizationProps {
  finding: Finding;
}

export default function GraphVisualization({ finding }: GraphVisualizationProps) {
  const parseValue = (valueStr: string): number => {
    const match = valueStr.match(/[\d.]+/);
    return match ? parseFloat(match[0]) : 0;
  };

  const parseRange = (rangeStr: string): { min: number; max: number } => {
    const match = rangeStr.match(/[\d.]+/g);
    if (match && match.length >= 2) {
      return { min: parseFloat(match[0]), max: parseFloat(match[1]) };
    }
    if (match && match.length === 1) {
      const value = parseFloat(match[0]);
      if (rangeStr.toLowerCase().includes('below')) {
        return { min: 0, max: value };
      }
      if (rangeStr.toLowerCase().includes('above')) {
        return { min: value, max: value * 1.5 };
      }
    }
    return { min: 0, max: 100 };
  };

  const currentValue = parseValue(finding.value);
  const normalRange = parseRange(finding.normalRange);
  const midRange = (normalRange.min + normalRange.max) / 2;

  const comparisonData = [
    {
      name: 'Lower Limit',
      value: normalRange.min,
      fill: '#10b981'
    },
    {
      name: 'Your Value',
      value: currentValue,
      fill: finding.status === 'normal' ? '#10b981' : finding.status === 'warning' ? '#f59e0b' : '#ef4444'
    },
    {
      name: 'Upper Limit',
      value: normalRange.max,
      fill: '#10b981'
    },
    {
      name: 'Target',
      value: midRange,
      fill: '#3b82f6'
    }
  ];

  const projectionData = [
    {
      month: 'Current',
      withTreatment: currentValue,
      withoutTreatment: currentValue,
      normalMin: normalRange.min,
      normalMax: normalRange.max
    },
    {
      month: '1 Month',
      withTreatment: finding.status === 'normal' ? currentValue : currentValue + (midRange - currentValue) * 0.3,
      withoutTreatment: finding.status === 'normal' ? currentValue : currentValue > midRange ? currentValue * 1.05 : currentValue * 0.95,
      normalMin: normalRange.min,
      normalMax: normalRange.max
    },
    {
      month: '2 Months',
      withTreatment: finding.status === 'normal' ? currentValue : currentValue + (midRange - currentValue) * 0.6,
      withoutTreatment: finding.status === 'normal' ? currentValue : currentValue > midRange ? currentValue * 1.1 : currentValue * 0.9,
      normalMin: normalRange.min,
      normalMax: normalRange.max
    },
    {
      month: '3 Months',
      withTreatment: finding.status === 'normal' ? currentValue : midRange,
      withoutTreatment: finding.status === 'normal' ? currentValue : currentValue > midRange ? currentValue * 1.15 : currentValue * 0.85,
      normalMin: normalRange.min,
      normalMax: normalRange.max
    }
  ];

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg">
          <p className="font-medium text-gray-900 mb-1">{label}</p>
          {payload.map((entry: any, index: number) => (
            <p key={index} style={{ color: entry.color }} className="text-sm">
              {entry.name}: {entry.value.toFixed(1)}
            </p>
          ))}
        </div>
      );
    }
    return null;
  };

  const getStatusMessage = () => {
    if (finding.status === 'normal') {
      return {
        icon: <TrendingUp className="w-5 h-5 text-green-600" />,
        text: 'Your value is within the healthy range',
        color: 'text-green-700'
      };
    } else if (currentValue < normalRange.min) {
      return {
        icon: <TrendingDown className="w-5 h-5 text-yellow-600" />,
        text: `Your value is ${((normalRange.min - currentValue) / normalRange.min * 100).toFixed(1)}% below normal`,
        color: 'text-yellow-700'
      };
    } else if (currentValue > normalRange.max) {
      return {
        icon: <TrendingUp className="w-5 h-5 text-red-600" />,
        text: `Your value is ${((currentValue - normalRange.max) / normalRange.max * 100).toFixed(1)}% above normal`,
        color: 'text-red-700'
      };
    }
    return {
      icon: <TrendingUp className="w-5 h-5 text-gray-600" />,
      text: 'Status unknown',
      color: 'text-gray-700'
    };
  };

  const statusMessage = getStatusMessage();

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-4">
          {statusMessage.icon}
          <h4 className={`font-semibold ${statusMessage.color}`}>
            Current Status
          </h4>
        </div>
        <p className={`text-sm ${statusMessage.color} mb-4`}>
          {statusMessage.text}
        </p>

        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={comparisonData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis
                dataKey="name"
                tick={{ fill: '#6b7280', fontSize: 12 }}
                angle={-15}
                textAnchor="end"
                height={60}
              />
              <YAxis tick={{ fill: '#6b7280', fontSize: 12 }} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                {comparisonData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
          <div className="bg-green-50 rounded-lg p-3">
            <p className="text-xs text-green-600 font-medium mb-1">Lower Limit</p>
            <p className="text-lg font-bold text-green-700">{normalRange.min.toFixed(1)}</p>
          </div>
          <div className={`rounded-lg p-3 ${
            finding.status === 'normal' ? 'bg-green-50' :
            finding.status === 'warning' ? 'bg-yellow-50' : 'bg-red-50'
          }`}>
            <p className={`text-xs font-medium mb-1 ${
              finding.status === 'normal' ? 'text-green-600' :
              finding.status === 'warning' ? 'text-yellow-600' : 'text-red-600'
            }`}>Your Value</p>
            <p className={`text-lg font-bold ${
              finding.status === 'normal' ? 'text-green-700' :
              finding.status === 'warning' ? 'text-yellow-700' : 'text-red-700'
            }`}>{currentValue.toFixed(1)}</p>
          </div>
          <div className="bg-green-50 rounded-lg p-3">
            <p className="text-xs text-green-600 font-medium mb-1">Upper Limit</p>
            <p className="text-lg font-bold text-green-700">{normalRange.max.toFixed(1)}</p>
          </div>
          <div className="bg-blue-50 rounded-lg p-3">
            <p className="text-xs text-blue-600 font-medium mb-1">Target</p>
            <p className="text-lg font-bold text-blue-700">{midRange.toFixed(1)}</p>
          </div>
        </div>
      </div>

      {finding.status !== 'normal' && (
        <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-lg border border-blue-200 p-6">
          <h4 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-blue-600" />
            3-Month Projection
          </h4>
          <p className="text-sm text-gray-700 mb-4">
            Comparison of potential outcomes with and without proper treatment
          </p>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={projectionData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis
                  dataKey="month"
                  tick={{ fill: '#6b7280', fontSize: 12 }}
                />
                <YAxis tick={{ fill: '#6b7280', fontSize: 12 }} />
                <Tooltip content={<CustomTooltip />} />
                <Legend
                  wrapperStyle={{ paddingTop: '20px' }}
                  iconType="line"
                />
                <Line
                  type="monotone"
                  dataKey="normalMin"
                  stroke="#10b981"
                  strokeDasharray="5 5"
                  name="Normal Range Min"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="normalMax"
                  stroke="#10b981"
                  strokeDasharray="5 5"
                  name="Normal Range Max"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="withTreatment"
                  stroke="#3b82f6"
                  strokeWidth={3}
                  name="With Treatment"
                  dot={{ fill: '#3b82f6', r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="withoutTreatment"
                  stroke="#ef4444"
                  strokeWidth={3}
                  name="Without Treatment"
                  dot={{ fill: '#ef4444', r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-blue-100 rounded-lg p-4 border-l-4 border-blue-600">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-3 h-3 bg-blue-600 rounded-full"></div>
                <p className="font-semibold text-blue-900">With Treatment</p>
              </div>
              <p className="text-sm text-blue-800">
                Following the recommended precautions and diet can help normalize your levels within 2-3 months.
              </p>
            </div>
            <div className="bg-red-100 rounded-lg p-4 border-l-4 border-red-600">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-3 h-3 bg-red-600 rounded-full"></div>
                <p className="font-semibold text-red-900">Without Treatment</p>
              </div>
              <p className="text-sm text-red-800">
                Without proper care, your condition may worsen, increasing health risks over time.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
