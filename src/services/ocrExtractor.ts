import Tesseract from 'tesseract.js';

export interface ExtractedOcrData {
  text: string;
  confidence: number;
  success: boolean;
  error?: string;
}

export async function preprocessImageForOcr(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      reject(new Error('Could not get canvas context'));
      return;
    }

    img.onload = () => {
      const SCALE = img.width < 1500 ? 2.5 : img.width < 2500 ? 1.8 : 1.2;
      canvas.width = Math.round(img.width * SCALE);
      canvas.height = Math.round(img.height * SCALE);

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * b);

        const contrasted = Math.min(255, Math.max(0, ((gray - 128) * 1.6) + 128));
        const sharpened = contrasted > 140 ? 255 : contrasted < 90 ? 0 : contrasted;

        data[i] = sharpened;
        data[i + 1] = sharpened;
        data[i + 2] = sharpened;
      }

      ctx.putImageData(imageData, 0, 0);

      canvas.toBlob((blob) => {
        if (blob) {
          resolve(new File([blob], file.name, { type: 'image/png' }));
        } else {
          reject(new Error('Failed to convert canvas to blob'));
        }
      }, 'image/png', 1.0);
    };

    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = URL.createObjectURL(file);
  });
}

export async function extractTextFromImage(file: File): Promise<ExtractedOcrData> {
  let worker: Tesseract.Worker | null = null;
  let rawUrl: string | null = null;
  let processedUrl: string | null = null;

  try {
    worker = await Tesseract.createWorker('eng', 1, {
      logger: (m) => {
        if (m.status === 'recognizing text') {
          console.log(`OCR Progress: ${Math.round(m.progress * 100)}%`);
        }
      }
    });

    await worker.setParameters({
      tessedit_pageseg_mode: Tesseract.PSM.AUTO,
      preserve_interword_spaces: '1',
    });

    let fileToRecognize = file;
    try {
      fileToRecognize = await preprocessImageForOcr(file);
    } catch {
      console.warn('Image preprocessing failed, using original image');
      fileToRecognize = file;
    }

    processedUrl = URL.createObjectURL(fileToRecognize);

    const { data } = await worker.recognize(processedUrl, { rotateAuto: true });

    await worker.terminate();
    worker = null;

    if (processedUrl) URL.revokeObjectURL(processedUrl);
    if (rawUrl) URL.revokeObjectURL(rawUrl);

    const extractedText = cleanOcrText(data.text.trim());

    if (!extractedText || extractedText.length < 10) {
      return {
        text: extractedText,
        confidence: data.confidence,
        success: false,
        error: 'Extracted text is too short or empty. The image might be unclear or not contain readable text.'
      };
    }

    return { text: extractedText, confidence: data.confidence, success: true };
  } catch (error) {
    if (worker) {
      try { await worker.terminate(); } catch {}
    }
    if (processedUrl) { try { URL.revokeObjectURL(processedUrl); } catch {} }
    if (rawUrl) { try { URL.revokeObjectURL(rawUrl); } catch {} }

    console.error('Error extracting text from image:', error);
    return {
      text: '',
      confidence: 0,
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred during OCR'
    };
  }
}

function cleanOcrText(text: string): string {
  return text
    .replace(/[^\x20-\x7E\n\r\t]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/(\d)([A-Za-z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[|]{2,}/g, ' ')
    .replace(/[-_]{3,}/g, '')
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .join('\n')
    .trim();
}
