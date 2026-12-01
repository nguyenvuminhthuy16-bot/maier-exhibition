import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { GALLERY_BOUNDS, SPIRAL_VEIL_CONFIG } from '../three/galleryGeometry';
import {
  PlaqueInfo,
  createColophonTexture,
  createCyanotypeVeilTexture,
  createLightPoolTexture,
  createMirrorQuoteTexture,
  createPantoneSwatchTexture,
  createRippledChromeTextures,
  createZoneHeaderTexture,
} from '../three/proceduralTextures';

interface PebbleDropSpec {
  id: string;
  offsetX: number;
  offsetZ: number;
  y: number;
  scaleX: number;
  scaleZ: number;
  tiltX: number;
  tiltZ: number;
  rotY: number;
  variant: 0 | 1 | 2;
  phase: number;
}

interface KineticSphereSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  diameter: number; // 0.25m to 0.55m
  finish: 'liquid-chrome' | 'matte-obsidian' | 'satin-white';
  phase: number;
}

interface KineticRodSpec {
  id: string;
  start: [number, number, number];
  end: [number, number, number];
  radius: number;
  finish: 'brushed-chrome' | 'matte-black';
}

/**
 * Generates an organic, flattened liquid-chrome pebble/droplet BufferGeometry
 * by smoothly deforming a subdivided sphere with multi-harmonic Fourier contours.
 */
function createOrganicPebbleGeometry(variant: 0 | 1 | 2): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.18, 36, 22);
  const pos = geo.attributes.position;
  const phaseA = variant * 1.9;
  const phaseB = variant * 2.7 + 0.8;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const radial = Math.sqrt(x * x + z * z) / 0.18;

    // Smooth organic river-pebble silhouette & subtle liquid belly undulation
    const lobe =
      1 +
      0.16 * Math.cos(ang * 2 + phaseA) +
      0.09 * Math.sin(ang * 3 - phaseB) +
      0.05 * Math.cos(ang * 5 + phaseA * 0.5);

    const thickness =
      (0.24 + 0.04 * (variant % 2)) *
      (1 + 0.12 * Math.sin(radial * Math.PI + phaseB));

    pos.setXYZ(i, x * lobe, y * thickness, z * lobe * (1.06 - variant * 0.04));
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an organic wavy-edged full-length sculptural mirror silhouette (2.3m tall).
 */
function createWavyMirrorGeometries(): {
  frameGeo: THREE.ExtrudeGeometry;
  mirrorGeo: THREE.ExtrudeGeometry;
  tagPos: [number, number, number];
} {
  const height = 2.3;
  const baseHalfW = 0.42;
  const steps = 72;

  const makeContour = (inset: number): THREE.Shape => {
    const pts: THREE.Vector2[] = [];

    // Right side from bottom to top
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = t * height;
      const envelope = Math.sin(Math.pow(t, 0.88) * Math.PI);
      const wave =
        0.075 * Math.sin(t * Math.PI * 3.4 + 0.4) +
        0.032 * Math.cos(t * Math.PI * 6.2 - 0.8);
      const x = Math.max(0.08, baseHalfW * (0.62 + 0.46 * envelope) + wave - inset);
      pts.push(new THREE.Vector2(x, Math.max(inset, Math.min(height - inset, y))));
    }

    // Left side from top to bottom (asymmetric liquid wave contour)
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const y = t * height;
      const envelope = Math.sin(Math.pow(t, 0.88) * Math.PI);
      const wave =
        0.082 * Math.sin(t * Math.PI * 3.1 + 2.3) +
        0.028 * Math.sin(t * Math.PI * 5.8 + 0.9);
      const x = -Math.max(0.08, baseHalfW * (0.62 + 0.46 * envelope) + wave - inset);
      pts.push(new THREE.Vector2(x, Math.max(inset, Math.min(height - inset, y))));
    }

    const shape = new THREE.Shape();
    shape.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const mx = (prev.x + curr.x) * 0.5;
      const my = (prev.y + curr.y) * 0.5;
      shape.quadraticCurveTo(prev.x, prev.y, mx, my);
    }
    shape.closePath();
    return shape;
  };

  const frameShape = makeContour(0);
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
    depth: 0.038,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 4,
    curveSegments: 24,
  });

  const mirrorShape = makeContour(0.034);
  const mirrorGeo = new THREE.ExtrudeGeometry(mirrorShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 24,
  });

  return {
    frameGeo,
    mirrorGeo,
    tagPos: [0.27, 0.17, 0.052],
  };
}

const CHANDELIER_PEBBLES: PebbleDropSpec[] = [
  { id: 'pb-1', offsetX: 0.0, offsetZ: 0.0, y: 3.24, scaleX: 1.48, scaleZ: 1.35, tiltX: 0.06, tiltZ: -0.05, rotY: 0.2, variant: 0, phase: 0.1 },
  { id: 'pb-2', offsetX: -0.34, offsetZ: 0.22, y: 3.44, scaleX: 1.18, scaleZ: 1.12, tiltX: -0.1, tiltZ: 0.08, rotY: 1.4, variant: 1, phase: 0.9 },
  { id: 'pb-3', offsetX: 0.36, offsetZ: 0.18, y: 3.56, scaleX: 1.24, scaleZ: 1.08, tiltX: 0.08, tiltZ: 0.11, rotY: 2.5, variant: 2, phase: 1.7 },
  { id: 'pb-4', offsetX: -0.18, offsetZ: -0.34, y: 3.66, scaleX: 1.08, scaleZ: 1.2, tiltX: 0.12, tiltZ: -0.09, rotY: 0.8, variant: 1, phase: 2.4 },
  { id: 'pb-5', offsetX: 0.26, offsetZ: -0.3, y: 3.4, scaleX: 1.12, scaleZ: 1.04, tiltX: -0.08, tiltZ: -0.12, rotY: 3.9, variant: 0, phase: 3.1 },
  { id: 'pb-6', offsetX: -0.5, offsetZ: -0.08, y: 3.84, scaleX: 0.92, scaleZ: 0.95, tiltX: 0.07, tiltZ: 0.14, rotY: 1.9, variant: 2, phase: 3.8 },
  { id: 'pb-7', offsetX: 0.52, offsetZ: -0.04, y: 3.92, scaleX: 0.88, scaleZ: 0.92, tiltX: -0.11, tiltZ: 0.06, rotY: 4.4, variant: 1, phase: 4.5 },
  { id: 'pb-8', offsetX: 0.06, offsetZ: 0.44, y: 3.78, scaleX: 1.02, scaleZ: 0.98, tiltX: 0.14, tiltZ: -0.04, rotY: 2.8, variant: 0, phase: 5.2 },
  { id: 'pb-9', offsetX: -0.28, offsetZ: 0.42, y: 4.04, scaleX: 0.82, scaleZ: 0.86, tiltX: -0.06, tiltZ: -0.08, rotY: 0.5, variant: 2, phase: 1.3 },
  { id: 'pb-10', offsetX: 0.34, offsetZ: 0.38, y: 4.12, scaleX: 0.78, scaleZ: 0.82, tiltX: 0.05, tiltZ: 0.09, rotY: 3.4, variant: 1, phase: 2.9 },
  { id: 'pb-11', offsetX: -0.04, offsetZ: -0.52, y: 4.02, scaleX: 0.85, scaleZ: 0.88, tiltX: -0.09, tiltZ: 0.07, rotY: 5.1, variant: 0, phase: 4.0 },
];

const ARCHITECTURAL_SPHERES: KineticSphereSpec[] = [
  // Entrance-Mid West kinetic group
  { id: 'sp-1', x: -2.4, y: 3.48, z: 6.4, diameter: 0.46, finish: 'liquid-chrome', phase: 0.3 },
  { id: 'sp-2', x: -3.55, y: 3.88, z: 5.7, diameter: 0.32, finish: 'matte-obsidian', phase: 1.1 },
  { id: 'sp-3', x: -1.65, y: 3.98, z: 5.2, diameter: 0.28, finish: 'satin-white', phase: 1.9 },

  // West Curved Corridor architectural rhythm
  { id: 'sp-4', x: -4.25, y: 3.36, z: 3.2, diameter: 0.52, finish: 'liquid-chrome', phase: 0.7 },
  { id: 'sp-5', x: -5.05, y: 3.82, z: 1.4, diameter: 0.34, finish: 'satin-white', phase: 2.3 },
  { id: 'sp-6', x: -3.85, y: 3.55, z: -0.6, diameter: 0.42, finish: 'matte-obsidian', phase: 3.0 },
  { id: 'sp-7', x: -4.75, y: 3.92, z: -2.8, diameter: 0.29, finish: 'liquid-chrome', phase: 4.1 },

  // High Central Spine (y >= 3.92m, completely clear above curved wall & East floating bay)
  { id: 'sp-8', x: 0.85, y: 4.02, z: 4.1, diameter: 0.38, finish: 'matte-obsidian', phase: 1.4 },
  { id: 'sp-9', x: 2.95, y: 4.12, z: 2.8, diameter: 0.44, finish: 'liquid-chrome', phase: 2.6 },
  { id: 'sp-10', x: 1.45, y: 4.06, z: 0.3, diameter: 0.31, finish: 'satin-white', phase: 3.5 },
  { id: 'sp-11', x: -0.65, y: 4.14, z: -2.1, diameter: 0.48, finish: 'liquid-chrome', phase: 4.8 },

  // North Sanctuary Transition
  { id: 'sp-12', x: 1.65, y: 3.56, z: -6.2, diameter: 0.54, finish: 'liquid-chrome', phase: 0.9 },
  { id: 'sp-13', x: 0.35, y: 3.92, z: -7.4, diameter: 0.35, finish: 'matte-obsidian', phase: 2.1 },
  { id: 'sp-14', x: -1.45, y: 3.44, z: -7.1, diameter: 0.26, finish: 'satin-white', phase: 3.7 },
];

const ARCHITECTURAL_RODS: KineticRodSpec[] = [
  // Intersecting Entrance-Mid West constellation
  { id: 'rod-1', start: [-3.95, 3.98, 5.45], end: [-1.25, 3.36, 6.75], radius: 0.014, finish: 'matte-black' },
  { id: 'rod-2', start: [-2.65, 3.16, 6.95], end: [-1.4, 4.12, 4.95], radius: 0.011, finish: 'brushed-chrome' },

  // West Curved Corridor kinetic vectors
  { id: 'rod-3', start: [-5.35, 3.95, 3.85], end: [-3.65, 3.18, 0.95], radius: 0.015, finish: 'brushed-chrome' },
  { id: 'rod-4', start: [-3.45, 3.72, -0.1], end: [-5.1, 3.42, -3.35], radius: 0.013, finish: 'matte-black' },
  { id: 'rod-5', start: [-4.95, 4.14, 1.95], end: [-3.65, 3.24, -1.1], radius: 0.01, finish: 'matte-black' },

  // Central High Spine architectural balance rods
  { id: 'rod-6', start: [0.15, 3.92, 4.65], end: [3.45, 4.18, 2.35], radius: 0.014, finish: 'matte-black' },
  { id: 'rod-7', start: [3.2, 3.95, 3.25], end: [1.05, 4.15, -0.35], radius: 0.012, finish: 'brushed-chrome' },
  { id: 'rod-8', start: [1.85, 3.94, 0.75], end: [-1.25, 4.22, -2.75], radius: 0.014, finish: 'matte-black' },

  // North Sanctuary Transition cross-balance rods
  { id: 'rod-9', start: [2.25, 3.34, -5.65], end: [-1.85, 3.68, -7.45], radius: 0.015, finish: 'brushed-chrome' },
  { id: 'rod-10', start: [0.95, 4.14, -6.9], end: [-1.75, 3.26, -6.8], radius: 0.011, finish: 'matte-black' },
];

function PebbleChandelier({
  position,
  pebbleGeos,
  phaseOffset = 0,
}: {
  position: [number, number, number];
  pebbleGeos: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry];
  phaseOffset?: number;
}) {
  const clusterRef = useRef<THREE.Group>(null);
  const ceilingY = GALLERY_BOUNDS.height - 0.04;

  useFrame(({ clock }) => {
    if (!clusterRef.current) return;
    const t = clock.getElapsedTime();
    clusterRef.current.rotation.y = Math.sin(t * 0.16 + phaseOffset) * 0.045;
  });

  return (
    <group position={[position[0], 0, position[2]]}>
      {/* Sleek circular brushed-chrome ceiling canopy */}
      <group position={[0, ceilingY, 0]}>
        <mesh>
          <cylinderGeometry args={[0.34, 0.36, 0.036, 36]} />
          <meshStandardMaterial
            color="#D8DCE3"
            metalness={0.92}
            roughness={0.14}
            envMapIntensity={1.4}
          />
        </mesh>
        <mesh position={[0, -0.022, 0]}>
          <cylinderGeometry args={[0.26, 0.28, 0.014, 32]} />
          <meshStandardMaterial color="#141414" roughness={0.42} metalness={0.65} />
        </mesh>
        {/* Subtle Crimson Red (#C82333) precision center grommet */}
        <mesh position={[0, -0.03, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.008, 16]} />
          <meshStandardMaterial color="#C82333" roughness={0.32} metalness={0.35} />
        </mesh>
      </group>

      {/* Suspended organic flattened liquid-chrome pebble discs */}
      <group ref={clusterRef}>
        {CHANDELIER_PEBBLES.map((p) => {
          const wireLen = Math.max(0.15, ceilingY - 0.02 - p.y);
          return (
            <group key={p.id}>
              {/* Thin matte-black suspension wire (no shadow cast to avoid aliasing lines) */}
              <mesh position={[p.offsetX, p.y + wireLen / 2, p.offsetZ]}>
                <cylinderGeometry args={[0.0018, 0.0018, wireLen, 6]} />
                <meshStandardMaterial color="#141414" roughness={0.5} metalness={0.5} />
              </mesh>

              {/* Micro chrome wire crimp collet at top of pebble */}
              <mesh position={[p.offsetX, p.y + 0.038, p.offsetZ]}>
                <cylinderGeometry args={[0.009, 0.009, 0.022, 10]} />
                <meshStandardMaterial color="#E0E4EA" metalness={0.95} roughness={0.1} />
              </mesh>

              {/* Liquid-chrome flattened pebble disc */}
              <mesh
                position={[p.offsetX, p.y, p.offsetZ]}
                rotation={[p.tiltX, p.rotY + phaseOffset, p.tiltZ]}
                scale={[p.scaleX, 1, p.scaleZ]}
                geometry={pebbleGeos[p.variant]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial
                  color="#D8DCE3"
                  metalness={0.92}
                  roughness={0.12}
                  envMapIntensity={1.55}
                />
              </mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
}

function ArchitecturalRodElement({ spec }: { spec: KineticRodSpec }) {
  const { center, length, quaternion, wireMid, wireLen } = useMemo(() => {
    const a = new THREE.Vector3(...spec.start);
    const b = new THREE.Vector3(...spec.end);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize(),
    );
    const topY = GALLERY_BOUNDS.height - 0.06;
    const wLen = Math.max(0.15, topY - mid.y);
    return {
      center: [mid.x, mid.y, mid.z] as [number, number, number],
      length: len,
      quaternion: quat,
      wireMid: [mid.x, mid.y + wLen / 2, mid.z] as [number, number, number],
      wireLen: wLen,
    };
  }, [spec]);

  const isChrome = spec.finish === 'brushed-chrome';

  return (
    <group>
      {/* Thin suspension wire */}
      <mesh position={wireMid}>
        <cylinderGeometry args={[0.0018, 0.0018, wireLen, 6]} />
        <meshStandardMaterial color="#141414" roughness={0.55} metalness={0.45} />
      </mesh>

      {/* Angled linear architectural rod + brushed-chrome end ferrules */}
      <group position={center} quaternion={quaternion}>
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[spec.radius, spec.radius, length, 14]} />
          <meshStandardMaterial
            color={isChrome ? '#D4D8DF' : '#141414'}
            metalness={isChrome ? 0.92 : 0.65}
            roughness={isChrome ? 0.16 : 0.34}
            envMapIntensity={isChrome ? 1.4 : 0.9}
          />
        </mesh>
        {[-length / 2, length / 2].map((ey, idx) => (
          <mesh key={`cap-${idx}`} position={[0, ey, 0]} castShadow>
            <cylinderGeometry args={[spec.radius * 1.32, spec.radius * 1.32, 0.036, 12]} />
            <meshStandardMaterial color="#D8DCE3" metalness={0.92} roughness={0.14} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function SuspendedArchitecturalSphere({ spec }: { spec: KineticSphereSpec }) {
  const ref = useRef<THREE.Mesh>(null);
  const radius = spec.diameter / 2;
  const wireLen = Math.max(0.15, GALLERY_BOUNDS.height - 0.06 - (spec.y + radius));

  const materialProps = useMemo(() => {
    if (spec.finish === 'liquid-chrome') {
      return { color: '#D8DCE3', metalness: 0.92, roughness: 0.14, envMapIntensity: 1.5 };
    }
    if (spec.finish === 'matte-obsidian') {
      return { color: '#16181D', metalness: 0.28, roughness: 0.48, envMapIntensity: 0.85 };
    }
    return { color: '#ECEAE4', metalness: 0.06, roughness: 0.68, envMapIntensity: 0.6 };
  }, [spec.finish]);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.position.y = spec.y + Math.sin(t * 0.55 + spec.phase) * 0.012;
  });

  return (
    <group>
      {/* Thin matte-black suspension wire */}
      <mesh position={[spec.x, spec.y + radius + wireLen / 2, spec.z]}>
        <cylinderGeometry args={[0.0018, 0.0018, wireLen, 6]} />
        <meshStandardMaterial color="#141414" roughness={0.55} metalness={0.45} />
      </mesh>

      {/* Architectural sphere in liquid-chrome, matte-obsidian, or satin gallery white */}
      <mesh
        ref={ref}
        position={[spec.x, spec.y, spec.z]}
        castShadow
        receiveShadow
      >
        <sphereGeometry args={[radius, 32, 24]} />
        <meshStandardMaterial {...materialProps} />
      </mesh>
    </group>
  );
}

/**
 * Tall 2.3m organic wavy-edged sculptural full-length chrome mirror
 * grounded at y = 0 near the front-left partition wall corner.
 */
function OrganicWavyChromeMirror({
  position,
  rotationY,
  quote,
  maxAnisotropy,
}: {
  position: [number, number, number];
  rotationY: number;
  quote: string;
  maxAnisotropy: number;
}) {
  const { frameGeo, mirrorGeo, tagPos } = useMemo(() => createWavyMirrorGeometries(), []);
  const quoteTex = useMemo(
    () => createMirrorQuoteTexture(quote, maxAnisotropy),
    [quote, maxAnisotropy],
  );

  useEffect(() => {
    return () => {
      quoteTex.dispose();
    };
  }, [quoteTex]);

  useEffect(() => {
    return () => {
      frameGeo.dispose();
      mirrorGeo.dispose();
    };
  }, [frameGeo, mirrorGeo]);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Soft contact shadow on terrazzo floor */}
      <mesh position={[0, 0.004, -0.06]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.25, 0.72]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.18} depthWrite={false} />
      </mesh>

      {/* Tilted mirror assembly leaning backward slightly (-0.06 rad) */}
      <group position={[0, 0.01, 0]} rotation={[-0.06, 0, 0]}>
        {/* Polished silver/chrome wavy outer bezel frame */}
        <mesh geometry={frameGeo} castShadow receiveShadow>
          <meshStandardMaterial
            color="#E2E6EC"
            metalness={0.96}
            roughness={0.08}
            envMapIntensity={1.65}
          />
        </mesh>

        {/* High-gloss reflective mirror surface */}
        <mesh position={[0, 0, 0.036]} geometry={mirrorGeo} receiveShadow>
          <meshPhysicalMaterial
            color="#EDF2F8"
            metalness={0.98}
            roughness={0.025}
            clearcoat={1.0}
            clearcoatRoughness={0.02}
            envMapIntensity={1.9}
          />
        </mesh>

        {/* Semi-translucent etched serif quote across upper mirror face */}
        <mesh position={[0, 1.76, 0.055]} renderOrder={3}>
          <planeGeometry args={[0.5, 0.156]} />
          <meshStandardMaterial
            map={quoteTex}
            transparent
            roughness={0.35}
            metalness={0.15}
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>

        {/* Matte-black architectural rear backing plate */}
        <mesh position={[0, 1.12, -0.008]} castShadow>
          <boxGeometry args={[0.56, 2.02, 0.016]} />
          <meshStandardMaterial color="#141414" roughness={0.62} metalness={0.25} />
        </mesh>

        {/* Delicate Crimson Red (#C82333) atelier pin on lower bezel */}
        <mesh position={tagPos} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.011, 0.011, 0.008, 16]} />
          <meshStandardMaterial color="#C82333" roughness={0.3} metalness={0.28} />
        </mesh>
      </group>

      {/* Grounded matte-black rear kickstand easel strut */}
      <mesh position={[0, 0.62, -0.22]} rotation={[0.24, 0, 0]} castShadow>
        <boxGeometry args={[0.032, 1.28, 0.028]} />
        <meshStandardMaterial color="#141414" roughness={0.45} metalness={0.6} />
      </mesh>
      <mesh position={[0, 0.01, -0.35]}>
        <boxGeometry args={[0.38, 0.02, 0.06]} />
        <meshStandardMaterial color="#141414" roughness={0.5} metalness={0.55} />
      </mesh>
    </group>
  );
}

function ColophonCreditsPanel({
  exhibitionInfo,
  maxAnisotropy,
}: {
  exhibitionInfo: PlaqueInfo;
  maxAnisotropy: number;
}) {
  const colophonTex = useMemo(
    () => createColophonTexture(exhibitionInfo, maxAnisotropy),
    [exhibitionInfo, maxAnisotropy],
  );

  useEffect(() => {
    return () => {
      colophonTex.dispose();
    };
  }, [colophonTex]);

  return (
    <group position={[6.982, 1.86, -12.15]} rotation={[0, -Math.PI / 2, 0]}>
      {/* Four brushed-chrome architectural standoffs */}
      {[
        [-1.01, 0.62],
        [1.01, 0.62],
        [-1.01, -0.62],
        [1.01, -0.62],
      ].map(([sx, sy], idx) => (
        <mesh key={`col-pin-${idx}`} position={[sx, sy, 0.004]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.01, 0.01, 0.022, 12]} />
          <meshStandardMaterial color="#B8BDC4" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}

      {/* Subtle matte-black hairline trim backing */}
      <mesh position={[0, 0, 0.01]} castShadow receiveShadow>
        <boxGeometry args={[2.14, 1.35, 0.012]} />
        <meshStandardMaterial color="#141414" roughness={0.52} metalness={0.35} />
      </mesh>

      {/* Crisp typographic Colophon Panel */}
      <mesh position={[0, 0, 0.0175]}>
        <planeGeometry args={[2.1, 1.31]} />
        <meshStandardMaterial map={colophonTex} roughness={0.76} metalness={0.02} />
      </mesh>
    </group>
  );
}

/**
 * Rippled liquid-metal stainless-steel architectural wall panel
 * framed with a crisp matte-black (#141414) shadow-gap reveal.
 */
function RippledSteelWallBackdrop({
  position,
  rotationY = 0,
  width,
  height,
  normalMap,
  roughnessMap,
  repeat,
  seamCount = 0,
}: {
  position: [number, number, number];
  rotationY?: number;
  width: number;
  height: number;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
  repeat: [number, number];
  seamCount?: number;
}) {
  const { panelNormal, panelRough } = useMemo(() => {
    const n = normalMap.clone();
    n.repeat.set(repeat[0], repeat[1]);
    n.needsUpdate = true;

    const r = roughnessMap.clone();
    r.repeat.set(repeat[0], repeat[1]);
    r.needsUpdate = true;
    return { panelNormal: n, panelRough: r };
  }, [normalMap, roughnessMap, repeat]);

  useEffect(() => {
    return () => {
      panelNormal.dispose();
      panelRough.dispose();
    };
  }, [panelNormal, panelRough]);

  const seamXs = useMemo(() => {
    if (seamCount <= 0) return [];
    const arr: number[] = [];
    for (let i = 1; i <= seamCount; i++) {
      arr.push(-width / 2 + (width * i) / (seamCount + 1));
    }
    return arr;
  }, [width, seamCount]);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Recessed matte-black perimeter shadow-gap frame */}
      <mesh position={[0, 0, -0.002]}>
        <boxGeometry args={[width + 0.05, height + 0.05, 0.01]} />
        <meshStandardMaterial color="#141414" roughness={0.55} metalness={0.4} />
      </mesh>

      {/* Soft rippled brushed stainless steel plate */}
      <mesh position={[0, 0, 0.004]} receiveShadow>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial
          color="#D8DCE3"
          metalness={0.82}
          roughness={0.28}
          normalMap={panelNormal}
          normalScale={new THREE.Vector2(0.36, 0.36)}
          roughnessMap={panelRough}
          envMapIntensity={1.15}
        />
      </mesh>

      {/* Crisp vertical architectural panel reveal seams */}
      {seamXs.map((sx, idx) => (
        <mesh key={`seam-${idx}`} position={[sx, 0, 0.0055]}>
          <boxGeometry args={[0.009, height - 0.02, 0.003]} />
          <meshStandardMaterial color="#141414" roughness={0.6} metalness={0.45} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Builds a smooth parametric helical ribbon geometry spiraling vertically between yTop and yBottom.
 */
function createHelicalRibbonGeometry(options: {
  yBottom: number;
  yTop: number;
  turns: number;
  phaseOffset: number;
  innerRadius: number;
  outerRadius: number;
  radialSegments?: number;
  heightSegments?: number;
}): THREE.BufferGeometry {
  const {
    yBottom,
    yTop,
    turns,
    phaseOffset,
    innerRadius,
    outerRadius,
    radialSegments = 10,
    heightSegments = 160,
  } = options;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= heightSegments; iy++) {
    const v = iy / heightSegments; // 0 = bottom, 1 = top
    const y = THREE.MathUtils.lerp(yBottom, yTop, v);
    const theta = v * Math.PI * 2 * turns + phaseOffset;

    // Gentle organic edge undulation along spiral height, tapering softly at very tips
    const tipTaper = Math.sin(Math.pow(v, 0.85) * Math.PI);
    const dynamicOuter =
      innerRadius +
      (outerRadius - innerRadius) * (0.45 + 0.55 * tipTaper) +
      0.045 * Math.sin(v * Math.PI * 5 + phaseOffset);
    const dynamicInner =
      innerRadius * (0.88 + 0.12 * Math.cos(v * Math.PI * 4 - phaseOffset));

    // Gentle vertical wave across ribbon width for luminous refraction
    const ribbonWaveAmp = 0.055 * (0.4 + 0.6 * tipTaper);

    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    for (let ix = 0; ix <= radialSegments; ix++) {
      const u = ix / radialSegments; // 0 = inner edge, 1 = outer edge
      const r = THREE.MathUtils.lerp(dynamicInner, dynamicOuter, u);
      const yRipple = Math.sin(u * Math.PI) * ribbonWaveAmp * Math.cos(v * Math.PI * 6);

      const x = r * cosT;
      const z = r * sinT;
      positions.push(x, y + yRipple, z);
      uvs.push(u, v);
    }
  }

  const rowStride = radialSegments + 1;
  for (let iy = 0; iy < heightSegments; iy++) {
    for (let ix = 0; ix < radialSegments; ix++) {
      const a = iy * rowStride + ix;
      const b = a + 1;
      const c = a + rowStride;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Monumental floor-to-ceiling spiraling translucent Cyanotype Glass Veil sculpture
 * suspended on thin vertical steel wires between ceiling track and terrazzo floor.
 */
function CyanotypeVeilSculpture({
  isSoftwareGl,
  maxAnisotropy,
}: {
  isSoftwareGl: boolean;
  maxAnisotropy: number;
}) {
  const spiralGroupRef = useRef<THREE.Group>(null);
  const [cx, cz] = SPIRAL_VEIL_CONFIG.center;
  const radius = SPIRAL_VEIL_CONFIG.radius;
  const ceilingY = GALLERY_BOUNDS.height - 0.06;

  const { primaryGeo, secondaryGeo, veilTex, floorTintTex } = useMemo(() => {
    const pGeo = createHelicalRibbonGeometry({
      yBottom: 0.2,
      yTop: 4.6,
      turns: 1.9,
      phaseOffset: 0.2,
      innerRadius: 0.24,
      outerRadius: 0.68,
      radialSegments: 10,
      heightSegments: 164,
    });
    const sGeo = createHelicalRibbonGeometry({
      yBottom: 0.34,
      yTop: 4.48,
      turns: 1.75,
      phaseOffset: Math.PI * 0.92,
      innerRadius: 0.38,
      outerRadius: 0.65,
      radialSegments: 8,
      heightSegments: 140,
    });
    const vTex = createCyanotypeVeilTexture(maxAnisotropy);
    const pool = createLightPoolTexture();
    return { primaryGeo: pGeo, secondaryGeo: sGeo, veilTex: vTex, floorTintTex: pool };
  }, [maxAnisotropy]);

  useEffect(() => {
    return () => {
      primaryGeo.dispose();
      secondaryGeo.dispose();
      veilTex.dispose();
      floorTintTex.dispose();
    };
  }, [primaryGeo, secondaryGeo, veilTex, floorTintTex]);

  const wireAngles = useMemo(
    () => Array.from({ length: 8 }, (_, idx) => (idx / 8) * Math.PI * 2),
    [],
  );

  useFrame(({ clock }) => {
    if (!spiralGroupRef.current) return;
    const t = clock.getElapsedTime();
    spiralGroupRef.current.rotation.y = Math.sin(t * 0.14) * 0.055;
  });

  return (
    <group position={[cx, 0, cz]}>
      {/* Ceiling Brushed-Chrome Suspension Track Ring */}
      <group position={[0, ceilingY, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[radius, 0.018, 14, 56]} />
          <meshStandardMaterial
            color="#D8DCE3"
            metalness={0.92}
            roughness={0.14}
            envMapIntensity={1.4}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
          <torusGeometry args={[radius * 0.52, 0.01, 10, 40]} />
          <meshStandardMaterial color="#141414" roughness={0.45} metalness={0.55} />
        </mesh>
        {/* Subtle Crimson precision center rivet */}
        <mesh position={[0, 0.012, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.012, 16]} />
          <meshStandardMaterial color="#C82333" roughness={0.32} metalness={0.3} />
        </mesh>
      </group>

      {/* Floor Brushed-Chrome Tension Anchor Ring */}
      <mesh position={[0, 0.014, 0]} rotation={[Math.PI / 2, 0, 0]} receiveShadow>
        <torusGeometry args={[radius, 0.014, 12, 56]} />
        <meshStandardMaterial
          color="#D4D8DF"
          metalness={0.9}
          roughness={0.2}
          envMapIntensity={1.3}
        />
      </mesh>

      {/* Filtered Prussian-Cerulean Cyanotype Light Pool on Terrazzo Floor */}
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[2.15, 2.15]} />
        <meshBasicMaterial
          map={floorTintTex}
          color="#3A7CA5"
          transparent
          opacity={0.34}
          depthWrite={false}
        />
      </mesh>

      {/* 8 Thin Vertical Tension Steel Wires from Ceiling Track to Floor Ring */}
      {wireAngles.map((ang, idx) => {
        const wx = Math.cos(ang) * radius;
        const wz = Math.sin(ang) * radius;
        const wireH = ceilingY - 0.02;
        return (
          <group key={`veil-wire-${idx}`} position={[wx, 0, wz]}>
            <mesh position={[0, wireH / 2 + 0.01, 0]}>
              <cylinderGeometry args={[0.0018, 0.0018, wireH, 6]} />
              <meshStandardMaterial color="#B8BDC4" metalness={0.9} roughness={0.2} />
            </mesh>
            {/* Floor & Ceiling micro chrome crimp collets */}
            <mesh position={[0, 0.032, 0]}>
              <cylinderGeometry args={[0.007, 0.009, 0.03, 10]} />
              <meshStandardMaterial color="#D8DCE3" metalness={0.94} roughness={0.14} />
            </mesh>
            <mesh position={[0, ceilingY - 0.02, 0]}>
              <cylinderGeometry args={[0.009, 0.007, 0.03, 10]} />
              <meshStandardMaterial color="#D8DCE3" metalness={0.94} roughness={0.14} />
            </mesh>
          </group>
        );
      })}

      {/* Dual Spiraling Ink-Wash Cyanotype Glass Ribbons (y = 4.6m -> 0.2m) */}
      <group ref={spiralGroupRef}>
        <mesh geometry={primaryGeo} renderOrder={3}>
          <meshPhysicalMaterial
            map={veilTex}
            transparent
            opacity={isSoftwareGl ? 0.76 : 0.92}
            transmission={isSoftwareGl ? 0 : 0.42}
            roughness={0.14}
            metalness={0.04}
            clearcoat={1.0}
            clearcoatRoughness={0.08}
            ior={1.48}
            thickness={0.22}
            attenuationColor="#2B5B84"
            attenuationDistance={1.5}
            envMapIntensity={1.35}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>

        <mesh geometry={secondaryGeo} renderOrder={4}>
          <meshPhysicalMaterial
            map={veilTex}
            color="#DFECF8"
            transparent
            opacity={isSoftwareGl ? 0.56 : 0.72}
            transmission={isSoftwareGl ? 0 : 0.5}
            roughness={0.18}
            metalness={0.02}
            clearcoat={0.95}
            clearcoatRoughness={0.1}
            ior={1.45}
            thickness={0.14}
            attenuationColor="#3A7CA5"
            attenuationDistance={1.8}
            envMapIntensity={1.2}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>
    </group>
  );
}

interface PantoneSwatchSpec {
  code: string;
  subtitle: string;
  hex: string;
}

const PANTONE_SWATCH_CARDS: PantoneSwatchSpec[] = [
  // Row 1: Mist Cotton -> Soft Ferric Blue
  { code: 'PANTONE MIST-01', subtitle: '00 MIN UNEXPOSED RAG', hex: '#EAEAE4' },
  { code: 'PANTONE WASH-02', subtitle: '03 MIN FIRST RINSE', hex: '#D7E0E6' },
  { code: 'PANTONE FERR-03', subtitle: '06 MIN OVERCAST UV', hex: '#B8CAD9' },
  { code: 'PANTONE SKY-04', subtitle: '09 MIN MORNING LIGHT', hex: '#94AFC6' },

  // Row 2: Muted Coastal Slate -> Deep Cobalt
  { code: 'PANTONE SLATE-05', subtitle: '12 MIN COASTAL UV', hex: '#6F8FAD' },
  { code: 'PANTONE CYAN-06', subtitle: '15 MIN SOLSTICE BATH', hex: '#4C7297' },
  { code: 'PANTONE IRON-07', subtitle: '18 MIN ACID WASH', hex: '#2E5278' },
  { code: 'PANTONE COB-08', subtitle: '21 MIN MIDDAY INDEX', hex: '#1E3B5C' },

  // Row 3: Deep Prussian Shadows + Single Signature Crimson Calibration Card
  { code: 'PANTONE SHAD-09', subtitle: '24 MIN HEAVY RAG', hex: '#152C48' },
  { code: 'PANTONE PRUS-10', subtitle: '28 MIN PRUSSIAN BLUE', hex: '#122640' },
  { code: 'PANTONE INDI-11', subtitle: '32 MIN DEEP INDIGO', hex: '#0B182B' },
  { code: 'CAL-CRIMSON 01', subtitle: 'SPECTRAL INDEX MARK', hex: '#C82333' },
];

/**
 * Architectural "Cyanotype Pantone Swatch Matrix" installed on the large East wall
 * opposite the central S-curved wall (12 restrained matte specimen cards in a 4x3 grid).
 */
function PantoneSwatchMatrix({ maxAnisotropy }: { maxAnisotropy: number }) {
  const cols = 4;
  const rows = 3;
  const cardW = 0.48;
  const cardH = 0.6;
  const gapX = 0.16;
  const gapY = 0.15;
  const totalW = cols * cardW + (cols - 1) * gapX;
  const totalH = rows * cardH + (rows - 1) * gapY;

  const { headerTex, swatchTextures } = useMemo(() => {
    const hTex = createZoneHeaderTexture(
      '04 / CYANOTYPE EXPOSURE MATRIX',
      'Sensitometric Prussian Scale · 12 Archival Swatches',
      maxAnisotropy,
      'left',
    );
    const sTex = PANTONE_SWATCH_CARDS.map((card) =>
      createPantoneSwatchTexture(card.code, card.subtitle, card.hex, maxAnisotropy),
    );
    return { headerTex: hTex, swatchTextures: sTex };
  }, [maxAnisotropy]);

  useEffect(() => {
    return () => {
      headerTex.dispose();
      swatchTextures.forEach((tex) => tex.dispose());
    };
  }, [headerTex, swatchTextures]);

  return (
    <group position={[6.988, 2.02, -3.9]} rotation={[0, -Math.PI / 2, 0]}>
      {/* Wall Zone Header above the Pantone Swatch Matrix */}
      <mesh position={[-totalW / 2 + 1.18, totalH / 2 + 0.24, 0.004]} renderOrder={2}>
        <planeGeometry args={[2.35, 0.42]} />
        <meshStandardMaterial
          map={headerTex}
          transparent
          roughness={0.85}
          metalness={0.02}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* Horizontal Matte-Black Architectural Mounting Rails (3 rows) */}
      {Array.from({ length: rows }, (_, rowIdx) => {
        const cy = ((rows - 1) / 2) * (cardH + gapY) - rowIdx * (cardH + gapY);
        return (
          <mesh key={`rail-${rowIdx}`} position={[0, cy, 0.004]}>
            <boxGeometry args={[totalW + 0.14, 0.02, 0.008]} />
            <meshStandardMaterial color="#141414" roughness={0.48} metalness={0.45} />
          </mesh>
        );
      })}

      {/* 12 Restrained Matte Swatch Cards (4 columns x 3 rows) */}
      {PANTONE_SWATCH_CARDS.map((card, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = -totalW / 2 + cardW / 2 + col * (cardW + gapX);
        const cy = totalH / 2 - cardH / 2 - row * (cardH + gapY);
        return (
          <group key={card.code} position={[cx, cy, 0.012]}>
            {/* Rigid Museum Card Backing */}
            <mesh castShadow receiveShadow>
              <boxGeometry args={[cardW, cardH, 0.012]} />
              <meshStandardMaterial color="#ECEAE4" roughness={0.78} metalness={0.02} />
            </mesh>
            {/* Printed Swatch Specimen Face */}
            <mesh position={[0, 0, 0.007]}>
              <planeGeometry args={[cardW - 0.006, cardH - 0.006]} />
              <meshStandardMaterial
                map={swatchTextures[idx]}
                roughness={0.86}
                metalness={0.02}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

export function FuturisticMinimalismDecor({
  exhibitionInfo,
  isSoftwareGl = false,
}: {
  exhibitionInfo: PlaqueInfo;
  isSoftwareGl?: boolean;
}) {
  const { gl } = useThree();
  const maxAnisotropy = useMemo(() => gl.capabilities.getMaxAnisotropy(), [gl]);

  const pebbleGeos = useMemo<[THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry]>(
    () => [
      createOrganicPebbleGeometry(0),
      createOrganicPebbleGeometry(1),
      createOrganicPebbleGeometry(2),
    ],
    [],
  );

  const rippledChrome = useMemo(
    () => createRippledChromeTextures(maxAnisotropy),
    [maxAnisotropy],
  );

  useEffect(() => {
    return () => {
      pebbleGeos.forEach((g) => g.dispose());
      rippledChrome.normalMap.dispose();
      rippledChrome.roughnessMap.dispose();
    };
  }, [pebbleGeos, rippledChrome]);

  return (
    <group>
      {/* 1. TWO MULTI-TIERED LIQUID-METAL PEBBLE CHANDELIERS (y = 3.24m to 4.12m) */}
      <PebbleChandelier position={[0.0, 4.74, 8.65]} pebbleGeos={pebbleGeos} phaseOffset={0.0} />
      <PebbleChandelier position={[0.0, 4.74, -10.85]} pebbleGeos={pebbleGeos} phaseOffset={1.8} />

      {/* 2. FLOATING LIQUID-CHROME, MATTE-OBSIDIAN & SATIN-WHITE SPHERES + ARCHITECTURAL RODS */}
      {ARCHITECTURAL_SPHERES.map((spec) => (
        <SuspendedArchitecturalSphere key={spec.id} spec={spec} />
      ))}
      {ARCHITECTURAL_RODS.map((spec) => (
        <ArchitecturalRodElement key={spec.id} spec={spec} />
      ))}

      {/* 3. RIPPLED STAINLESS-STEEL ARCHITECTURAL ACCENT PANELS */}
      {/* Flanking Back Wall Wing Panels (leaving the central x in [-4.5, 4.5] triptych zone clean matte white) */}
      <RippledSteelWallBackdrop
        position={[-5.55, 2.04, -13.988]}
        width={1.75}
        height={3.86}
        normalMap={rippledChrome.normalMap}
        roughnessMap={rippledChrome.roughnessMap}
        repeat={[0.7, 1.25]}
        seamCount={1}
      />
      <RippledSteelWallBackdrop
        position={[5.55, 2.04, -13.988]}
        width={1.75}
        height={3.86}
        normalMap={rippledChrome.normalMap}
        roughnessMap={rippledChrome.roughnessMap}
        repeat={[0.7, 1.25]}
        seamCount={1}
      />

      {/* Side Accent Rippled-Chrome Panel on West Corridor Wall facing the Curved LED Wall */}
      <RippledSteelWallBackdrop
        position={[-6.988, 2.04, 2.15]}
        rotationY={Math.PI / 2}
        width={3.85}
        height={3.82}
        normalMap={rippledChrome.normalMap}
        roughnessMap={rippledChrome.roughnessMap}
        repeat={[1.25, 1.25]}
        seamCount={2}
      />

      {/* 4. TALL ORGANIC WAVY FULL-LENGTH CHROME MIRROR (2.3m) with etched poetic quote */}
      <OrganicWavyChromeMirror
        position={[-5.92, 0, 8.95]}
        rotationY={0.58}
        quote={
          exhibitionInfo.mirrorQuote || 'Every blue shadow holds a memory of the sun.'
        }
        maxAnisotropy={maxAnisotropy}
      />

      {/* 5. EXHIBITION CREDITS / COLOPHON WALL ON EAST BACK ALCOVE WALL */}
      <ColophonCreditsPanel
        exhibitionInfo={exhibitionInfo}
        maxAnisotropy={maxAnisotropy}
      />

      {/* 6. MONUMENTAL FLOOR-TO-CEILING SPIRAL "CYANOTYPE VEIL" SCULPTURE */}
      <CyanotypeVeilSculpture
        isSoftwareGl={isSoftwareGl}
        maxAnisotropy={maxAnisotropy}
      />

      {/* 7. ARCHITECTURAL "CYANOTYPE PANTONE SWATCH MATRIX" ON EAST WALL */}
      <PantoneSwatchMatrix maxAnisotropy={maxAnisotropy} />
    </group>
  );
}
