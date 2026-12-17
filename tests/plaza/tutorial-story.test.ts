import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isOnTutorialChapterRoute,
  matchTutorialMockMaterials,
  normalizeTutorialState,
  routeAutoCompletesStep,
  TUTORIAL_CHAPTERS,
  TUTORIAL_NAVI_MOCK_SUGGESTIONS,
  TUTORIAL_PERSONA,
} from '../../shared/tutorial-story';

test('normalizeTutorialState clamps invalid indices and filters unknown step IDs', () => {
  const normalized = normalizeTutorialState({
    phase: 'running',
    stepIndex: 99,
    completedSteps: ['profile', 'unknown', 'learn', 'learn'],
    minimized: true,
  });
  assert.equal(normalized.phase, 'running');
  assert.equal(normalized.stepIndex, TUTORIAL_CHAPTERS.length - 1);
  assert.deepEqual(normalized.completedSteps, ['profile', 'learn']);
  assert.equal(normalized.minimized, true);

  const invalid = normalizeTutorialState(null);
  assert.equal(invalid.phase, 'idle');
  assert.equal(invalid.stepIndex, 0);
  assert.deepEqual(invalid.completedSteps, []);
});

test('routeAutoCompletesStep matches public material details, manage subpages, and AI Navi birdwatching step', () => {
  assert.equal(routeAutoCompletesStep('profile', '/account'), true);
  assert.equal(routeAutoCompletesStep('profile', '/'), false);

  assert.equal(routeAutoCompletesStep('learn', '/materials'), false);
  assert.equal(routeAutoCompletesStep('learn', '/materials/manage'), false);
  assert.equal(routeAutoCompletesStep('learn', '/materials/abc-123'), true);

  assert.equal(routeAutoCompletesStep('teach', '/materials/manage'), false);
  assert.equal(routeAutoCompletesStep('teach', '/materials/manage/new'), true);
  assert.equal(routeAutoCompletesStep('teach', '/materials/manage/mat-1'), true);

  assert.equal(routeAutoCompletesStep('birdwatch', '/ai-navi', ''), false);
  assert.equal(routeAutoCompletesStep('birdwatch', '/materials/abc-123', ''), false);
  assert.equal(routeAutoCompletesStep('birdwatch', '/materials/manage', '?from=navi'), false);
  assert.equal(routeAutoCompletesStep('birdwatch', '/materials/abc-123', '?from=navi'), true);
  assert.equal(routeAutoCompletesStep('birdwatch', '/materials/abc-123', '?from=plaza'), true);
});

test('isOnTutorialChapterRoute distinguishes /materials, /materials/manage, and birdwatch accurately', () => {
  const learn = TUTORIAL_CHAPTERS.find(c => c.id === 'learn')!;
  const teach = TUTORIAL_CHAPTERS.find(c => c.id === 'teach')!;
  const birdwatch = TUTORIAL_CHAPTERS.find(c => c.id === 'birdwatch')!;

  assert.equal(TUTORIAL_CHAPTERS.length, 7);
  assert.equal(TUTORIAL_CHAPTERS[4].id, 'birdwatch');

  assert.equal(isOnTutorialChapterRoute(learn, '/materials'), true);
  assert.equal(isOnTutorialChapterRoute(learn, '/materials/abc'), true);
  assert.equal(isOnTutorialChapterRoute(learn, '/materials/manage'), false);

  assert.equal(isOnTutorialChapterRoute(teach, '/materials/manage'), true);
  assert.equal(isOnTutorialChapterRoute(teach, '/materials/manage/new'), true);
  assert.equal(isOnTutorialChapterRoute(teach, '/materials'), false);

  assert.equal(isOnTutorialChapterRoute(birdwatch, '/ai-navi'), true);
  assert.equal(isOnTutorialChapterRoute(birdwatch, '/materials/abc'), true);
  assert.equal(isOnTutorialChapterRoute(birdwatch, '/materials'), false);
  assert.equal(isOnTutorialChapterRoute(birdwatch, '/materials/manage'), false);
});

test('curated tutorial AI Navi mock uses Haru-san persona and matches related materials', () => {
  assert.equal(TUTORIAL_PERSONA.name, 'はるさん');
  assert.ok(TUTORIAL_NAVI_MOCK_SUGGESTIONS.length >= 3);
  assert.match(TUTORIAL_NAVI_MOCK_SUGGESTIONS[0].theme, /野鳥観察/);

  const catalog = [
    {id: 'm1', title: 'はじめての野鳥観察入門：双眼鏡なしでも始める公園バードウォッチング'},
    {id: 'm2', title: '身近な生き物の観察ノート：公園で見つかる野鳥と昆虫の特徴'},
    {id: 'm3', title: '季節ごとの自然の変化を楽しむ：春夏秋冬の草花と木の芽の歩き方'},
    {id: 'm4', title: '端材でつくる木工DIY：小さな小物入れと野鳥のえさ台アイデア'},
  ];
  assert.deepEqual(
    matchTutorialMockMaterials(TUTORIAL_NAVI_MOCK_SUGGESTIONS[0].materialKeywords, catalog, 2),
    ['m1', 'm2'],
  );
  assert.deepEqual(
    matchTutorialMockMaterials(TUTORIAL_NAVI_MOCK_SUGGESTIONS[1].materialKeywords, catalog, 2),
    ['m2', 'm3'],
  );
  assert.deepEqual(
    matchTutorialMockMaterials(TUTORIAL_NAVI_MOCK_SUGGESTIONS[2].materialKeywords, catalog, 2),
    ['m4'],
  );
});
