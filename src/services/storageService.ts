export interface UploadResult {
  success: boolean;
  fileUrl?: string;
  filePath?: string;
  error?: string;
}

export async function uploadFileToStorage(file: File): Promise<UploadResult> {
  try {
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

export async function deleteFileFromStorage(_filePath: string): Promise<boolean> {
  return true;
}

export async function getFileFromStorage(_filePath: string): Promise<Blob | null> {
  return null;
}
