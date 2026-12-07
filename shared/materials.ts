export const materialCategories = ['趣味', '暮らしの知恵', '仕事', 'デジタル'] as const;
export const materialKinds = ['VIDEO', 'DOCUMENT'] as const;
export type MaterialKind = typeof materialKinds[number];

export const materialTitleLimit = 100;
export const materialDescriptionLimit = 2000;
export const materialFiles = {
  VIDEO: {label: '動画', extension: 'mp4', mime: 'video/mp4', mib: 40},
  DOCUMENT: {label: '資料', extension: 'pdf', mime: 'application/pdf', mib: 20},
} as const;

export const materialStatusLabels = {DRAFT: '下書き', PUBLISHED: '公開中', HIDDEN: '非公開'};
export type EditableMaterial = {
  id: string;
  title: string;
  description: string;
  category: string;
  kind: MaterialKind;
  status: keyof typeof materialStatusLabels;
  version: number;
  mediaId: string | null;
};

export const materialIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export type MaterialSource = 'navi' | 'plaza';
export type MaterialDestination = {id: string; section?: string; from?: MaterialSource};

export function materialDestination(id: unknown, section: unknown, from: unknown): MaterialDestination | undefined {
  if (typeof id !== 'string' || !materialIdPattern.test(id)) return;
  return {
    id: id.toLowerCase(),
    section: typeof section === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(section) ? section : undefined,
    from: from === 'navi' || from === 'plaza' ? from : undefined,
  };
}

export function materialHref({id, section, from}: MaterialDestination) {
  const query = new URLSearchParams();
  if (section) query.set('section', section);
  if (from) query.set('from', from);
  return `/materials/${encodeURIComponent(id)}${query.size ? `?${query}` : ''}`;
}

export function materialFileHref(id: string, mediaId: string) {
  return `/api/materials/${id}/file?asset=${mediaId}`;
}
