import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { friendsView } from "@/lib/friends";
import PageTransition from "@/components/PageTransition";
import Compose from "@/components/Compose";

export const metadata = { title: "New quest · Side Quest" };

export default async function NewQuestPage({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/new");
  const [{ friends }, { to }] = await Promise.all([friendsView(user.id), searchParams]);
  return (
    <PageTransition>
      <Compose me={user} friends={friends} initialTo={to} />
    </PageTransition>
  );
}
