"use client";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, ContactShadows, Edges } from "@react-three/drei";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Starter } from "@/lib/starters";
import type { Model, Part, Stage } from "@/lib/build";
import type { ElementOverride, SelectedElement } from "@/lib/types";
import { pressDepth } from "@/lib/press";
import { PlayControls, type ActivePress } from "./PlayControls";

export interface ViewOpts { exploded: boolean; slice: boolean; bed: { w: number; d: number }; plate: string; dark: boolean }

export interface ContextualOverlayContext {
  target: SelectedElement;
  anchor: { x: number; y: number };
  viewportSize: { w: number; h: number };
  isHover: boolean;
}

type PartMeta = Part & {
  semanticType?: string;
  componentGroup?: string;
  instanceId?: string;
  matchKey?: string;
  bounds?: { min: [number, number, number]; max: [number, number, number]; center: [number, number, number] };
  artRef?: { idx: number; piece: number };
  textId?: string;
};

type DragApi = {
  selected: string | null;
  drag: { id: string; dx: number; dy: number } | null;
  start: (id: string, e: ThreeEvent<PointerEvent>) => void;
  move: (e: ThreeEvent<PointerEvent>) => void;
  end: (e: ThreeEvent<PointerEvent>) => void;
};

const textId = (key: string) => (key.startsWith("txt-") ? key.slice(4) : key.startsWith("halo-") ? key.slice(5) : null);

/** the pieces of the picture picked for editing (one or many) */
export type Picked = { idx: number; piece: number }[];
/** what a click on the picture hit: its colour, the edited piece (if any) and the spot in mm */
export type PickHit = { idx: number; piece?: number; x: number; y: number; add?: boolean };

/* ---------------- focus: which parts a tool edits, and where the camera looks from ---------------- */

type View = {
  /** the parts the camera frames */
  frame: (key: string, stage: Stage) => boolean;
  /** camera direction from the target (Y is up) */
  dir: [number, number, number];
};
/** one view per part of the clicker: the top, the shell, its underside and the inside */
const VIEWS = {
  top: { frame: (_: string, s: Stage) => s === "lid", dir: [-0.45, 0.8, 0.85] },
  shell: { frame: (_: string, s: Stage) => s === "shell", dir: [0.75, 0.6, 0.85] },
  under: { frame: (_: string, s: Stage) => s === "shell", dir: [0.45, -0.85, 0.6] },
  inside: { frame: (k: string) => k === "socket" || k === "cap", dir: [0.3, 1, 0.55] },
  /** play: the whole clicker, from a little above, like holding it in your hand */
  play: { frame: () => true, dir: [-0.3, 0.95, 0.95] },
} satisfies Record<string, View>;
type ViewId = keyof typeof VIEWS;
/** the camera view each tool uses; tools that share a view don't move the camera between them */
const FOCUS: Record<string, ViewId> = {
  art: "top", colors: "top", text: "top",
  shape: "shell", shell: "shell", charm: "shell",
  under: "under",
  switch: "inside", fit: "inside",
};
const OVERVIEW: [number, number, number] = [0.42, 0.55, 0.72];
/** clicking a part in 3D opens the tool that edits it */
const OPENS: Record<string, string> = { shell: "shell", band: "shell", charm: "charm", socket: "switch", cap: "switch", lid: "art", skirt: "art", riser: "art" };

const artKey = (key: string) => { const m = /^art-(\d+)(?:-p(\d+))?$/.exec(key); return m ? { idx: +m[1], piece: m[2] !== undefined ? +m[2] : undefined } : null; };

function getPartBounds(p: PartMeta): SelectedElement["bounds"] {
  if (p.bounds) return p.bounds;
  if (!p.geo.boundingBox) p.geo.computeBoundingBox();
  const bb = p.geo.boundingBox;
  if (!bb) return undefined;
  return {
    min: [bb.min.x, bb.min.y, bb.min.z],
    max: [bb.max.x, bb.max.y, bb.max.z],
    center: [(bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, (bb.min.z + bb.max.z) / 2],
  };
}

function toSelectedElement(p: PartMeta, modelId: string, override?: ElementOverride): SelectedElement {
  const ak = artKey(p.key);
  const tid = textId(p.key);
  const fallbackSemantic = ak
    ? "artwork"
    : tid
      ? "text"
      : p.key.startsWith("sculpt-")
        ? `sculpt:${p.key.replace(/^sculpt-/, "").replace(/-\d+$/, "")}`
        : p.key;
  const semanticType = p.semanticType || fallbackSemantic;
  const matchKey = p.matchKey || (ak ? `art-${ak.idx}` : tid ? "text-lid" : semanticType);
  return {
    id: `${modelId}:${p.key}`,
    modelId,
    partKey: p.key,
    semanticType,
    matchKey,
    label: p.name || p.key,
    stage: p.stage,
    color: override?.color ?? p.color,
    material: override?.material,
    bounds: getPartBounds(p),
    artRef: p.artRef ?? (ak && ak.piece !== undefined ? { idx: ak.idx, piece: ak.piece } : undefined),
    textId: p.textId ?? (tid || undefined),
  };
}

function PartMesh({ p, clip, api, picked, onPick, frame = false, onOpen, override, isSelectedElement, isHoveredElement, onHoverStart, onHoverEnd, onSelectPart, play = false }: {
  p: PartMeta; clip: THREE.Plane[]; api?: DragApi; picked?: Picked;
  onPick?: (k: { idx: number; piece?: number; add?: boolean }, at: THREE.Vector3) => void;
  frame?: boolean; onOpen?: (tab: string) => void;
  override?: ElementOverride; isSelectedElement?: boolean; isHoveredElement?: boolean;
  onHoverStart?: (p: PartMeta) => void; onHoverEnd?: (key: string) => void;
  onSelectPart?: (p: PartMeta) => void; play?: boolean;
}) {
  const tid = api ? textId(p.key) : null;
  const dragging = tid && api?.drag?.id === tid;
  const ak = artKey(p.key);
  const ci = ak ? ak.idx : null;
  const sel = isSelectedElement || (tid && api?.selected === tid) || (ak !== null && !!picked?.some((q) => ak.piece === q.piece && ak.idx === q.idx));
  const tool = p.key.startsWith("sculpt-") ? "colors" : OPENS[p.key];
  const opens = !tid && ci === null && onOpen ? tool : undefined;

  const allowTransform = p.key !== "socket";
  const tr = allowTransform ? override?.transform : undefined;
  const lift = allowTransform ? (override?.lift ?? 0) : 0;
  const hasPos = Boolean(tr && (tr.posX || tr.posY || tr.posZ)) || lift !== 0;
  const hasRot = Boolean(tr && (tr.rotX || tr.rotY || tr.rotZ));
  const sx = (tr?.scale ?? 1) * (tr?.scaleX ?? 1);
  const sy = (tr?.scale ?? 1) * (tr?.scaleY ?? 1);
  const sz = (tr?.scale ?? 1) * (tr?.scaleZ ?? 1);
  const hasScale = sx !== 1 || sy !== 1 || sz !== 1;
  const bounds = useMemo(() => (hasRot || hasScale ? getPartBounds(p) : undefined), [p, hasRot, hasScale]);
  const cx = bounds?.center[0] ?? 0;
  const cy = bounds?.center[1] ?? 0;
  const cz = bounds?.center[2] ?? 0;

  const mat = override?.material;
  const color = override?.color ?? p.color;
  const roughness = mat?.roughness ?? (p.key === "sculpt-face" ? 0.27 : p.stage === "switch" ? 0.35 : 0.5);
  const metalness = mat?.metalness ?? (p.key === "sw-pins" ? 0.8 : 0);
  const clearcoat = mat?.clearcoat ?? (p.key === "sculpt-face" ? 0.55 : p.stage === "switch" ? 0.3 : 0.15);
  const opacity = mat?.opacity ?? 1;
  const effectiveOpacity = isSelectedElement ? Math.min(opacity, 0.48) : opacity;

  const meshEl = (
    <mesh geometry={p.geo} visible={!override?.hide} castShadow receiveShadow userData={{ frame }}
      position={dragging ? [api!.drag!.dx, api!.drag!.dy, 0] : [0, 0, 0]}
      onPointerDown={tid ? (e) => { e.stopPropagation(); api!.start(tid, e); } : undefined}
      onPointerMove={tid ? (e) => api!.move(e) : undefined}
      onPointerUp={tid ? (e) => api!.end(e) : undefined}
      onClick={play ? undefined : (e) => {
        if (e.delta > 4) return;
        e.stopPropagation();
        onSelectPart?.(p);
        if (ak && onPick) {
          const n = e.nativeEvent;
          onPick({ ...ak, add: n.shiftKey || n.ctrlKey || n.metaKey }, e.point.clone());
        } else if (opens) {
          onOpen!(opens);
        }
      }}
      onPointerOver={play ? undefined : (e) => {
        e.stopPropagation();
        onHoverStart?.(p);
        document.body.style.cursor = tid ? "grab" : "pointer";
      }}
      onPointerOut={play ? undefined : (e) => {
        e.stopPropagation();
        onHoverEnd?.(p.key);
        document.body.style.cursor = "";
      }}>
      <meshPhysicalMaterial
        key={`${clip.length}-${effectiveOpacity < 1 ? "t" : "o"}`}
        color={color}
        roughness={roughness}
        metalness={metalness}
        emissive={sel ? "#d6336c" : isHoveredElement ? "#f06595" : "#000000"}
        emissiveIntensity={sel ? 0.18 : isHoveredElement ? 0.08 : 0}
        clearcoat={clearcoat}
        clearcoatRoughness={p.key === "sculpt-face" ? 0.3 : 0.6}
        opacity={effectiveOpacity}
        transparent={effectiveOpacity < 1}
        depthWrite={!isSelectedElement && effectiveOpacity >= 1}
        side={THREE.DoubleSide}
        clippingPlanes={clip}
        clipShadows
      />
      {isSelectedElement && <Edges threshold={25} color="#3b82f6" lineWidth={1.2} />}
    </mesh>
  );

  if (!hasPos && !hasRot && !hasScale) return meshEl;

  return (
    <group position={[tr?.posX ?? 0, tr?.posY ?? 0, (tr?.posZ ?? 0) + lift]}>
      <group
        position={[cx, cy, cz]}
        rotation={[
          THREE.MathUtils.degToRad(tr?.rotX ?? 0),
          THREE.MathUtils.degToRad(tr?.rotY ?? 0),
          THREE.MathUtils.degToRad(tr?.rotZ ?? 0),
        ]}
        scale={[sx, sy, sz]}
      >
        <group position={[-cx, -cy, -cz]}>{meshEl}</group>
      </group>
    </group>
  );
}

/** Drag lettering straight on the 3D button: a horizontal plane at the grab height catches the pointer. */
function useTextDrag(selected: string | null, onSelect: (id: string | null) => void, onMoveText: (id: string, dx: number, dy: number) => void, root: React.RefObject<THREE.Group | null>): DragApi {
  const get = useThree((s) => s.get);
  const setOrbit = (on: boolean) => { const c = get().controls as unknown as { enabled: boolean } | null; if (c) c.enabled = on; };
  const [drag, setDrag] = useState<DragApi["drag"]>(null);
  const st = useRef<{ id: string; plane: THREE.Plane; start: THREE.Vector3 } | null>(null);
  const local = (e: ThreeEvent<PointerEvent>) => {
    const s = st.current, g = root.current;
    if (!s || !g) return null;
    const hit = new THREE.Vector3();
    if (!e.ray.intersectPlane(s.plane, hit)) return null;
    return g.worldToLocal(hit);
  };
  return {
    selected, drag,
    start: (id, e) => {
      const g = root.current;
      if (!g) return;
      onSelect(id);
      (e.target as unknown as Element).setPointerCapture?.(e.pointerId);
      st.current = { id, plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y), start: g.worldToLocal(e.point.clone()) };
      setOrbit(false);
      document.body.style.cursor = "grabbing";
      setDrag({ id, dx: 0, dy: 0 });
    },
    move: (e) => {
      const s = st.current;
      if (!s) return;
      const p = local(e);
      if (p) setDrag({ id: s.id, dx: p.x - s.start.x, dy: p.y - s.start.y });
    },
    end: (e) => {
      const s = st.current;
      if (!s) return;
      (e.target as unknown as Element).releasePointerCapture?.(e.pointerId);
      const p = local(e);
      const dx = p ? p.x - s.start.x : drag?.dx ?? 0, dy = p ? p.y - s.start.y : drag?.dy ?? 0;
      st.current = null;
      setOrbit(true);
      document.body.style.cursor = "";
      if (Math.hypot(dx, dy) > 0.05) onMoveText(s.id, dx, dy);
      // keep the offset until the rebuilt model arrives
      setTimeout(() => setDrag(null), 60);
    },
  };
}

function OverlayProjector({
  target,
  isHover,
  elementOverrides,
  shellRef,
  capRef,
  lidRef,
  rootRef,
  onOverlayChange,
}: {
  target: SelectedElement | null;
  isHover: boolean;
  elementOverrides?: Record<string, ElementOverride>;
  shellRef: React.RefObject<THREE.Group | null>;
  capRef: React.RefObject<THREE.Group | null>;
  lidRef: React.RefObject<THREE.Group | null>;
  rootRef: React.RefObject<THREE.Group | null>;
  onOverlayChange: (ctx: ContextualOverlayContext | null) => void;
}) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const vec = useMemo(() => new THREE.Vector3(), []);
  const last = useRef<{ id: string; isHover: boolean; x: number; y: number; w: number; h: number } | null>(null);

  useEffect(() => {
    if (!target) {
      if (last.current !== null) {
        last.current = null;
        onOverlayChange(null);
      }
    }
  }, [target, onOverlayChange]);

  useFrame(() => {
    if (!target) return;
    const group =
      target.stage === "lid"
        ? lidRef.current
        : target.stage === "cap"
          ? capRef.current
          : shellRef.current ?? rootRef.current;
    if (!group) return;

    const c = target.bounds?.center ?? [0, 0, 0];
    const ov = elementOverrides?.[target.partKey];
    const tr = ov?.transform;
    vec.set(
      c[0] + (tr?.posX ?? 0),
      c[1] + (tr?.posY ?? 0),
      c[2] + (tr?.posZ ?? 0) + (ov?.lift ?? 0),
    );
    group.localToWorld(vec);
    vec.project(camera);

    const x = (vec.x * 0.5 + 0.5) * size.width;
    const y = (-vec.y * 0.5 + 0.5) * size.height;
    const w = size.width;
    const h = size.height;

    const prev = last.current;
    if (
      prev &&
      prev.id === target.id &&
      prev.isHover === isHover &&
      Math.abs(prev.x - x) <= 0.75 &&
      Math.abs(prev.y - y) <= 0.75 &&
      prev.w === w &&
      prev.h === h
    ) {
      return;
    }

    last.current = { id: target.id, isHover, x, y, w, h };
    onOverlayChange({ target, anchor: { x, y }, viewportSize: { w, h }, isHover });
  });

  return null;
}

function Scene({ model, starter, opts, selected, onSelect, onMoveText, picked, onPick, animKey, focus = null, inset = 0, onOpen, play = false, press, modelId = "default", elementOverrides, selectedElement, hoveredElement, onHoverStart, onHoverEnd, onSelectElement, onOverlayChange }: Props & {
  press: React.RefObject<ActivePress | null>;
  hoveredElement: SelectedElement | null;
  onHoverStart: (p: PartMeta) => void;
  onHoverEnd: (key: string) => void;
  onOverlayChange: (ctx: ContextualOverlayContext | null) => void;
}) {
  const clip = useMemo(() => (opts.slice ? [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)] : []), [opts.slice]);
  const parts = useMemo(() => (model?.parts ?? []) as PartMeta[], [model]);
  // pulled apart: the button top floats above the bed on the left, the base sits on the right (the colour card opens over it)
  const lidMin = useMemo(() => {
    let z = Infinity;
    for (const p of parts) if (p.stage === "lid") { p.geo.computeBoundingBox(); z = Math.min(z, p.geo.boundingBox!.min.z); }
    return Number.isFinite(z) ? z : 0;
  }, [parts]);
  const apart = opts.exploded && model ? model.dims.w / 2 + 6 : 0;
  const lidLift = apart && model ? model.dims.shellH * 0.6 + 8 - lidMin : 0;
  // the base floats too, so both pieces hover above the bed with their shadows under them
  const baseLift = apart && model ? model.dims.shellH * 0.6 + 8 : 0;
  const capLift = opts.exploded && model ? model.dims.shellH * 1.6 + 16 : 0;
  const size = model ? Math.max(model.dims.w * (opts.exploded ? 2.1 : 1), model.dims.d, model.dims.top) : 50;
  const mech = model?.mech ?? [0, 0];
  const root = useRef<THREE.Group>(null);
  const shellRef = useRef<THREE.Group>(null);
  const capRef = useRef<THREE.Group>(null);
  const lidRef = useRef<THREE.Group>(null);
  const api = useTextDrag(selected, onSelect, onMoveText, root);
  // assemble animation: runs when a model for a new picture / new build mode arrives
  const intro = useRef(1);
  const keyRef = useRef(animKey);
  const shownKey = useRef<string | undefined>(undefined);
  useEffect(() => { keyRef.current = animKey; });
  useEffect(() => {
    if (!model || shownKey.current === keyRef.current) return;
    shownKey.current = keyRef.current;
    intro.current = 0;
  }, [model]);
  useFrame((_, dt) => { if (intro.current < 1) intro.current = Math.min(1, intro.current + dt / 1.4); });
  const flyBase = (model?.dims.top ?? 40) + 30;
  // the open tool's camera view; tools without a part of their own (Palette, Project, panel closed) keep the last one
  const toolView = starter && focus === "text" ? "under" : focus ? FOCUS[focus] : undefined;
  const [held, setHeld] = useState<ViewId | null>(toolView ?? null);
  if (toolView && toolView !== held) setHeld(toolView);
  const viewKey: ViewId | null = play ? "play" : toolView ?? held;
  const view = viewKey ? VIEWS[viewKey] : undefined;
  const showStarter = !!starter && (play || viewKey === "top" || !focus || focus === "palette" || focus === "project" || focus === "shape");
  const direction: View["dir"] = starter === "bun" || starter === "bunny" || starter === "cat" || starter === "mushroom" ? [0.17, 0.46, 1]
    : starter === "macaron" ? [.18, .63, 1] : starter === "latte" ? [.32, .97, 1] : starter === "panic" ? [0.22, 1, 0.85] : [0.14, 1, 0.46];
  const frame = (p: Part) => showStarter || !!view?.frame(p.key, p.stage);
  // while playing, a click presses the button instead of picking or opening things
  const open = play ? undefined : onOpen;
  const handleSelectPart = useCallback((p: PartMeta) => {
    onSelectElement?.(toSelectedElement(p, modelId, elementOverrides?.[p.key]));
  }, [onSelectElement, modelId, elementOverrides]);

  const handleLidPick = useCallback(
    (k: { idx: number; piece?: number; add?: boolean }, at: THREE.Vector3) => {
      if (!onPick || play) return;
      const l = lidRef.current?.worldToLocal(at);
      if (l) onPick({ ...k, x: l.x, y: l.y });
    },
    [onPick, play],
  );

  const moving = useRef<THREE.Group>(null);
  const travel = model ? THREE.MathUtils.clamp(model.dims.travel, 0, 4) : 0;
  useFrame(() => {
    if (moving.current) moving.current.position.z = play ? -travel * pressDepth(press.current, performance.now()) : 0;
  });

  const activeTarget = play ? null : (selectedElement ?? null);
  const isHoverTarget = false;

  return (
    <>
      <color attach="background" args={[opts.dark ? "#20161c" : "#f4e4eb"]} />
      <CameraRig root={root} size={size} dir={showStarter ? direction : view?.dir ?? OVERVIEW} focusKey={`${showStarter}|${viewKey}|${opts.exploded}|${animKey}`} inset={inset} intro={intro} framing={play || showStarter ? "play" : view ? "tool" : "overview"} />
      <OverlayProjector
        target={activeTarget}
        isHover={isHoverTarget}
        elementOverrides={elementOverrides}
        shellRef={shellRef}
        capRef={capRef}
        lidRef={lidRef}
        rootRef={root}
        onOverlayChange={onOverlayChange}
      />
      <hemisphereLight args={["#ffffff", "#8d8378", 1.1]} />
      <directionalLight position={[60, 140, 80]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.6} shadow-camera-left={-120} shadow-camera-right={120} shadow-camera-top={120} shadow-camera-bottom={-120} />
      <directionalLight position={[-90, 60, -60]} intensity={0.7} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[40, -120, 60]} intensity={0.9} />

      {/* print bed: a removable textured sheet on a heatbed */}
      <group position={[0, -0.01, 0]} onPointerDown={play ? undefined : () => { onSelect(null); onPick?.(null); onSelectElement?.(null); }}>
        <BuildPlate w={opts.bed.w} d={opts.bed.d} color={opts.plate} />
        <ContactShadows position={[0, 0.05, 0]} scale={Math.max(80, size * 3)} blur={2.2} opacity={0.45} far={60} />
      </group>

      {/* model: built Z-up in mm, so tip it onto the Y-up scene */}
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <group ref={root} position={[-mech[0], -mech[1], 0]}>
          <Lift to={baseLift} x={apart} gref={shellRef} intro={intro}>
            {parts.filter((p) => p.stage === "shell").map((p) => (
              <PartMesh key={p.key} p={p} clip={clip} frame={frame(p)} onOpen={open} override={elementOverrides?.[p.key]}
                isSelectedElement={selectedElement?.partKey === p.key && selectedElement?.modelId === modelId}
                isHoveredElement={hoveredElement?.partKey === p.key && hoveredElement?.modelId === modelId}
                onHoverStart={onHoverStart} onHoverEnd={onHoverEnd} onSelectPart={handleSelectPart} play={play} />
            ))}
          </Lift>
          <group ref={moving}>
            <Lift to={capLift} x={apart} gref={capRef} intro={intro} fly={flyBase * 0.9} delay={0.3}>
              {parts.filter((p) => p.stage === "cap").map((p) => (
                <PartMesh key={p.key} p={p} clip={clip} frame={frame(p)} onOpen={open} override={elementOverrides?.[p.key]}
                  isSelectedElement={selectedElement?.partKey === p.key && selectedElement?.modelId === modelId}
                  isHoveredElement={hoveredElement?.partKey === p.key && hoveredElement?.modelId === modelId}
                  onHoverStart={onHoverStart} onHoverEnd={onHoverEnd} onSelectPart={handleSelectPart} play={play} />
              ))}
            </Lift>
            <Lift to={lidLift} x={-apart} gref={lidRef} intro={intro} fly={flyBase * 1.3} delay={0.45}>
              {parts.filter((p) => p.stage === "lid").map((p) => (
                <PartMesh key={p.key} p={p} clip={clip} frame={frame(p)} onOpen={open} override={elementOverrides?.[p.key]}
                  isSelectedElement={selectedElement?.partKey === p.key && selectedElement?.modelId === modelId}
                  isHoveredElement={hoveredElement?.partKey === p.key && hoveredElement?.modelId === modelId}
                  onHoverStart={onHoverStart} onHoverEnd={onHoverEnd} onSelectPart={handleSelectPart} play={play}
                  api={play ? undefined : api} picked={play ? undefined : picked}
                  onPick={onPick && !play ? handleLidPick : undefined} />
              ))}
            </Lift>
          </group>
        </group>
      </group>
      {/* while playing, a press must not turn the view (the controls stay on so they keep aiming the camera) */}
      <OrbitControls makeDefault enableRotate={!play} enablePan={!play} enableDamping dampingFactor={0.12} minDistance={20} maxDistance={900} />
    </>
  );
}

interface Props {
  starter?: Starter | null;
  model: Model | null; opts: ViewOpts; selected: string | null; onSelect: (id: string | null) => void; onMoveText: (id: string, dx: number, dy: number) => void;
  picked?: Picked; onPick?: (hit: PickHit | null) => void;
  /** a change of this key plays the assemble animation when the next model arrives */
  animKey?: string; building?: boolean;
  /** the open tool: the camera flies to the part it edits */
  focus?: string | null;
  /** px of the view covered by a panel on the left: the model is framed in the space that is left */
  inset?: number;
  /** a click on a part asks to open the tool that edits it */
  onOpen?: (tab: string) => void;
  /** play mode: click (or hold Space) to press the clicker, with sound */
  play?: boolean;
  onPlayEnd?: () => void;
  modelId?: string;
  elementOverrides?: Record<string, ElementOverride>;
  selectedElement?: SelectedElement | null;
  onSelectElement?: (el: SelectedElement | null) => void;
  onHoverElement?: (el: SelectedElement | null) => void;
  renderContextualOverlay?: (ctx: ContextualOverlayContext) => React.ReactNode;
}

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/**
 * Moves a stage group smoothly towards its target height. While a fresh model
 * assembles, each stage drops in from `fly` mm above, one after another.
 */
function Lift({ to, x = 0, gref, children, intro, fly = 0, delay = 0 }: { to: number; x?: number; gref?: React.RefObject<THREE.Group | null>; children: React.ReactNode; intro?: React.RefObject<number>; fly?: number; delay?: number }) {
  const own = useRef<THREE.Group>(null);
  const ref = gref ?? own;
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const t = intro ? ease((intro.current - delay) / (1 - delay)) : 1;
    const target = to + (1 - t) * fly;
    if (intro && intro.current < 1) { g.position.z = target; g.position.x = x; g.scale.setScalar(0.6 + 0.4 * t); g.visible = t > 0.001 || fly === 0; return; }
    g.scale.setScalar(1); g.visible = true;
    const k = Math.min(1, dt * 8);
    g.position.z += (target - g.position.z) * k;
    g.position.x += (x - g.position.x) * k;
  });
  return <group ref={ref}>{children}</group>;
}

/**
 * Flies the camera to frame the parts the open tool edits, from that tool's angle,
 * and shifts the picture so the model sits in the part of the view not under the panel.
 * Grabbing the view to orbit hands control straight back to the user.
 */
type Controls = THREE.EventDispatcher<{ start: object }> & { target: THREE.Vector3 };
function CameraRig({ root, size, dir, focusKey, inset, intro, framing }: { root: React.RefObject<THREE.Group | null>; size: number; dir: [number, number, number]; focusKey: string; inset: number; intro: React.RefObject<number>; framing: "play" | "tool" | "overview" }) {
  const controls = useThree((s) => s.controls) as unknown as Controls | null;
  const fly = useRef({ on: true, t: 0 });
  const fitted = useRef(0);
  const tmp = useMemo(() => ({ box: new THREE.Box3(), sphere: new THREE.Sphere(), pos: new THREE.Vector3(), dir: new THREE.Vector3() }), []);
  useEffect(() => { fly.current = { on: true, t: 0 }; }, [focusKey]);
  // a much bigger or smaller model (new picture, parts pulled apart) is framed again
  useEffect(() => {
    if (Math.abs(fitted.current - size) < size * 0.35) return;
    fitted.current = size;
    fly.current = { on: true, t: 0 };
  }, [size]);
  useEffect(() => {
    if (!controls) return;
    const stop = () => { fly.current.on = false; };
    controls.addEventListener("start", stop);
    return () => controls.removeEventListener("start", stop);
  }, [controls]);
  useFrame((state, dt) => {
    const camera = state.camera as THREE.PerspectiveCamera, view = state.size, controls = state.controls as unknown as Controls | null;
    const k = 1 - Math.exp(-dt * 5);
    // slide the picture right by half the panel width, so the model is centred in what is left
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const skew = -(inset / 2 / Math.max(1, view.width)) * camera.aspect * 2 * half * camera.getFilmWidth();
    if (Math.abs(camera.filmOffset - skew) > 1e-4) {
      camera.filmOffset = Math.abs(skew - camera.filmOffset) < 1e-3 ? skew : camera.filmOffset + (skew - camera.filmOffset) * k;
      camera.updateProjectionMatrix();
    }
    const f = fly.current, g = root.current;
    if (!f.on || !g || !controls) return;
    const { box, sphere, pos } = tmp;
    box.makeEmpty();
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.userData.frame) box.expandByObject(o); });
    if (box.isEmpty()) g.traverse((o) => { if ((o as THREE.Mesh).isMesh) box.expandByObject(o); });
    if (box.isEmpty()) return;
    f.t += dt;
    box.getBoundingSphere(sphere);
    // fit the sphere in the narrower of the two view angles (the panel takes width away)
    const aspect = Math.max(0.3, (view.width - inset) / Math.max(1, view.height));
    const fov = Math.min(2 * Math.atan(half), 2 * Math.atan(half * aspect));
    const r = Math.max(sphere.radius, framing === "overview" ? 22 : 20);
    const padding = framing === "play" ? 1.24 : framing === "tool" ? 1.85 : 1.02;
    const dist = (r / Math.sin(fov / 2)) * padding;
    pos.copy(tmp.dir.set(...dir).normalize()).multiplyScalar(dist).add(sphere.center);
    camera.position.lerp(pos, k);
    controls.target.lerp(sphere.center, k);
    const settled = camera.position.distanceTo(pos) < 0.2 && controls.target.distanceTo(sphere.center) < 0.2;
    if ((settled && intro.current >= 1 && f.t > 0.4) || f.t > 3.5) f.on = false;
  });
  return null;
}

/* ---------------- build plate ---------------- */

/** Rounded rectangle (mm, centred), with an optional pull tab on the front edge (negative y). */
function plateShape(w: number, d: number, r: number, tab?: { w: number; h: number }) {
  const s = new THREE.Shape();
  const x0 = -w / 2, x1 = w / 2, y0 = -d / 2, y1 = d / 2, t = 4;
  s.moveTo(x0 + r, y0);
  if (tab) {
    const a = -tab.w / 2, b = tab.w / 2, y = y0 - tab.h;
    s.lineTo(a - t, y0); s.quadraticCurveTo(a, y0, a, y0 - t);
    s.lineTo(a, y + t); s.quadraticCurveTo(a, y, a + t, y);
    s.lineTo(b - t, y); s.quadraticCurveTo(b, y, b, y + t);
    s.lineTo(b, y0 - t); s.quadraticCurveTo(b, y0, b + t, y0);
  }
  s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r);
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

/** The printed sheet surface: powder-coat speckle, a 10 mm grid, the print area and its size. */
function sheetTexture(w: number, d: number, base: string) {
  const W = 1024, H = Math.round((W * d) / w), k = W / w;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  const lum = new THREE.Color(base).getHSL({ h: 0, s: 0, l: 0 }).l;
  const ink = lum > 0.5 ? "0,0,0" : "255,255,255";
  // speckle, from a fixed seed so the sheet never flickers between rebuilds
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rnd() > 0.5 ? `rgba(${ink},0.07)` : "rgba(0,0,0,0.14)";
    g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
  }
  const m = 6 * k; // print-area margin
  g.lineWidth = 1;
  for (let v = 0; v <= Math.max(w, d) / 2; v += 10) {
    const strong = v % 50 === 0;
    g.strokeStyle = `rgba(${ink},${strong ? 0.2 : 0.08})`;
    for (const sx of v === 0 ? [1] : [1, -1]) {
      const x = W / 2 + sx * v * k, y = H / 2 + sx * v * k;
      if (x > m && x < W - m) { g.beginPath(); g.moveTo(x, m); g.lineTo(x, H - m); g.stroke(); }
      if (y > m && y < H - m) { g.beginPath(); g.moveTo(m, y); g.lineTo(W - m, y); g.stroke(); }
    }
  }
  g.strokeStyle = `rgba(${ink},0.3)`; g.setLineDash([4 * k, 3 * k]); g.lineWidth = 1.2;
  g.beginPath(); g.roundRect(m, m, W - 2 * m, H - 2 * m, 4 * k); g.stroke(); g.setLineDash([]);
  g.strokeStyle = `rgba(${ink},0.55)`; g.lineWidth = 2; g.lineCap = "round";
  const e = 9 * k, l = 9 * k;
  for (const [sx, sy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const x = sx ? W - e : e, y = sy ? H - e : e, dx = sx ? -l : l, dy = sy ? -l : l;
    g.beginPath(); g.moveTo(x + dx, y); g.lineTo(x, y); g.lineTo(x, y + dy); g.stroke();
  }
  g.fillStyle = `rgba(${ink},0.45)`; g.font = `600 ${Math.round(5 * k)}px system-ui, sans-serif`; g.textBaseline = "alphabetic";
  g.textAlign = "left"; g.fillText("Textured PEI", e + 2 * k, H - e - 4 * k);
  g.textAlign = "right"; g.fillText(`${w} × ${d} mm`, W - e - 2 * k, H - e - 4 * k);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  // ShapeGeometry UVs are in mm: map the sheet's -w/2..w/2 onto 0..1
  tex.repeat.set(1 / w, 1 / d);
  tex.offset.set(0.5, 0.5);
  return tex;
}

/**
 * A spring-steel sheet (with its front pull tab and steel edge) sitting on an aluminium heatbed.
 * Only upward-facing surfaces are drawn, so the clicker's underside stays visible from below.
 */
function BuildPlate({ w, d, color }: { w: number; d: number; color: string }) {
  const geo = useMemo(() => {
    const tab = { w: Math.min(60, w * 0.3), h: 9 };
    const sheet = plateShape(w, d, 8, tab), bed = plateShape(w + 14, d + 14, 12);
    const ext = (sh: THREE.Shape, depth: number) => new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 16 });
    return { top: new THREE.ShapeGeometry(sheet, 16), edge: ext(sheet, 1.2), bedTop: new THREE.ShapeGeometry(bed, 16), bedSide: ext(bed, 5) };
  }, [w, d]);
  const tex = useMemo(() => sheetTexture(w, d, color), [w, d, color]);
  useEffect(() => () => { Object.values(geo).forEach((g) => g.dispose()); }, [geo]);
  useEffect(() => () => tex.dispose(), [tex]);
  // extrusions draw only their sides (group 1); their caps (group 0) stay hidden
  const hidden = useMemo(() => new THREE.MeshBasicMaterial({ visible: false }), []);
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: "#aeb3ba", metalness: 0.6, roughness: 0.35 }), []);
  const alu = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2a2d32", roughness: 0.7 }), []);
  return (
    <group rotation={[-Math.PI / 2, 0, 0]}>
      <mesh geometry={geo.top} receiveShadow>
        <meshStandardMaterial map={tex} roughness={0.92} side={THREE.FrontSide} />
      </mesh>
      <mesh geometry={geo.edge} position={[0, 0, -1.2]} material={[hidden, steel]} />
      <mesh geometry={geo.bedTop} position={[0, 0, -1.25]} receiveShadow>
        <meshStandardMaterial color="#3a3e45" roughness={0.75} side={THREE.FrontSide} />
      </mesh>
      <mesh geometry={geo.bedSide} position={[0, 0, -6.25]} material={[hidden, alu]} />
    </group>
  );
}

export default function Viewport3D(props: Props) {
  const has = props.model?.parts.some((p) => p.key.startsWith("txt-"));
  const {
    play = false,
    onPlayEnd,
    modelId = "default",
    elementOverrides,
    onSelect,
    onPick,
    onSelectElement,
    onHoverElement,
    renderContextualOverlay,
  } = props;
  const press = useRef<ActivePress | null>(null);
  const [hoveredElement, setHoveredElement] = useState<SelectedElement | null>(null);
  const [overlayCtx, setOverlayCtx] = useState<ContextualOverlayContext | null>(null);

  const handleHoverStart = useCallback(
    (p: PartMeta) => {
      if (play) return;
      setHoveredElement((prev) => {
        if (prev?.partKey === p.key && prev?.modelId === modelId) return prev;
        const next = toSelectedElement(p, modelId, elementOverrides?.[p.key]);
        onHoverElement?.(next);
        return next;
      });
    },
    [play, modelId, elementOverrides, onHoverElement],
  );

  const handleHoverEnd = useCallback(
    (key: string) => {
      setHoveredElement((prev) => {
        if (!prev || prev.partKey !== key) return prev;
        onHoverElement?.(null);
        return null;
      });
    },
    [onHoverElement],
  );

  const effectiveHovered = play ? null : hoveredElement;
  const effectiveOverlay = play ? null : overlayCtx;

  const handlePointerMissed = useCallback(() => {
    if (play) return;
    onSelect(null);
    onPick?.(null);
    onSelectElement?.(null);
  }, [play, onSelect, onPick, onSelectElement]);

  return (
    <div className="relative h-full w-full">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ fov: 32, near: 1, far: 4000, position: [60, 70, 110] }}
        gl={{ localClippingEnabled: true, antialias: true, preserveDrawingBuffer: true }}
        onPointerMissed={handlePointerMissed}
      >
        <Scene
          {...props}
          press={press}
          hoveredElement={effectiveHovered}
          onHoverStart={handleHoverStart}
          onHoverEnd={handleHoverEnd}
          onOverlayChange={setOverlayCtx}
        />
      </Canvas>
      {renderContextualOverlay && effectiveOverlay && (
        <div className="pointer-events-none absolute inset-0 z-30">
          {renderContextualOverlay(effectiveOverlay)}
        </div>
      )}
      {has && !play && (
        <div className="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 rounded-full border border-line bg-panel/90 px-3 py-1.5 text-[11px] font-medium text-ink-2 shadow-soft backdrop-blur">
          Drag text on the button to move it · drag elsewhere to orbit
        </div>
      )}
      {play && <PlayControls pressRef={press} onExit={onPlayEnd} />}
    </div>
  );
}
