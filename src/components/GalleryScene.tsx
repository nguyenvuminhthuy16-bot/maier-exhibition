import { MutableRefObject, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GalleryArchitecture } from './GalleryArchitecture';
import { ArtworkDisplays, ArtworkItem } from './ArtworkDisplays';
import {
  CameraPoseSnapshot,
  CameraTarget,
  GalleryController,
  getResponsiveDefaultFov,
} from './GalleryController';
import { DestinationRipple, FloorWaypoints } from './FloorWaypoints';
import { FuturisticMinimalismDecor } from './FuturisticMinimalismDecor';
import { JoystickVector } from './MobileJoystick';
import { GalleryInstallations } from './GalleryInstallations';
import { PlaqueInfo } from '../three/proceduralTextures';
import { StoredLedVideoState } from '../services/galleryService';

interface GallerySceneProps {
  entered: boolean;
  paused?: boolean;
  cameraTarget: CameraTarget | null;
  cameraPoseRef: MutableRefObject<CameraPoseSnapshot>;
  joystickRef: MutableRefObject<JoystickVector>;
  artworks: ArtworkItem[];
  exhibitionInfo: PlaqueInfo;
  selectedArtworkId: number | string | null;
  activeRipple: DestinationRipple | null;
  onSelectArtwork: (artwork: ArtworkItem) => void;
  onFocusDedication: () => void;
  onFloorTap: (x: number, z: number) => void;
  onManualMove: () => void;
  ledVideoState: StoredLedVideoState;
  onSelectLedWall?: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function StudioEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const renderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = renderTarget.texture;
    scene.environmentIntensity = 0.72;
    roomEnv.dispose();
    pmremGenerator.dispose();

    return () => {
      if (scene.environment === renderTarget.texture) {
        scene.environment = null;
      }
      renderTarget.dispose();
    };
  }, [gl, scene]);

  return null;
}

function FloatingBaySpotlight({ isSoftwareGl }: { isSoftwareGl: boolean }) {
  const spotRef = useRef<THREE.SpotLight>(null);
  const target = useMemo(() => {
    const obj = new THREE.Object3D();
    obj.position.set(3.55, 0.0, 2.15);
    return obj;
  }, []);

  useEffect(() => {
    if (spotRef.current) {
      spotRef.current.target = target;
    }
  }, [target]);

  return (
    <>
      <primitive object={target} />
      <spotLight
        ref={spotRef}
        position={[3.55, 4.65, 2.45]}
        intensity={18}
        distance={11}
        angle={0.74}
        penumbra={0.92}
        decay={1.4}
        color="#F8FBFF"
        castShadow={!isSoftwareGl}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-near={0.6}
        shadow-camera-far={9.5}
        shadow-radius={5}
        shadow-bias={-0.00035}
        shadow-normalBias={0.015}
      />
    </>
  );
}

export function GalleryScene({
  entered,
  paused = false,
  cameraTarget,
  cameraPoseRef,
  joystickRef,
  artworks,
  exhibitionInfo,
  selectedArtworkId,
  activeRipple,
  onSelectArtwork,
  onFocusDedication,
  onFloorTap,
  onManualMove,
  ledVideoState,
  onSelectLedWall,
}: GallerySceneProps) {
  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);
  const initialFov = useMemo(() => getResponsiveDefaultFov(), []);
  const [contextLost, setContextLost] = useState(false);

  if (contextLost) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-stone-900 text-stone-200">
        <div className="max-w-md border border-stone-700 bg-stone-950 p-8 text-center">
          <h2 className="font-editorial text-2xl">Gallery Viewport Suspended</h2>
          <p className="mt-2 text-sm text-stone-400">
            WebGL rendering context was interrupted. Reload the page to restore the 3D gallery.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="touch-canvas-surface h-full w-full">
      <Canvas
        shadows={isSoftwareGl ? false : 'soft'}
        dpr={isSoftwareGl ? 1 : [1, 2]}
        camera={{ fov: initialFov, near: 0.1, far: 65, position: [0.4, 2.15, 13.3] }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          if (!isSoftwareGl) {
            gl.shadowMap.enabled = true;
            gl.shadowMap.type = THREE.PCFSoftShadowMap;
          }
          const dom = gl.domElement;
          dom.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          dom.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
        }}
      >
        <color attach="background" args={['#E7E6E2']} />
        <fog attach="fog" args={['#E7E6E2', 21, 45]} />

        <hemisphereLight args={['#F2F6FA', '#CCCBC6', 0.88]} />

        <directionalLight
          position={[3.8, 11.2, 4.4]}
          intensity={1.18}
          color="#FFF9F0"
          castShadow={!isSoftwareGl}
          shadow-mapSize={[4096, 4096]}
          shadow-camera-near={1.5}
          shadow-camera-far={23}
          shadow-camera-left={-8.5}
          shadow-camera-right={8.5}
          shadow-camera-top={15.5}
          shadow-camera-bottom={-15.5}
          shadow-radius={4}
          shadow-bias={-0.0003}
          shadow-normalBias={0.02}
        />

        <directionalLight position={[-6, 6, -8]} intensity={0.42} color="#E6EEF9" />

        <FloatingBaySpotlight isSoftwareGl={isSoftwareGl} />
        <pointLight position={[-4.5, 4.2, 0.5]} intensity={3.8} distance={10} decay={1.7} color="#FFF5E6" />
        {/* Warm overhead washes for the 3 Back Wall artworks (id 19, 20, 21) */}
        <pointLight position={[-2.75, 3.9, -12.4]} intensity={3.6} distance={7.5} decay={1.7} color="#FFF4E0" />
        <pointLight position={[0.0, 4.1, -12.2]} intensity={4.8} distance={8.5} decay={1.6} color="#FFF4E0" />
        <pointLight position={[2.75, 3.9, -12.4]} intensity={3.6} distance={7.5} decay={1.7} color="#FFF4E0" />

        <StudioEnvironment />

        <GalleryArchitecture
          isSoftwareGl={isSoftwareGl}
          exhibitionInfo={exhibitionInfo}
          onFocusDedication={onFocusDedication}
          onFloorTap={onFloorTap}
        />
        <FuturisticMinimalismDecor
          exhibitionInfo={exhibitionInfo}
          isSoftwareGl={isSoftwareGl}
        />
        <GalleryInstallations
          ledVideoState={ledVideoState}
          onSelectLedWall={onSelectLedWall}
        />
        <FloorWaypoints
          entered={entered}
          onMoveTo={onFloorTap}
          activeRipple={activeRipple}
        />
        <ArtworkDisplays
          artworks={artworks}
          selectedId={selectedArtworkId}
          onSelect={onSelectArtwork}
        />
        <GalleryController
          entered={entered}
          paused={paused}
          cameraTarget={cameraTarget}
          cameraPoseRef={cameraPoseRef}
          joystickRef={joystickRef}
          onManualMove={onManualMove}
        />
      </Canvas>
    </div>
  );
}
