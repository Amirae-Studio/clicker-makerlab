"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import type { Model } from "@/lib/build";
import { type CherryMx, MX_FINISH, switchMount } from "@/lib/cherryMx";

/** Preview hardware lives outside the printable model and its colour list. */
export function CherrySwitch({ model, geometry, color, moving, frame, onOpen }: {
  frame: boolean;
  model: Model;
  geometry: CherryMx;
  color: string;
  moving: React.RefObject<THREE.Group | null>;
  onOpen?: () => void;
}) {
  const slider = useRef<THREE.Mesh>(null);
  const mount = switchMount(model);
  useFrame(() => {
    if (slider.current) slider.current.position.z = moving.current?.position.z ?? 0;
  });
  return (
    <group position={mount.position} rotation-z={mount.rotation}
      onClick={onOpen ? e => { if (e.delta <= 4) { e.stopPropagation(); onOpen(); } } : undefined}>
      {(["lower", "upper", "pins"] as const).map(key => (
        <mesh key={key} geometry={geometry[key]} castShadow receiveShadow userData={{ frame }}>
          <meshStandardMaterial color={MX_FINISH[key]} metalness={key === "pins" ? .55 : .04} roughness={key === "pins" ? .3 : .44} />
        </mesh>
      ))}
      {/* Line the opening left by separating the plunger from the housing. */}
      <mesh position-z={4.04}>
        <boxGeometry args={[7.2, 5.56, 4]} />
        <meshStandardMaterial color="#12131b" side={THREE.BackSide} />
      </mesh>
      <mesh ref={slider} geometry={geometry.stem} castShadow receiveShadow userData={{ frame }}>
        <meshPhysicalMaterial color={color} roughness={.32} clearcoat={.25} />
      </mesh>
    </group>
  );
}
