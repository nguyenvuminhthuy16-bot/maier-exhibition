import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import {
  CURVED_WALL_CONFIG,
  GALLERY_BOUNDS,
  getCurvedWallNormal,
  getCurvedWallPoint,
} from '../three/galleryGeometry';
import {
  buildUploadedPhotoTexture,
  createArtworkTombstoneTexture,
  createProceduralCyanotypeTexture,
} from '../three/proceduralTextures';

export interface ArtworkItem {
  id: number | string;
  pieceNumber: string;
  title: string;
  date: string;
  series: string;
  medium: string;
  dimensionsCm: string;
  exposureTime: string;
  curatorialStory: string;
  motif: string;
  seed: number;
  widthM: number;
  heightM: number;
  defaultImageUrl?: string;
  customImageUrl?: string;
  applyCyanotypeFilter?: boolean;
  imageAspect?: number;
  placement:
    | { kind: 'curved'; t: number; side: 1 | -1; y: number }
    | { kind: 'wall'; position: [number, number, number]; rotationY: number }
    | {
        kind: 'floating';
        position: [number, number, number];
        rotationY: number;
        tiltX: number;
        tiltZ: number;
        swayPhase: number;
        swaySpeed: number;
      };
}

/**
 * Computes exact display dimensions preserving the uploaded or static photo's
 * aspect ratio cleanly without stretching while staying balanced within the gallery slot.
 */
export function getEffectiveDimensions(
  artwork: ArtworkItem,
  detectedAspect?: number | null,
): { widthM: number; heightM: number } {
  const aspectSource = artwork.customImageUrl
    ? artwork.imageAspect
    : detectedAspect ?? artwork.imageAspect;

  if (!aspectSource) {
    return { widthM: artwork.widthM, heightM: artwork.heightM };
  }
  const aspect = THREE.MathUtils.clamp(aspectSource, 0.4, 2.5);
  const baseArea = artwork.widthM * artwork.heightM;
  const maxAllowed = artwork.placement.kind === 'floating' ? 1.04 : 1.92;

  let w = Math.sqrt(baseArea * aspect);
  let h = Math.sqrt(baseArea / aspect);

  if (w > maxAllowed) {
    w = maxAllowed;
    h = w / aspect;
  }
  if (h > maxAllowed) {
    h = maxAllowed;
    w = h * aspect;
  }

  return { widthM: w, heightM: h };
}

function useArtworkTexture(artwork: ArtworkItem): {
  texture: THREE.Texture;
  widthM: number;
  heightM: number;
} {
  const { gl } = useThree();
  const maxAnisotropy = useMemo(() => gl.capabilities.getMaxAnisotropy(), [gl]);

  const [loadedData, setLoadedData] = useState<{
    tex: THREE.Texture;
    aspect: number;
  } | null>(null);

  const effectiveDims = useMemo(
    () => getEffectiveDimensions(artwork, loadedData?.aspect),
    [artwork, loadedData?.aspect],
  );

  const proceduralTex = useMemo(
    () =>
      createProceduralCyanotypeTexture(
        artwork.motif,
        artwork.seed,
        maxAnisotropy,
        effectiveDims.widthM / effectiveDims.heightM,
      ),
    [artwork.motif, artwork.seed, effectiveDims.widthM, effectiveDims.heightM, maxAnisotropy],
  );

  const activeSourceUrl = artwork.customImageUrl || artwork.defaultImageUrl;
  const useFilter = artwork.customImageUrl ? Boolean(artwork.applyCyanotypeFilter) : false;

  useEffect(() => {
    let active = true;
    if (!activeSourceUrl) {
      setLoadedData((prev) => {
        prev?.tex.dispose();
        return null;
      });
      return;
    }

    const img = new Image();
    if (/^https?:\/\//i.test(activeSourceUrl)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (!active) return;
      const natW = img.naturalWidth || 1000;
      const natH = img.naturalHeight || 1000;
      const tex = buildUploadedPhotoTexture(img, useFilter, maxAnisotropy);
      setLoadedData((prev) => {
        prev?.tex.dispose();
        return { tex, aspect: natW / natH };
      });
    };
    img.onerror = () => {
      if (!active) return;
      // Gracefully keep procedural cyanotype fallback when static file is absent
      setLoadedData((prev) => {
        prev?.tex.dispose();
        return null;
      });
    };
    img.src = activeSourceUrl;

    return () => {
      active = false;
    };
  }, [activeSourceUrl, useFilter, maxAnisotropy]);

  useEffect(() => {
    return () => {
      proceduralTex.dispose();
    };
  }, [proceduralTex]);

  useEffect(() => {
    return () => {
      loadedData?.tex.dispose();
    };
  }, [loadedData]);

  return {
    texture: loadedData?.tex ?? proceduralTex,
    widthM: effectiveDims.widthM,
    heightM: effectiveDims.heightM,
  };
}

interface PrintProps {
  artwork: ArtworkItem;
  selectedId: number | string | null;
  onSelect: (artwork: ArtworkItem) => void;
}

function HoverFloatingTag({ artwork, yOffset }: { artwork: ArtworkItem; yOffset: number }) {
  return (
    <Html
      position={[0, yOffset, 0.04]}
      center
      distanceFactor={7}
      style={{ pointerEvents: 'none' }}
    >
      <div className="pointer-events-none whitespace-nowrap border border-stone-900/15 bg-[#F8F7F4]/95 px-3 py-1.5 text-stone-900 shadow-[0_8px_24px_rgba(15,23,42,0.16)]">
        <div className="text-[10px] font-medium tracking-[0.12em] text-[#1D3557] tabular-nums">
          {artwork.pieceNumber}
        </div>
        <div className="font-editorial text-sm font-medium leading-tight text-stone-900">
          {artwork.title}
        </div>
      </div>
    </Html>
  );
}

function ArtworkTombstonePlaque({
  pieceNumber,
  title,
  medium,
  position,
}: {
  pieceNumber: string;
  title: string;
  medium: string;
  position: [number, number, number];
}) {
  const { gl } = useThree();
  const maxAnisotropy = useMemo(() => gl.capabilities.getMaxAnisotropy(), [gl]);

  const tombstoneTex = useMemo(
    () => createArtworkTombstoneTexture(pieceNumber, title, medium, maxAnisotropy),
    [pieceNumber, title, medium, maxAnisotropy],
  );

  useEffect(() => {
    return () => {
      tombstoneTex.dispose();
    };
  }, [tombstoneTex]);

  return (
    <group position={position}>
      {/* Subtle brushed-chrome backing plate */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[0.226, 0.146, 0.004]} />
        <meshStandardMaterial color="#C8CDD4" metalness={0.86} roughness={0.26} />
      </mesh>
      {/* Crisp 0.22m x 0.14m Museum Wall Plaque */}
      <mesh position={[0, 0, 0.0028]}>
        <planeGeometry args={[0.22, 0.14]} />
        <meshStandardMaterial map={tombstoneTex} roughness={0.76} metalness={0.02} />
      </mesh>
    </group>
  );
}

/**
 * Sleek tension-wire display mount for Curved Wall & Partition Wall artworks.
 */
function WireSuspendedWallPrint({ artwork, selectedId, onSelect }: PrintProps) {
  const { texture, widthM, heightM } = useArtworkTexture(artwork);
  const [hovered, setHovered] = useState(false);
  const isSelected = selectedId !== null && String(selectedId) === String(artwork.id);

  const { position, rotationY } = useMemo(() => {
    if (artwork.placement.kind === 'curved') {
      const p = getCurvedWallPoint(artwork.placement.t, new THREE.Vector3());
      const n = getCurvedWallNormal(
        artwork.placement.t,
        artwork.placement.side,
        new THREE.Vector3(),
      );
      const wallSurfaceOffset = CURVED_WALL_CONFIG.thickness / 2;
      return {
        position: [
          p.x + n.x * wallSurfaceOffset,
          artwork.placement.y,
          p.z + n.z * wallSurfaceOffset,
        ] as [number, number, number],
        rotationY: Math.atan2(n.x, n.z),
      };
    }
    if (artwork.placement.kind === 'wall') {
      return {
        position: artwork.placement.position,
        rotationY: artwork.placement.rotationY,
      };
    }
    return { position: [0, 0, 0] as [number, number, number], rotationY: 0 };
  }, [artwork.placement]);

  const boardW = widthM + 0.14;
  const boardH = heightM + 0.16;
  const boardThickness = 0.018;
  const wallOffset = 0.072;
  const wireX = boardW * 0.36;
  const wireSpanH = boardH + 0.72;

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return;
    onSelect(artwork);
  };

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Twin Vertical Brushed-Steel Tension Wires */}
      {[-wireX, wireX].map((wx, idx) => (
        <group key={`wire-${idx}`} position={[wx, 0, 0]}>
          <mesh position={[0, wireSpanH / 2, wallOffset / 2]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.012, 0.015, wallOffset, 12]} />
            <meshStandardMaterial color="#B8BDC4" metalness={0.88} roughness={0.22} />
          </mesh>
          <mesh position={[0, wireSpanH / 2, wallOffset]}>
            <cylinderGeometry args={[0.014, 0.014, 0.022, 12]} />
            <meshStandardMaterial color="#D4D8DF" metalness={0.92} roughness={0.18} />
          </mesh>

          <mesh position={[0, -wireSpanH / 2, wallOffset / 2]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.012, 0.015, wallOffset, 12]} />
            <meshStandardMaterial color="#B8BDC4" metalness={0.88} roughness={0.22} />
          </mesh>
          <mesh position={[0, -wireSpanH / 2, wallOffset]}>
            <cylinderGeometry args={[0.014, 0.014, 0.028, 12]} />
            <meshStandardMaterial color="#D4D8DF" metalness={0.92} roughness={0.18} />
          </mesh>

          <mesh position={[0, 0, wallOffset]}>
            <cylinderGeometry args={[0.0028, 0.0028, wireSpanH, 8]} />
            <meshStandardMaterial color="#C8CDD4" metalness={0.9} roughness={0.2} />
          </mesh>

          {[boardH / 2 - 0.012, -boardH / 2 + 0.012].map((cy, cIdx) => (
            <mesh key={`clamp-${cIdx}`} position={[0, cy, wallOffset + 0.008]}>
              <boxGeometry args={[0.028, 0.028, 0.028]} />
              <meshStandardMaterial color="#CFD4DC" metalness={0.9} roughness={0.2} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Frameless Rigid White-Bordered (#F8F7F4) Archival Mount Board */}
      <group position={[0, 0, wallOffset + boardThickness / 2]}>
        <mesh
          castShadow
          receiveShadow
          onClick={handleClick}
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
          <boxGeometry args={[boardW, boardH, boardThickness]} />
          <meshStandardMaterial
            color={isSelected || hovered ? '#FFFFFF' : '#F8F7F4'}
            roughness={0.76}
            metalness={0.02}
            emissive={hovered || isSelected ? '#1D3557' : '#000000'}
            emissiveIntensity={hovered ? 0.06 : isSelected ? 0.08 : 0}
          />
        </mesh>

        <mesh position={[0, 0, boardThickness / 2 + 0.0015]}>
          <planeGeometry args={[widthM, heightM]} />
          <meshStandardMaterial
            map={texture}
            roughness={0.72}
            emissive={hovered || isSelected ? '#1D3557' : '#000000'}
            emissiveIntensity={hovered ? 0.12 : isSelected ? 0.14 : 0}
          />
        </mesh>

        {hovered && !isSelected && (
          <HoverFloatingTag artwork={artwork} yOffset={boardH / 2 + 0.16} />
        )}
      </group>

      {/* Miniature 0.22m x 0.14m Museum Wall Plaque (Piece #, Title, Medium) */}
      <ArtworkTombstonePlaque
        pieceNumber={artwork.pieceNumber}
        title={artwork.title}
        medium={artwork.medium}
        position={[boardW / 2 + 0.19, -boardH / 2 + 0.09, 0.004]}
      />

      {/* Subtle Crimson Red (#C82333) gallery collector dot on featured wall works */}
      {[1, 3, 5, 19, 20, 21, 25, 27].includes(Number(artwork.id)) && (
        <mesh
          position={[boardW / 2 + 0.044, -boardH / 2 + 0.038, 0.008]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <cylinderGeometry args={[0.016, 0.016, 0.005, 18]} />
          <meshStandardMaterial color="#C82333" roughness={0.35} metalness={0.08} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Ceiling-suspended floating cyanotype print with exact aspect-ratio preservation
 * and clean #F8F7F4 borders on both front and back faces.
 */
function FloatingSuspendedPrint({ artwork, selectedId, onSelect }: PrintProps) {
  const { texture, widthM, heightM } = useArtworkTexture(artwork);
  const groupRef = useRef<THREE.Group>(null);
  const swayAmpRef = useRef(1);
  const [hovered, setHovered] = useState(false);
  const isSelected = selectedId !== null && String(selectedId) === String(artwork.id);

  const placement = artwork.placement;
  if (placement.kind !== 'floating') return null;

  const boardW = widthM + 0.12;
  const boardH = heightM + 0.12;
  const boardThickness = 0.016;
  const wireAttachX = boardW * 0.38;
  const ceilingY = GALLERY_BOUNDS.height;
  const wireLen = Math.max(0.4, ceilingY - (placement.position[1] + boardH / 2));

  useFrame(({ clock }, rawDelta) => {
    if (!groupRef.current) return;
    const dt = Math.min(rawDelta, 0.05);
    const targetAmp = isSelected ? 0 : 1;
    swayAmpRef.current = THREE.MathUtils.damp(swayAmpRef.current, targetAmp, 5, dt);

    const t = clock.getElapsedTime();
    const { rotationY, tiltX, tiltZ, swayPhase, swaySpeed } = placement;
    const amp = swayAmpRef.current;

    groupRef.current.rotation.y = rotationY + Math.sin(t * swaySpeed + swayPhase) * 0.065 * amp;
    groupRef.current.rotation.x =
      tiltX + Math.cos(t * swaySpeed * 0.8 + swayPhase) * 0.016 * amp;
    groupRef.current.rotation.z =
      tiltZ + Math.sin(t * swaySpeed * 0.65 + swayPhase) * 0.018 * amp;
    groupRef.current.position.y =
      placement.position[1] + Math.sin(t * swaySpeed * 0.7 + swayPhase) * 0.012 * amp;
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return;
    onSelect(artwork);
  };

  return (
    <group ref={groupRef} position={placement.position}>
      {[-wireAttachX, wireAttachX].map((wx, idx) => (
        <group key={`ceil-wire-${idx}`} position={[wx, boardH / 2, 0]}>
          <mesh position={[0, wireLen / 2, 0]}>
            <cylinderGeometry args={[0.0018, 0.0018, wireLen, 6]} />
            <meshStandardMaterial
              color="#D8DCE2"
              transparent
              opacity={0.55}
              metalness={0.8}
              roughness={0.2}
            />
          </mesh>
          <mesh position={[0, 0.008, 0]}>
            <cylinderGeometry args={[0.009, 0.009, 0.022, 10]} />
            <meshStandardMaterial color="#C8CDD4" metalness={0.9} roughness={0.22} />
          </mesh>
          <mesh position={[0, wireLen - 0.01, 0]}>
            <cylinderGeometry args={[0.016, 0.016, 0.02, 10]} />
            <meshStandardMaterial color="#D5D5D0" roughness={0.7} />
          </mesh>
        </group>
      ))}

      <mesh
        castShadow
        receiveShadow
        onClick={handleClick}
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
        <boxGeometry args={[boardW, boardH, boardThickness]} />
        <meshStandardMaterial
          color={isSelected || hovered ? '#FFFFFF' : '#F8F7F4'}
          roughness={0.76}
          metalness={0.02}
          emissive={hovered || isSelected ? '#1D3557' : '#000000'}
          emissiveIntensity={hovered ? 0.06 : isSelected ? 0.08 : 0}
        />
      </mesh>

      <mesh position={[0, 0, boardThickness / 2 + 0.0014]} receiveShadow>
        <planeGeometry args={[widthM, heightM]} />
        <meshStandardMaterial
          map={texture}
          roughness={0.72}
          emissive={hovered || isSelected ? '#1D3557' : '#000000'}
          emissiveIntensity={hovered ? 0.14 : isSelected ? 0.16 : 0}
        />
      </mesh>

      <mesh position={[0, 0, -boardThickness / 2 - 0.0014]} rotation={[0, Math.PI, 0]} receiveShadow>
        <planeGeometry args={[widthM, heightM]} />
        <meshStandardMaterial
          map={texture}
          roughness={0.72}
          emissive={hovered || isSelected ? '#1D3557' : '#000000'}
          emissiveIntensity={hovered ? 0.14 : isSelected ? 0.16 : 0}
        />
      </mesh>

      {hovered && !isSelected && (
        <HoverFloatingTag artwork={artwork} yOffset={boardH / 2 + 0.16} />
      )}
    </group>
  );
}

export function ArtworkDisplays({
  artworks,
  selectedId,
  onSelect,
}: {
  artworks: ArtworkItem[];
  selectedId: number | string | null;
  onSelect: (artwork: ArtworkItem) => void;
}) {
  return (
    <group>
      {artworks.map((art) =>
        art.placement.kind === 'floating' ? (
          <FloatingSuspendedPrint
            key={art.id}
            artwork={art}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        ) : (
          <WireSuspendedWallPrint
            key={art.id}
            artwork={art}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        ),
      )}
    </group>
  );
}
