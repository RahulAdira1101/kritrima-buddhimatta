import { SeverityTag } from '../services/reportService';

export function calculateSeverityTag(
  value: string,
  normalRange: string,
  status: 'normal' | 'warning' | 'critical'
): SeverityTag {
  if (status === 'normal') {
    const deviation = calculateDeviation(value, normalRange);
    if (deviation <= 5) return 'optimal';
    if (deviation <= 10) return 'normal';
    return 'average';
  }

  if (status === 'warning') {
    const deviation = calculateDeviation(value, normalRange);
    if (deviation <= 20) return 'average';
    return 'below_line';
  }

  return 'danger';
}

function calculateDeviation(value: string, normalRange: string): number {
  const numericValue = parseFloat(value.replace(/[^\d.-]/g, ''));

  if (isNaN(numericValue)) {
    return 0;
  }

  const rangeMatch = normalRange.match(/([\d.]+)\s*-\s*([\d.]+)/);

  if (rangeMatch) {
    const min = parseFloat(rangeMatch[1]);
    const max = parseFloat(rangeMatch[2]);
    const midpoint = (min + max) / 2;

    if (numericValue >= min && numericValue <= max) {
      return Math.abs(((numericValue - midpoint) / midpoint) * 100);
    }

    if (numericValue < min) {
      return Math.abs(((min - numericValue) / min) * 100);
    }

    return Math.abs(((numericValue - max) / max) * 100);
  }

  const singleValueMatch = normalRange.match(/[<>]?\s*([\d.]+)/);
  if (singleValueMatch) {
    const referenceValue = parseFloat(singleValueMatch[1]);
    return Math.abs(((numericValue - referenceValue) / referenceValue) * 100);
  }

  return 0;
}

export function generateKeyInsights(
  findings: Array<{
    parameter: string;
    value: string;
    status: 'normal' | 'warning' | 'critical';
    severityTag?: SeverityTag;
  }>
): string[] {
  const criticalFindings = findings.filter(f => f.status === 'critical');
  const warningFindings = findings.filter(f => f.status === 'warning');

  const insights: string[] = [];

  if (criticalFindings.length > 0) {
    const criticalParams = criticalFindings.map(f => f.parameter).join(', ');
    insights.push(`Critical attention needed: ${criticalParams}`);
  }

  if (warningFindings.length > 0) {
    const warningParams = warningFindings.slice(0, 2).map(f => f.parameter).join(', ');
    insights.push(`Monitor closely: ${warningParams}`);
  }

  const dangerTags = findings.filter(f => f.severityTag === 'danger');
  if (dangerTags.length > 0) {
    insights.push(`${dangerTags.length} parameter(s) require immediate medical attention`);
  }

  const normalCount = findings.filter(f => f.status === 'normal').length;
  if (normalCount > 0) {
    insights.push(`${normalCount} parameter(s) within normal range`);
  }

  return insights.slice(0, 5);
}
