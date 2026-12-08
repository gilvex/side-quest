import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import PageTransition from "@/components/PageTransition";
import ProfileForm from "@/components/ProfileForm";

export const metadata = { title: "Profile · Side Quest" };

export default async function ProfilePage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/profile");
  return (
    <PageTransition>
      <ProfileForm user={user} />
    </PageTransition>
  );
}
