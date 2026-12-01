import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { LED_VIDEO_WALL_CONFIG } from '../three/galleryGeometry';
import {
  createArtworkTombstoneTexture,
  drawLiveCyanotypeLedFrame,
} from '../three/proceduralTextures';
import { StoredLedVideoState } from '../services/galleryService';



/**
 * Architectural 9:16 Instagram Reel LED Video Display Wall on the East North-Mid Wall:
 * Renders uploaded MP4/WebM/MOV via THREE.VideoTexture in continuous loop OR the built-in
 * generative live Prussian-Blue Cyanotype motion film.
 */
function LedVideoWallDisplay({
  ledVideoState,
  maxAnisotropy,
  onSelectLedWall,
}: {
  ledVideoState: StoredLedVideoState;
  maxAnisotropy: number;
  onSelectLedWall?: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const { screenWidth, screenHeight } = LED_VIDEO_WALL_CONFIG;
  const cabinetW = screenWidth + 0.09;
  const cabinetH = screenHeight + 0.09;

  // Offscreen generative Cyanotype motion canvas (9:16 Instagram Reel portrait)
  const { canvas, ctx, canvasTex } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 540;
    c.height = 960;
    const context = c.getContext('2d')!;
    drawLiveCyanotypeLedFrame(
      context,
      c.width,
      c.height,
      0,
      ledVideoState.title,
      ledVideoState.subtitle,
    );
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return { canvas: c, ctx: context, canvasTex: tex };
  }, [maxAnisotropy, ledVideoState.title, ledVideoState.subtitle]);

  useEffect(() => {
    return () => {
      canvasTex.dispose();
    };
  }, [canvasTex]);

  // Custom HTMLVideoElement + THREE.VideoTexture when user uploads an MP4/WebM
  const [videoTex, setVideoTex] = useState<THREE.VideoTexture | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!ledVideoState.useCustomVideo || !ledVideoState.videoUrl) {
      setVideoTex((prev) => {
        prev?.dispose();
        return null;
      });
      if (videoElRef.current) {
        videoElRef.current.pause();
        videoElRef.current.removeAttribute('src');
        videoElRef.current.load();
        videoElRef.current = null;
      }
      return;
    }

    const vid = document.createElement('video');
    vid.src = ledVideoState.videoUrl;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.crossOrigin = 'anonymous';
    vid.muted = ledVideoState.muted;
    vid.volume = ledVideoState.volume;
    videoElRef.current = vid;

    const tex = new THREE.VideoTexture(vid);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;

    // Fit any video aspect cleanly into 9:16 Reel screen using center-cover UV crop (1:1 for native 9:16)
    const applyCoverAspect = () => {
      if (!vid.videoWidth || !vid.videoHeight) return;
      const videoAspect = vid.videoWidth / vid.videoHeight;
      const targetAspect = screenWidth / screenHeight;
      if (Math.abs(videoAspect - targetAspect) < 0.01) {
        tex.repeat.set(1, 1);
        tex.offset.set(0, 0);
      } else if (videoAspect > targetAspect) {
        const rx = targetAspect / videoAspect;
        tex.repeat.set(rx, 1);
        tex.offset.set((1 - rx) / 2, 0);
      } else {
        const ry = videoAspect / targetAspect;
        tex.repeat.set(1, ry);
        tex.offset.set(0, (1 - ry) / 2);
      }
      tex.needsUpdate = true;
    };

    // Safeguard continuous seamless loop across iOS/Safari & streamed video edges
    const handleEnded = () => {
      vid.currentTime = 0;
      void vid.play().catch(() => {});
    };

    vid.addEventListener('loadedmetadata', applyCoverAspect);
    vid.addEventListener('ended', handleEnded);

    setVideoTex((prev) => {
      prev?.dispose();
      return tex;
    });

    if (ledVideoState.playing) {
      void vid.play().catch(() => {
        // Fallback to muted autoplay if browser blocks unmuted playback before interaction
        vid.muted = true;
        void vid.play().catch(() => {});
      });
    }

    return () => {
      vid.removeEventListener('loadedmetadata', applyCoverAspect);
      vid.removeEventListener('ended', handleEnded);
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
      videoElRef.current = null;
      tex.dispose();
    };
  }, [ledVideoState.useCustomVideo, ledVideoState.videoUrl, screenWidth, screenHeight]);

  // Sync play/pause/mute/volume changes without recreating VideoTexture
  useEffect(() => {
    const vid = videoElRef.current;
    if (!vid) return;
    vid.muted = ledVideoState.muted;
    vid.volume = ledVideoState.volume;
    if (ledVideoState.playing) {
      if (vid.paused) {
        void vid.play().catch(() => {
          vid.muted = true;
          void vid.play().catch(() => {});
        });
      }
    } else if (!vid.paused) {
      vid.pause();
    }
  }, [ledVideoState.playing, ledVideoState.muted, ledVideoState.volume]);

  const tombstoneTex = useMemo(
    () =>
      createArtworkTombstoneTexture(
        '05 / LED WALL',
        ledVideoState.title || 'Traces of Sun & Tide',
        ledVideoState.useCustomVideo && ledVideoState.fileName
          ? `9:16 Reel LED Display · Loop · ${ledVideoState.fileName}`
          : '9:16 Reel Fine-Pitch LED Wall · Live Cyanotype Loop',
        maxAnisotropy,
      ),
    [ledVideoState.title, ledVideoState.useCustomVideo, ledVideoState.fileName, maxAnisotropy],
  );

  useEffect(() => {
    return () => {
      tombstoneTex.dispose();
    };
  }, [tombstoneTex]);

  const lastDrawRef = useRef(0);
  const animTimeRef = useRef(0);

  useFrame((_, rawDelta) => {
    if (ledVideoState.useCustomVideo && videoTex) return;
    if (!ledVideoState.playing) return;
    const dt = Math.min(rawDelta, 0.05);
    animTimeRef.current += dt;
    lastDrawRef.current += dt;
    // Update live canvas at ~24fps to keep mobile GPU bandwidth crisp and cool
    if (lastDrawRef.current >= 1 / 24) {
      lastDrawRef.current = 0;
      drawLiveCyanotypeLedFrame(
        ctx,
        canvas.width,
        canvas.height,
        animTimeRef.current,
        ledVideoState.title,
        ledVideoState.subtitle,
      );
      canvasTex.needsUpdate = true;
    }
  });

  const activeScreenTex = ledVideoState.useCustomVideo && videoTex ? videoTex : canvasTex;

  return (
    <group
      position={LED_VIDEO_WALL_CONFIG.position}
      rotation={[0, LED_VIDEO_WALL_CONFIG.rotationY, 0]}
    >
      {/* Brushed-chrome rear mounting standoffs */}
      {[
        [-cabinetW / 2 + 0.14, cabinetH / 2 - 0.12],
        [cabinetW / 2 - 0.14, cabinetH / 2 - 0.12],
        [-cabinetW / 2 + 0.14, -cabinetH / 2 + 0.12],
        [cabinetW / 2 - 0.14, -cabinetH / 2 + 0.12],
      ].map(([sx, sy], idx) => (
        <mesh key={`led-mount-${idx}`} position={[sx, sy, 0.015]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.018, 0.018, 0.04, 12]} />
          <meshStandardMaterial color="#B8BDC4" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}

      {/* Matte-black anodized LED cabinet housing */}
      <mesh
        position={[0, 0, 0.042]}
        castShadow
        receiveShadow
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (e.delta > 6) return;
          onSelectLedWall?.();
        }}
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
        <boxGeometry args={[cabinetW, cabinetH, 0.056]} />
        <meshStandardMaterial
          color={hovered ? '#1D222B' : '#141414'}
          roughness={0.44}
          metalness={0.55}
        />
      </mesh>

      {/* Glowing 9:16 Reel LED Screen Plane */}
      <mesh
        position={[0, 0, 0.072]}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (e.delta > 6) return;
          onSelectLedWall?.();
        }}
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
        <planeGeometry args={[screenWidth, screenHeight]} />
        <meshBasicMaterial
          map={activeScreenTex}
          color="#EAEAEA"
          toneMapped={false}
        />
      </mesh>

      {/* Subtle architectural LED module seam lines (2x4 portrait micro-bezel overlay) */}
      <mesh position={[0, 0, 0.0735]}>
        <planeGeometry args={[0.0025, screenHeight]} />
        <meshBasicMaterial color="#091526" transparent opacity={0.18} />
      </mesh>
      {[-screenHeight * 0.25, 0, screenHeight * 0.25].map((hy, idx) => (
        <mesh key={`led-hseam-${idx}`} position={[0, hy, 0.0735]}>
          <planeGeometry args={[screenWidth, 0.0025]} />
          <meshBasicMaterial color="#091526" transparent opacity={0.18} />
        </mesh>
      ))}

      {/* Subtle Crimson LED power/live indicator dot on bottom bezel */}
      <mesh position={[cabinetW / 2 - 0.06, -cabinetH / 2 + 0.022, 0.072]}>
        <circleGeometry args={[0.008, 12]} />
        <meshBasicMaterial color={ledVideoState.playing ? '#C82333' : '#6B7280'} />
      </mesh>

      {/* Museum Tombstone Plaque beside LED Wall */}
      <group position={[cabinetW / 2 + 0.21, -cabinetH / 2 + 0.12, 0.004]}>
        <mesh>
          <boxGeometry args={[0.23, 0.146, 0.004]} />
          <meshStandardMaterial color="#C8CDD4" metalness={0.86} roughness={0.26} />
        </mesh>
        <mesh position={[0, 0, 0.003]}>
          <planeGeometry args={[0.224, 0.14]} />
          <meshStandardMaterial map={tombstoneTex} roughness={0.76} metalness={0.02} />
        </mesh>
      </group>
    </group>
  );
}

export function GalleryInstallations({
  ledVideoState,
  onSelectLedWall,
}: {
  ledVideoState: StoredLedVideoState;
  onSelectLedWall?: () => void;
}) {
  const { gl } = useThree();
  const maxAnisotropy = useMemo(() => gl.capabilities.getMaxAnisotropy(), [gl]);

  return (
    <LedVideoWallDisplay
      ledVideoState={ledVideoState}
      maxAnisotropy={maxAnisotropy}
      onSelectLedWall={onSelectLedWall}
    />
  );
}
