import assert from 'node:assert/strict';
import test from 'node:test';
import {accountDestinationHref, accountFlowHref} from '../../shared/account-navigation';
import {materialDestination} from '../../shared/materials';
import {pilotMaterial, pilotQuestions, readPilotModelConfig} from '../../server/ai-instructor/pilot';

const materialId = '180e8fa7-3490-49b6-bbae-811f713cf3e9';

test('returns from login and signup to a validated material and section', () => {
  const target = materialDestination(materialId.toUpperCase(), 'window-light', 'plaza');
  assert.equal(accountFlowHref('/login', 'material-detail', undefined, target),
    `/login?next=material-detail&material=${materialId}&section=window-light&from=plaza`);
  assert.equal(accountDestinationHref('material-detail', undefined, target),
    `/materials/${materialId}?section=window-light&from=plaza`);
  assert.equal(accountDestinationHref('material-detail', undefined, materialDestination('https://example.com', 'window-light', 'plaza')), '/materials');
  assert.equal(accountDestinationHref('material-detail', undefined, materialDestination(materialId, ['window-light'], '/login')),
    `/materials/${materialId}`);
});

test('enables a member-facing instructor only with explicit material and AI settings', () => {
  const env = {AI_INSTRUCTOR_PILOT_MATERIAL_ID: materialId, GEMINI_API_KEY: 'key', GEMINI_API_KEY_BACKUP: 'backup'};
  assert.equal(pilotMaterial(env), null);
  assert.equal(pilotMaterial({...env, AI_INSTRUCTOR_PILOT_MATERIAL_VERSION: '1e3'}), null);
  assert.deepEqual(pilotMaterial({...env, AI_INSTRUCTOR_PILOT_MATERIAL_VERSION: '3'}), {materialId, materialVersion: 3});
  assert.equal(readPilotModelConfig(env).apiKey, '');
  assert.equal(readPilotModelConfig({...env, AI_INSTRUCTOR_PROVIDER: 'gemini'}).backupApiKey, 'backup');
  assert.deepEqual(Object.keys(pilotQuestions()[0]).sort(), ['choices', 'id', 'prompt', 'sectionId']);
});
