export const PLAZA_ROOM_CAPACITY = 8;

export const PLAZA_ROOMS = [
  {
    id: 'learn',
    name: '学びの部屋',
    caption: '少人数で質問しあえる学びの部屋',
    accent: '#2563eb',
  },
  {
    id: 'story',
    name: '経験共有の部屋',
    caption: '人生の経験や知恵を語りあう部屋',
    accent: '#db2777',
  },
  {
    id: 'cafe',
    name: '交流カフェ',
    caption: 'お茶を飲みながら気軽に話せる部屋',
    accent: '#ea580c',
  },
  {
    id: 'hobby',
    name: '趣味の部屋',
    caption: '手芸・園芸・音楽など趣味を楽しむ部屋',
    accent: '#16a34a',
  },
] as const;

export type PlazaRoomDefinition = (typeof PLAZA_ROOMS)[number];
export type PlazaRoomId = PlazaRoomDefinition['id'];
export type PlazaRoomCounts = Record<PlazaRoomId, number>;

const ROOM_BY_ID = new Map<string, PlazaRoomDefinition>(
  PLAZA_ROOMS.map(room => [room.id, room]),
);

export function isPlazaRoomId(value: unknown): value is PlazaRoomId {
  return typeof value === 'string' && ROOM_BY_ID.has(value);
}

export function findPlazaRoom(value: unknown): PlazaRoomDefinition | null {
  return typeof value === 'string' ? ROOM_BY_ID.get(value) ?? null : null;
}

export function emptyRoomCounts(): PlazaRoomCounts {
  return {learn: 0, story: 0, cafe: 0, hobby: 0};
}
