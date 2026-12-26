import type { Metadata } from 'next';
import { AvatarEditorPage } from '../AvatarEditorPage';

export const metadata: Metadata = {
  title: 'アバター作成・編集 | ミライフ',
  description: '自分らしい3Dアバターに着せ替えて、未来都市ミライフへ参加しましょう。',
};

export default function AvatarV3VerificationPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <AvatarEditorPage searchParams={searchParams} verification />;
}
