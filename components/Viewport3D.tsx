"use client";
import { ColorPick, PaletteContext, Slider } from "./ui";
import type { PickerPalette } from "@/lib/colors";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { SceneCanvas } from "./SceneCanvas";
import { Html, OrbitControls, ContactShadows } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { starterDirection, type Starter } from "@/lib/starters";
import type { Model, Part, Stage } from "@/lib/build";
import { CherrySwitch } from "./CherrySwitch";
import { switches, type SwitchName } from "@/lib/clickSound";
import { ghostShader, HAND_FRAME, handUnder, loadHand } from "@/lib/hand";
import { loadCherryMx, MX_STROKE, type CherryMx } from "@/lib/cherryMx";
import { inside, sliceMesh, toShapes } from "@/lib/geom";
import { pressDepth } from "@/lib/press";
import { PlayControls, type ActivePress } from "./PlayControls";

export interface ViewOpts { /** rest the clicker on a life-size hand */ hand: boolean; isolated: boolean; depth: number; exploded: boolean; slice: boolean; bed: { w: number; d: number }; plate: string; dark: boolean }

type DragApi = {
  selected: string | null;
  drag: { id: string; dx: number; dy: number } | null;
  start: (id: string, e: ThreeEvent<PointerEvent>) => void;
  move: (e: ThreeEvent<PointerEvent>) => void;
  end: (e: ThreeEvent<PointerEvent>) => void;
};

// a shade's under layer belongs to the same lettering or picture piece as the layer on top of it
const textId = (key: string) => /^(?:txt|halo)-(.+?)(?:-under)?$/.exec(key)?.[1] ?? null;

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
  starters: "top", art: "top", text: "top",
  shape: "shell", shell: "shell", pattern: "shell", charm: "shell",
  under: "under",
  switch: "inside", fit: "inside",
};
/** looking down at your own open hand */
const IN_HAND: [number, number, number] = [-0.12, 1, 0.62];
const OVERVIEW: [number, number, number] = [0.42, 0.55, 0.72];
/** clicking a part in 3D opens the tool that edits it */
const OPENS: Record<string, string> = { shell: "shell", charm: "charm", socket: "switch", cap: "switch", lid: "art", "lid-under": "art", "lid-look": "art", riser: "art" };

const artKey = (key: string) => { const m = /^art-(\d+)(?:-p(\d+))?(?:-under)?$/.exec(key); return m ? { idx: +m[1], piece: m[2] !== undefined ? +m[2] : undefined } : null; };

export type PartColorCtrl = { value: string; palette: PickerPalette; onChange: (v: string) => void };
export type PartSizeCtrl = { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void };

function PartMesh({ p, glow, clip, api, picked, onPick, frame = false, onOpen, selectedPart, onPartSelect, partColor, partSize, portal }: { p: Part; glow?: boolean; clip: THREE.Plane[]; api?: DragApi; picked?: Picked; onPick?: (k: { idx: number; piece?: number; add?: boolean }, at: THREE.Vector3) => void; frame?: boolean; onOpen?: (tab: string) => void; selectedPart?: string | null; onPartSelect?: (key: string | null) => void; partColor?: PartColorCtrl; partSize?: PartSizeCtrl; portal?: React.RefObject<HTMLDivElement | null>; }) {
  const tid = api ? textId(p.key) : null;
  const dragging = tid && api?.drag?.id === tid;
  const ak = artKey(p.key);
  const ci = ak ? ak.idx : null;
  const sel = (tid && api?.selected === tid) || (ak !== null && !!picked?.some((q) => (p.members ?? [ak]).some((m) => m.piece === q.piece && m.idx === q.idx)));
  const lastPicked = picked?.length ? picked[picked.length - 1] : undefined;
  const isPicked = ak !== null && !!lastPicked && (p.members ?? [ak]).some((m) => m.piece === lastPicked.piece && m.idx === lastPicked.idx);
  // a mixed colour is two parts, and a mixed top has a face of its own: they are chosen as one
  const host = p.key === "lid-look" || p.key === "lid-under" ? "lid" : p.key;
  const chosen = picked?.length ? isPicked : selectedPart === p.key;
  const active = chosen && !p.key.endsWith("-under");
  const tool = p.key.startsWith("sculpt-") ? "starters" : OPENS[p.key];
  const opens = !tid && ci === null && onOpen ? tool : undefined;
  const selectable = !tid && ci === null && (!!opens || (!!onPartSelect && p.print && p.stage !== "support"));
  const showBar = active && !!(partColor || partSize);
  const { wireGeo, isSmall } = useMemo(() => {
    if (!active) return { wireGeo: null, isSmall: false };
    p.geo.computeBoundingBox();
    const b = p.geo.boundingBox;
    const small = !!b && Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) < 18;
    let geo: THREE.BufferGeometry = new THREE.EdgesGeometry(p.geo, small ? 12 : 24);
    if (geo.attributes.position.count === 0) {
      geo.dispose();
      geo = new THREE.WireframeGeometry(p.geo);
    }
    return { wireGeo: geo, isSmall: small };
  }, [active, p.geo]);
  useEffect(() => () => { wireGeo?.dispose(); }, [wireGeo]);
  const anchor = useMemo<[number, number, number]>(() => {
    if (!showBar) return [0, 0, 0];
    p.geo.computeBoundingBox();
    const b = p.geo.boundingBox;
    if (!b) return [0, 0, 0];
    return [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z + 14];
  }, [p.geo, showBar]);
  return (
    <group>
      <mesh geometry={p.geo} castShadow receiveShadow userData={{ frame }}
        position={dragging ? [api!.drag!.dx, api!.drag!.dy, 0] : [0, 0, 0]}
        onPointerDown={tid ? (e) => { e.stopPropagation(); api!.start(tid, e); } : undefined}
        onPointerMove={tid ? (e) => api!.move(e) : undefined}
        onPointerUp={tid ? (e) => api!.end(e) : undefined}
        onClick={ak && onPick ? (e) => { if (e.delta > 4) return; e.stopPropagation(); const n = e.nativeEvent; onPick({ ...ak, add: n.shiftKey || n.ctrlKey || n.metaKey }, e.point.clone()); }
          : selectable ? (e) => { if (e.delta > 4) return; e.stopPropagation(); onPartSelect?.(host); if (opens) onOpen!(opens); } : undefined}
        onPointerOver={tid ? (e) => { e.stopPropagation(); document.body.style.cursor = "grab"; } : ci !== null && onPick ? (e) => { e.stopPropagation(); document.body.style.cursor = "pointer"; }
          : selectable ? (e) => { e.stopPropagation(); document.body.style.cursor = "pointer"; } : undefined}
        onPointerOut={tid || ci !== null || selectable ? () => { document.body.style.cursor = ""; } : undefined}>
        <meshPhysicalMaterial
          key={clip.length} color={p.look ?? p.color} roughness={p.key === "sculpt-face" ? .27 : p.stage === "switch" ? 0.35 : 0.5} metalness={p.key === "sw-pins" ? 0.8 : 0}
          emissive={sel && !chosen ? "#d6336c" : "#66ffad"} emissiveIntensity={sel && !chosen ? 0.18 : glow ? .72 : 0}
          clearcoat={p.key === "sculpt-face" ? .55 : p.stage === "switch" ? 0.3 : 0.15} clearcoatRoughness={p.key === "sculpt-face" ? .3 : .6} side={THREE.DoubleSide} clippingPlanes={clip} clipShadows
        />
      </mesh>
      {wireGeo && (
        <group position={dragging ? [api!.drag!.dx, api!.drag!.dy, 0] : [0, 0, 0]}>
          <lineSegments geometry={wireGeo} renderOrder={2} raycast={() => null}>
            <lineBasicMaterial color="#38bdf8" transparent opacity={isSmall ? 0.38 : 0.22} depthTest={false} depthWrite={false} clippingPlanes={clip} />
          </lineSegments>
          <lineSegments geometry={wireGeo} renderOrder={3} raycast={() => null}>
            <lineBasicMaterial color="#0284c7" transparent opacity={0.95} depthWrite={false}
              polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} clippingPlanes={clip} />
          </lineSegments>
        </group>
      )}
      {showBar && (
        <Html portal={portal as React.RefObject<HTMLElement> | undefined} position={anchor} center zIndexRange={[100, 0]}>
          <div
            className="pointer-events-auto flex w-[280px] items-center gap-2 rounded-2xl border border-line bg-panel/95 p-2 shadow-soft backdrop-blur"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            {/* this renders in a React root of its own, which contexts don't reach */}
            {partColor && <div className="shrink-0"><PaletteContext value={partColor.palette}><ColorPick compact value={partColor.value} onChange={partColor.onChange} /></PaletteContext></div>}
            {partSize && <div className="min-w-0 flex-1"><Slider label={partSize.label} value={partSize.value} min={partSize.min} max={partSize.max} step={partSize.step} unit={partSize.label === "Scale" ? "×" : "mm"} onChange={partSize.onChange} /></div>}
          </div>
        </Html>
      )}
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

// Offset the cut a fraction of a layer from the axis to avoid coincident
// vertices on symmetrical shapes. Close the main printed sections so the
// pocket and shell read as solid walls while leaving the hardware intact.
const CUT_OFFSET = .0137;
function SectionFaces({ parts, y }: { parts: Part[]; y: number }) {
  const faces = useMemo(() => parts.flatMap(p => {
    if (!["lid", "shell", "charm", "socket", "lid-under", "sculpt-crown"].includes(p.key)) return [];
    const section = sliceMesh(p.geo.clone().rotateX(Math.PI / 2), y, p.key === "sculpt-crown" ? "solid" : "evenOdd");
    const shapes = toShapes(section);
    return shapes.length ? [{ key: p.key, shapes, color: p.color }] : [];
  }), [parts, y]);
  return faces.map(({ key, shapes, color }) => (
    <mesh key={key} position-y={y} rotation-x={-Math.PI / 2}>
      <shapeGeometry args={[shapes]} />
      <meshStandardMaterial color={color} side={THREE.DoubleSide} roughness={.8} />
    </mesh>
  ));
}

function Scene({ model, starter, glow, opts, hardware, hand, mxName, selected, onSelect, onMoveText, picked, onPick, selectedPart, onPartSelect, partColor, partSize, portal, animKey, focus = null, inset = 0, onOpen, play = false, press }: Props & { hardware: CherryMx | null; hand: THREE.BufferGeometry | null; portal: React.RefObject<HTMLDivElement | null>; press: React.RefObject<ActivePress | null> }) {
  const clip = useMemo(() => (opts.slice ? [new THREE.Plane(new THREE.Vector3(0, 0, -1), CUT_OFFSET)] : []), [opts.slice]);
  const isolated = opts.isolated && !!hardware;
  const inHand = opts.hand && !!hand && !!model && !opts.exploded && !isolated;
  const parts = useMemo(() => isolated ? [] : model?.parts ?? [], [model, isolated]);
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
  // Lift the entire switch clear of the rim, including the contacts.
  const switchLift = apart && model ? baseLift + model.dims.shellH + 6 : 0;
  const capLift = switchLift ? switchLift + 17 : 0;
  const size = model ? Math.max(model.dims.w * (opts.exploded ? 2.1 : 1), model.dims.d, model.dims.top) : 50;
  const mech = model?.mech ?? [0, 0];
  const root = useRef<THREE.Group>(null);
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
  // the open tool's camera view; tools without a part of their own (Project, panel closed) keep the last one
  const toolView = starter && focus === "text" ? "under" : focus ? FOCUS[focus] : undefined;
  const [held, setHeld] = useState<ViewId | null>(toolView ?? null);
  if (toolView && toolView !== held) setHeld(toolView);
  const viewKey: ViewId | null = play ? "play" : toolView ?? held;
  const view = viewKey ? VIEWS[viewKey] : undefined;
  const showStarter = !!starter && (play || viewKey === "top" || !focus || focus === "project" || focus === "shape");
  const frame = (p: Part) => !!apart || inHand || showStarter || !!view?.frame(p.key, p.stage);
  // while playing, a click presses the button instead of picking or opening things
  const open = play ? undefined : onOpen;
  const mesh = (p: Part) => <PartMesh
    key={p.key}
    p={p}
    clip={clip}
    frame={frame(p)}
    onOpen={open}
    selectedPart={selectedPart}
    onPartSelect={onPartSelect}
    partColor={play ? undefined : partColor}
    partSize={play ? undefined : partSize}
    portal={portal}
  />;
  const moving = useRef<THREE.Group>(null);
  const sections = useMemo(() => ({
    base: parts.filter(p => p.stage === "shell"),
    // A removable bed pad is only present before assembly.
    lid: parts.filter(p => p.stage === "lid" || (!!apart && p.stage === "support")),
  }), [parts, apart]);
  const inspect = isolated || (opts.slice && !apart);
  const cameraDir: View["dir"] = inHand ? IN_HAND : isolated ? [.72, .86, 1] : inspect ? [.21, .29, 1]
    : apart ? [.22, .8, 1] : showStarter ? starterDirection(starter) : view?.dir ?? OVERVIEW;
  const travel = model ? THREE.MathUtils.clamp(model.dims.travel, 0, MX_STROKE) : 0;
  useFrame(() => {
    if (moving.current) moving.current.position.z = play ? -travel * pressDepth(press.current, performance.now()) : -Math.min(opts.depth, travel);
  });
  return (
    <>
      <color attach="background" args={[opts.dark ? "#20161c" : "#f4e4eb"]} />
      <CameraRig root={root} size={size} dir={cameraDir} focusKey={`${showStarter}|${viewKey}|${opts.exploded}|${opts.slice}|${isolated}|${inHand}|${animKey}`}
        inset={inset} intro={intro} framing={inHand ? "hand" : isolated ? "switch" : inspect || apart ? "overview" : play || showStarter ? "play" : view ? "tool" : "overview"} />
      <hemisphereLight args={["#ffffff", "#8d8378", 1.1]} />
      <directionalLight position={[60, 140, 80]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.6} shadow-camera-left={-120} shadow-camera-right={120} shadow-camera-top={120} shadow-camera-bottom={-120} />
      <directionalLight position={[-90, 60, -60]} intensity={0.7} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[40, -120, 60]} intensity={0.9} />

      {/* print bed: a removable textured sheet on a heatbed */}
      {!isolated && !inHand && <group position={[0, -0.01, 0]} onClick={play ? undefined : (e) => { if (e.delta > 4) return; onSelect(null); onPick?.(null); onPartSelect(null); }}>
        <BuildPlate w={opts.bed.w} d={opts.bed.d} color={opts.plate} />
        <ContactShadows position={[0, 0.05, 0]} scale={Math.max(80, size * 3)} blur={2.2} opacity={0.45} far={60} />
      </group>}

      {/* model: built Z-up in mm, so tip it onto the Y-up scene */}
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <group ref={root} position={[-mech[0], -mech[1], 0]}>
          {inHand && <HandMesh hand={hand} dark={opts.dark} parts={parts} onPointerDown={play ? undefined : () => { onSelect(null); onPick?.(null); }} />}
          <Lift to={baseLift} x={apart} intro={intro}>
            {sections.base.map(mesh)}
            {opts.slice && <SectionFaces parts={sections.base} y={mech[1] - CUT_OFFSET} />}
          </Lift>
          {hardware && model && (
            <Lift to={switchLift} x={apart} intro={intro} fly={flyBase * .6} delay={.15}>
              <CherrySwitch model={model} geometry={hardware} color={switches[mxName].color} moving={moving}
                frame={isolated || !!apart || viewKey === "inside" || !view || showStarter}
                onOpen={open && focus !== "switch" ? () => open("switch") : undefined} />
            </Lift>
          )}
          <group ref={moving}>
            <Lift to={capLift} x={apart} intro={intro} fly={flyBase * 0.9} delay={0.3}>{parts.filter((p) => p.stage === "cap").map((p) => mesh(p))}</Lift>
            <Lift to={lidLift} x={-apart} gref={lidRef} intro={intro} fly={flyBase * 1.3} delay={0.45}>
              {opts.slice && <SectionFaces parts={sections.lid} y={mech[1] - CUT_OFFSET} />}
              {sections.lid.map((p) => <PartMesh key={p.key} glow={glow && ["lid", "sculpt-crown", "sculpt-hem", "sculpt-arms"].includes(p.key)} p={p} clip={clip} frame={frame(p)} onOpen={open} selectedPart={selectedPart} onPartSelect={onPartSelect} partColor={play ? undefined : partColor} partSize={play ? undefined : partSize} portal={portal} api={play ? undefined : api} picked={play ? undefined : picked} onPick={onPick && !play ? (k, at) => {
                const l = lidRef.current?.worldToLocal(at);
                if (!l) return;
                // a part made of several joined pieces picks the one under the pointer
                const m = p.members?.find((x) => inside(x.paths, l.x, l.y));
                onPick({ ...k, ...(m && { idx: m.idx, piece: m.piece }), x: l.x, y: l.y });
              } : undefined} />)}
            </Lift>
          </group>
        </group>
      </group>
      {/* while playing, a press must not turn the view (the controls stay on so they keep aiming the camera) */}
      <OrbitControls makeDefault enableRotate={!play} enablePan={!play} enableDamping dampingFactor={0.12} minDistance={20} maxDistance={900} />
    </>
  );
}

/** A ghostly real-size hand that comes up under the clicker. Preview only: it is never part of the printable model. */
function HandMesh({ hand, dark, parts, onPointerDown }: { hand: THREE.BufferGeometry; dark: boolean; parts: Part[]; onPointerDown?: () => void }) {
  const at = useMemo(() => handUnder(hand, parts), [hand, parts]);
  const ref = useRef<THREE.Group>(null);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current = Math.min(1, t.current + dt / .7);
    if (ref.current) ref.current.position.z = at[2] - 45 * (1 - ease(t.current));
  });
  return (
    <group ref={ref} position={[at[0], at[1], at[2] - 45]}>
      {/* depth first, so fingers and palm never show through each other */}
      <mesh geometry={hand} renderOrder={1}>
        <meshBasicMaterial vertexColors transparent alphaTest={.5} colorWrite={false} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
      </mesh>
      <mesh geometry={hand} receiveShadow renderOrder={2} userData={{ frameBox: HAND_FRAME }} onPointerDown={onPointerDown}>
        <meshStandardMaterial vertexColors transparent depthWrite={false} roughness={1} onBeforeCompile={ghostShader}
          color={dark ? "#e9c6d6" : "#96557a"} emissive={dark ? "#a87f93" : "#96557a"} emissiveIntensity={.35} />
      </mesh>
    </group>
  );
}

interface Props {
  active: boolean;
  onUnavailable: () => void;
  mxName: SwitchName;
  onMxName: (name: SwitchName) => void;
  starter?: Starter | null;
  glow?: boolean;
  model: Model | null; opts: ViewOpts; selected: string | null; onSelect: (id: string | null) => void; onMoveText: (id: string, dx: number, dy: number) => void;
  picked?: Picked; onPick?: (hit: PickHit | null) => void;
  selectedPart: string | null;
  onPartSelect: (key: string | null) => void;
  partColor?: PartColorCtrl;
  partSize?: PartSizeCtrl;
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
function CameraRig({ root, size, dir, focusKey, inset, intro, framing }: { root: React.RefObject<THREE.Group | null>; size: number; dir: [number, number, number]; focusKey: string; inset: number; intro: React.RefObject<number>; framing: "hand" | "play" | "tool" | "overview" | "switch" }) {
  const controls = useThree((s) => s.controls) as unknown as Controls | null;
  const fly = useRef({ on: true, t: 0 });
  const fitted = useRef(0);
  const tmp = useMemo(() => ({ box: new THREE.Box3(), part: new THREE.Box3(), sphere: new THREE.Sphere(), pos: new THREE.Vector3(), dir: new THREE.Vector3() }), []);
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
    g.traverse((o) => {
      if (o.userData.frameBox) box.union(tmp.part.copy(o.userData.frameBox).applyMatrix4(o.matrixWorld));
      else if ((o as THREE.Mesh).isMesh && o.userData.frame) box.expandByObject(o);
    });
    if (box.isEmpty()) g.traverse((o) => { if ((o as THREE.Mesh).isMesh) box.expandByObject(o); });
    if (box.isEmpty()) return;
    f.t += dt;
    box.getBoundingSphere(sphere);
    // fit the sphere in the narrower of the two view angles (the panel takes width away)
    const aspect = Math.max(0.3, (view.width - inset) / Math.max(1, view.height));
    const fov = Math.min(2 * Math.atan(half), 2 * Math.atan(half * aspect));
    const r = Math.max(sphere.radius, framing === "switch" ? 0 : framing === "overview" ? 22 : 20);
    const padding = framing === "hand" ? .74 : framing === "play" ? 1.24 : framing === "tool" ? 1.85 : 1.02;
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
  const { play = false, onPlayEnd } = props;
  const press = useRef<ActivePress | null>(null);
  const portal = useRef<HTMLDivElement>(null);
  const [hardware, setHardware] = useState<CherryMx | null>(null);
  const [missing, setMissing] = useState(false);
  const [hand, setHand] = useState<THREE.BufferGeometry | null>(null);
  const [noHand, setNoHand] = useState(false);
  const wantsHand = props.opts.hand && !hand;
  useEffect(() => {
    if (!wantsHand) return;
    let active = true;
    loadHand().then(h => { if (active) { setHand(h); setNoHand(false); } }, () => { if (active) setNoHand(true); });
    return () => { active = false; };
  }, [wantsHand]);
  useEffect(() => {
    let active = true;
    loadCherryMx().then(g => { if (active) setHardware(g); }, () => { if (active) setMissing(true); });
    return () => { active = false; };
  }, []);
  return (
    <div ref={portal} className="absolute inset-0" style={{ visibility: props.active ? "visible" : "hidden" }}>
      <SceneCanvas active={props.active} onUnavailable={props.onUnavailable}>
        <Scene {...props} press={press} portal={portal} hardware={hardware} hand={hand} />
      </SceneCanvas>
      {missing && <p role="alert" className="absolute bottom-16 left-1/2 -translate-x-1/2 rounded-lg bg-panel px-3 py-2 text-xs">Cherry MX preview unavailable. Reload to retry.</p>}
      {noHand && wantsHand && <p role="alert" className="absolute bottom-16 left-1/2 -translate-x-1/2 rounded-lg bg-panel px-3 py-2 text-xs">The hand couldn’t load. Turn Scale off and on to retry.</p>}
      {has && !play && !props.opts.isolated && (
        <div className="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 rounded-full border border-line bg-panel/90 px-3 py-1.5 text-[11px] font-medium text-ink-2 shadow-soft backdrop-blur">
          Drag text on the button to move it · drag elsewhere to orbit
        </div>
      )}
      {play && <PlayControls pressRef={press} initialName={props.mxName} onName={props.onMxName} onExit={onPlayEnd} />}
    </div>
  );
}
