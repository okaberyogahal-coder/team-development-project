import {BASE_AVATARS,DEFAULT_AVATAR_HEIGHT_PERCENT,effectiveBodyShapePercent,isAvatarBodyShapePercent,isAvatarHeightPercent,supportsAvatarBodyShape,type AvatarChoice} from './avatar-types';
export type V3Appearance={version:3;assetProfile:'v3-unified-20261104';choice:AvatarChoice};
const keys=['baseAvatarId','body','face','hair','outerwear','pants','shoes','glasses','accessory','costume','hairColor','topColor','pantsColor','skinColor'] as const;
const allowedKeys = new Set<string>([...keys, 'heightPercent', 'hat', 'bodyShapePercent']);
export function isV3Choice(value:unknown):value is AvatarChoice{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const c=value as Record<string,unknown>;
 if(Object.keys(c).some(k=>!allowedKeys.has(k))||keys.some(k=>!Object.hasOwn(c,k)))return false;
 if(!BASE_AVATARS.some(m=>m.id===c.baseAvatarId)||c.body!==0)return false;
 for(const key of ['face','hair','outerwear','pants','shoes','glasses','accessory','costume'] as const){
  const n=c[key];const min=['glasses','accessory','costume'].includes(key)?-1:0;const max=key==='accessory'?4:key==='glasses'||key==='costume'?1:2;
  if(typeof n!=='number'||!Number.isInteger(n)||n<min||n>max)return false;
 }
 if(c.heightPercent!==undefined&&!isAvatarHeightPercent(c.heightPercent))return false;
 if(c.hat!==undefined&&(typeof c.hat!=='number'||!Number.isInteger(c.hat)||c.hat < -1||c.hat > 3))return false;
 if(c.bodyShapePercent!==undefined&&c.bodyShapePercent!==200&&!isAvatarBodyShapePercent(c.bodyShapePercent))return false;
 for(const key of ['hairColor','topColor','pantsColor','skinColor'])if(typeof c[key]!=='string'||!(key==='skinColor'&&c[key]==='')&&!/^#[\da-f]{6}$/i.test(c[key] as string))return false;
 return true;
}
export function isV3Appearance(value:unknown):value is V3Appearance{
 if(!value||typeof value!=='object')return false;
 const a=value as V3Appearance;
 return Object.keys(a).every(k=>['version','assetProfile','choice'].includes(k))&&a.version===3&&a.assetProfile==='v3-unified-20261104'&&isV3Choice(a.choice);
}
export function normalizeV3Choice(choice: AvatarChoice): AvatarChoice {
 if (choice.bodyShapePercent === undefined) return choice;
 if (supportsAvatarBodyShape(choice.baseAvatarId)) {
  return {...choice, bodyShapePercent: effectiveBodyShapePercent(choice)};
 }
 const normalized = {...choice};
 delete normalized.bodyShapePercent;
 return normalized;
}
export function v3Fingerprint(choice:AvatarChoice):string{return JSON.stringify([...keys.map(k=>choice[k]), choice.heightPercent ?? DEFAULT_AVATAR_HEIGHT_PERCENT, choice.hat ?? -1, effectiveBodyShapePercent(choice)]);}
