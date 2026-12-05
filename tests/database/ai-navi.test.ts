import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {buildNaviContext, readNaviData} from '../../server/ai-navi/store';
import {createDatabase} from '../../server/db/connection';

const url = new URL(process.env.DATABASE_URL || '');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.pathname.endsWith('_test'));

test('AIナビは本人の閲覧と完了を区別し、公開教材の利用者数だけを集計する', async () => {
  const db = createDatabase(url.href);
  const users: string[] = [];
  // Separate this analytics window from other test suites' live timestamps.
  const now = new Date('2098-06-10T00:00:00.000Z');
  const startedAt = new Date('2098-06-01T00:00:00.000Z');
  const completedAt = new Date('2098-06-02T00:00:00.000Z');
  const startOfWindow = new Date(now.getTime() - 30 * 86400000);
  try {
    for (let i = 0; i < 8; i++) {
      const user = await db.user.create({
        data: i === 6 ? {status: 'SUSPENDED'} : i === 7 ? {deletedAt: new Date()} : {},
      });
      if (i < 5) assert.equal(user.status, 'PENDING');
      users.push(user.id);
    }
    const [owner, learnerA, learnerB, learnerC, learnerD, olderLearner, suspendedLearner, deletedLearner] = users;
    await db.learningPreferences.create({data: {userId: owner, interests: ['写真'], goal: '非公開の目標'}});
    await db.learningPreferences.create({data: {userId: learnerA, interests: ['他人の関心']}});
    const asset = await db.mediaAsset.create({data: {
      ownerId: owner, storageKey: `test/${randomUUID()}`, mimeType: 'video/mp4', kind: 'VIDEO', status: 'READY',
    }});
    async function material(title: string, status: 'PUBLISHED' | 'HIDDEN', createdAt = now, category = '趣味') {
      return db.learningMaterial.create({data: {
        title, description: '観察の教材', category, kind: 'VIDEO',
        authorId: owner, mediaAssetId: asset.id, status, createdAt,
      }});
    }
    const popular = await material('花の観察', 'PUBLISHED');
    const other = await material('空の観察', 'PUBLISHED');
    const hidden = await material('非公開の教材', 'HIDDEN');
    const progress = (userId: string, item: typeof popular, at = startedAt) => ({
      userId, materialId: item.id, materialVersion: item.version, titleSnapshot: item.title, startedAt: at,
    });
    await db.materialProgress.createMany({data: [
      {...progress(owner, popular), status: 'COMPLETED', completedAt},
      ...[learnerA, learnerB, learnerC].map(userId => progress(userId, popular)),
      progress(learnerD, other),
      progress(olderLearner, other, startOfWindow),
      progress(suspendedLearner, other),
      progress(deletedLearner, other),
      progress(owner, hidden),
    ]});

    const data = await readNaviData(db, owner, now);
    assert.deepEqual(data.history.map(item => [item.materialId, item.kind]), [[popular.id, 'complete'], [popular.id, 'view']]);
    assert.deepEqual(data.interests.map(item => item.label), ['写真']);
    assert.deepEqual(new Set(data.materials.map(item => item.id)), new Set([popular.id, other.id]));
    assert.equal(data.popularity.activeUsers, 5);
    assert.deepEqual(data.popularity.items, [{materialId: popular.id, users: 4, ratio: 0.8, popular: true}]);
    const another = await readNaviData(db, learnerA, now);
    assert.deepEqual(another.history.map(item => item.kind), ['view']);
    assert.deepEqual(another.interests.map(item => item.label), ['他人の関心']);

    await db.learningMaterial.update({where: {id: popular.id}, data: {status: 'HIDDEN'}});
    const after = await readNaviData(db, owner, now);
    assert.deepEqual(after.history, []);
    assert.deepEqual(after.popularity.items, []);
    assert.ok(!after.materials.some(item => item.id === popular.id));

    await db.learningMaterial.update({where: {id: popular.id}, data: {status: 'PUBLISHED'}});
    const olderDate = new Date('2098-02-01T00:00:00Z');
    const historyOnly = await material('本人が以前見た教材', 'PUBLISHED', olderDate, '植物');
    const olderMatch = await material('古い写真の教材', 'PUBLISHED', olderDate, '写真教室');
    for (let index = 0; index < 24; index++) await material(`新着教材 ${index}`, 'PUBLISHED');
    await db.materialProgress.create({data: progress(owner, historyOnly, olderDate)});

    const withHistory = await readNaviData(db, owner, now);
    const withoutHistory = await readNaviData(db, learnerD, now);
    assert.ok(withHistory.history.some(item => item.materialId === historyOnly.id));
    const popularContext = buildNaviContext(withHistory, 'popularity');
    assert.deepEqual(popularContext, buildNaviContext(withoutHistory, 'popularity'));
    assert.deepEqual(popularContext.candidates.map(item => item.id), [popular.id]);
    const interestContext = buildNaviContext(withHistory, 'interest');
    assert.deepEqual(interestContext.candidates[0].sources, ['interest']);
    assert.equal(interestContext.candidates[0].id, olderMatch.id);
    assert.ok(!interestContext.candidates.some(item => item.id === historyOnly.id));
  } finally {
    try {
      await db.materialProgress.deleteMany({where: {userId: {in: users}}});
      await db.learningMaterial.deleteMany({where: {authorId: {in: users}}});
      await db.mediaAsset.deleteMany({where: {ownerId: {in: users}}});
      await db.user.deleteMany({where: {id: {in: users}}});
    } finally {
      await db.$disconnect();
    }
  }
});
