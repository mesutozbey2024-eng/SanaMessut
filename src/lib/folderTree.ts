import type { Category, Folder } from '@/lib/vocabulary';

export interface FolderChild {
  kind: 'folder' | 'list';
  id: string;
  name: string;
  position: number;
  folder?: Folder;
  category?: Category;
}

// Seçili klasörün (null = kök) doğrudan alt klasörleri ve listelerini,
// klasörler önce gelecek şekilde karışık pozisyon sırasına göre döndürür.
export function collectFolderChildren(
  folders: Folder[],
  categories: Category[],
  parentId: string | null,
): FolderChild[] {
  const children: FolderChild[] = [
    ...folders
      .filter((folder) => folder.parent_id === parentId)
      .map((folder) => ({ kind: 'folder' as const, id: folder.id, name: folder.name, position: folder.position, folder })),
    ...categories
      .filter((category) => category.folder_id === parentId)
      .map((category) => ({ kind: 'list' as const, id: category.id, name: category.name, position: category.position, category })),
  ];
  return children.sort((a, b) => a.position - b.position);
}

// Klasörün kendi köküne kadar olan adlarını döndürür (kökten sona doğru).
export function folderBreadcrumb(folders: Folder[], folderId: string | null): Folder[] {
  const chain: Folder[] = [];
  let current = folderId ? folders.find((folder) => folder.id === folderId) ?? null : null;
  while (current) {
    chain.unshift(current);
    current = current.parent_id ? folders.find((folder) => folder.id === current!.parent_id) ?? null : null;
  }
  return chain;
}
