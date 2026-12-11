import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { naviQuestions, type NaviQuestion } from '../../shared/ai-navi-questions';
import { selectCandidates } from './candidates';
import {
  invalidateNaviPopularityCache,
  readCachedNaviPopularity,
  readPopularityEpoch,
  writeCachedNaviPopularity,
} from './popularity-cache';
import {publishedMaterial as published} from '../materials/store';
import type { DiscoveryContext, LearningEvent, NaviData } from './types';

const materialFields = {id: true, title: true, description: true, category: true, tags: true, version: true} satisfies Prisma.LearningMaterialSelect;
const progressFields = {startedAt: true, completedAt: true, titleSnapshot: true, materialVersion: true, material: {select: materialFields}} satisfies Prisma.MaterialProgressSelect;
const historyLimit = 20;

export function readNaviMaterial(db: PrismaClient, id: string) {
  return db.learningMaterial.findFirst({
    where: {id, ...published},
    select: {title: true, description: true, category: true, kind: true},
  });
}

function normalizeTopicTerms(topics: string[]) {
  return [...new Set(topics.map(topic => topic.normalize('NFKC').trim().toLowerCase()).filter(Boolean))];
}

async function findMatchingMaterialIdsByGroup(
  db: Prisma.TransactionClient,
  historyTopics: string[],
  interestTopics: string[],
): Promise<{historyMatches: string[]; interestMatches: string[]}> {
  const historyTerms = normalizeTopicTerms(historyTopics);
  const interestTerms = normalizeTopicTerms(interestTopics);
  if (!historyTerms.length && !interestTerms.length) return {historyMatches: [], interestMatches: []};
  const rows = await db.$queryRaw<{grp: string; id: string}[]>`
    WITH candidates AS (
      SELECT m.id,
        ARRAY(
          SELECT lower(btrim(normalize(tags.label, NFKC)))
          FROM unnest(ARRAY[m.category::text] || m.tags) AS tags(label)
          WHERE btrim(normalize(tags.label, NFKC)) <> ''
        ) AS labels
      FROM app.learning_materials m
      JOIN app.media_assets a ON a.id = m.media_asset_id
      WHERE m.status = 'PUBLISHED' AND m.deleted_at IS NULL AND a.status = 'READY'
    ),
    matched AS (
      SELECT 'history'::text AS grp, c.id, row_number() OVER (ORDER BY c.id) AS rn
      FROM candidates c
      WHERE jsonb_array_length(${JSON.stringify(historyTerms)}::jsonb) > 0
        AND EXISTS (
          SELECT 1
          FROM unnest(c.labels) AS topic(label)
          CROSS JOIN jsonb_array_elements_text(${JSON.stringify(historyTerms)}::jsonb) AS terms(label)
          WHERE strpos(topic.label, terms.label) > 0 OR strpos(terms.label, topic.label) > 0
        )
      UNION ALL
      SELECT 'interest'::text AS grp, c.id, row_number() OVER (ORDER BY c.id) AS rn
      FROM candidates c
      WHERE jsonb_array_length(${JSON.stringify(interestTerms)}::jsonb) > 0
        AND EXISTS (
          SELECT 1
          FROM unnest(c.labels) AS topic(label)
          CROSS JOIN jsonb_array_elements_text(${JSON.stringify(interestTerms)}::jsonb) AS terms(label)
          WHERE strpos(topic.label, terms.label) > 0 OR strpos(terms.label, topic.label) > 0
        )
    )
    SELECT grp, id FROM matched WHERE rn <= 20 ORDER BY grp, id
  `;
  const historyMatches: string[] = [];
  const interestMatches: string[] = [];
  for (const row of rows) {
    if (row.grp === 'history') historyMatches.push(row.id);
    else if (row.grp === 'interest') interestMatches.push(row.id);
  }
  return {historyMatches, interestMatches};
}

async function readPopularity(db: Prisma.TransactionClient, end: Date) {
  const start = new Date(end.getTime() - 30 * 86400000);
  // MaterialProgress has one row per user and material, including when both dates are in range.
  const rows = await db.$queryRaw<{materialId: string; users: number; activeUsers: number}[]>`
    WITH recent AS (
      SELECT p.material_id, p.user_id,
        COALESCE(p.completed_at > ${start} AND p.completed_at <= ${end}, false) AS completed
      FROM app.material_progress p
      JOIN app.learning_materials m ON m.id = p.material_id
      JOIN app.media_assets a ON a.id = m.media_asset_id
      JOIN app.users u ON u.id = p.user_id
      WHERE m.status = 'PUBLISHED' AND m.deleted_at IS NULL AND a.status = 'READY'
        AND u.status IN ('PENDING', 'ACTIVE') AND u.deleted_at IS NULL
        AND ((p.started_at > ${start} AND p.started_at <= ${end})
          OR (p.completed_at > ${start} AND p.completed_at <= ${end}))
    ), audience AS (
      SELECT count(DISTINCT user_id)::int AS size FROM recent
    )
    SELECT r.material_id AS "materialId", count(*)::int AS users, a.size AS "activeUsers"
    FROM recent r CROSS JOIN audience a
    WHERE a.size >= 5
    GROUP BY r.material_id, a.size
    HAVING count(*) * 100 >= a.size::bigint * 80
    ORDER BY count(*) FILTER (WHERE r.completed) DESC, users DESC, r.material_id
    LIMIT 10
  `;
  return {
    start: start.getTime(),
    end: end.getTime(),
    activeUsers: rows[0]?.activeUsers ?? 0,
    items: rows.map(({materialId, users, activeUsers}) => ({
      materialId, users, ratio: users / activeUsers, popular: true,
    })),
  };
}

export async function readNaviData(
  db: PrismaClient,
  userId: string,
  customNow?: Date,
  options?: {popularityCacheTtlMs?: number; bypassPopularityCache?: boolean},
): Promise<NaviData> {
  const now = customNow ?? new Date();
  const cacheTtlMs = !customNow && options?.popularityCacheTtlMs ? options.popularityCacheTtlMs : 0;
  const cacheEpoch = readPopularityEpoch();
  const reusablePopularity = cacheTtlMs > 0 && !options?.bypassPopularityCache
    ? readCachedNaviPopularity(db, now.getTime())
    : null;

  return db.$transaction(async tx => {
    const where = {userId, material: published};
    const catalogOrder = [{createdAt: 'desc'}, {id: 'asc'}] satisfies Prisma.LearningMaterialOrderByWithRelationInput[];
    const [profile, viewed, completed, freshPopularity, recent] = await Promise.all([
      tx.user.findUnique({
        where: {id: userId},
        select: {profile: {select: {wantsToLearn: true}}, preferences: {select: {interests: true}}},
      }),
      tx.materialProgress.findMany({
        where: {...where, startedAt: {lte: now}},
        select: progressFields, orderBy: [{startedAt: 'desc'}, {materialId: 'asc'}], take: historyLimit,
      }),
      tx.materialProgress.findMany({
        where: {...where, status: 'COMPLETED', completedAt: {lte: now}},
        select: progressFields, orderBy: [{completedAt: 'desc'}, {materialId: 'asc'}], take: historyLimit,
      }),
      reusablePopularity ? Promise.resolve(null) : readPopularity(tx, now),
      tx.learningMaterial.findMany({
        where: published, select: {...materialFields, createdAt: true}, orderBy: catalogOrder, take: 24,
      }),
    ]);

    const labels = [...(profile?.preferences?.interests ?? []), ...(profile?.profile?.wantsToLearn ?? [])];
    const interests = [...new Set(labels.map(label => label.trim()).filter(Boolean))]
      .slice(0, 10).map((label, index) => ({id: `interest:${index + 1}`, label}));

    function historyEntry(row: typeof viewed[number], kind: 'view' | 'complete', at: Date) {
      const sameVersion = row.materialVersion === row.material.version;
      return {
        id: `${kind}:${row.material.id}`, materialId: row.material.id, kind, at: at.toISOString(),
        title: row.titleSnapshot,
        description: sameVersion ? row.material.description : '',
        topics: sameVersion ? [row.material.category, ...row.material.tags] : [],
      };
    }
    const history = [
      ...viewed.map(row => historyEntry(row, 'view', row.startedAt)),
      ...completed.flatMap(row => row.completedAt ? [historyEntry(row, 'complete', row.completedAt)] : []),
    ].sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)).slice(0, historyLimit);

    let popularity = reusablePopularity;
    if (!popularity) {
      popularity = freshPopularity!;
      if (cacheTtlMs > 0) {
        writeCachedNaviPopularity(db, popularity, now.getTime() + cacheTtlMs, cacheEpoch);
      }
    }
    const recentIds = recent.map(item => item.id);
    const popularIds = popularity.items.map(item => item.materialId);
    const {historyMatches, interestMatches} = await findMatchingMaterialIdsByGroup(
      tx,
      history.flatMap(item => item.topics),
      interests.map(item => item.label),
    );
    const historyIds = [...history.map(item => item.materialId), ...historyMatches, ...recentIds];
    const interestIds = [...interestMatches, ...recentIds];
    const discoverIds = [...new Set([...historyIds, ...interestIds, ...popularIds])];
    const recentById = new Map(recent.map(item => [item.id, item]));
    const missingIds = discoverIds.filter(id => !recentById.has(id));
    const extraCatalog = missingIds.length > 0
      ? await tx.learningMaterial.findMany({
        where: {...published, id: {in: missingIds}}, select: {...materialFields, createdAt: true}, orderBy: catalogOrder,
      })
      : [];
    const discoverSet = new Set(discoverIds);
    const catalog = [
      ...recent.filter(item => discoverSet.has(item.id)),
      ...extraCatalog,
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id));
    const materials = catalog.map(({id, title, description, category, tags, version}) => ({
      id, title, description, version, topics: [category, ...tags], published: true,
    }));
    const publishedIds = new Set(materials.map(item => item.id));
    const livePopularityItems = popularity.items.filter(item => publishedIds.has(item.materialId));
    if (reusablePopularity && livePopularityItems.length !== popularity.items.length) {
      invalidateNaviPopularityCache();
    }
    const filteredPopularity = livePopularityItems.length === popularity.items.length
      ? popularity : {...popularity, items: livePopularityItems};
    const filteredPopularIds = filteredPopularity.items.map(item => item.materialId);
    const candidateIds = {
      discover: discoverIds.filter(id => publishedIds.has(id)),
      history: [...new Set(historyIds)],
      interest: [...new Set(interestIds)],
      popularity: filteredPopularIds,
    };
    return {history, interests, materials, popularity: filteredPopularity, candidateIds};
  }, {isolationLevel: 'RepeatableRead'});
}

export function buildNaviContext(data: NaviData, question: NaviQuestion = 'discover'): DiscoveryContext {
  const history = question === 'discover' || question === 'history' ? data.history : [];
  const interests = question === 'discover' || question === 'interest' ? data.interests : [];
  const popularity = question === 'discover' || question === 'popularity'
    ? data.popularity : {...data.popularity, activeUsers: 0, items: []};
  const allowed = new Set(data.candidateIds[question]);
  const materials = data.materials.filter(material => allowed.has(material.id));
  const events: LearningEvent[] = history.filter(item => item.topics.length > 0).map(item => ({
    userId: '', materialId: item.materialId, kind: item.kind, at: Date.parse(item.at),
  }));
  const selected = selectCandidates(materials, {
    events, interests: interests.map(item => item.label), goals: [], feedback: [],
  }, popularity);
  const catalog = new Map(materials.map(({id, title, description, topics, published}) => [
    id, {id, title, description: description.slice(0, 600), topics: topics.slice(0, 12), published},
  ]));
  const candidates = selected.flatMap(({materialId, sources}) => {
    const material = catalog.get(materialId);
    return material ? [{...material, sources}] : [];
  });
  const candidateIds = new Set(candidates.map(item => item.id));
  return {
    question: naviQuestions[question].label,
    history: history.map(({id, materialId, kind, title, description, topics}) => ({
      id, materialId, kind, title, description: description.slice(0, 600), topics: topics.slice(0, 12),
    })),
    interests,
    candidates,
    popularity: {...popularity, items: popularity.items.filter(item => candidateIds.has(item.materialId))},
  };
}
