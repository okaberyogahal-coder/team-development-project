export type SkyMode = 'morning' | 'day' | 'sunset' | 'night';

export const SKY_MODES: readonly SkyMode[] = ['morning', 'day', 'sunset', 'night'];

export const SKY_STORAGE_KEY = 'melife_sky_mode';
export const SOUND_MUTE_STORAGE_KEY = 'melife_sound_muted';

export const SKY_META: Record<SkyMode, {
  label: string;
  title: string;
  tagline: string;
  timeRange: string;
}> = {
  morning: {
    label: '朝',
    title: '朝の空',
    tagline: '澄んだ朝の光と、新しい一日へ。',
    timeRange: '5:00 – 10:59',
  },
  day: {
    label: '昼',
    title: '昼の青空',
    tagline: '明るい日差しの下で、広がる学び。',
    timeRange: '11:00 – 16:59',
  },
  sunset: {
    label: '夕',
    title: '夕暮れの空',
    tagline: 'やわらかな夕焼けに包まれて。',
    timeRange: '17:00 – 19:59',
  },
  night: {
    label: '夜',
    title: '静かな星空',
    tagline: '落ち着いた夜空の下、自分のペースで。',
    timeRange: '20:00 – 4:59',
  },
};

export function isSkyMode(value: unknown): value is SkyMode {
  return value === 'morning' || value === 'day' || value === 'sunset' || value === 'night';
}

export function resolveJstSkyMode(date: Date = new Date()): SkyMode {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tokyo',
      hour: 'numeric',
      hour12: false,
    }).format(date);
    const hour = Number(hourStr) % 24;
    if (hour >= 5 && hour < 11) return 'morning';
    if (hour >= 11 && hour < 17) return 'day';
    if (hour >= 17 && hour < 20) return 'sunset';
    return 'night';
  } catch {
    const hour = (date.getUTCHours() + 9) % 24;
    if (hour >= 5 && hour < 11) return 'morning';
    if (hour >= 11 && hour < 17) return 'day';
    if (hour >= 17 && hour < 20) return 'sunset';
    return 'night';
  }
}
