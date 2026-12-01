import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import {
  CURVED_WALL_CONFIG,
  GALLERY_BOUNDS,
  PARTITION_WALLS,
  createCurvedWallGeometry,
  getCurvedWallNormal,
  getCurvedWallPoint,
} from '../three/galleryGeometry';
import { SculpturalSeating } from './SculpturalSeating';
import {
  PlaqueInfo,
  createEntrancePlaqueTexture,
  createFloorStencilTexture,
  createGalleryWallTexture,
  createLightPoolTexture,
  createTerrazzoFloorTextures,
  createZoneHeaderTexture,
} from '../three/proceduralTextures';

const LED_WEST_SLOTS = [0.09, 0.34, 0.63, 0.91];
const LED_EAST_SLOTS = [0.11, 0.38, 0.66, 0.92];

interface LedStripSpec {
  id: string;
  position: [number, number, number];
  normal: [number, number, number];
  rotationY: number;
  floorPoolPos: [number, number, number];
  lightPos: [number, number, number];
  castLight: boolean;
}

function createCurvedZoneBannerGeometry(
  tStart: number,
  tEnd: number,
  yCenter: number,
  height: number,
  side: 1 | -1,
  segments = 14,
): THREE.BufferGeometry {
  const halfT = CURVED_WALL_CONFIG.thickness / 2 + 0.006;
  const halfH = height / 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  // For side = -1, left-to-right when facing the wall runs from higher t (North/-Z) to lower t (South/+Z)
  const fromT = side === -1 ? tEnd : tStart;
  const toT = side === -1 ? tStart : tEnd;

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const t = THREE.MathUtils.lerp(fromT, toT, u);
    getCurvedWallPoint(t, p);
    getCurvedWallNormal(t, side, n);

    const x = p.x + n.x * halfT;
    const z = p.z + n.z * halfT;

    // Bottom vertex (v = 0)
    positions.push(x, yCenter - halfH, z);
    normals.push(n.x, 0, n.z);
    uvs.push(u, 0);

    // Top vertex (v = 1)
    positions.push(x, yCenter + halfH, z);
    normals.push(n.x, 0, n.z);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segments; i++) {
    const b0 = i * 2;
    const t0 = b0 + 1;
    const b1 = b0 + 2;
    const t1 = b0 + 3;
    indices.push(b0, b1, t1);
    indices.push(b0, t1, t0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export function GalleryArchitecture({
  isSoftwareGl,
  exhibitionInfo,
  onFocusDedication,
  onFloorTap,
}: {
  isSoftwareGl: boolean;
  exhibitionInfo: PlaqueInfo;
  onFocusDedication?: () => void;
  onFloorTap?: (x: number, z: number) => void;
}) {
  const { gl } = useThree();
  const maxAnisotropy = useMemo(() => gl.capabilities.getMaxAnisotropy(), [gl]);

  const terrazzoTextures = useMemo(
    () => createTerrazzoFloorTextures(maxAnisotropy),
    [maxAnisotropy],
  );
  const wallTexture = useMemo(() => createGalleryWallTexture(maxAnisotropy), [maxAnisotropy]);
  const lightPoolTexture = useMemo(() => createLightPoolTexture(), []);
  const curvedWallGeometry = useMemo(() => createCurvedWallGeometry(), []);
  const zone01BannerGeo = useMemo(
    () => createCurvedZoneBannerGeometry(0.012, 0.078, 2.94, 0.27, -1, 14),
    [],
  );

  const plaqueTexture = useMemo(
    () => createEntrancePlaqueTexture(exhibitionInfo, maxAnisotropy),
    [exhibitionInfo, maxAnisotropy],
  );
  const zone01Texture = useMemo(
    () =>
      createZoneHeaderTexture(
        '01 / TRACES OF SUNLIGHT',
        'Curved LED Corridor · Botanical & Solar Studies',
        maxAnisotropy,
        'left',
      ),
    [maxAnisotropy],
  );
  const zone02Texture = useMemo(
    () =>
      createZoneHeaderTexture(
        '02 / SILENT HORIZONS',
        'North Sanctuary Alcove · Nocturnal Triptych',
        maxAnisotropy,
        'center',
      ),
    [maxAnisotropy],
  );
  const floorStencilTexture = useMemo(
    () => createFloorStencilTexture('03 — SUSPENDED MEMORIES', maxAnisotropy),
    [maxAnisotropy],
  );

  useEffect(() => {
    return () => {
      plaqueTexture.dispose();
    };
  }, [plaqueTexture]);

  useEffect(() => {
    return () => {
      terrazzoTextures.map.dispose();
      terrazzoTextures.roughnessMap.dispose();
      terrazzoTextures.bumpMap.dispose();
      wallTexture.dispose();
      lightPoolTexture.dispose();
      curvedWallGeometry.dispose();
      zone01BannerGeo.dispose();
      zone01Texture.dispose();
      zone02Texture.dispose();
      floorStencilTexture.dispose();
    };
  }, [
    terrazzoTextures,
    wallTexture,
    lightPoolTexture,
    curvedWallGeometry,
    zone01BannerGeo,
    zone01Texture,
    zone02Texture,
    floorStencilTexture,
  ]);

  const ledStrips = useMemo<LedStripSpec[]>(() => {
    const items: LedStripSpec[] = [];
    const halfT = CURVED_WALL_CONFIG.thickness / 2;
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();

    const addSide = (slots: number[], side: 1 | -1, prefix: string) => {
      slots.forEach((t, idx) => {
        getCurvedWallPoint(t, p);
        getCurvedWallNormal(t, side, n);
        const rotY = Math.atan2(n.x, n.z);
        const surfaceOffset = halfT + 0.004;
        const poolOffset = halfT + 0.42;
        const lightOffset = halfT + 0.38;

        items.push({
          id: `${prefix}-${idx}`,
          position: [
            p.x + n.x * surfaceOffset,
            CURVED_WALL_CONFIG.height / 2,
            p.z + n.z * surfaceOffset,
          ],
          normal: [n.x, 0, n.z],
          rotationY: rotY,
          floorPoolPos: [p.x + n.x * poolOffset, 0.006, p.z + n.z * poolOffset],
          lightPos: [p.x + n.x * lightOffset, 2.05, p.z + n.z * lightOffset],
          castLight: idx % 2 === 0,
        });
      });
    };

    addSide(LED_WEST_SLOTS, -1, 'led-west');
    addSide(LED_EAST_SLOTS, 1, 'led-east');
    return items;
  }, []);

  const trackSpots = useMemo(
    () => [
      // Above Floating Installation bay
      { pos: [3.4, 4.65, 3.8] as [number, number, number], rotY: 0 },
      { pos: [3.7, 4.65, 1.5] as [number, number, number], rotY: 0.4 },
      // Along West gallery wall
      { pos: [-5.1, 4.65, 5.2] as [number, number, number], rotY: Math.PI / 2 },
      { pos: [-5.1, 4.65, 0.0] as [number, number, number], rotY: Math.PI / 2 },
      { pos: [-5.1, 4.65, -5.2] as [number, number, number], rotY: Math.PI / 2 },
      // Back Wall Featured Triptych (3 evenly spaced overhead track spotlights)
      { pos: [-2.75, 4.65, -12.15] as [number, number, number], rotY: 0 },
      { pos: [0.0, 4.65, -12.15] as [number, number, number], rotY: 0 },
      { pos: [2.75, 4.65, -12.15] as [number, number, number], rotY: 0 },
    ],
    [],
  );

  const { width, length, height } = GALLERY_BOUNDS;
  const wallH = height;

  return (
    <group>
      {/* 1. PALE ARCHITECTURAL TERRAZZO / MICRO-CEMENT FLOOR (#E5E4E0) — supports Tap-to-Move */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
        onClick={(e) => {
          if (!onFloorTap || e.delta > 6) return;
          e.stopPropagation();
          onFloorTap(e.point.x, e.point.z);
        }}
      >
        <planeGeometry args={[width, length]} />
        <meshStandardMaterial
          map={terrazzoTextures.map}
          roughnessMap={terrazzoTextures.roughnessMap}
          bumpMap={terrazzoTextures.bumpMap}
          bumpScale={0.004}
          roughness={0.45}
          metalness={0.03}
          envMapIntensity={0.75}
        />
      </mesh>

      {/* 2. MATTE GALLERY-WHITE CEILING (#F5F4F0) + MATTE-BLACK ARCHITECTURAL GRID BEAMS (#141414) */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, wallH, 0]}>
        <planeGeometry args={[width, length]} />
        <meshStandardMaterial color="#F5F4F0" roughness={0.9} metalness={0} />
      </mesh>

      {/* Longitudinal Matte-Black Structural Beams & Recessed Cool-White Linear Light Channels */}
      {[-4.6, 0, 4.6].map((beamX, i) => (
        <group key={`long-beam-${i}`} position={[beamX, wallH - 0.06, 0]}>
          <mesh>
            <boxGeometry args={[0.14, 0.12, length - 0.8]} />
            <meshStandardMaterial color="#141414" roughness={0.52} metalness={0.25} />
          </mesh>
          {/* Recessed cool-white linear architectural light strip */}
          <mesh position={[0, -0.058, 0]}>
            <boxGeometry args={[0.038, 0.012, length - 1.6]} />
            <meshStandardMaterial
              color="#F4FAFF"
              emissive="#E6F3FF"
              emissiveIntensity={1.95}
              roughness={0.2}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* Transverse Matte-Black Coffered Cross-Beams + Cool-White Cove Channels */}
      {[-11.25, -6.75, -2.25, 2.25, 6.75, 11.25].map((beamZ, i) => (
        <group key={`cross-beam-${i}`} position={[0, wallH - 0.055, beamZ]}>
          <mesh>
            <boxGeometry args={[width - 0.2, 0.11, 0.13]} />
            <meshStandardMaterial color="#141414" roughness={0.52} metalness={0.25} />
          </mesh>
          <mesh position={[0, -0.052, 0]}>
            <boxGeometry args={[width - 1.4, 0.01, 0.03]} />
            <meshStandardMaterial
              color="#F4FAFF"
              emissive="#E6F3FF"
              emissiveIntensity={1.45}
              roughness={0.2}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* Matte-Black Perimeter Ceiling Reveal Beams */}
      {[
        { pos: [0, wallH - 0.05, -length / 2 + 0.12] as [number, number, number], size: [width, 0.1, 0.16] as [number, number, number] },
        { pos: [0, wallH - 0.05, length / 2 - 0.12] as [number, number, number], size: [width, 0.1, 0.16] as [number, number, number] },
        { pos: [-width / 2 + 0.12, wallH - 0.05, 0] as [number, number, number], size: [0.16, 0.1, length] as [number, number, number] },
        { pos: [width / 2 - 0.12, wallH - 0.05, 0] as [number, number, number], size: [0.16, 0.1, length] as [number, number, number] },
      ].map((edge, idx) => (
        <mesh key={`ceil-edge-${idx}`} position={edge.pos}>
          <boxGeometry args={edge.size} />
          <meshStandardMaterial color="#141414" roughness={0.55} metalness={0.22} />
        </mesh>
      ))}

      {/* Minimal Matte-Black Cylindrical Museum Track Spotlight Cans (#141414) */}
      {trackSpots.map((spot, idx) => (
        <group key={`spot-can-${idx}`} position={spot.pos} rotation={[0, spot.rotY, 0]}>
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[0.018, 0.018, 0.14, 10]} />
            <meshStandardMaterial color="#141414" roughness={0.42} metalness={0.65} />
          </mesh>
          <mesh rotation={[0.45, 0, 0]}>
            <cylinderGeometry args={[0.048, 0.054, 0.17, 14]} />
            <meshStandardMaterial color="#141414" roughness={0.42} metalness={0.6} />
          </mesh>
          <mesh position={[0, -0.06, -0.04]} rotation={[0.45, 0, 0]}>
            <circleGeometry args={[0.04, 12]} />
            <meshBasicMaterial color="#F4FAFF" />
          </mesh>
        </group>
      ))}

      {/* 3. MATTE GALLERY WHITE PERIMETER WALLS (#F5F4F0) */}
      {/* North Wall (z = -14) */}
      <mesh
        position={[0, wallH / 2, -length / 2]}
        receiveShadow
        onClick={(e) => e.stopPropagation()}
      >
        <planeGeometry args={[width, wallH]} />
        <meshStandardMaterial map={wallTexture} color="#F5F4F0" roughness={0.9} metalness={0} />
      </mesh>
      {/* South Entrance Wall (z = +14) */}
      <mesh
        position={[0, wallH / 2, length / 2]}
        rotation={[0, Math.PI, 0]}
        receiveShadow
        onClick={(e) => e.stopPropagation()}
      >
        <planeGeometry args={[width, wallH]} />
        <meshStandardMaterial map={wallTexture} color="#F5F4F0" roughness={0.9} metalness={0} />
      </mesh>
      {/* West Wall (x = -7) */}
      <mesh
        position={[-width / 2, wallH / 2, 0]}
        rotation={[0, Math.PI / 2, 0]}
        receiveShadow
        onClick={(e) => e.stopPropagation()}
      >
        <planeGeometry args={[length, wallH]} />
        <meshStandardMaterial map={wallTexture} color="#F5F4F0" roughness={0.9} metalness={0} />
      </mesh>
      {/* East Wall (x = +7) */}
      <mesh
        position={[width / 2, wallH / 2, 0]}
        rotation={[0, -Math.PI / 2, 0]}
        receiveShadow
        onClick={(e) => e.stopPropagation()}
      >
        <planeGeometry args={[length, wallH]} />
        <meshStandardMaterial map={wallTexture} color="#F5F4F0" roughness={0.9} metalness={0} />
      </mesh>

      {/* Recessed Shadow-Gap Matte Black Baseboards */}
      <mesh position={[0, 0.03, -length / 2 + 0.01]}>
        <boxGeometry args={[width, 0.06, 0.02]} />
        <meshStandardMaterial color="#1A1A1A" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.03, length / 2 - 0.01]}>
        <boxGeometry args={[width, 0.06, 0.02]} />
        <meshStandardMaterial color="#1A1A1A" roughness={0.7} />
      </mesh>
      <mesh position={[-width / 2 + 0.01, 0.03, 0]}>
        <boxGeometry args={[0.02, 0.06, length]} />
        <meshStandardMaterial color="#1A1A1A" roughness={0.7} />
      </mesh>
      <mesh position={[width / 2 - 0.01, 0.03, 0]}>
        <boxGeometry args={[0.02, 0.06, length]} />
        <meshStandardMaterial color="#1A1A1A" roughness={0.7} />
      </mesh>

      {/* Architectural Horizontal Shadow-Gap Datum Reveals (y = 3.82m) */}
      <mesh position={[0, 3.82, -length / 2 + 0.008]}>
        <boxGeometry args={[width, 0.022, 0.014]} />
        <meshStandardMaterial color="#1A1A1A" roughness={0.68} metalness={0.18} />
      </mesh>
      <mesh position={[0, 3.82, length / 2 - 0.008]}>
        <boxGeometry args={[width, 0.022, 0.014]} />
        <meshStandardMaterial color="#1A1A1A" roughness={0.68} metalness={0.18} />
      </mesh>
      <mesh position={[-width / 2 + 0.008, 3.82, 0]}>
        <boxGeometry args={[0.014, 0.022, length]} />
        <meshStandardMaterial color="#1A1A1A" roughness={0.68} metalness={0.18} />
      </mesh>
      <mesh position={[width / 2 - 0.008, 3.82, 0]}>
        <boxGeometry args={[0.014, 0.022, length]} />
        <meshStandardMaterial color="#1A1A1A" roughness={0.68} metalness={0.18} />
      </mesh>

      {/* Vertical Architectural Bay Expansion Reveals along West & East Walls */}
      {[-9.5, -0.35, 8.2].map((rz, idx) => (
        <mesh key={`west-reveal-${idx}`} position={[-width / 2 + 0.006, 1.94, rz]}>
          <boxGeometry args={[0.012, 3.76, 0.018]} />
          <meshStandardMaterial color="#1E1E1E" roughness={0.65} metalness={0.22} />
        </mesh>
      ))}
      {[-9.5, 0.45, 9.2].map((rz, idx) => (
        <mesh key={`east-reveal-${idx}`} position={[width / 2 - 0.006, 1.94, rz]}>
          <boxGeometry args={[0.012, 3.76, 0.018]} />
          <meshStandardMaterial color="#1E1E1E" roughness={0.65} metalness={0.22} />
        </mesh>
      ))}

      {/* 4. CENTRAL S-CURVED FREESTANDING FEATURE WALL (Height 3.8m) */}
      <mesh
        geometry={curvedWallGeometry}
        castShadow
        receiveShadow
        onClick={(e) => e.stopPropagation()}
      >
        <meshStandardMaterial
          map={wallTexture}
          color="#F5F4F0"
          roughness={0.86}
          metalness={0.02}
          envMapIntensity={0.45}
        />
      </mesh>

      {/* Vertical Recessed Warm-White Architectural LED Strips along the Curved Wall */}
      {ledStrips.map((strip) => (
        <group key={strip.id}>
          {/* Recessed dark channel & glowing vertical warm-white LED strip */}
          <group position={strip.position} rotation={[0, strip.rotationY, 0]}>
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[0.056, CURVED_WALL_CONFIG.height - 0.06, 0.016]} />
              <meshStandardMaterial color="#1E1E1E" roughness={0.5} metalness={0.5} />
            </mesh>
            <mesh position={[0, 0, 0.008]}>
              <boxGeometry args={[0.03, CURVED_WALL_CONFIG.height - 0.08, 0.006]} />
              <meshStandardMaterial
                color="#FFF7E6"
                emissive="#FFE1AC"
                emissiveIntensity={2.6}
                roughness={0.2}
                toneMapped={false}
              />
            </mesh>
          </group>

          {/* Soft vertical warm-white floor light pool beneath each LED strip */}
          <mesh
            position={strip.floorPoolPos}
            rotation={[-Math.PI / 2, 0, strip.rotationY]}
            renderOrder={2}
          >
            <planeGeometry args={[1.35, 1.35]} />
            <meshBasicMaterial
              map={lightPoolTexture}
              transparent
              opacity={0.78}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>

          {/* Real local PointLight casting soft warm-white illumination onto the curved corridor */}
          {strip.castLight && (
            <pointLight
              position={strip.lightPos}
              color="#FFE6BF"
              intensity={isSoftwareGl ? 3.2 : 3.4}
              distance={6.2}
              decay={1.8}
            />
          )}
        </group>
      ))}

      {/* 5. FREESTANDING MINIMALIST WHITE PARTITION WALLS */}
      {PARTITION_WALLS.map((part) => (
        <group
          key={part.id}
          position={[part.center[0], 0, part.center[1]]}
          rotation={[0, part.rotationY, 0]}
        >
          {/* Main matte plaster wall body */}
          <mesh
            position={[0, part.height / 2 + 0.03, 0]}
            castShadow
            receiveShadow
            onClick={(e) => e.stopPropagation()}
          >
            <boxGeometry args={[part.length, part.height - 0.06, part.thickness]} />
            <meshStandardMaterial map={wallTexture} color="#F5F4F0" roughness={0.88} />
          </mesh>
          {/* Matte-black recessed shadow-gap base */}
          <mesh position={[0, 0.025, 0]}>
            <boxGeometry args={[part.length - 0.04, 0.05, part.thickness - 0.04]} />
            <meshStandardMaterial color="#1A1A1A" roughness={0.7} />
          </mesh>
        </group>
      ))}

      {/* ZONE 01 HEADER ON CURVED LED WALL ENTRANCE */}
      <mesh geometry={zone01BannerGeo} renderOrder={2}>
        <meshStandardMaterial
          map={zone01Texture}
          transparent
          roughness={0.85}
          metalness={0.02}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* ZONE 02 HEADER AT BACK RIPPLED-CHROME ALCOVE */}
      <mesh position={[0, 3.68, -13.988]} renderOrder={2}>
        <planeGeometry args={[2.35, 0.47]} />
        <meshStandardMaterial
          map={zone02Texture}
          transparent
          roughness={0.85}
          metalness={0.02}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* ZONE 03 FLUSH FLOOR STENCIL LEADING TOWARD FLOATING CLUSTER */}
      <mesh
        position={[2.75, 0.005, 5.55]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={2}
      >
        <planeGeometry args={[2.15, 0.54]} />
        <meshStandardMaterial
          map={floorStencilTexture}
          transparent
          roughness={0.5}
          metalness={0.02}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* ENTRANCE HERO TYPOGRAPHY & CURATORIAL STATEMENT ON FIRST PARTITION WALL */}
      <group position={[-3.5, 1.86, 10.148]}>
        {/* Six brushed-steel corner & center architectural wall standoffs */}
        {[
          [-1.5, 0.85],
          [0.0, 0.85],
          [1.5, 0.85],
          [-1.5, -0.85],
          [0.0, -0.85],
          [1.5, -0.85],
        ].map(([sx, sy], idx) => (
          <mesh key={`plaque-pin-${idx}`} position={[sx, sy, 0.01]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.011, 0.011, 0.024, 12]} />
            <meshStandardMaterial color="#B8BDC4" metalness={0.9} roughness={0.2} />
          </mesh>
        ))}

        {/* Editorial Typography Wall Panel */}
        <mesh
          castShadow
          receiveShadow
          position={[0, 0, 0.022]}
          onClick={(e) => {
            e.stopPropagation();
            if (e.delta > 6) return;
            onFocusDedication?.();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'default';
          }}
        >
          <boxGeometry args={[3.18, 1.86, 0.016]} />
          <meshStandardMaterial color="#ECEAE4" roughness={0.62} metalness={0.06} />
        </mesh>

        <mesh position={[0, 0, 0.0315]}>
          <planeGeometry args={[3.14, 1.84]} />
          <meshStandardMaterial map={plaqueTexture} roughness={0.74} metalness={0.02} />
        </mesh>
      </group>

      {/* 6. SCULPTURAL COBALT BLUE & BRUSHED CHROME GALLERY SEATING */}
      <SculpturalSeating />
    </group>
  );
}
