import { useState, useEffect } from 'react';
import { FileText, Image as ImageIcon, X } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { useDialogFocus } from '../hooks/useDialogFocus';

try {
  if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
} catch (_e) {
  // GlobalWorkerOptions may be read-only in some bundler setups
}

const pdfjs = pdfjsLib as any;

interface FilePreviewProps {
  file: File;
  fileType: 'pdf' | 'photo';
  onNext: () => void;
  onClose: () => void;
}

export default function FilePreview({ file, fileType, onNext, onClose }: FilePreviewProps) {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [pageCount, setPageCount] = useState<number>(1);
  const dialogRef = useDialogFocus<HTMLDivElement>();

  useEffect(() => {
    if (file) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);

      if (fileType === 'pdf') {
        (async () => {
          try {
            const loadingTask = pdfjs.getDocument(url);
            const pdf = await loadingTask.promise;
            setPageCount(pdf.numPages);
          } catch (error) {
            console.error('Error loading PDF:', error);
            setPageCount(1);
          }
        })();
      }

      return () => URL.revokeObjectURL(url);
    }
  }, [file, fileType]);

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  return (
    <div
      ref={dialogRef}
      className="editorial-modal editorial-modal-backdrop fixed inset-0 flex items-center justify-center z-50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="file-preview-title"
    >
      <div className="editorial-modal-panel max-w-4xl w-full max-h-[90vh] flex flex-col">
        <div className="modal-header flex items-center justify-between p-6">
          <div className="flex items-center gap-3">
            {fileType === 'pdf' ? (
              <FileText className="w-6 h-6 text-poster" />
            ) : (
              <ImageIcon className="w-6 h-6 text-poster" />
            )}
            <div>
              <h2 className="modal-title text-xl" id="file-preview-title">File Preview</h2>
              <p className="modal-kicker">Review your uploaded document</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close file preview"
            className="modal-close p-2 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-6 bg-deep">
          <div className="modal-card p-4 mb-4">
            <div className="flex items-center justify-between text-sm text-soft">
              <div className="flex items-center gap-4">
                <span className="font-medium text-ink">{file.name}</span>
                <span className="text-soft">{formatFileSize(file.size)}</span>
              </div>
              {fileType === 'pdf' && (
                <span className="text-soft">
                  {pageCount} {pageCount === 1 ? 'page' : 'pages'}
                </span>
              )}
            </div>
          </div>

          <div className="modal-card flex items-center justify-center min-h-[400px] bg-concrete">
            {fileType === 'pdf' ? (
              <div className="text-center p-8">
                <FileText className="w-20 h-20 text-poster mx-auto mb-4" />
                <p className="text-ink font-medium mb-2">PDF Document Ready</p>
                <p className="text-sm text-soft">
                  Your {pageCount}-page document is ready for analysis
                </p>
              </div>
            ) : (
              <img
                src={previewUrl}
                alt="Preview"
                className="max-w-full max-h-[500px] object-contain border-2 border-ink shadow-md"
              />
            )}
          </div>
        </div>

        <div className="modal-header p-6">
          <div className="flex items-center justify-between">
            <p className="text-sm text-soft">
              Click next to proceed with your information
            </p>
            <button
              onClick={onNext}
              className="modal-primary px-8 py-3 transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
