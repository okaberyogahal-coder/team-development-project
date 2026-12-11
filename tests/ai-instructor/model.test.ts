import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateTutorReply,readTutorModelConfig} from '../../server/ai-instructor/model';
import {validateTutorReply} from '../../server/ai-instructor/output';
import {getPublicLesson} from '../../server/ai-instructor/material';
const lesson=getPublicLesson('natural-light')!;
const reply={kind:'answer',text:'カーテン越しの光を試しましょう。',sectionIds:['window-light']};
const envelope=(text:unknown)=>({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(text)}]}]});
test('answers must cite existing sections and stay within the output contract',()=>{
 assert.deepEqual(validateTutorReply(reply,lesson),reply);
 for(const value of [{...reply,sectionIds:['missing']},{...reply,sectionIds:[]},{...reply,text:'あ'.repeat(2001)},{...reply,kind:'other'},{...reply,kind:['out_of_scope'],sectionIds:[]},{...reply,extra:1}])assert.throws(()=>validateTutorReply(value,lesson),/INVALID_OUTPUT/);
 assert.deepEqual(validateTutorReply({kind:'out_of_scope',text:'この教材では確認できません。',sectionIds:[]},lesson).sectionIds,[]);
});
test('Responses request sends only lesson and bounded conversation with no server storage',async()=>{
 const fetcher:typeof fetch=async(_url,init)=>{
  const body=JSON.parse(init!.body as string);
  assert.equal(body.store,false);assert.equal(body.max_output_tokens,1200);
  assert.equal(body.text.format.type,'json_schema');
  assert.deepEqual(JSON.parse(body.input).lesson,lesson);
  assert.equal(body.model,'configured-model');
  return Response.json(envelope(reply));
 };
 assert.deepEqual(await generateTutorReply({lesson,messages:[],question:'光は？'},{apiKey:'test',model:'configured-model'},fetcher),reply);
});
test('unconfigured, failed, refused and malformed responses are distinct',async()=>{
 const input={lesson,messages:[],question:'q'},config={apiKey:'test',model:'test'};
 await assert.rejects(generateTutorReply(input,{apiKey:'',model:''}),/UNCONFIGURED/);
 for(const [response,code] of [
  [new Response('',{status:429}),'UPSTREAM_LIMIT'],
  [new Response('',{status:500}),'UPSTREAM'],
  [Response.json({status:'incomplete',output:[]}), 'INVALID_OUTPUT'],
  [Response.json({status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]}),'REFUSED'],
  [Response.json(envelope({...reply,sectionIds:['not-real']})),'INVALID_OUTPUT'],
 ] as const)await assert.rejects(generateTutorReply(input,config,async()=>response),new RegExp(code));
});
test('abort is reported as timeout',async()=>{
 await assert.rejects(generateTutorReply({lesson,messages:[],question:'q'},{apiKey:'test',model:'test'},async()=>{throw new DOMException('aborted','AbortError');}),/TIMEOUT/);
});

test('the local instructor prefers Gemini and accepts a backup-only configuration',()=>{
 const env={OPENAI_API_KEY:'openai',OPENAI_MODEL:'openai-model'};
 assert.deepEqual(readTutorModelConfig(env),{provider:'openai',apiKey:'openai',model:'openai-model'});
 assert.deepEqual(readTutorModelConfig({...env,GEMINI_API_KEY_BACKUP:' backup '}),{
  provider:'gemini',apiKey:'backup',model:'gemini-3.5-flash-lite',
 });
 assert.deepEqual(readTutorModelConfig({
  ...env,GEMINI_API_KEY:'primary',GEMINI_API_KEY_BACKUP:'backup',GEMINI_MODEL:'configured-gemini',
 }),{provider:'gemini',apiKey:'primary',backupApiKey:'backup',model:'configured-gemini'});
});

test('Gemini retries rejected, depleted, or rate-limited keys and validates the structured answer',async()=>{
 const input={lesson,messages:[],question:'光は？'};
 const config=readTutorModelConfig({GEMINI_API_KEY:'primary',GEMINI_API_KEY_BACKUP:'backup'});
 const geminiReply=(answer:typeof reply)=>Response.json({candidates:[{finishReason:'STOP',
  content:{parts:[{text:'internal thought',thought:true},{text:JSON.stringify(answer)}]},
 }]});
 for(const status of [401,402,429]){
  const keys:(string|null)[]=[];
  const result=await generateTutorReply(input,config,async(url,init)=>{
   assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
   const request=JSON.parse(String(init?.body));
   assert.equal(request.generationConfig.responseMimeType,'application/json');
   assert.deepEqual(request.generationConfig.responseJsonSchema.required,['kind','text','sectionIds']);
   assert.deepEqual(JSON.parse(request.contents[0].parts[0].text),input);
   keys.push(new Headers(init?.headers).get('x-goog-api-key'));
   return keys.length===1?new Response(null,{status}):geminiReply(reply);
  });
  assert.deepEqual(result,reply);
  assert.deepEqual(keys,['primary','backup']);
 }
 await assert.rejects(generateTutorReply(input,config,async()=>geminiReply({...reply,sectionIds:['missing']})),/INVALID_OUTPUT/);
});

test('Gemini refusals do not trigger the backup key and double-429 reports UPSTREAM_LIMIT',async()=>{
 const input={lesson,messages:[],question:'q'};
 const config=readTutorModelConfig({GEMINI_API_KEY:'primary',GEMINI_API_KEY_BACKUP:'backup'});
 const refusalKeys:(string|null)[]=[];
 await assert.rejects(generateTutorReply(input,config,async(_url,init)=>{
  refusalKeys.push(new Headers(init?.headers).get('x-goog-api-key'));
  return Response.json({promptFeedback:{blockReason:'SAFETY'}});
 }),/REFUSED/);
 assert.deepEqual(refusalKeys,['primary']);
 const limitKeys:(string|null)[]=[];
 await assert.rejects(generateTutorReply(input,config,async(_url,init)=>{
  limitKeys.push(new Headers(init?.headers).get('x-goog-api-key'));
  return new Response(null,{status:429});
 }),/UPSTREAM_LIMIT/);
 assert.deepEqual(limitKeys,['primary','backup']);
});
