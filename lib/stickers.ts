/** Built-in starter artwork (simple original SVG drawings). */
export const STICKERS: { id: string; label: string; svg: string }[] = [
  {
    id: "cocoa", label: "Cocoa mug",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 170"><path d="M150 60 h14 a26 26 0 0 1 0 52 h-14 v-14 h12 a12 12 0 0 0 0-24 h-12z" fill="#e53935"/><rect x="28" y="44" width="128" height="112" rx="26" fill="#e53935"/><rect x="28" y="40" width="128" height="22" rx="11" fill="#f6e3d0"/><rect x="40" y="44" width="104" height="12" rx="6" fill="#6d3b22"/><rect x="52" y="22" width="26" height="24" rx="6" fill="#fff"/><rect x="86" y="16" width="26" height="26" rx="6" fill="#fde2e4"/><rect x="112" y="26" width="22" height="20" rx="6" fill="#fff"/><g fill="#fff" stroke="#fff" stroke-width="6" stroke-linecap="round"><path d="M92 82v56M68 96l48 28M68 124l48-28"/></g><circle cx="92" cy="110" r="7" fill="#e53935"/></svg>`,
  },
  {
    id: "latte", label: "Latte cup",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 170"><path d="M152 62 h12 a24 24 0 0 1 0 48 h-12 v-12 h10 a12 12 0 0 0 0-24 h-10z" fill="#8fd3c7"/><path d="M30 46 h124 l-10 100 a18 18 0 0 1-18 16 h-68 a18 18 0 0 1-18-16z" fill="#8fd3c7"/><ellipse cx="92" cy="46" rx="62" ry="12" fill="#c98b5a"/><path d="M92 54 c-10-10-24 0-12 10 l12 8 12-8 c12-10-2-20-12-10z" fill="#fff4e6"/><circle cx="70" cy="104" r="6" fill="#3a2a24"/><circle cx="114" cy="104" r="6" fill="#3a2a24"/><path d="M84 116 q8 8 16 0" stroke="#3a2a24" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="60" cy="118" r="7" fill="#ff9eb5"/><circle cx="124" cy="118" r="7" fill="#ff9eb5"/></svg>`,
  },
  {
    id: "kitty", label: "Kitty",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 180"><path d="M30 70 L40 14 L84 46 Q100 42 116 46 L160 14 L170 70 Q180 160 100 166 Q20 160 30 70z" fill="#ffb74d"/><path d="M46 40 L50 22 L70 44z M154 40 L150 22 L130 44z" fill="#ff8a80"/><circle cx="72" cy="96" r="12" fill="#2d2a32"/><circle cx="128" cy="96" r="12" fill="#2d2a32"/><circle cx="76" cy="92" r="4" fill="#fff"/><circle cx="132" cy="92" r="4" fill="#fff"/><path d="M92 118 h16 l-8 8z" fill="#ff6f91"/><path d="M84 132 q16 12 32 0" stroke="#2d2a32" stroke-width="5" fill="none" stroke-linecap="round"/></svg>`,
  },
  {
    id: "star", label: "Star buddy",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 190"><path d="M100 8 L126 68 L192 72 L142 116 L158 182 L100 148 L42 182 L58 116 L8 72 L74 68z" fill="#ffd54f" stroke="#ffd54f" stroke-width="10" stroke-linejoin="round"/><circle cx="82" cy="100" r="8" fill="#3b2f2f"/><circle cx="118" cy="100" r="8" fill="#3b2f2f"/><path d="M88 118 q12 12 24 0" stroke="#3b2f2f" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="68" cy="116" r="8" fill="#ff8a80"/><circle cx="132" cy="116" r="8" fill="#ff8a80"/></svg>`,
  },
  {
    id: "donut", label: "Donut",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="90" fill="#e0a96d"/><path d="M100 20 c40 0 74 26 74 70 c0 18-10 18-18 30 c-10 16-26 6-40 16 c-14 10-30 0-44-6 c-18-8-38 0-44-18 c-6-16 0-30 0-44 c4-26 34-48 72-48z" fill="#f48fb1"/><circle cx="100" cy="100" r="26" fill="#fff" /><g stroke-width="6" stroke-linecap="round"><path d="M62 60 l10 6" stroke="#fff176"/><path d="M130 52 l8-8" stroke="#81d4fa"/><path d="M150 96 l10 2" stroke="#fff"/><path d="M56 108 l-4 10" stroke="#81d4fa"/><path d="M120 140 l10 4" stroke="#fff176"/><path d="M84 46 l-2 10" stroke="#fff"/></g></svg>`,
  },
  {
    id: "heart", label: "Love heart",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 180"><path d="M100 168 C40 128 6 96 6 56 C6 26 30 8 56 8 C76 8 92 20 100 36 C108 20 124 8 144 8 C170 8 194 26 194 56 C194 96 160 128 100 168z" fill="#ef5350"/><path d="M44 40 q-14 10-12 30" stroke="#ffcdd2" stroke-width="10" fill="none" stroke-linecap="round"/><circle cx="76" cy="82" r="9" fill="#3b1f1f"/><circle cx="124" cy="82" r="9" fill="#3b1f1f"/><path d="M88 104 q12 12 24 0" stroke="#3b1f1f" stroke-width="5" fill="none" stroke-linecap="round"/></svg>`,
  },
];

export const EMOJIS = ["☕", "🧋", "🍵", "🐱", "🐶", "🐻", "🐰", "🦊", "🐸", "🐼", "🌸", "🌈", "⭐", "🍓", "🍩", "🍕", "🎮", "💖", "🔥", "🍀", "🦄", "👾", "🎄", "🎃"];
