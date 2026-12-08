import Link from "next/link";

export default function NotFound() {
  return (
    <main className="start">
      <div className="start__box">
        <p className="kicker">Side Quest</p>
        <h1 className="title title--xl">Quest not found</h1>
        <p className="muted start__lede">This quest was deleted, or it isn&apos;t yours.</p>
        <Link className="btn btn--primary btn--block" href="/">
          Back to your quests
        </Link>
      </div>
    </main>
  );
}
