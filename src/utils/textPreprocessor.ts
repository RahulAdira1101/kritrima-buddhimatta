export function preprocessMedicalText(rawText: string): string {
  let text = rawText;

  text = text.replace(/\s+/g, ' ');

  text = text.replace(/_{3,}/g, '');
  text = text.replace(/={3,}/g, '');
  text = text.replace(/-{3,}/g, '');
  text = text.replace(/\*{3,}/g, '');

  const footerPatterns = [
    /page \d+ of \d+/gi,
    /printed on:.*/gi,
    /report generated.*/gi,
    /confidential.*/gi,
    /for medical use only.*/gi,
    /disclaimer:.*/gi,
    /©.*rights reserved/gi,
    /www\.\S+/gi,
    /https?:\/\/\S+/gi,
    /Tel:|Phone:|Fax:|Email:/gi
  ];

  footerPatterns.forEach(pattern => {
    text = text.replace(pattern, '');
  });

  const lines = text.split('\n');
  const uniqueLines = new Set<string>();
  const filteredLines: string[] = [];

  lines.forEach(line => {
    const trimmed = line.trim();
    if (trimmed.length > 10 && !uniqueLines.has(trimmed)) {
      uniqueLines.add(trimmed);
      filteredLines.push(trimmed);
    }
  });

  text = filteredLines.join('\n');

  text = text.replace(/\n{3,}/g, '\n\n');

  const maxLength = 3000;
  if (text.length > maxLength) {
    const sections = text.split(/(?=\n(?:TEST|PARAMETER|INVESTIGATION|RESULTS?))/i);

    let processedText = '';
    for (const section of sections) {
      if (processedText.length + section.length <= maxLength) {
        processedText += section;
      } else {
        break;
      }
    }

    if (processedText.length < 500) {
      text = text.substring(0, maxLength);
    } else {
      text = processedText;
    }
  }

  return text.trim();
}

export function estimateTokenCount(text: string): number {
  return Math.ceil(text.length / 4);
}
