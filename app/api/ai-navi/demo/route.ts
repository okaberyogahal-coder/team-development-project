import {getLocalDemoRepository} from '../../../../server/local-demo/repository';
import { createDemoHandler } from '../../../../server/ai-navi/demo-handler';
import { readNaviModelConfig } from '../../../../server/ai-navi/model-config';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const POST=createDemoHandler({
  environment:process.env.NODE_ENV,
  repo:getLocalDemoRepository(),
  enabled:process.env.MILIFE_AI_NAVI_DEMO==='local',
  config:readNaviModelConfig('demo'),
});
