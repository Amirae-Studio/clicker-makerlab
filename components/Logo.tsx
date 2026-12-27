/** The Clicker Labs mark: a little clicker mid-press, with the click drawn above it. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" className={className} fill="currentColor" aria-hidden="true">
      <path d="M98 112H158A28 28 0 0 1 186 140V146H70V140A28 28 0 0 1 98 112Z" />
      <path fillRule="evenodd" d="M64 154H192A24 24 0 0 1 216 178V188A24 24 0 0 1 192 212H64A24 24 0 0 1 40 188V178A24 24 0 0 1 64 154ZM104 180m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0ZM152 180m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0Z" />
      <rect x="121" y="44" width="14" height="42" rx="7" />
      <rect x="121" y="44" width="14" height="38" rx="7" transform="rotate(-38 128 128) translate(0 6)" />
      <rect x="121" y="44" width="14" height="38" rx="7" transform="rotate(38 128 128) translate(0 6)" />
    </svg>
  );
}

export function Logo() {
  return (
    <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
      <LogoMark className="-ml-1 size-9 text-accent" />
      <span className="font-display text-[20px] font-semibold leading-none tracking-tight text-ink">Clicker Labs</span>
    </div>
  );
}
