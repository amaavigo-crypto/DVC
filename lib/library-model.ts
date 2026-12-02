const documentTypes: Record<string, string> = {
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
};

export const documentFileTypes = Object.keys(documentTypes).join(',');
export const documentMime = (name: string) => documentTypes[name.match(/\.[^.]+$/)?.[0].toLowerCase() || ''];

interface LibraryItem {
  _id: string;
  companyId: string;
  ownerId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
}

export interface LibraryFolder extends LibraryItem { kind: 'folder' }
export interface LibraryFile extends LibraryItem { kind: 'file'; size: number; mime: string }
export type LibraryEntry = LibraryFolder | LibraryFile;
