// Shared band → colour mapping for every viz shape. Kept in one place so a
// palette tweak never has to touch more than one file. Presentation only —
// bands themselves always come from the severity engine, never from here.
import type { SeverityBand } from '../findings/FindingCard';

export const BAND_HEX: Record<SeverityBand, string> = {
  normal: '#0A7D5A',
  monitor: '#8A5A0B',
  discuss: '#1153C0',
  urgent: '#C22C2C',
};

export const BAND_CLASSES: Record<SeverityBand, { text: string; bg: string; border: string; dot: string }> = {
  normal: { text: 'text-clinical-normal-deep', bg: 'bg-clinical-normal/10', border: 'border-clinical-normal', dot: 'bg-clinical-normal' },
  monitor: { text: 'text-clinical-ink', bg: 'bg-clinical-monitor/20', border: 'border-clinical-monitor', dot: 'bg-clinical-monitor' },
  discuss: { text: 'text-clinical-primary', bg: 'bg-clinical-primary/10', border: 'border-clinical-primary', dot: 'bg-clinical-primary' },
  urgent: { text: 'text-clinical-urgent-deep', bg: 'bg-clinical-urgent/10', border: 'border-clinical-urgent', dot: 'bg-clinical-urgent' },
};

export const BAND_LABEL: Record<SeverityBand, string> = {
  normal: 'Normal',
  monitor: 'Monitor',
  discuss: 'Discuss soon',
  urgent: 'Seek care now',
};
