"use client";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, Grid, RoundedBox, ContactShadows } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Model, Part } from "@/lib/build";

export interface ViewOpts { exploded: boolean; slice: boolean; bed: { w: number; d: number }; plate: string; dark: boolean }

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
const artKey = (key: string) => { const m = /^art-(\d+)(?:-p(\d+))?$/.exec(key); return m ? { idx: +m[1], piece: m[2] !== undefined ? +m[2] : undefined } : null; };

function PartMesh({ p, clip, api, picked, onPick }: { p: Part; clip: THREE.Plane[]; api?: DragApi; picked?: Picked; onPick?: (k: { idx: number; piece?: number; add?: boolean }, at: THREE.Vector3) => void }) {
  const tid = api ? textId(p.key) : null;
  const dragging = tid && api?.drag?.id === tid;
  const ak = artKey(p.key);
  const ci = ak ? ak.idx : null;
  const sel = (tid && api?.selected === tid) || (ak !== null && !!picked?.some((q) => ak.piece === q.piece && ak.idx === q.idx));
  return (
    <mesh geometry={p.geo} castShadow receiveShadow
      position={dragging ? [api!.drag!.dx, api!.drag!.dy, 0] : [0, 0, 0]}
      onPointerDown={tid ? (e) => { e.stopPropagation(); api!.start(tid, e); } : undefined}
      onPointerMove={tid ? (e) => api!.move(e) : undefined}
      onPointerUp={tid ? (e) => api!.end(e) : undefined}
      onClick={ak && onPick ? (e) => { if (e.delta > 4) return; e.stopPropagation(); const n = e.nativeEvent; onPick({ ...ak, add: n.shiftKey || n.ctrlKey || n.metaKey }, e.point.clone()); } : undefined}
      onPointerOver={tid ? (e) => { e.stopPropagation(); document.body.style.cursor = "grab"; } : ci !== null && onPick ? (e) => { e.stopPropagation(); document.body.style.cursor = "pointer"; } : undefined}
      onPointerOut={tid || ci !== null ? () => { document.body.style.cursor = ""; } : undefined}>
      <meshPhysicalMaterial
        key={clip.length} color={p.color} roughness={p.stage === "switch" ? 0.35 : 0.5} metalness={p.key === "sw-pins" ? 0.8 : 0}
        emissive={sel ? "#ff5a2e" : "#000000"} emissiveIntensity={sel ? 0.18 : 0}
        clearcoat={p.stage === "switch" ? 0.3 : 0.15} clearcoatRoughness={0.6} side={THREE.DoubleSide} clippingPlanes={clip} clipShadows
      />
    </mesh>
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

function Scene({ model, opts, selected, onSelect, onMoveText, picked, onPick, animKey }: Props) {
  const clip = useMemo(() => (opts.slice ? [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)] : []), [opts.slice]);
  const parts = useMemo(() => model?.parts ?? [], [model]);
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
  return (
    <>
      <color attach="background" args={[opts.dark ? "#101013" : "#f2f2f0"]} />
      <Fit size={size} />
      <hemisphereLight args={["#ffffff", "#8d8378", 1.1]} />
      <directionalLight position={[60, 140, 80]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.6} shadow-camera-left={-120} shadow-camera-right={120} shadow-camera-top={120} shadow-camera-bottom={-120} />
      <directionalLight position={[-90, 60, -60]} intensity={0.7} />
      <ambientLight intensity={0.25} />

      {/* print bed */}
      <group position={[0, -0.01, 0]} onPointerDown={() => { onSelect(null); onPick?.(null); }}>
        <RoundedBox args={[opts.bed.w, 2, opts.bed.d]} radius={6} smoothness={4} position={[0, -1, 0]} receiveShadow>
          {/* see-through, so the underside of the clicker can be seen from below */}
          <meshStandardMaterial color={opts.plate} roughness={0.85} transparent opacity={0.35} depthWrite={false} />
        </RoundedBox>
        <Grid args={[opts.bed.w, opts.bed.d]} cellSize={5} sectionSize={50} cellThickness={0.6} sectionThickness={1.1}
          cellColor={opts.dark ? "#2e2e35" : "#c9c9c4"} sectionColor={opts.dark ? "#44444c" : "#adada7"} fadeDistance={900} position={[0, 0.02, 0]} />
        <ContactShadows position={[0, 0.05, 0]} scale={Math.max(80, size * 3)} blur={2.2} opacity={0.4} far={60} />
      </group>

      {/* model: built Z-up in mm, so tip it onto the Y-up scene */}
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <group ref={root} position={[-mech[0], -mech[1], 0]}>
          <Lift to={baseLift} x={apart} intro={intro}>{parts.filter((p) => p.stage === "shell").map((p) => <PartMesh key={p.key} p={p} clip={clip} />)}</Lift>
          <Lift to={capLift} x={apart} intro={intro} fly={flyBase * 0.9} delay={0.3}>{parts.filter((p) => p.stage === "cap").map((p) => <PartMesh key={p.key} p={p} clip={clip} />)}</Lift>
          <Lift to={lidLift} x={-apart} gref={lidRef} intro={intro} fly={flyBase * 1.3} delay={0.45}>{parts.filter((p) => p.stage === "lid").map((p) => <PartMesh key={p.key} p={p} clip={clip} api={api} picked={picked} onPick={onPick ? (k, at) => { const l = lidRef.current?.worldToLocal(at); if (l) onPick({ ...k, x: l.x, y: l.y }); } : undefined} />)}</Lift>
        </group>
      </group>
      <OrbitControls makeDefault enableDamping dampingFactor={0.12} minDistance={20} maxDistance={900} target={[0, size * 0.2, 0]} />
    </>
  );
}

interface Props {
  model: Model | null; opts: ViewOpts; selected: string | null; onSelect: (id: string | null) => void; onMoveText: (id: string, dx: number, dy: number) => void;
  picked?: Picked; onPick?: (hit: PickHit | null) => void;
  /** a change of this key plays the assemble animation when the next model arrives */
  animKey?: string; building?: boolean;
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

function Fit({ size }: { size: number }) {
  const { camera } = useThree();
  const view = useThree((s) => s.size);
  const aspect = view.width / Math.max(1, view.height);
  const done = useRef(0);
  useEffect(() => {
    if (Math.abs(done.current - size) < size * 0.35) return;
    done.current = size;
    // narrow windows need the camera further back so the whole clicker fits across
    const d = Math.max(110, size * 3.4) * Math.max(1, 1.45 / aspect);
    camera.position.set(d * 0.42, d * 0.55, d * 0.72);
    camera.lookAt(0, size * 0.2, 0);
  }, [size, camera, aspect]);
  return null;
}

export default function Viewport3D(props: Props) {
  const has = props.model?.parts.some((p) => p.key.startsWith("txt-"));
  return (
    <div className="relative h-full w-full">
      <Canvas shadows dpr={[1, 2]} camera={{ fov: 32, near: 1, far: 4000, position: [60, 70, 110] }} gl={{ localClippingEnabled: true, antialias: true, preserveDrawingBuffer: true }}>
        <Scene {...props} />
      </Canvas>
      {has && (
        <div className="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 rounded-full border border-line bg-panel/90 px-3 py-1.5 text-[11px] font-medium text-ink-2 shadow-soft backdrop-blur">
          Drag text on the button to move it · drag elsewhere to orbit
        </div>
      )}
    </div>
  );
}
