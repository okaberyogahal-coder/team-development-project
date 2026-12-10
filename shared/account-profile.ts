import {AuthInputError, normalizeNickname} from './auth/validation';
import {demographicInput,type Gender} from './profile-demographics';
export type ProfileFields={gender:Gender|null;age:number|null;nickname:string;interests:string[];wantsToLearn:string[];teaches:string[];strengths:string;goal:string};
export type AccountProfile=ProfileFields&{profileVersion:number;preferencesVersion:number};
export function profileEditInput(value:unknown,allowIncomplete=false):AccountProfile{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new AuthInputError('入力内容を確認してください。');
 const data=value as Record<string,unknown>;
 const fields=['gender','age','nickname','interests','wantsToLearn','teaches','strengths','goal','profileVersion','preferencesVersion'];
 if(Object.keys(data).some(key=>!fields.includes(key)))throw new AuthInputError('編集できない項目が含まれています。');
 function text(key:string,max:number,required=false){
  const v=data[key];
  if(allowIncomplete){
   if(typeof v!=='string')return '';
   return v.replace(/\0/g,'').trim();
  }
  if(typeof v!=='string'||v.trim().length>max||(required&&!v.trim())||v.includes('\0'))throw new AuthInputError('入力項目の文字数・内容を確認してください。');
  return v.trim();
 }
 function tags(key:string){
  const v=data[key];
  if(allowIncomplete){
   if(!Array.isArray(v))return [];
   return [...new Set(v.filter((x):x is string=>typeof x==='string').map(x=>x.replace(/\0/g,'').trim()).filter(Boolean))].slice(0,10);
  }
  if(!Array.isArray(v)||v.length>10||v.some(x=>typeof x!=='string'||!x.trim()||x.trim().length>30||x.includes('\0')))throw new AuthInputError('各分野は1項目30文字・10個以内で入力してください。');
  return [...new Set((v as string[]).map(x=>x.trim()))];
 }
 function version(key:string){const v=data[key];if(typeof v!=='number'||!Number.isInteger(v)||v<0||v>=2147483647)throw new AuthInputError('最新のプロフィールを読み込み直してください。');return v;}
 const demographics:Pick<ProfileFields,'gender'|'age'>=allowIncomplete
  ? {gender:data.gender==='male'||data.gender==='female'?data.gender:null,age:typeof data.age==='number'&&Number.isInteger(data.age)?data.age:null}
  : demographicInput(data);
 const nickname=allowIncomplete
  ? (typeof data.nickname==='string'?data.nickname.replace(/\0/g,'').trim():'')
  : normalizeNickname(data.nickname);
 return {...demographics,nickname,interests:tags('interests'),wantsToLearn:tags('wantsToLearn'),teaches:tags('teaches'),strengths:text('strengths',500),goal:text('goal',500),profileVersion:version('profileVersion'),preferencesVersion:version('preferencesVersion')};
}
