import { useState, useEffect } from 'react';
import { FileText, Image as ImageIcon, X } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';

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
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div className="flex items-center gap-3">
            {fileType === 'pdf' ? (
              <FileText className="w-6 h-6 text-blue-600" />
            ) : (
              <ImageIcon className="w-6 h-6 text-blue-600" />
            )}
            <div>
              <h2 className="text-xl font-semibold text-gray-900">File Preview</h2>
              <p className="text-sm text-gray-500">Review your uploaded document</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <X className="w-5 h-5 text-gray-600" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-6 bg-gray-50">
          <div className="bg-white rounded-lg shadow-sm p-4 mb-4">
            <div className="flex items-center justify-between text-sm text-gray-600">
              <div className="flex items-center gap-4">
                <span className="font-medium text-gray-900">{file.name}</span>
                <span className="text-gray-500">{formatFileSize(file.size)}</span>
              </div>
              {fileType === 'pdf' && (
                <span className="text-gray-500">
                  {pageCount} {pageCount === 1 ? 'page' : 'pages'}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-center min-h-[400px] bg-gray-100 rounded-lg">
            {fileType === 'pdf' ? (
              <div className="text-center p-8">
                <FileText className="w-20 h-20 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-600 font-medium mb-2">PDF Document Ready</p>
                <p className="text-sm text-gray-500">
                  Your {pageCount}-page document is ready for analysis
                </p>
              </div>
            ) : (
              <img
                src={previewUrl}
                alt="Preview"
                className="max-w-full max-h-[500px] object-contain rounded-lg shadow-md"
              />
            )}
          </div>
        </div>

        <div className="p-6 border-t border-gray-200 bg-white">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              Click next to proceed with your information
            </p>
            <button
              onClick={onNext}
              className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-full transition-colors font-medium shadow-sm hover:shadow-md"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
