import { ViewTransition, type ReactNode } from "react";

/**
 * Slides a page in from the right on forward navigations and from the left on back ones.
 * Links opt in with transitionTypes={["nav-forward"]} or {["nav-back"]}; untagged updates don't animate.
 */
export default function PageTransition({ children }: { children: ReactNode }) {
  const types = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" };
  return (
    <ViewTransition enter={types} exit={types} default="none">
      {children}
    </ViewTransition>
  );
}
