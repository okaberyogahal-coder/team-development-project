import type { PrismaClient } from '../../generated/prisma/client';
import type { PublicLesson, QuizResult } from '../../shared/ai-instructor';
import { materialIdPattern } from '../../shared/materials';
import { materialFileSelect, publishedMaterial, readyMaterialFile } from '../materials/store';
import { getPublicLesson, getPublicStudyQuestions, gradeQuestion } from './material';
import type { TutorModelConfig } from './model';
import { readGeminiConfig } from '../ai/gemini';

const lessonKey = 'natural-light';

export function pilotMaterial(env: Record<string, string | undefined> = process.env) {
  const materialId = env.AI_INSTRUCTOR_PILOT_MATERIAL_ID?.trim().toLowerCase() ?? '';
  const version = env.AI_INSTRUCTOR_PILOT_MATERIAL_VERSION?.trim() ?? '';
  const materialVersion = Number(version);
  if (!materialIdPattern.test(materialId) || !/^[1-9]\d*$/.test(version) || materialVersion > 2147483647) return null;
  return {materialId, materialVersion};
}

export function pilotLesson(id: string, version: number): PublicLesson | null {
  const binding = pilotMaterial();
  if (binding?.materialId !== id || binding.materialVersion !== version) return null;
  const lesson = getPublicLesson(lessonKey);
  return lesson && {...lesson, id, version};
}

export const pilotQuestions = () => getPublicStudyQuestions(lessonKey);

export function gradePilotQuestion(questionId: string, choice: number) {
  return gradeQuestion(lessonKey, questionId, choice);
}

export function readPilotModelConfig(env: Record<string, string | undefined> = process.env): TutorModelConfig {
  if (env.AI_INSTRUCTOR_PROVIDER === 'gemini') return {provider: 'gemini', ...readGeminiConfig(env)};
  if (env.AI_INSTRUCTOR_PROVIDER === 'openai') {
    return {provider: 'openai', apiKey: env.OPENAI_API_KEY?.trim() ?? '', model: env.OPENAI_MODEL?.trim() ?? ''};
  }
  return {apiKey: '', model: ''};
}

export async function readPublishedPilot(db: PrismaClient, id: string) {
  if (pilotMaterial()?.materialId !== id) return null;
  const material = await db.learningMaterial.findFirst({
    where: {id, ...publishedMaterial},
    select: {id: true, version: true, kind: true, media: {select: materialFileSelect}},
  });
  return material && readyMaterialFile(material.kind, material.media) ? pilotLesson(material.id, material.version) : null;
}

function studyKey(userId: string, lesson: PublicLesson) {
  return {userId, materialId: lesson.id, materialVersion: lesson.version};
}

export async function readPilotProgress(db: PrismaClient, userId: string, lesson: PublicLesson) {
  const row = await db.materialStudyProgress.findUnique({
    where: {userId_materialId_materialVersion: studyKey(userId, lesson)},
    select: {sectionId: true, answers: {select: {questionId: true, choice: true}}},
  });
  const results: Record<string, QuizResult> = {};
  for (const {questionId, choice} of row?.answers ?? []) results[questionId] = gradePilotQuestion(questionId, choice);
  return {sectionId: row?.sectionId ?? null, results};
}

export async function savePilotProgress(
  db: PrismaClient, userId: string, lesson: PublicLesson, sectionId: string,
  answer?: {questionId: string; choice: number},
) {
  const key = studyKey(userId, lesson);
  return db.$transaction(async tx => {
    await tx.materialStudyProgress.upsert({
      where: {userId_materialId_materialVersion: key},
      create: {...key, sectionId},
      update: {sectionId},
    });
    if (!answer) return null;
    await tx.materialStudyAnswer.createMany({data: {...key, ...answer}, skipDuplicates: true});
    const saved = await tx.materialStudyAnswer.findUniqueOrThrow({
      where: {userId_materialId_materialVersion_questionId: {...key, questionId: answer.questionId}},
      select: {choice: true},
    });
    return gradePilotQuestion(answer.questionId, saved.choice);
  });
}

export async function readPilotResume(db: PrismaClient, userId: string) {
  const binding = pilotMaterial();
  if (!binding) return null;
  const lesson = await readPublishedPilot(db, binding.materialId);
  if (!lesson) return null;
  const row = await db.materialStudyProgress.findUnique({
    where: {userId_materialId_materialVersion: studyKey(userId, lesson)},
    select: {sectionId: true},
  });
  const section = lesson.sections.find(item => item.id === row?.sectionId);
  return section ? {materialId: lesson.id, title: lesson.title, sectionId: section.id, sectionTitle: section.title} : null;
}
