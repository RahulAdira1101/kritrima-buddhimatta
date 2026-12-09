import * as pdfjsLib from 'pdfjs-dist';

const pdfjs = pdfjsLib as any;

// PDF.js configuration - worker path
const WORKER_SRC = '/pdf.worker.min.mjs';

// pdf.js only reads the worker location from GlobalWorkerOptions.workerSrc —
// passing `workerSrc` inside getDocument()'s options object (as this file
// used to do below) is silently ignored, which is why PDF processing failed
// with "No GlobalWorkerOptions.workerSrc specified."
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER_SRC;
}

export interface ExtractedPdfData {
  text: string;
  numPages: number;
  success: boolean;
  error?: string;
}

export async function extractTextFromPdf(file: File): Promise<ExtractedPdfData> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjs.getDocument({
      data: arrayBuffer
    });
    const pdf = await loadingTask.promise;

    const numPages = pdf.numPages;
    let fullText = '';

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();

      const pageText = textContent.items
        .map((item: any) => item.str)
        .join(' ');

      fullText += pageText + '\n\n';
    }

    return {
      text: fullText.trim(),
      numPages,
      success: true
    };
  } catch (error) {
    console.error('Error extracting text from PDF:', error);
    return {
      text: '',
      numPages: 0,
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred'
    };
  }
}

export async function isPdfTextBased(file: File): Promise<boolean> {
  try {
    const result = await extractTextFromPdf(file);
    return result.success && result.text.length > 50;
  } catch {
    return false;
  }
}

export async function convertPdfPageToImage(file: File, pageNumber: number = 1, pdf?: any): Promise<File> {
  try {
    let pdfDocument = pdf;

    if (!pdfDocument) {
      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjs.getDocument({
        data: arrayBuffer
      });
      pdfDocument = await loadingTask.promise;
    }

    const page = await pdfDocument.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 2.0 });

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Could not get canvas context');
    }

    canvas.width = viewport.width;
    canvas.height = viewport.height;

    await page.render({
      canvasContext: context,
      viewport: viewport
    }).promise;

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          const imageFile = new File([blob], `${file.name}_page${pageNumber}.png`, { type: 'image/png' });
          resolve(imageFile);
        } else {
          reject(new Error('Failed to convert PDF page to image'));
        }
      }, 'image/png', 0.95);
    });
  } catch (error) {
    console.error(`Error converting PDF page ${pageNumber} to image:`, error);
    throw error;
  }
}

export async function convertAllPdfPagesToImages(file: File): Promise<File[]> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjs.getDocument({
      data: arrayBuffer,
      useWorkerFetch: false,
      isEvalSupported: false,
      useSystemFonts: true
    });
    const pdf = await loadingTask.promise;

    const numPages = pdf.numPages;
    const imageFiles: File[] = [];

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      try {
        const imageFile = await convertPdfPageToImage(file, pageNum, pdf);
        imageFiles.push(imageFile);
      } catch (pageError) {
        console.error(`Failed to convert page ${pageNum}, continuing with next page:`, pageError);
      }
    }

    if (imageFiles.length === 0) {
      throw new Error('Could not convert any pages from the PDF');
    }

    return imageFiles;
  } catch (error) {
    console.error('Error converting all PDF pages to images:', error);
    throw new Error(`Failed to process PDF: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}
