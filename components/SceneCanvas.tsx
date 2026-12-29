"use client";
import { createRoot, events, extend, type ReconcilerRoot, type RootState } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { webglContext } from "@/lib/webgl";

extend({
  Group: THREE.Group, Mesh: THREE.Mesh, Color: THREE.Color,
  LineSegments: THREE.LineSegments, LineBasicMaterial: THREE.LineBasicMaterial,
  BoxGeometry: THREE.BoxGeometry, ShapeGeometry: THREE.ShapeGeometry,
  MeshStandardMaterial: THREE.MeshStandardMaterial, MeshBasicMaterial: THREE.MeshBasicMaterial,
  MeshPhysicalMaterial: THREE.MeshPhysicalMaterial, OrthographicCamera: THREE.OrthographicCamera,
  AmbientLight: THREE.AmbientLight, HemisphereLight: THREE.HemisphereLight, DirectionalLight: THREE.DirectionalLight,
});

type Root = ReconcilerRoot<HTMLCanvasElement>;

/** Own the actual canvas so a browser refusing WebGL never reaches Three's
 * renderer constructor. Fiber owns the renderer and releases it on unmount. */
export function SceneCanvas({ active, onUnavailable, children }: {
  active: boolean; onUnavailable: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [root, setRoot] = useState<Root | null>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const container = canvas.parentElement!;
    let current: Root | undefined;
    let resize: ResizeObserver | undefined;
    let stopped = false;
    const fail = () => {
      if (stopped) return;
      stopped = true;
      onUnavailable();
    };
    canvas.addEventListener("webglcontextlost", fail);
    // Defer allocation past Strict Mode's initial setup/cleanup cycle.
    const frame = requestAnimationFrame(() => {
      if (stopped) return;
      const context = webglContext(canvas);
      if (!context) return fail();
      current = createRoot(canvas);
      current.configure({
        events, shadows: true, dpr: [1, 1.5],
        onCreated({ setSize }: RootState) {
          resize = new ResizeObserver(() => {
            const { width, height, top, left } = container.getBoundingClientRect();
            if (!stopped && width && height) setSize(width, height, top, left);
          });
          resize.observe(container);
        },
        camera: { fov: 32, near: 1, far: 4000, position: [60, 70, 110] },
        gl: () => {
          const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true });
          renderer.localClippingEnabled = true;
          return renderer;
        },
      }).then(ready => { if (!stopped) setRoot(ready); }, fail);
    });
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      resize?.disconnect();
      canvas.removeEventListener("webglcontextlost", fail);
      current?.unmount();
    };
  }, [onUnavailable]);

  useLayoutEffect(() => {
    if (!root) return;
    const store = root.render(children);
    const state = store.getState();
    const loop = active ? "always" : "never";
    if (state.frameloop !== loop) state.setFrameloop(loop);
  }, [root, children, active]);

  return <canvas ref={ref} className="block h-full w-full touch-none" />;
}
