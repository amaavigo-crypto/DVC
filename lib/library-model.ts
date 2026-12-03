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

export type LibraryAccess = 'private' | 'company' | 'department';

interface LibraryItem {
  _id: string;
  companyId: string;
  ownerId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  /** Worked out per person when the list is loaded: true when they may rename, move or delete the item. */
  canEdit?: boolean;
  /** Set only on items in the Trash. */
  deletedAt?: string;
}

/** Folders are private to their owner until the owner shares them; files take the access of the folder they sit in. */
export interface LibraryFolder extends LibraryItem { kind: 'folder'; access?: LibraryAccess; departmentId?: string | null }
export interface LibraryFile extends LibraryItem { kind: 'file'; size: number; mime: string; /** How many visible files have exactly this content (1 = unique). */ copies?: number }
export type LibraryEntry = LibraryFolder | LibraryFile;

export interface UploadedFile extends LibraryFile { duplicates?: { _id: string; name: string; folder: string }[] }
