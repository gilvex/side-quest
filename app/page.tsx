import { currentUser } from "@/lib/auth";
import { friendsView } from "@/lib/friends";
import { questLists } from "@/lib/quests";
import Dashboard, { type Tab } from "@/components/Dashboard";
import Landing from "@/components/Landing";
import PageTransition from "@/components/PageTransition";

type Props = { searchParams: Promise<{ tab?: string; q?: string }> };

export default async function Page({ searchParams }: Props) {
  const user = await currentUser();
  if (!user)
    return (
      <PageTransition>
        <Landing />
      </PageTransition>
    );

  const [quests, friends, sp] = await Promise.all([questLists(user.id), friendsView(user.id), searchParams]);
  const tab: Tab = sp.tab === "sent" || sp.tab === "friends" ? sp.tab : "inbox";
  const list = tab === "sent" ? quests.sent : quests.inbox;
  const focusId = list.some((q) => q.id === sp.q) ? sp.q : undefined;

  return (
    <PageTransition>
      <Dashboard user={user} initialQuests={quests} initialFriends={friends} initialTab={tab} focusId={focusId} />
    </PageTransition>
  );
}
