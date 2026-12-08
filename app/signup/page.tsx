import { redirect } from "next/navigation";
import { currentUser, safeNext } from "@/lib/auth";
import PageTransition from "@/components/PageTransition";
import AuthForm from "@/components/AuthForm";

export const metadata = { title: "Sign up · Side Quest" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await currentUser()) redirect(next);
  return (
    <PageTransition>
      <AuthForm mode="signup" next={next} />
    </PageTransition>
  );
}
