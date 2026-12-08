import { redirect } from "next/navigation";
import { currentUser, safeNext } from "@/lib/auth";
import PageTransition from "@/components/PageTransition";
import AuthForm from "@/components/AuthForm";

export const metadata = { title: "Log in · Side Quest" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await currentUser()) redirect(next);
  return (
    <PageTransition>
      <AuthForm mode="login" next={next} />
    </PageTransition>
  );
}
