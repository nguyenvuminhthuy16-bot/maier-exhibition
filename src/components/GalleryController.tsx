import { MutableRefObject, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { INITIAL_WELCOME_CAMERA } from '../data/artworksData';
import { resolvePlayerCollision } from '../three/galleryGeometry';
import { JoystickVector } from './MobileJoystick';

export function getResponsiveDefaultFov(): number {
  if (typeof window === 'undefined') return 50;
  if (window.innerWidth < 768) {
    return window.innerHeight > window.innerWidth ? 70 : 62;
  }
  return 50;
}

function getViewportBucket(): 'portrait-mobile' | 'landscape-mobile' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  if (window.innerWidth >= 768) return 'desktop';
  return window.innerHeight > window.innerWidth ? 'portrait-mobile' : 'landscape-mobile';
}

export interface CameraTarget {
  position: [number, number, number];
  lookAt?: [number, number, number];
  preserveLook?: boolean;
  id: number;
}

export interface CameraPoseSnapshot {
  position: [number, number, number];
  lookAt: [number, number, number];
}

interface GalleryControllerProps {
  entered: boolean;
  paused?: boolean;
  cameraTarget: CameraTarget | null;
  cameraPoseRef: MutableRefObject<CameraPoseSnapshot>;
  joystickRef?: MutableRefObject<JoystickVector>;
  onManualMove?: () => void;
}

// Pre-allocated math helpers outside frame loop (Zero GC)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _lookDir = new THREE.Vector3();
const _camForward = new THREE.Vector3();

function computeYawPitchFromLookAt(
  pos: [number, number, number],
  lookAt: [number, number, number],
): { yaw: number; pitch: number } {
  _lookDir
    .set(lookAt[0] - pos[0], lookAt[1] - pos[1], lookAt[2] - pos[2])
    .normalize();
  const yaw = Math.atan2(-_lookDir.x, -_lookDir.z);
  const pitch = Math.asin(THREE.MathUtils.clamp(_lookDir.y, -0.9, 0.9));
  return { yaw, pitch };
}

function normalizeAngleDelta(current: number, target: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff;
}

export function GalleryController({
  entered,
  paused = false,
  cameraTarget,
  cameraPoseRef,
  joystickRef,
  onManualMove,
}: GalleryControllerProps) {
  const { camera, gl, scene } = useThree();
  const initialFov = getResponsiveDefaultFov();

  // Studio environment reflections (RoomEnvironment)
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new RoomEnvironment();
    const envTarget = pmrem.fromScene(envScene, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.65;
    envScene.dispose();
    pmrem.dispose();
    return () => {
      envTarget.dispose();
    };
  }, [gl, scene]);

  const stateRef = useRef({
    pos: new THREE.Vector3(...(INITIAL_WELCOME_CAMERA.position as [number, number, number])),
    vel: new THREE.Vector3(),
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    fov: initialFov,
    targetFov: initialFov,
    isDragging: false,
    lastPointerX: 0,
    lastPointerY: 0,
    posTransition: null as null | THREE.Vector3,
    rotTransition: null as null | { yaw: number; pitch: number },
    lastTargetId: -1,
  });

  const keysRef = useRef<Record<string, boolean>>({});
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);
  const wasJoystickActiveRef = useRef(false);
  const lastBucketRef = useRef(getViewportBucket());

  useEffect(() => {
    const { yaw, pitch } = computeYawPitchFromLookAt(
      INITIAL_WELCOME_CAMERA.position as [number, number, number],
      INITIAL_WELCOME_CAMERA.lookAt as [number, number, number],
    );
    stateRef.current.pos.set(...(INITIAL_WELCOME_CAMERA.position as [number, number, number]));
    stateRef.current.yaw = yaw;
    stateRef.current.pitch = pitch;
    stateRef.current.targetYaw = yaw;
    stateRef.current.targetPitch = pitch;

    const perspCam = camera as THREE.PerspectiveCamera;
    const responsiveFov = getResponsiveDefaultFov();
    stateRef.current.fov = responsiveFov;
    stateRef.current.targetFov = responsiveFov;
    perspCam.fov = responsiveFov;
    perspCam.updateProjectionMatrix();

    camera.position.copy(stateRef.current.pos);
    _euler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(_euler);
  }, [camera]);

  useEffect(() => {
    if (!cameraTarget || cameraTarget.id === stateRef.current.lastTargetId) return;
    stateRef.current.lastTargetId = cameraTarget.id;

    stateRef.current.posTransition = new THREE.Vector3(...cameraTarget.position);

    if (!cameraTarget.preserveLook && cameraTarget.lookAt) {
      const { yaw, pitch } = computeYawPitchFromLookAt(
        cameraTarget.position,
        cameraTarget.lookAt,
      );
      stateRef.current.rotTransition = {
        yaw: normalizeAngleDelta(stateRef.current.yaw, yaw),
        pitch,
      };
    } else {
      // Preserve current viewing direction during Street View floor glide
      stateRef.current.rotTransition = null;
    }
  }, [cameraTarget]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (
        !paused &&
        ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
          e.code,
        )
      ) {
        keysRef.current[e.code] = true;
        if (entered) {
          stateRef.current.posTransition = null;
          stateRef.current.rotTransition = null;
          onManualMove?.();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    const onWindowBlur = () => {
      keysRef.current = {};
      pointersRef.current.clear();
      pinchDistRef.current = null;
      stateRef.current.isDragging = false;
    };

    const dom = gl.domElement;
    dom.style.touchAction = 'none';

    const onResize = () => {
      const nextBucket = getViewportBucket();
      if (nextBucket !== lastBucketRef.current) {
        lastBucketRef.current = nextBucket;
        stateRef.current.targetFov = getResponsiveDefaultFov();
      }
    };

    const getPinchDistance = (): number | null => {
      if (pointersRef.current.size !== 2) return null;
      const pts = Array.from(pointersRef.current.values());
      return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!entered || paused) return;
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointersRef.current.size === 1) {
        stateRef.current.isDragging = true;
        stateRef.current.lastPointerX = e.clientX;
        stateRef.current.lastPointerY = e.clientY;
        pinchDistRef.current = null;
      } else if (pointersRef.current.size === 2) {
        stateRef.current.isDragging = false;
        pinchDistRef.current = getPinchDistance();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!entered) return;
      if (pointersRef.current.has(e.pointerId)) {
        pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // Two-finger pinch zoom on mobile iOS/Android (FOV 45..80)
      if (pointersRef.current.size === 2) {
        const dist = getPinchDistance();
        if (dist !== null && pinchDistRef.current !== null) {
          const deltaDist = dist - pinchDistRef.current;
          stateRef.current.targetFov = THREE.MathUtils.clamp(
            stateRef.current.targetFov - deltaDist * 0.095,
            45,
            80,
          );
          pinchDistRef.current = dist;
        }
        return;
      }

      // Single-finger / mouse drag-to-look (rotates freely even while gliding along floor)
      if (!stateRef.current.isDragging) return;
      const dx = e.clientX - stateRef.current.lastPointerX;
      const dy = e.clientY - stateRef.current.lastPointerY;
      stateRef.current.lastPointerX = e.clientX;
      stateRef.current.lastPointerY = e.clientY;

      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        stateRef.current.rotTransition = null;
      }

      const sensitivity = e.pointerType === 'touch' ? 0.0038 : 0.0028;
      stateRef.current.targetYaw -= dx * sensitivity;
      stateRef.current.targetPitch = THREE.MathUtils.clamp(
        stateRef.current.targetPitch - dy * sensitivity,
        -0.72,
        0.78,
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      pointersRef.current.delete(e.pointerId);
      if (pointersRef.current.size < 2) {
        pinchDistRef.current = null;
      }
      if (pointersRef.current.size === 1) {
        const remaining = Array.from(pointersRef.current.values())[0];
        stateRef.current.isDragging = true;
        stateRef.current.lastPointerX = remaining.x;
        stateRef.current.lastPointerY = remaining.y;
      } else {
        stateRef.current.isDragging = false;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!entered || paused) return;
      stateRef.current.targetFov = THREE.MathUtils.clamp(
        stateRef.current.targetFov + e.deltaY * 0.018,
        45,
        80,
      );
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('resize', onResize);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', onResize);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
    };
  }, [gl, entered, paused, onManualMove]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const st = stateRef.current;

    // Smooth FOV zoom damping
    const perspCam = camera as THREE.PerspectiveCamera;
    if (Math.abs(st.fov - st.targetFov) > 0.02) {
      st.fov = THREE.MathUtils.damp(st.fov, st.targetFov, 10, dt);
      perspCam.fov = st.fov;
      perspCam.updateProjectionMatrix();
    }

    // Rotation handling (scripted focus vs free drag-to-look)
    if (st.rotTransition) {
      const rt = st.rotTransition;
      const rotLambda = 5.0;
      st.yaw = THREE.MathUtils.damp(st.yaw, rt.yaw, rotLambda, dt);
      st.pitch = THREE.MathUtils.damp(st.pitch, rt.pitch, rotLambda, dt);
      st.targetYaw = st.yaw;
      st.targetPitch = st.pitch;
      if (Math.abs(st.yaw - rt.yaw) + Math.abs(st.pitch - rt.pitch) < 0.002) {
        st.yaw = rt.yaw;
        st.pitch = rt.pitch;
        st.targetYaw = rt.yaw;
        st.targetPitch = rt.pitch;
        st.rotTransition = null;
      }
    } else if (entered) {
      st.yaw = THREE.MathUtils.damp(st.yaw, st.targetYaw, 14, dt);
      st.pitch = THREE.MathUtils.damp(st.pitch, st.targetPitch, 14, dt);
    }

    // Position handling (Street View tap-to-move glide vs WASD/Arrow keys + Virtual Joystick)
    const joyX = joystickRef ? joystickRef.current.x : 0;
    const joyY = joystickRef ? joystickRef.current.y : 0;
    const joyMag = Math.hypot(joyX, joyY);
    const joyActive = entered && !paused && joyMag > 0.06;

    if (joyActive) {
      if (!wasJoystickActiveRef.current) {
        wasJoystickActiveRef.current = true;
        st.posTransition = null;
        st.rotTransition = null;
        onManualMove?.();
      } else {
        st.posTransition = null;
      }
    } else {
      wasJoystickActiveRef.current = false;
    }

    if (st.posTransition) {
      const pt = st.posTransition;
      const posLambda = 4.8;
      st.pos.x = THREE.MathUtils.damp(st.pos.x, pt.x, posLambda, dt);
      st.pos.y = THREE.MathUtils.damp(st.pos.y, pt.y, posLambda, dt);
      st.pos.z = THREE.MathUtils.damp(st.pos.z, pt.z, posLambda, dt);

      if (st.pos.distanceToSquared(pt) < 0.0005) {
        st.pos.copy(pt);
        st.posTransition = null;
      }
    } else if (entered && !paused) {
      const keys = keysRef.current;
      const keyForward =
        (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) -
        (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
      const keyStrafe =
        (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) -
        (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);

      const forwardInput = THREE.MathUtils.clamp(keyForward + (joyActive ? joyY : 0), -1, 1);
      const strafeInput = THREE.MathUtils.clamp(keyStrafe + (joyActive ? joyX : 0), -1, 1);

      _forward.set(-Math.sin(st.yaw), 0, -Math.cos(st.yaw)).normalize();
      _right.set(Math.cos(st.yaw), 0, -Math.sin(st.yaw)).normalize();
      _move.set(0, 0, 0);
      _move.addScaledVector(_forward, forwardInput);
      _move.addScaledVector(_right, strafeInput);

      const moveLen = _move.length();
      if (moveLen > 1) {
        _move.multiplyScalar(3.9 / moveLen);
      } else if (moveLen > 0) {
        _move.multiplyScalar(3.9);
      }

      st.vel.x = THREE.MathUtils.damp(st.vel.x, _move.x, 10, dt);
      st.vel.z = THREE.MathUtils.damp(st.vel.z, _move.z, 10, dt);

      const nextX = st.pos.x + st.vel.x * dt;
      const nextZ = st.pos.z + st.vel.z * dt;
      const [resolvedX, resolvedZ] = resolvePlayerCollision(nextX, nextZ, 0.48);
      st.pos.x = resolvedX;
      st.pos.z = resolvedZ;
      st.pos.y = THREE.MathUtils.damp(st.pos.y, 1.65, 6, dt);
    }

    camera.position.copy(st.pos);
    _euler.set(st.pitch, st.yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(_euler);

    _camForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    cameraPoseRef.current.position = [st.pos.x, st.pos.y, st.pos.z];
    cameraPoseRef.current.lookAt = [
      st.pos.x + _camForward.x * 4,
      st.pos.y + _camForward.y * 4,
      st.pos.z + _camForward.z * 4,
    ];
  });

  return null;
}
