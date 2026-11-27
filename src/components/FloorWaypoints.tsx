import { useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useFrame } from '@react-three/fiber';

export interface FloorWaypointSpec {
  id: string;
  label: string;
  x: number;
  z: number;
}

export const FLOOR_WAYPOINTS: FloorWaypointSpec[] = [
  { id: 'wp-entrance', label: 'Entrance', x: 0.35, z: 11.4 },
  { id: 'wp-dedication', label: 'Dedication Plaque', x: -3.3, z: 12.1 },
  { id: 'wp-front-bay', label: 'Main Hall Entry', x: 0.45, z: 8.2 },
  { id: 'wp-left-south', label: 'Left Corridor', x: -4.4, z: 5.4 },
  { id: 'wp-curved-led', label: 'Curved LED Path', x: -4.15, z: 1.4 },
  { id: 'wp-left-north', label: 'North Curved Path', x: -4.15, z: -3.4 },
  { id: 'wp-east-curve', label: 'East Curve Path', x: 1.25, z: -4.1 },
  { id: 'wp-float-south', label: 'Floating Cluster Entry', x: 3.3, z: 4.7 },
  { id: 'wp-float-center', label: 'Under Floating Cluster', x: 3.45, z: 1.5 },
  { id: 'wp-north-corridor', label: 'North Corridor', x: 0.0, z: -7.2 },
  { id: 'wp-alcove-entry', label: 'Back Alcove', x: 0.0, z: -9.3 },
  { id: 'wp-back-wall', label: 'Back Wall Sanctuary', x: 0.0, z: -12.35 },
];

interface WaypointMarkerProps {
  waypoint: FloorWaypointSpec;
  onMoveTo: (x: number, z: number) => void;
}

function WaypointMarker({ waypoint, onMoveTo }: WaypointMarkerProps) {
  const outerRef = useRef<THREE.Mesh>(null);
  const innerRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const phase = waypoint.x * 0.5 + waypoint.z * 0.3;
    const pulse = 1 + Math.sin(t * 2.1 + phase) * 0.055;
    if (outerRef.current) {
      const targetScale = hovered ? 1.18 : pulse;
      outerRef.current.scale.set(targetScale, targetScale, 1);
    }
    if (innerRef.current) {
      const innerScale = hovered ? 1.12 : 1 + Math.cos(t * 2.1 + phase) * 0.03;
      innerRef.current.scale.set(innerScale, innerScale, 1);
    }
  });

  const handleTap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return;
    onMoveTo(waypoint.x, waypoint.z);
  };

  return (
    <group position={[waypoint.x, 0.009, waypoint.z]} rotation={[-Math.PI / 2, 0, 0]}>
      {/* Generous invisible hit disc for effortless mobile tapping */}
      <mesh
        onClick={handleTap}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = 'default';
        }}
      >
        <circleGeometry args={[0.38, 24]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Outer Prussian Blue ring (#122640) */}
      <mesh ref={outerRef} renderOrder={4}>
        <ringGeometry args={[0.23, 0.268, 48]} />
        <meshBasicMaterial
          color="#122640"
          transparent
          opacity={hovered ? 0.92 : 0.68}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>

      {/* Inner gallery-white / pale cyan concentric ring */}
      <mesh ref={innerRef} renderOrder={4}>
        <ringGeometry args={[0.115, 0.142, 40]} />
        <meshBasicMaterial
          color="#F5F4F0"
          transparent
          opacity={hovered ? 0.96 : 0.8}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>

      {/* Tiny Crimson Red (#C82333) center anchor dot */}
      <mesh renderOrder={4}>
        <circleGeometry args={[0.042, 24]} />
        <meshBasicMaterial
          color="#C82333"
          transparent
          opacity={hovered ? 0.98 : 0.82}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>
    </group>
  );
}

export interface DestinationRipple {
  x: number;
  z: number;
  startedAt: number;
}

function ActiveTapRipple({ ripple }: { ripple: DestinationRipple }) {
  const ringRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(() => {
    if (!ringRef.current || !matRef.current) return;
    const elapsed = (performance.now() - ripple.startedAt) / 1000;
    const progress = Math.min(1, elapsed / 0.85);
    const scale = 0.5 + progress * 1.3;
    ringRef.current.scale.set(scale, scale, 1);
    matRef.current.opacity = Math.max(0, (1 - progress) * 0.8);
  });

  return (
    <mesh
      ref={ringRef}
      position={[ripple.x, 0.011, ripple.z]}
      rotation={[-Math.PI / 2, 0, 0]}
      renderOrder={5}
    >
      <ringGeometry args={[0.18, 0.225, 40]} />
      <meshBasicMaterial
        ref={matRef}
        color="#122640"
        transparent
        opacity={0.8}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-3}
      />
    </mesh>
  );
}

export function FloorWaypoints({
  entered,
  onMoveTo,
  activeRipple,
}: {
  entered: boolean;
  onMoveTo: (x: number, z: number) => void;
  activeRipple: DestinationRipple | null;
}) {
  if (!entered) return null;

  return (
    <group>
      {FLOOR_WAYPOINTS.map((wp) => (
        <WaypointMarker key={wp.id} waypoint={wp} onMoveTo={onMoveTo} />
      ))}
      {activeRipple && (
        <ActiveTapRipple key={activeRipple.startedAt} ripple={activeRipple} />
      )}
    </group>
  );
}
