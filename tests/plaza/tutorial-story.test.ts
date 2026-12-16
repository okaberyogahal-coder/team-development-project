import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isOnTutorialChapterRoute,
  normalizeTutorialState,
  routeAutoCompletesStep,
  TUTORIAL_CHAPTERS,
  TUTORIAL_NAVI_MOCK_SUGGESTIONS,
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

test('routeAutoCompletesStep matches public material details and manage subpages without false positives', () => {
  assert.equal(routeAutoCompletesStep('profile', '/account'), true);
  assert.equal(routeAutoCompletesStep('profile', '/'), false);

  assert.equal(routeAutoCompletesStep('learn', '/materials'), false);
  assert.equal(routeAutoCompletesStep('learn', '/materials/manage'), false);
  assert.equal(routeAutoCompletesStep('learn', '/materials/abc-123'), true);

  assert.equal(routeAutoCompletesStep('teach', '/materials/manage'), false);
  assert.equal(routeAutoCompletesStep('teach', '/materials/manage/new'), true);
  assert.equal(routeAutoCompletesStep('teach', '/materials/manage/mat-1'), true);
});

test('isOnTutorialChapterRoute distinguishes /materials vs /materials/manage accurately', () => {
  const learn = TUTORIAL_CHAPTERS.find(c => c.id === 'learn')!;
  const teach = TUTORIAL_CHAPTERS.find(c => c.id === 'teach')!;

  assert.equal(isOnTutorialChapterRoute(learn, '/materials'), true);
  assert.equal(isOnTutorialChapterRoute(learn, '/materials/abc'), true);
  assert.equal(isOnTutorialChapterRoute(learn, '/materials/manage'), false);

  assert.equal(isOnTutorialChapterRoute(teach, '/materials/manage'), true);
  assert.equal(isOnTutorialChapterRoute(teach, '/materials/manage/new'), true);
  assert.equal(isOnTutorialChapterRoute(teach, '/materials'), false);
});

test('curated tutorial AI Navi mock starts with the birdwatching proposal from B-san story', () => {
  assert.ok(TUTORIAL_NAVI_MOCK_SUGGESTIONS.length >= 3);
  assert.match(TUTORIAL_NAVI_MOCK_SUGGESTIONS[0].theme, /野鳥観察/);
});
