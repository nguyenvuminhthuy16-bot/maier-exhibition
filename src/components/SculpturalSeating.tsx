import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { SCULPTURAL_SEATING } from '../three/galleryGeometry';
import { createVelvetTexture } from '../three/proceduralTextures';

function createKidneySofaSeatGeometry(): THREE.ExtrudeGeometry {
  // Curved kidney-bean organic footprint in XZ (mapped via rotateX(-PI/2))
  const shape = new THREE.Shape();
  shape.moveTo(-1.02, -0.18);
  shape.bezierCurveTo(-1.12, 0.22, -0.62, 0.44, 0.0, 0.38);
  shape.bezierCurveTo(0.62, 0.32, 1.14, 0.22, 1.04, -0.16);
  shape.bezierCurveTo(0.94, -0.44, 0.44, -0.36, 0.0, -0.34);
  shape.bezierCurveTo(-0.46, -0.32, -0.92, -0.46, -1.02, -0.18);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.26,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.04,
    bevelSegments: 4,
    curveSegments: 28,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved wave-profile backrest sweeping smoothly behind the kidney seat.
 */
function createWaveBackrestGeometry(): THREE.BufferGeometry {
  const segU = 40;
  const segV = 12;
  const thickness = 0.18;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Build front & back faces of curved wave ribbon, then stitch perimeter
  const evalPoint = (u: number, v: number, offset: number): [number, number, number] => {
    // u in [0, 1] along sofa width (-0.98 to +0.98), v in [0, 1] bottom to top
    const x = THREE.MathUtils.lerp(-0.98, 0.98, u);
    const arcZ = -0.28 - 0.14 * Math.sin(u * Math.PI);
    // Asymmetric sculptural wave silhouette height from 0.28m to 0.78m
    const crestH =
      0.56 +
      0.19 * Math.sin(u * Math.PI * 1.35 + 0.35) +
      0.06 * Math.cos(u * Math.PI * 2.4);
    const y = THREE.MathUtils.lerp(0.28, crestH, v);
    const taper = 1 - Math.pow(v, 2) * 0.25;
    const z = arcZ + offset * taper + Math.sin(v * Math.PI) * 0.03;
    return [x, y, z];
  };

  // Front face (offset +thickness/2)
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const [x, y, z] = evalPoint(u, v, thickness / 2);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }
  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  // Back face (offset -thickness/2)
  const backOffset = (segV + 1) * stride;
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const [x, y, z] = evalPoint(u, v, -thickness / 2);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = backOffset + iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Stitch top crest (v = 1) and bottom seam (v = 0)
  for (let iu = 0; iu < segU; iu++) {
    const tf0 = segV * stride + iu;
    const tf1 = tf0 + 1;
    const tb0 = backOffset + segV * stride + iu;
    const tb1 = tb0 + 1;
    indices.push(tf0, tf1, tb0, tf1, tb1, tb0);

    const bf0 = iu;
    const bf1 = iu + 1;
    const bb0 = backOffset + iu;
    const bb1 = backOffset + iu + 1;
    indices.push(bf0, bb0, bf1, bf1, bb0, bb1);
  }

  // Stitch left & right caps
  for (let iv = 0; iv < segV; iv++) {
    const lf0 = iv * stride;
    const lf1 = (iv + 1) * stride;
    const lb0 = backOffset + iv * stride;
    const lb1 = backOffset + (iv + 1) * stride;
    indices.push(lf0, lf1, lb0, lf1, lb1, lb0);

    const rf0 = iv * stride + segU;
    const rf1 = (iv + 1) * stride + segU;
    const rb0 = backOffset + iv * stride + segU;
    const rb1 = backOffset + (iv + 1) * stride + segU;
    indices.push(rf0, rb0, rf1, rf1, rb0, rb1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createPebbleTableTopGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const pts = 40;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rX = 0.48 * (1 + 0.14 * Math.cos(a * 2 + 0.5) + 0.06 * Math.sin(a * 3));
    const rY = 0.33 * (1 + 0.11 * Math.sin(a * 2 - 0.3) + 0.05 * Math.cos(a * 3));
    const x = Math.cos(a) * rX;
    const y = Math.sin(a) * rY;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.014,
    bevelSegments: 4,
    curveSegments: 24,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createArmchairCushionGeometry(width: number, depth: number, thickness: number): THREE.ExtrudeGeometry {
  const hw = width / 2;
  const hd = depth / 2;
  const r = 0.08;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 3,
    curveSegments: 16,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createArmchairFrameGeometry(): THREE.TubeGeometry {
  // Continuous cantilevered tubular chrome sled frame
  const curve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.36, 0.018, 0.34),
      new THREE.Vector3(-0.36, 0.018, -0.34),
      new THREE.Vector3(-0.36, 0.56, -0.34),
      new THREE.Vector3(-0.36, 0.60, 0.24),
      new THREE.Vector3(-0.36, 0.32, 0.32),
      new THREE.Vector3(0.36, 0.32, 0.32),
      new THREE.Vector3(0.36, 0.60, 0.24),
      new THREE.Vector3(0.36, 0.56, -0.34),
      new THREE.Vector3(0.36, 0.018, -0.34),
      new THREE.Vector3(0.36, 0.018, 0.34),
    ],
    false,
    'catmullrom',
    0.16,
  );
  return new THREE.TubeGeometry(curve, 96, 0.018, 12, false);
}

export function SculpturalSeating() {
  const { gl } = useThree();
  const maxAnisotropy = useMemo(() => gl.capabilities.getMaxAnisotropy(), [gl]);
  const velvet = useMemo(() => createVelvetTexture(maxAnisotropy), [maxAnisotropy]);

  const sofaSeatGeo = useMemo(() => createKidneySofaSeatGeometry(), []);
  const sofaBackGeo = useMemo(() => createWaveBackrestGeometry(), []);
  const pebbleTopGeo = useMemo(() => createPebbleTableTopGeometry(), []);
  const chairSeatGeo = useMemo(() => createArmchairCushionGeometry(0.62, 0.58, 0.11), []);
  const chairBackGeo = useMemo(() => createArmchairCushionGeometry(0.62, 0.13, 0.36), []);
  const chairFrameGeo = useMemo(() => createArmchairFrameGeometry(), []);

  useEffect(() => {
    return () => {
      velvet.bumpMap.dispose();
      velvet.roughnessMap.dispose();
      sofaSeatGeo.dispose();
      sofaBackGeo.dispose();
      pebbleTopGeo.dispose();
      chairSeatGeo.dispose();
      chairBackGeo.dispose();
      chairFrameGeo.dispose();
    };
  }, [
    velvet,
    sofaSeatGeo,
    sofaBackGeo,
    pebbleTopGeo,
    chairSeatGeo,
    chairBackGeo,
    chairFrameGeo,
  ]);

  const sofaSpec = SCULPTURAL_SEATING.find((s) => s.kind === 'wave-sofa')!;
  const tableSpec = SCULPTURAL_SEATING.find((s) => s.kind === 'pebble-table')!;
  const benchSpec = SCULPTURAL_SEATING.find((s) => s.kind === 'cylinder-bench')!;
  const chairSpec = SCULPTURAL_SEATING.find((s) => s.kind === 'chrome-armchair')!;

  return (
    <group>
      {/* 1. CURVED WAVE-BACK LOUNGE SOFA (#164A84) — Central Viewing Zone */}
      <group
        position={[sofaSpec.center[0], 0, sofaSpec.center[1]]}
        rotation={[0, sofaSpec.rotationY, 0]}
        onClick={(e) => e.stopPropagation()}
      >
        <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[2.55, 1.25]} />
          <meshBasicMaterial color="#000000" transparent opacity={0.2} depthWrite={false} />
        </mesh>

        {/* Recessed matte-black shadow plinth base */}
        <mesh position={[0, 0.045, -0.02]} castShadow receiveShadow>
          <boxGeometry args={[1.76, 0.09, 0.56]} />
          <meshStandardMaterial color="#141414" roughness={0.58} metalness={0.25} />
        </mesh>

        {/* Brushed-chrome curved architectural base trim */}
        <mesh position={[0, 0.088, 0.32]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.012, 0.012, 1.62, 12]} />
          <meshStandardMaterial color="#D8DCE3" metalness={0.92} roughness={0.14} envMapIntensity={1.4} />
        </mesh>

        {/* Sculptural Deep Prussian Indigo (#0E2036) velvet curved seat */}
        <mesh position={[0, 0.125, 0]} geometry={sofaSeatGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            color="#0E2036"
            roughness={0.88}
            metalness={0.02}
            sheen={0.38}
            sheenRoughness={0.8}
            sheenColor="#234268"
            bumpMap={velvet.bumpMap}
            bumpScale={0.003}
            roughnessMap={velvet.roughnessMap}
          />
        </mesh>

        {/* Sculptural Wave-Crest Backrest */}
        <mesh geometry={sofaBackGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            color="#0E2036"
            roughness={0.88}
            metalness={0.02}
            sheen={0.38}
            sheenRoughness={0.8}
            sheenColor="#234268"
            bumpMap={velvet.bumpMap}
            bumpScale={0.003}
            roughnessMap={velvet.roughnessMap}
          />
        </mesh>

        {/* Subtle Crimson Red (#C82333) metal gallery furniture tag pin */}
        <mesh position={[0.92, 0.25, 0.27]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.011, 0.011, 0.008, 16]} />
          <meshStandardMaterial color="#C82333" roughness={0.32} metalness={0.3} />
        </mesh>
      </group>

      {/* 2. ORGANIC PEBBLE BRUSHED-CHROME LOW PLINTH / TABLE */}
      <group
        position={[tableSpec.center[0], 0, tableSpec.center[1]]}
        rotation={[0, tableSpec.rotationY, 0]}
        onClick={(e) => e.stopPropagation()}
      >
        <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.22, 0.92]} />
          <meshBasicMaterial color="#000000" transparent opacity={0.18} depthWrite={false} />
        </mesh>

        {/* Three sculptural tapered legs grounded flush at y = 0 */}
        {[
          [-0.28, -0.14],
          [0.29, -0.12],
          [0.02, 0.19],
        ].map(([lx, lz], idx) => (
          <group key={`pleg-${idx}`} position={[lx, 0, lz]}>
            <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.042, 0.032, 0.24, 20]} />
              <meshStandardMaterial color="#141414" roughness={0.48} metalness={0.55} />
            </mesh>
            <mesh position={[0, 0.012, 0]}>
              <cylinderGeometry args={[0.036, 0.036, 0.024, 18]} />
              <meshStandardMaterial color="#D8DCE3" metalness={0.92} roughness={0.15} />
            </mesh>
          </group>
        ))}

        {/* Organic pebble-shaped brushed-chrome tabletop */}
        <mesh position={[0, 0.245, 0]} geometry={pebbleTopGeo} castShadow receiveShadow>
          <meshStandardMaterial
            color="#D8DCE3"
            metalness={0.92}
            roughness={0.14}
            envMapIntensity={1.55}
          />
        </mesh>

        {/* Tiny Crimson Red (#C82333) flush metal accent pin */}
        <mesh position={[0.31, 0.30, 0.12]}>
          <cylinderGeometry args={[0.01, 0.01, 0.004, 16]} />
          <meshStandardMaterial color="#C82333" roughness={0.32} metalness={0.3} />
        </mesh>
      </group>

      {/* 3. STACKED TUBULAR CYLINDER BENCH (#133E7C) — Curved LED Corridor */}
      <group
        position={[benchSpec.center[0], 0, benchSpec.center[1]]}
        rotation={[0, benchSpec.rotationY, 0]}
        onClick={(e) => e.stopPropagation()}
      >
        <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[2.45, 1.0]} />
          <meshBasicMaterial color="#000000" transparent opacity={0.2} depthWrite={false} />
        </mesh>

        {/* Matte-black floor base frame */}
        <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.02, 0.05, 0.44]} />
          <meshStandardMaterial color="#141414" roughness={0.55} metalness={0.35} />
        </mesh>

        {/* Lower twin architectural cylinder bolsters */}
        {[-0.14, 0.14].map((cz, idx) => (
          <group key={`lcyl-${idx}`} position={[0, 0.15, cz]}>
            <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
              <cylinderGeometry args={[0.105, 0.105, 2.04, 24]} />
              <meshPhysicalMaterial
                color="#0C1B2E"
                roughness={0.88}
                metalness={0.02}
                sheen={0.36}
                sheenRoughness={0.8}
                sheenColor="#213E63"
                bumpMap={velvet.bumpMap}
                bumpScale={0.003}
                roughnessMap={velvet.roughnessMap}
              />
            </mesh>
            {[-1.025, 1.025].map((cx, eIdx) => (
              <mesh key={`lcap-${eIdx}`} position={[cx, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.106, 0.106, 0.012, 24]} />
                <meshStandardMaterial color="#D8DCE3" metalness={0.92} roughness={0.14} envMapIntensity={1.4} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Upper three parallel seat cylinder bolsters */}
        {[-0.21, 0.0, 0.21].map((cz, idx) => (
          <group key={`ucyl-${idx}`} position={[0, 0.34, cz]}>
            <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
              <cylinderGeometry args={[0.108, 0.108, 2.18, 28]} />
              <meshPhysicalMaterial
                color="#0C1B2E"
                roughness={0.88}
                metalness={0.02}
                sheen={0.38}
                sheenRoughness={0.8}
                sheenColor="#234268"
                bumpMap={velvet.bumpMap}
                bumpScale={0.003}
                roughnessMap={velvet.roughnessMap}
              />
            </mesh>
            {[-1.095, 1.095].map((cx, eIdx) => (
              <mesh key={`ucap-${eIdx}`} position={[cx, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.109, 0.109, 0.012, 24]} />
                <meshStandardMaterial color="#D8DCE3" metalness={0.92} roughness={0.14} envMapIntensity={1.4} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Elevated sculptural bolster cylinder at one end */}
        <group position={[-0.86, 0.50, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[0.092, 0.092, 0.58, 24]} />
            <meshPhysicalMaterial
              color="#0E2036"
              roughness={0.88}
              metalness={0.02}
              sheen={0.38}
              sheenRoughness={0.8}
              sheenColor="#234268"
              bumpMap={velvet.bumpMap}
              bumpScale={0.003}
            />
          </mesh>
          {[-0.295, 0.295].map((ey, eIdx) => (
            <mesh key={`bcap-${eIdx}`} position={[0, ey, 0]}>
              <cylinderGeometry args={[0.094, 0.094, 0.012, 22]} />
              <meshStandardMaterial color="#D8DCE3" metalness={0.92} roughness={0.14} />
            </mesh>
          ))}
        </group>

        {/* Subtle Crimson Red (#C82333) metal accent pin on front chrome cap */}
        <mesh position={[1.103, 0.34, 0.21]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.013, 0.013, 0.008, 16]} />
          <meshStandardMaterial color="#C82333" roughness={0.3} metalness={0.3} />
        </mesh>
      </group>

      {/* 4. MINIMALIST CHROME-FRAME BLUE VELVET ARMCHAIR — Back Alcove */}
      <group
        position={[chairSpec.center[0], 0, chairSpec.center[1]]}
        rotation={[0, chairSpec.rotationY, 0]}
        onClick={(e) => e.stopPropagation()}
      >
        <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.05, 1.05]} />
          <meshBasicMaterial color="#000000" transparent opacity={0.18} depthWrite={false} />
        </mesh>

        {/* Cantilevered polished-chrome tubular frame */}
        <mesh geometry={chairFrameGeo} castShadow receiveShadow>
          <meshStandardMaterial
            color="#E0E4EA"
            metalness={0.94}
            roughness={0.11}
            envMapIntensity={1.6}
          />
        </mesh>

        {/* Floor nylon glides */}
        {[
          [-0.36, 0.30],
          [0.36, 0.30],
          [-0.36, -0.30],
          [0.36, -0.30],
        ].map(([gx, gz], idx) => (
          <mesh key={`glide-${idx}`} position={[gx, 0.008, gz]}>
            <cylinderGeometry args={[0.022, 0.022, 0.016, 12]} />
            <meshStandardMaterial color="#141414" roughness={0.7} />
          </mesh>
        ))}

        {/* Angled floating Deep Prussian Indigo (#0E2036) velvet seat cushion */}
        <mesh
          position={[0, 0.31, 0.02]}
          rotation={[-0.08, 0, 0]}
          geometry={chairSeatGeo}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial
            color="#0E2036"
            roughness={0.88}
            metalness={0.02}
            sheen={0.38}
            sheenRoughness={0.8}
            sheenColor="#234268"
            bumpMap={velvet.bumpMap}
            bumpScale={0.003}
            roughnessMap={velvet.roughnessMap}
          />
        </mesh>

        {/* Contoured backrest cushion */}
        <mesh
          position={[0, 0.42, -0.26]}
          rotation={[-0.14, 0, 0]}
          geometry={chairBackGeo}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial
            color="#0E2036"
            roughness={0.88}
            metalness={0.02}
            sheen={0.38}
            sheenRoughness={0.8}
            sheenColor="#234268"
            bumpMap={velvet.bumpMap}
            bumpScale={0.003}
            roughnessMap={velvet.roughnessMap}
          />
        </mesh>

        {/* Twin deep indigo-velvet armrest pads */}
        {[-0.36, 0.36].map((ax, idx) => (
          <mesh key={`arm-${idx}`} position={[ax, 0.605, -0.04]} castShadow>
            <boxGeometry args={[0.064, 0.032, 0.46]} />
            <meshPhysicalMaterial
              color="#0C1B2E"
              roughness={0.88}
              sheen={0.36}
              sheenRoughness={0.8}
              sheenColor="#213E63"
              bumpMap={velvet.bumpMap}
              bumpScale={0.002}
            />
          </mesh>
        ))}

        {/* Delicate Crimson Red (#C82333) metal gallery pin on rear backrest */}
        <mesh position={[0.21, 0.71, -0.37]} rotation={[Math.PI / 2 - 0.14, 0, 0]}>
          <cylinderGeometry args={[0.011, 0.011, 0.008, 16]} />
          <meshStandardMaterial color="#C82333" roughness={0.3} metalness={0.3} />
        </mesh>
      </group>
    </group>
  );
}
