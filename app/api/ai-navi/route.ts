import { createNaviHandlers } from '../../../server/ai-navi/handler';
import { readNaviModelConfig } from '../../../server/ai-navi/model-config';
import { readNaviData } from '../../../server/ai-navi/store';
import { allowAuthAttempt } from '../../../server/auth/http';
import { readAccountIdentity } from '../../../server/auth/session';
import { getDatabase } from '../../../server/db/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const {GET, POST} = createNaviHandlers({
  session: headers => readAccountIdentity(headers, getDatabase),
  read: (userId, options) => readNaviData(
    getDatabase(),
    userId,
    undefined,
    {popularityCacheTtlMs: 60_000, bypassPopularityCache: Boolean(options?.fresh)},
  ),
  allow: userId => allowAuthAttempt(getDatabase(), 'ai-navi-generate', userId, 3),
  config: readNaviModelConfig('account'),
});
