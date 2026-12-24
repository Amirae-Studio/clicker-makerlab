"use client";
import dynamic from "next/dynamic";
import { LogoMark } from "./Logo";

// The studio uses canvas, workers and WebGL, so it only renders in the browser.
const Studio = dynamic(() => import("./Studio"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-bg">
      <div className="text-center">
        <LogoMark className="mx-auto mb-3 size-16 text-accent motion-safe:animate-bounce" />
        <div className="text-sm text-muted">Opening Clicker Labs…</div>
      </div>
    </div>
  ),
});

export default function StudioShell() {
  return <Studio />;
}
