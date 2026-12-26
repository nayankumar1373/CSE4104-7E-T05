/** In-memory session map of uploaded File object URLs so previews persist across client navigation. */
const blobMap = new Map<string, string>();

export function setDocumentBlobUrl(docId: string, url: string) {
  blobMap.set(docId, url);
}

export function getDocumentBlobUrl(docId: string): string | undefined {
  return blobMap.get(docId);
}
