import Link from "next/link";

export default function Landing() {
  return (
    <main className="start">
      <div className="start__box">
        <p className="kicker">Side Quest</p>
        <h1 className="title title--xl">Send a quest</h1>
        <p className="muted start__lede">Real-life missions for your friends, dropped on a map.</p>
        <div className="start__menu">
          <Link className="btn btn--primary btn--block" href="/signup" transitionTypes={["nav-forward"]}>
            Sign up
          </Link>
          <Link className="btn btn--ghost btn--block" href="/login" transitionTypes={["nav-forward"]}>
            Log in
          </Link>
        </div>
      </div>
    </main>
  );
}
