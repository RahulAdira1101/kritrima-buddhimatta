import { ensureProcessingConsent } from '../privacy/client';

export interface UploadResult {
  success: boolean;
  fileUrl?: string;
  filePath?: string;
  error?: string;
}

export async function uploadFileToStorage(file: File): Promise<UploadResult> {
  try {
    await ensureProcessingConsent();
    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch("/api/upload", {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      const data = await response.json();
      return { success: false, error: data.error || "Upload failed" };
    }

    const data = await response.json();
    return { success: true, fileUrl: data.fileUrl, filePath: data.filePath };
  } catch (error) {
    console.error("Error uploading file:", error);
    return { success: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

export async function deleteFileFromStorage(filePath: string): Promise<boolean> {
  try {
    const response = await fetch(`/api/files/${filePath}`, {
      method: "DELETE",
    });
    return response.ok;
  } catch (error) {
    console.error("Error deleting file:", error);
    return false;
  }
}

export async function getFileFromStorage(_filePath: string): Promise<Blob | null> {
  return null;
}
