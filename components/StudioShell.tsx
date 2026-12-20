"use client";
import dynamic from "next/dynamic";
import Image from "next/image";

// The studio uses canvas, workers and WebGL, so it only renders in the browser.
const Studio = dynamic(() => import("./Studio"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center">
      <div className="text-center">
        <Image src="/clickermaker.png" alt="" width={64} height={64} loading="eager" className="mx-auto mb-3 motion-safe:animate-bounce" />
        <div className="text-sm text-neutral-500">Opening Clickermaker…</div>
      </div>
    </div>
  ),
});

export default function StudioShell() {
  return <Studio />;
}
