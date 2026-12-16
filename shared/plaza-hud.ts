import {
  emptyRoomCounts,
  isPlazaRoomId,
  type PlazaRoomCounts,
  type PlazaRoomId,
} from './plaza-rooms';

export type PlazaHudPanel =
  | 'Intro'
  | 'None'
  | 'Learn'
  | 'Teach'
  | 'Connect'
  | 'Profile'
  | 'Person'
  | 'Help'
  | 'RoomTopics';

const VALID_PANELS = new Set<string>([
  'Intro',
  'None',
  'Learn',
  'Teach',
  'Connect',
  'Profile',
  'Person',
  'Help',
  'RoomTopics',
]);

const VALID_PROMPT_KINDS = new Set<string>(['', 'sit', 'person', 'room', 'gate', 'seat']);

export type PlazaHudGuide = {
  active: boolean;
  label: string;
  arrow: string;
  distance: number;
};

export type PlazaHudPrompt = {
  kind: '' | 'sit' | 'person' | 'room' | 'gate' | 'seat';
  title: string;
  sub: string;
  button: string;
  accent: string;
  dismissible: boolean;
};

export type PlazaHudProfile = {
  authenticated: boolean;
  name: string;
  teaches: string[];
  learns: string[];
};

export type PlazaHudPerson = {
  name: string;
  ageBadge: string;
  bio: string;
  teaches: string[];
  learns: string[];
  quals: string[];
};

export type PlazaHudConnectSuggestion = {
  index: number;
  name: string;
  ageBadge: string;
  reason: string;
};

export type PlazaHudRoomTopic = {
  id: string;
  title: string;
  prompt: string;
  hints: string[];
};

export type PlazaHudRoomTopics = {
  roomId: PlazaRoomId;
  roomName: string;
  accent: string;
  index: number;
  topics: PlazaHudRoomTopic[];
};

export type PlazaHostHudState = {
  panel: PlazaHudPanel;
  authenticated: boolean;
  nickname: string;
  roomId: PlazaRoomId | null;
  roomName: string;
  roomCount: number;
  participantCount: number;
  roomCounts: PlazaRoomCounts;
  guide: PlazaHudGuide;
  prompt: PlazaHudPrompt;
  toastText: string;
  toastSeq: number;
  profile: PlazaHudProfile;
  person: PlazaHudPerson | null;
  connectSuggestions: PlazaHudConnectSuggestion[];
  roomTopics: PlazaHudRoomTopics | null;
  lookSensitivity: number;
  userScale: number;
};

export type PlazaHostHudAction =
  | {action: 'startPlaza'}
  | {action: 'openMenu'; index: number}
  | {action: 'back'}
  | {action: 'activatePrompt'}
  | {action: 'dismissPrompt'}
  | {action: 'stopGuide'}
  | {action: 'guideRoom'; roomId: PlazaRoomId}
  | {action: 'enterRoom'; roomId: PlazaRoomId}
  | {action: 'leaveRoom'}
  | {action: 'openRoomTopics'}
  | {action: 'nextTopic'}
  | {action: 'selectTopic'; index: number}
  | {action: 'openPerson'; index: number}
  | {action: 'openAccount'}
  | {action: 'openMaterials'; manage: boolean}
  | {action: 'setLookSensitivity'; value: number}
  | {action: 'setUserScale'; value: number}
  | {action: 'resetView'}
  | {action: 'resetSpawn'};

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function asFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asColor(value: unknown, fallback = '#2563eb'): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

export function normalizePlazaHostHudState(raw: unknown): PlazaHostHudState | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Record<string, unknown>;
  const panelRaw = asString(src.panel);
  if (!VALID_PANELS.has(panelRaw)) return null;

  const counts = emptyRoomCounts();
  if (src.roomCounts && typeof src.roomCounts === 'object') {
    const c = src.roomCounts as Record<string, unknown>;
    counts.learn = Math.max(0, Math.round(asFiniteNumber(c.learn, 0)));
    counts.story = Math.max(0, Math.round(asFiniteNumber(c.story, 0)));
    counts.cafe = Math.max(0, Math.round(asFiniteNumber(c.cafe, 0)));
    counts.hobby = Math.max(0, Math.round(asFiniteNumber(c.hobby, 0)));
  }

  const guideRaw = (src.guide && typeof src.guide === 'object' ? src.guide : {}) as Record<string, unknown>;
  const promptRaw = (src.prompt && typeof src.prompt === 'object' ? src.prompt : {}) as Record<string, unknown>;
  const promptKindRaw = asString(promptRaw.kind);
  const profileRaw = (src.profile && typeof src.profile === 'object' ? src.profile : {}) as Record<string, unknown>;

  let person: PlazaHudPerson | null = null;
  if (src.hasPerson === true && src.person && typeof src.person === 'object') {
    const p = src.person as Record<string, unknown>;
    person = {
      name: asString(p.name),
      ageBadge: asString(p.ageBadge),
      bio: asString(p.bio),
      teaches: asStringArray(p.teaches),
      learns: asStringArray(p.learns),
      quals: asStringArray(p.quals),
    };
  }

  const connectSuggestions: PlazaHudConnectSuggestion[] = [];
  if (Array.isArray(src.connectSuggestions)) {
    for (const item of src.connectSuggestions) {
      if (!item || typeof item !== 'object') continue;
      const s = item as Record<string, unknown>;
      const index = Math.round(asFiniteNumber(s.index, -1));
      if (index < 0) continue;
      connectSuggestions.push({
        index,
        name: asString(s.name),
        ageBadge: asString(s.ageBadge),
        reason: asString(s.reason),
      });
    }
  }

  let roomTopics: PlazaHudRoomTopics | null = null;
  if (src.hasRoomTopics === true && src.roomTopics && typeof src.roomTopics === 'object') {
    const rt = src.roomTopics as Record<string, unknown>;
    if (isPlazaRoomId(rt.roomId)) {
      const topics: PlazaHudRoomTopic[] = [];
      if (Array.isArray(rt.topics)) {
        for (const tItem of rt.topics) {
          if (!tItem || typeof tItem !== 'object') continue;
          const t = tItem as Record<string, unknown>;
          topics.push({
            id: asString(t.id),
            title: asString(t.title),
            prompt: asString(t.prompt),
            hints: asStringArray(t.hints),
          });
        }
      }
      roomTopics = {
        roomId: rt.roomId,
        roomName: asString(rt.roomName),
        accent: asColor(rt.accent),
        index: Math.max(0, Math.round(asFiniteNumber(rt.index, 0))),
        topics,
      };
    }
  }

  const roomId = isPlazaRoomId(src.roomId) ? src.roomId : null;

  return {
    panel: panelRaw as PlazaHudPanel,
    authenticated: src.authenticated === true,
    nickname: asString(src.nickname),
    roomId,
    roomName: asString(src.roomName),
    roomCount: Math.max(0, Math.round(asFiniteNumber(src.roomCount, 0))),
    participantCount: Math.max(1, Math.round(asFiniteNumber(src.participantCount, 1))),
    roomCounts: counts,
    guide: {
      active: guideRaw.active === true,
      label: asString(guideRaw.label),
      arrow: asString(guideRaw.arrow),
      distance: Math.max(0, Math.round(asFiniteNumber(guideRaw.distance, 0))),
    },
    prompt: {
      kind: (VALID_PROMPT_KINDS.has(promptKindRaw) ? promptKindRaw : '') as PlazaHudPrompt['kind'],
      title: asString(promptRaw.title),
      sub: asString(promptRaw.sub),
      button: asString(promptRaw.button),
      accent: asColor(promptRaw.accent),
      dismissible: promptRaw.dismissible === true,
    },
    toastText: asString(src.toastText),
    toastSeq: Math.max(0, Math.round(asFiniteNumber(src.toastSeq, 0))),
    profile: {
      authenticated: profileRaw.authenticated === true,
      name: asString(profileRaw.name),
      teaches: asStringArray(profileRaw.teaches),
      learns: asStringArray(profileRaw.learns),
    },
    person,
    connectSuggestions,
    roomTopics,
    lookSensitivity: Math.min(4, Math.max(0.3, Math.round(asFiniteNumber(src.lookSensitivity, 1) * 10) / 10)),
    userScale: Math.min(1.35, Math.max(1, asFiniteNumber(src.userScale, 1.15))),
  };
}
