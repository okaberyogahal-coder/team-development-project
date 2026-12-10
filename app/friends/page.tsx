import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentWorldUser } from "../../server/auth/server";
import { getDatabase } from "../../server/db/client";
import { readFriendPage } from "../../server/friends/store";
import { FriendsClient } from "./FriendsClient";
import { accountFlowHref } from "../../shared/account-navigation";
import "./friends.css";

export const metadata: Metadata = {
  title: "フレンド | ミライフ",
  robots: { index: false, follow: false },
};

export default async function FriendsPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const focusIncoming = (await searchParams).section === 'incoming';
  const user = await getCurrentWorldUser();
  if (!user) redirect(accountFlowHref('/login', focusIncoming ? 'friend-requests' : 'friends'));
  const friends = await readFriendPage(getDatabase(), user.id);
  return <FriendsClient ownerId={user.id} nickname={user.profile?.nickname || "利用者"} initialData={{ ...friends, matches: [] }} focusIncoming={focusIncoming} />;
}
