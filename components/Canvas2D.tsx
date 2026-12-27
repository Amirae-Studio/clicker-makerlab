"use client";
import { useMemo, useRef, useState } from "react";
import { bounds, circle, fromPoints, sliceMesh, toSvgD, union, type Paths } from "@/lib/geom";
import { isPlant } from "@/lib/starters";
import type { Model, Part } from "@/lib/build";
import type { Artwork, Design } from "@/lib/types";
import { Move } from "lucide-react";
import type { Picked, PickHit } from "./Viewport3D";

interface Props {
  model: Model | null;
  design: Design;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onMoveText: (id: string, x: number, y: number) => void;
  onMoveArt: (x: number, y: number) => void;
  onMoveSwitch: (x: number, y: number) => void;
  art: Artwork | null;
  dark: boolean;
  /** the piece of the picture that is picked for editing */
  picked: Picked;
  onPick: (hit: PickHit | null) => void;
}

type Drag = { kind: "text" | "art" | "switch" | "pick"; id?: string; idx?: number; piece?: number; sx: number; sy: number; ox: number; oy: number; moved?: boolean };

// Project raised details into the flat editor.
// The worker sends triangle soup, so we can union its upward-facing facets.
function projectDetail({ geo }: Part, piping = false) {
  const pos = geo.attributes.position;
  if (piping && !geo.boundingBox) geo.computeBoundingBox();
  // The two frosting colours share a twisted cut down to the axis.
  // Project only the outer surface, keeping the fan at the very tip.
  const internal = (i: number) => pos.getX(i) === 0 && pos.getY(i) === 0 && pos.getZ(i) < geo.boundingBox!.max.z;
  const triangles: [number, number][][] = [];
  for (let i = 0; i < pos.count; i += 3) {
    if (piping && (internal(i) || internal(i + 1) || internal(i + 2))) continue;
    const a = pos.getX(i), b = pos.getY(i), c = pos.getX(i + 1), d = pos.getY(i + 1);
    const e = pos.getX(i + 2), f = pos.getY(i + 2);
    if ((c - a) * (f - b) > (d - b) * (e - a)) triangles.push([[a, b], [c, d], [e, f]]);
  }
  // Joining small groups first is several times faster on dense sculpts.
  let groups: Paths[] = [];
  for (let i = 0; i < triangles.length; i += 400) groups.push(fromPoints(triangles.slice(i, i + 400)));
  while (groups.length > 1) {
    const joined: Paths[] = [];
    for (let i = 0; i < groups.length; i += 4) joined.push(union(groups.slice(i, i + 4).flat()));
    groups = joined;
  }
  return toSvgD(groups[0] ?? []);
}

/** Flat top-down editor: drag lettering, artwork and the switch around. */
export default function Canvas2D(props: Props) {
  return <TopDown {...props} />;
}

function TopDown({ model, design, selected, onSelect, onMoveText, onMoveArt, onMoveSwitch, dark, picked, onPick }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  const details = useMemo(() => model?.parts
    .filter(p => p.key.startsWith("sculpt-") && !["sculpt-neck", "sculpt-gills", "sculpt-sugarEdge", "sculpt-crumb", "sculpt-biscuit", "sculpt-gasket"].includes(p.key))
    .sort((a, b) => Number(a.stage === "lid") - Number(b.stage === "lid"))
    .map(p => {
      if (p.key !== "sculpt-crown" || isPlant(design.starter)) {
        const piping = design.starter === "cupcake" && (p.key === "sculpt-icing" || p.key === "sculpt-ribbon");
        return { key: p.key, color: p.color, path: projectDetail(p, piping) };
      }
      // Most crowns match the plate. Only slice the ones with a different footprint.
      if (!p.geo.boundingBox) p.geo.computeBoundingBox();
      const box = p.geo.boundingBox!;
      const path = design.starter === "mushroom" || design.starter === "burger" ? circle(0, 0, box.max.x, 128)
        : design.starter === "macaron" ? sliceMesh(p.geo, box.min.z + 3.7, "solid")
        : design.starter === "paw" || design.starter === "egg" ? sliceMesh(p.geo, box.min.z + .1) : [];
      return { key: p.key, color: p.color, path: toSvgD(path) };
    }), [model, design.starter]);
  // The cupcake has a circular bore, but its wrapper is pleated. Sample
  // the outside just below the rounded lip to show the actual folds.
  const wrapper = useMemo(() => {
    if (design.starter !== "cupcake" || !model) return;
    const shell = model.parts.find(p => p.key === "shell");
    if (shell) return toSvgD(sliceMesh(shell.geo, model.dims.shellH - design.shell.soft - .013, "solid"));
  }, [design.starter, design.shell.soft, model]);
  const vb = useMemo(() => {
    if (!model) return { x: -40, y: -40, w: 80, h: 80 };
    const b = bounds(union(model.outline, union(model.lidOutline, model.charm)))!;
    if (design.starter) for (const p of model.parts) {
      if (!p.geo.boundingBox) p.geo.computeBoundingBox();
      const box = p.geo.boundingBox!;
      b.x0 = Math.min(b.x0, box.min.x); b.y0 = Math.min(b.y0, box.min.y);
      b.x1 = Math.max(b.x1, box.max.x); b.y1 = Math.max(b.y1, box.max.y);
      b.w = b.x1 - b.x0; b.h = b.y1 - b.y0;
    }
    const m = Math.max(b.w, b.h) * 0.18 + 6;
    return { x: b.x0 - m, y: -b.y1 - m, w: b.w + 2 * m, h: b.h + 2 * m };
  }, [model, design.starter]);

  const toMm = (e: React.PointerEvent) => {
    const s = svg.current!, pt = s.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(s.getScreenCTM()!.inverse());
    return [p.x, -p.y] as const;
  };
  const start = (e: React.PointerEvent, d: Omit<Drag, "sx" | "sy">) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    const [x, y] = toMm(e);
    setDrag({ ...d, sx: x, sy: y });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const [x, y] = toMm(e);
    if (!drag.moved && Math.hypot(x - drag.sx, y - drag.sy) < 0.8) return; // still a click
    if (!drag.moved) setDrag({ ...drag, moved: true });
    const nx = drag.ox + x - drag.sx, ny = drag.oy + y - drag.sy;
    const r = (v: number) => Math.round(v * 10) / 10;
    if (drag.kind === "text" && drag.id) onMoveText(drag.id, r(nx), r(ny));
    if (drag.kind === "art") onMoveArt(r(nx), r(ny));
    if (drag.kind === "switch") onMoveSwitch(r(nx), r(ny));
  };

  if (!model) return null;
  const grid = 5;
  const artMovable = design.shape.id !== "traced";
  const D = (p: Paths) => toSvgD(p);
  const shellColor = model.parts.find(p => p.key === "shell")?.color ?? design.colors.shell;
  const lidColor = model.lidColor;
  const unit = vb.w / 400;
  const drawDetails = (behind: boolean) => details?.map(p => p.key.startsWith("sculpt-saucer") === behind &&
    <path key={p.key} d={p.path} fill={p.color} stroke="#0002" strokeWidth={unit * .6} />);

  return (
    <div className="relative h-full w-full">
      <svg
        ref={svg} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="h-full w-full touch-none select-none"
        onPointerMove={move}
        onPointerUp={(e) => { if (drag && !drag.moved && drag.idx !== undefined) onPick({ idx: drag.idx, piece: drag.piece, x: drag.sx, y: drag.sy, add: e.shiftKey || e.ctrlKey || e.metaKey }); setDrag(null); }}
        onPointerDown={() => { onSelect(null); onPick(null); }}
      >
        <defs>
          <pattern id="g2d" width={grid} height={grid} patternUnits="userSpaceOnUse">
            <path d={`M ${grid} 0 L 0 0 0 ${grid}`} fill="none" stroke={dark ? "#2b2b33" : "#d6d3cd"} strokeWidth={unit * 0.8} />
          </pattern>
          <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy={unit * 3} stdDeviation={unit * 5} floodOpacity="0.18" />
          </filter>
        </defs>
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="url(#g2d)" />

        {/* shell footprint + charm */}
        <g filter="url(#soft)">
          {drawDetails(true)}
          {model.charm.length > 0 && <path d={D(model.charm)} fill={design.colors.charm} stroke="#0002" strokeWidth={unit} fillRule="evenodd" />}
          <path d={wrapper || D(model.outline)} fill={shellColor} stroke="#0002" strokeWidth={unit} />
          <path d={D(model.lidOutline)} fill={lidColor} stroke="#0003" strokeWidth={unit} fillRule="evenodd" />
          {drawDetails(false)}
        </g>

        {/* artwork: drag to move it, click a colour to edit it */}
        <g className={artMovable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}>
          {model.regions.map((r) => (
            <path key={`${r.idx}-${r.piece ?? "x"}`} d={D(r.paths)} fill={r.color} fillRule="evenodd" stroke={r.color} strokeWidth={unit * .5} strokeLinejoin="round"
              onPointerDown={(e) => start(e, { kind: artMovable ? "art" : "pick", idx: r.idx, piece: r.piece, ox: design.shape.artX, oy: design.shape.artY })} />
          ))}
          {model.regions.filter((r) => picked.some((q) => r.idx === q.idx && r.piece === q.piece)).map((r) => (
            <g key={`hl-${r.idx}-${r.piece}`} pointerEvents="none">
              <path d={D(r.paths)} fill="none" stroke="#fff" strokeWidth={unit * 3.2} fillRule="evenodd" />
              <path d={D(r.paths)} fill="none" stroke="#ff8a1f" strokeWidth={unit * 2} strokeDasharray={`${unit * 4} ${unit * 3}`} fillRule="evenodd" />
            </g>
          ))}
        </g>

        {/* switch position */}
        <g
          className="cursor-move" opacity={hover === "switch" || drag?.kind === "switch" ? 0.9 : 0.45}
          onPointerEnter={() => setHover("switch")} onPointerLeave={() => setHover(null)}
          onPointerDown={(e) => start(e, { kind: "switch", ox: design.mech.auto ? 0 : design.mech.x, oy: design.mech.auto ? 0 : design.mech.y })}
        >
          {/* only the edge grabs the switch, so the picture inside the box stays clickable */}
          <path d={D(model.socketFoot)} fill="none" stroke="transparent" strokeWidth={unit * 10} pointerEvents="stroke" />
          <path d={D(model.socketFoot)} fill="none" stroke={dark ? "#fff" : "#18171c"} strokeWidth={unit * 1.4} strokeDasharray={`${unit * 5} ${unit * 4}`} />
          <circle cx={model.mech[0]} cy={-model.mech[1]} r={unit * 9} fill="transparent" />
          <path d={`M${model.mech[0] - 3} ${-model.mech[1]}h6M${model.mech[0]} ${-model.mech[1] - 3}v6`} transform={model.mechAngle ? `rotate(${-model.mechAngle} ${model.mech[0]} ${-model.mech[1]})` : undefined} stroke={dark ? "#fff" : "#18171c"} strokeWidth={unit * 1.4} />
        </g>

        {/* lettering */}
        {model.texts.filter((t) => t.surface === "lid").map((t) => {
          const it = design.texts.find((x) => x.id === t.id);
          if (!it) return null;
          const b = bounds(t.halo.length ? union(t.paths, t.halo) : t.paths);
          const sel = selected === t.id;
          return (
            <g key={t.id} className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => { onSelect(t.id); start(e, { kind: "text", id: t.id, ox: it.x, oy: it.y }); }}
              onPointerEnter={() => setHover(t.id)} onPointerLeave={() => setHover(null)}>
              {t.halo.length > 0 && <path d={D(t.halo)} fill={t.haloColor} fillRule="evenodd" />}
              <path d={D(t.paths)} fill={t.color} fillRule="evenodd" />
              {b && (sel || hover === t.id) && (
                <rect x={b.x0 - 1.2} y={-b.y1 - 1.2} width={b.w + 2.4} height={b.h + 2.4} rx={1.2} fill="transparent"
                  stroke="#ff5a3c" strokeWidth={unit * (sel ? 2 : 1.2)} strokeDasharray={sel ? undefined : `${unit * 4} ${unit * 3}`} />
              )}
            </g>
          );
        })}
      </svg>
      <div className="pointer-events-none absolute bottom-16 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-panel/90 px-3.5 py-1.5 text-xs font-medium text-ink-2 shadow-soft backdrop-blur">
        <Move className="size-3.5" /> {design.starter ? "Drag the dashed box to move the switch. Edit the sculpt in 3D." :
          <>Click any piece of the picture to change just that piece · drag text{artMovable ? ", artwork" : ""} or the dashed switch box to move them</>}
      </div>
    </div>
  );
}
