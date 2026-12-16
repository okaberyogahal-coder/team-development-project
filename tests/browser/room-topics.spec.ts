import {test,expect,type FrameLocator} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {PLAZA_ROOMS} from '../../shared/plaza-rooms';

type State={panel:string;roomId:string|null;topicId:string|null;position:{x:number;y:number;z:number}};
const catalog=JSON.parse(readFileSync('unity/FutureCity/Assets/FutureCity/Resources/RoomTopics.json','utf8')) as {rooms:{roomId:string;topics:{id:string;title:string}[]}[]};
async function snapshot(world:FrameLocator):Promise<State>{
 return world.locator('body').evaluate(async()=>{
  const w=window as unknown as {unityInstance:{SendMessage:(object:string,method:string)=>void};melifeWorldInteraction?:State};
  delete w.melifeWorldInteraction;w.unityInstance.SendMessage('MiraiLife','ReportWebInteraction');
  for(let i=0;i<60&&!w.melifeWorldInteraction;i++)await new Promise(r=>setTimeout(r,16));
  if(!w.melifeWorldInteraction)throw new Error('World receipt missing');return w.melifeWorldInteraction;
 });
}
test('all four rooms expose their five usable topics and remember independent choices',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/plaza');
 const world=page.frameLocator('iframe[title="ミライフ Unityワールド"]');
 await expect(world.locator('body')).toHaveAttribute('data-unity-state','ready',{timeout:150000});
 await expect(world.locator('#loading')).toBeHidden();
 const startBtn=page.getByRole('button',{name:'3D広場へ参加する'});
 await expect(startBtn).toBeVisible({timeout:15000});
 await startBtn.click();
 await expect.poll(async()=>(await snapshot(world)).panel).toBe('None');

 const canvas=world.locator('canvas');
 async function enter(index:number){
  const roomDef=PLAZA_ROOMS[index];
  await canvas.focus();await page.keyboard.press('3',{delay:150});
  await expect.poll(async()=>(await snapshot(world)).panel).toBe('Connect');
  const card=page.getByRole('article',{name:roomDef.name});
  await card.getByRole('button',{name:/この部屋に入る|この部屋にいる/}).click();
  await expect.poll(async()=>(await snapshot(world)).panel).toBe('RoomTopics');
  expect((await snapshot(world)).roomId).toBe(roomDef.id);
 }

 for(let index=0;index<PLAZA_ROOMS.length;index++){
  const roomDef=PLAZA_ROOMS[index];
  await enter(index);
  const room=catalog.rooms.find(r=>r.roomId===roomDef.id)!;
  const before=await snapshot(world);await page.keyboard.down('ArrowUp');await page.waitForTimeout(250);await page.keyboard.up('ArrowUp');
  const still=await snapshot(world);expect(Math.hypot(still.position.x-before.position.x,still.position.z-before.position.z)).toBeLessThan(.01);

  const topicItems=page.locator('.plaza-hud-topic-item');
  await expect(topicItems).toHaveCount(room.topics.length);
  for(let i=0;i<room.topics.length;i++){
   await topicItems.nth(i).click();
   await expect.poll(async()=>(await snapshot(world)).topicId).toBe(room.topics[i].id);
  }
  await page.screenshot({path:info.outputPath(roomDef.id+'-topic.png')});
  await page.keyboard.press('Escape',{delay:150});await expect.poll(async()=>(await snapshot(world)).panel).toBe('None');
  await page.getByRole('button',{name:'お題を選ぶ'}).click();
  await expect.poll(async()=>(await snapshot(world)).panel).toBe('RoomTopics');
  expect((await snapshot(world)).topicId).toBe(room.topics[4].id);
  await page.keyboard.press('Escape',{delay:150});
  await expect.poll(async()=>(await snapshot(world)).panel).toBe('None');
  await page.getByRole('button',{name:'ロビーへ戻る'}).click();
  await expect.poll(async()=>(await snapshot(world)).roomId).toBeFalsy();
 }

 await enter(2);expect((await snapshot(world)).topicId).toBe(catalog.rooms.find(r=>r.roomId==='cafe')!.topics[4].id);
 await page.keyboard.press('Escape',{delay:150});
 await expect.poll(async()=>(await snapshot(world)).panel).toBe('None');
 await canvas.focus();
 const before=await snapshot(world);
 await page.keyboard.down('ArrowUp');await page.waitForTimeout(300);await page.keyboard.up('ArrowUp');const after=await snapshot(world);
 expect(Math.hypot(after.position.x-before.position.x,after.position.z-before.position.z)).toBeGreaterThan(.05);
 expect(errors).toEqual([]);
});
