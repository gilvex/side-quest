import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { questFor } from "@/lib/quests";
import PageTransition from "@/components/PageTransition";
import QuestView from "@/components/QuestView";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "Quest · Side Quest", robots: { index: false } };

export default async function QuestPage({ params }: Props) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/q/${id}`)}`);
  const quest = await questFor(user.id, id);
  if (!quest) notFound();
  return (
    <PageTransition>
      <QuestView initial={quest} viewerId={user.id} />
    </PageTransition>
  );
}
