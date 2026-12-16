"use client";

/**
 * Shown over the model while it builds: a little clicker whose button keeps
 * pressing down with a "click" ripple. The first build shows it at once; later
 * updates fade it in only if they take a moment, so quick slider changes don't flash.
 */
export default function ClickerLoader({ first }: { first: boolean }) {
  return (
    <div className={`clicker-loader${first ? " now" : ""} pointer-events-none absolute inset-0 z-10 grid place-items-center`} role="status" aria-live="polite">
      <div className="cl-card">
        <div className="cl-stage">
          <span className="cl-ring" />
          <span className="cl-ring cl-r2" />
          <div className="cl-cap"><i className="cl-cap-top" /><i className="cl-cap-side" /></div>
          <div className="cl-stem" />
          <div className="cl-base"><i className="cl-base-top" /><i className="cl-base-side" /></div>
          <div className="cl-shadow" />
        </div>
        <div className="cl-label">{first ? "Building your clicker" : "Updating your clicker"}<span className="cl-dots"><i>.</i><i>.</i><i>.</i></span></div>
        <div className="cl-steps">
          <span>Shaping the shell</span>
          <span>Fitting the switch</span>
          <span>Stacking the colours</span>
        </div>
      </div>
    </div>
  );
}
