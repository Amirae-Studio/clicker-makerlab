"use client";
import dynamic from "next/dynamic";

// The studio uses canvas, workers and WebGL, so it only renders in the browser.
const Studio = dynamic(() => import("./Studio"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center">
      <div className="text-center">
        <div className="mx-auto mb-3 size-12 animate-bounce rounded-2xl bg-gradient-to-br from-orange-400 to-red-500" />
        <div className="text-sm text-neutral-500">Opening PressPop Studio…</div>
      </div>
    </div>
  ),
});

export default function StudioShell() {
  return <Studio />;
}
