import { createNaviHandlers } from '../../../server/ai-navi/handler';
import { readNaviData } from '../../../server/ai-navi/store';
import { allowAuthAttempt } from '../../../server/auth/http';
import { readAccountSession } from '../../../server/auth/session';
import { getDatabase } from '../../../server/db/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const {GET, POST} = createNaviHandlers({
  async session(headers) {
    const session = await readAccountSession(headers, getDatabase);
    return session && {userId: session.user.id, sessionId: session.sessionId};
  },
  read: userId => readNaviData(getDatabase(), userId),
  allow: userId => allowAuthAttempt(getDatabase(), 'ai-navi-generate', userId, 3),
  config: {apiKey: process.env.OPENAI_API_KEY ?? '', model: process.env.OPENAI_MODEL ?? ''},
});
