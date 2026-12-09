// Read-aloud narration — pronunciation overrides for terms speech synthesis
// tends to mangle. Add to this as more mispronounced terms are noticed.
export const PRONUNCIATION_OVERRIDES: Record<string, string> = {
  'ligamentum flavum': 'lig-ah-men-tum flay-vum',
  'sacroiliac': 'say-kroh-ill-ee-ak',
  'spondylolisthesis': 'spon-dih-loh-liss-thee-sis',
  'neural foramina': 'noor-al foh-ram-in-uh',
};

export function applyPronunciationOverrides(text: string): string {
  let result = text;
  for (const [term, phonetic] of Object.entries(PRONUNCIATION_OVERRIDES)) {
    result = result.replace(new RegExp(`\\b${term}\\b`, 'gi'), phonetic);
  }
  return result;
}
