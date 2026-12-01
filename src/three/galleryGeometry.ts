import * as THREE from 'three';

export const GALLERY_BOUNDS = {
  width: 14, // X in [-7, 7]
  length: 28, // Z in [-14, 14]
  height: 4.8, // Y in [0, 4.8]
  halfWidth: 7,
  halfLength: 14,
};

export const CURVED_WALL_CONFIG = {
  height: 3.8,
  thickness: 0.32,
  zStart: 7.4,
  zEnd: -7.4,
  amplitude: 1.65,
  segments: 88,
};

export const SPIRAL_VEIL_CONFIG = {
  center: [1.35, 6.45] as [number, number],
  radius: 0.72,
  collisionRadius: 0.82,
};


export const LED_VIDEO_WALL_CONFIG = {
  position: [6.965, 2.04, -8.0] as [number, number, number],
  rotationY: -Math.PI / 2,
  screenWidth: 1.53,
  screenHeight: 2.72,
};

/**
 * Evaluates the centerline of the central S-curved freestanding wall for t in [0, 1].
 * At t=0.25 (z=+3.7), x=-1.65 (opens wide East bay for the Floating Installation).
 * At t=0.75 (z=-3.7), x=+1.65 (opens wide West return toward Back Alcove).
 */
export function getCurvedWallPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
  const z = THREE.MathUtils.lerp(CURVED_WALL_CONFIG.zStart, CURVED_WALL_CONFIG.zEnd, t);
  const x = CURVED_WALL_CONFIG.amplitude * Math.sin(t * Math.PI * 2 - Math.PI);
  return target.set(x, 0, z);
}

/**
 * Normalized tangent pointing along increasing t (from +Z toward -Z).
 */
export function getCurvedWallTangent(t: number, target = new THREE.Vector3()): THREE.Vector3 {
  const dz = CURVED_WALL_CONFIG.zEnd - CURVED_WALL_CONFIG.zStart;
  const dx =
    CURVED_WALL_CONFIG.amplitude * Math.PI * 2 * Math.cos(t * Math.PI * 2 - Math.PI);
  return target.set(dx, 0, dz).normalize();
}

/**
 * Horizontal normal pointing predominantly toward +X (East) when side = +1,
 * and -X (West) when side = -1.
 */
export function getCurvedWallNormal(
  t: number,
  side: 1 | -1 = 1,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  const tangent = getCurvedWallTangent(t, target);
  // tangent points ~ (0, 0, -1). Cross (0, 1, 0) x tangent gives (+1, 0, 0) for side=+1.
  const nx = -tangent.z * side;
  const nz = tangent.x * side;
  return target.set(nx, 0, nz).normalize();
}

export interface PartitionWallSpec {
  id: string;
  center: [number, number]; // [x, z]
  length: number;
  thickness: number;
  height: number;
  rotationY: number; // 0 = aligned with X axis (blocks Z), Math.PI/2 = aligned with Z axis
}

export const PARTITION_WALLS: PartitionWallSpec[] = [
  // Front-left entrance partition (creates entrance threshold & holds intro work)
  {
    id: 'part-front-left',
    center: [-3.5, 10.0],
    length: 3.6,
    thickness: 0.26,
    height: 3.6,
    rotationY: 0,
  },
  // Front-right alcove baffle
  {
    id: 'part-front-right',
    center: [3.9, 9.6],
    length: 3.2,
    thickness: 0.26,
    height: 3.6,
    rotationY: 0,
  },
  // Back-left sanctuary alcove partition
  {
    id: 'part-back-left',
    center: [-3.5, -10.3],
    length: 3.4,
    thickness: 0.26,
    height: 3.6,
    rotationY: 0,
  },
  // Back-right sanctuary alcove partition
  {
    id: 'part-back-right',
    center: [3.5, -10.3],
    length: 3.4,
    thickness: 0.26,
    height: 3.6,
    rotationY: 0,
  },
];

export interface SculpturalSeatingSpec {
  id: string;
  kind: 'wave-sofa' | 'pebble-table' | 'cylinder-bench' | 'chrome-armchair' | 'wavy-mirror';
  center: [number, number]; // [x, z]
  length: number;
  depth: number;
  height: number;
  rotationY: number;
}

export const SCULPTURAL_SEATING: SculpturalSeatingSpec[] = [
  // 1. Curved Wave-Back Lounge Sofa (#164A84) in the Central-East Viewing Zone
  {
    id: 'sofa-central-wave',
    kind: 'wave-sofa',
    center: [5.65, 3.55],
    length: 2.35,
    depth: 0.96,
    height: 0.78,
    rotationY: -Math.PI / 2,
  },
  // 2. Organic Pebble-Shaped Brushed-Chrome Low Plinth/Table paired with the sofa
  {
    id: 'table-central-pebble',
    kind: 'pebble-table',
    center: [4.62, 3.55],
    length: 1.05,
    depth: 0.72,
    height: 0.30,
    rotationY: 0.25,
  },
  // 3. Stacked Tubular Cylinder Bench (#133E7C) near the Curved LED Wall corridor
  {
    id: 'bench-curved-cylinder',
    kind: 'cylinder-bench',
    center: [-4.72, 2.15],
    length: 2.25,
    depth: 0.68,
    height: 0.48,
    rotationY: Math.PI / 2,
  },
  // 4. Minimalist Chrome-Frame Blue Velvet Armchair in the North Back Alcove
  {
    id: 'armchair-back-alcove',
    kind: 'chrome-armchair',
    center: [1.45, -11.25],
    length: 0.88,
    depth: 0.86,
    height: 0.78,
    rotationY: Math.PI + 0.24,
  },
  // 5. Tall Organic Wavy Full-Length Chrome Mirror near front-left partition corner
  {
    id: 'mirror-front-corner',
    kind: 'wavy-mirror',
    center: [-5.92, 8.95],
    length: 1.05,
    depth: 0.48,
    height: 2.30,
    rotationY: 0.58,
  },
];

/**
 * Builds a clean solid extruded S-curved wall BufferGeometry with smooth outward normals,
 * top/bottom caps, and rounded semi-cylindrical vertical end caps.
 */
export function createCurvedWallGeometry(): THREE.BufferGeometry {
  const { height, thickness, segments } = CURVED_WALL_CONFIG;
  const halfT = thickness / 2;

  const eastPts: THREE.Vector3[] = [];
  const westPts: THREE.Vector3[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    getCurvedWallPoint(t, p);
    getCurvedWallNormal(t, 1, n);
    eastPts.push(new THREE.Vector3(p.x + n.x * halfT, 0, p.z + n.z * halfT));
    westPts.push(new THREE.Vector3(p.x - n.x * halfT, 0, p.z - n.z * halfT));
  }

  // Create a closed 2D footprint shape in (x, -z) for ExtrudeGeometry, or build loft directly.
  // Building via THREE.Shape + ExtrudeGeometry rotated into XZ guarantees watertight manifold caps!
  const shape = new THREE.Shape();
  shape.moveTo(eastPts[0].x, -eastPts[0].z);
  for (let i = 1; i <= segments; i++) {
    shape.lineTo(eastPts[i].x, -eastPts[i].z);
  }
  // Rounded end cap at t = 1
  const endCenter = getCurvedWallPoint(1, new THREE.Vector3());
  const endTan = getCurvedWallTangent(1, new THREE.Vector3());
  const endNorm = getCurvedWallNormal(1, 1, new THREE.Vector3());
  const capSteps = 10;
  for (let c = 1; c < capSteps; c++) {
    const ang = (c / capSteps) * Math.PI;
    const vx =
      endCenter.x +
      Math.cos(ang) * endNorm.x * halfT +
      Math.sin(ang) * endTan.x * halfT;
    const vz =
      endCenter.z +
      Math.cos(ang) * endNorm.z * halfT +
      Math.sin(ang) * endTan.z * halfT;
    shape.lineTo(vx, -vz);
  }
  for (let i = segments; i >= 0; i--) {
    shape.lineTo(westPts[i].x, -westPts[i].z);
  }
  // Rounded start cap at t = 0
  const startCenter = getCurvedWallPoint(0, new THREE.Vector3());
  const startTan = getCurvedWallTangent(0, new THREE.Vector3());
  const startNorm = getCurvedWallNormal(0, 1, new THREE.Vector3());
  for (let c = 1; c < capSteps; c++) {
    const ang = (c / capSteps) * Math.PI;
    const vx =
      startCenter.x -
      Math.cos(ang) * startNorm.x * halfT -
      Math.sin(ang) * startTan.x * halfT;
    const vz =
      startCenter.z -
      Math.cos(ang) * startNorm.z * halfT -
      Math.sin(ang) * startTan.z * halfT;
    shape.lineTo(vx, -vz);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });

  // Rotate from XY (extruded along +Z) to XZ (extruded up along +Y)
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// Precompute polyline samples for fast, GC-free player collision resolution
const CURVE_SAMPLES: Array<{ x: number; z: number }> = (() => {
  const arr: Array<{ x: number; z: number }> = [];
  const pt = new THREE.Vector3();
  const count = 64;
  for (let i = 0; i <= count; i++) {
    getCurvedWallPoint(i / count, pt);
    arr.push({ x: pt.x, z: pt.z });
  }
  return arr;
})();

function pushOutFromOBB(
  px: number,
  pz: number,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  rotY: number,
  playerRadius: number,
): [number, number] {
  const cos = Math.cos(-rotY);
  const sin = Math.sin(-rotY);
  const dx = px - cx;
  const dz = pz - cz;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const clampedX = Math.max(-halfW, Math.min(halfW, lx));
  const clampedZ = Math.max(-halfD, Math.min(halfD, lz));

  const diffX = lx - clampedX;
  const diffZ = lz - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;

  if (distSq >= playerRadius * playerRadius) {
    return [px, pz];
  }

  let pushLx = lx;
  let pushLz = lz;

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const overlap = playerRadius - dist;
    pushLx += (diffX / dist) * overlap;
    pushLz += (diffZ / dist) * overlap;
  } else {
    // Center is inside box; push out along shortest axis
    const penX = halfW - Math.abs(lx) + playerRadius;
    const penZ = halfD - Math.abs(lz) + playerRadius;
    if (penX < penZ) {
      pushLx = (lx >= 0 ? 1 : -1) * (halfW + playerRadius);
    } else {
      pushLz = (lz >= 0 ? 1 : -1) * (halfD + playerRadius);
    }
  }

  const cosW = Math.cos(rotY);
  const sinW = Math.sin(rotY);
  return [cx + (pushLx * cosW - pushLz * sinW), cz + (pushLx * sinW + pushLz * cosW)];
}

/**
 * Resolves camera/visitor collision against outer gallery walls, the S-curved central wall,
 * all freestanding partition walls, and all 3 museum benches.
 */
export function resolvePlayerCollision(
  x: number,
  z: number,
  playerRadius = 0.45,
): [number, number] {
  let rx = x;
  let rz = z;

  // 1. S-Curved central wall capsule collision (3 passes for corner stability)
  const curveClearance = CURVED_WALL_CONFIG.thickness / 2 + playerRadius;
  const minDistSq = curveClearance * curveClearance;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < CURVE_SAMPLES.length - 1; i++) {
      const a = CURVE_SAMPLES[i];
      const b = CURVE_SAMPLES[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const abLenSq = abx * abx + abz * abz;
      const t = Math.max(
        0,
        Math.min(1, ((rx - a.x) * abx + (rz - a.z) * abz) / (abLenSq || 1)),
      );
      const closestX = a.x + abx * t;
      const closestZ = a.z + abz * t;
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDistSq && dSq > 1e-8) {
        const d = Math.sqrt(dSq);
        const push = curveClearance - d;
        rx += (dx / d) * push;
        rz += (dz / d) * push;
      }
    }

    // 2. Partition walls
    for (const wall of PARTITION_WALLS) {
      [rx, rz] = pushOutFromOBB(
        rx,
        rz,
        wall.center[0],
        wall.center[1],
        wall.length / 2,
        wall.thickness / 2,
        wall.rotationY,
        playerRadius,
      );
    }

    // 3. Sculptural gallery seating & leaning mirror footprint
    for (const item of SCULPTURAL_SEATING) {
      [rx, rz] = pushOutFromOBB(
        rx,
        rz,
        item.center[0],
        item.center[1],
        item.length / 2,
        item.depth / 2,
        item.rotationY,
        playerRadius,
      );
    }

    // 4. Monumental Spiral Cyanotype Veil floor-to-ceiling sculpture footprint
    {
      const sx = rx - SPIRAL_VEIL_CONFIG.center[0];
      const sz = rz - SPIRAL_VEIL_CONFIG.center[1];
      const minR = SPIRAL_VEIL_CONFIG.collisionRadius + playerRadius;
      const distSq = sx * sx + sz * sz;
      if (distSq < minR * minR) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = minR - dist;
          rx += (sx / dist) * push;
          rz += (sz / dist) * push;
        } else {
          rx += minR;
        }
      }
    }

    // 5. Outer perimeter walls
    const maxX = GALLERY_BOUNDS.halfWidth - playerRadius - 0.15;
    const maxZ = GALLERY_BOUNDS.halfLength - playerRadius - 0.15;
    rx = Math.max(-maxX, Math.min(maxX, rx));
    rz = Math.max(-maxZ, Math.min(maxZ, rz));
  }

  return [rx, rz];
}
