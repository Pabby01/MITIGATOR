'use client';

import { useRef, useMemo, useState, useEffect, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars, Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { getAllAssets } from '@/lib/services/market-universe';

export type NodeData = {
  symbol: string;
  name: string;
  position: [number, number, number];
  color: string;
  size: number;
  score: number;
  price: number;
  change: number;
  sector: string;
};

const NODE_LAYOUTS: {
  symbol: string;
  position: [number, number, number];
  color: string;
  size: number;
}[] = [
  { symbol: 'NVDAx', position: [2.8, 1.5, 0.5], color: '#3fb98a', size: 0.62 },
  { symbol: 'AAPLx', position: [-2.4, 2.0, 0.7], color: '#4cc9f0', size: 0.52 },
  { symbol: 'TSLAx', position: [-2.6, -1.7, -0.6], color: '#f59e0b', size: 0.48 },
  { symbol: 'MSFTx', position: [0.3, 2.7, -1.2], color: '#3fb98a', size: 0.56 },
  { symbol: 'AMZNx', position: [2.4, -2.0, 1.2], color: '#4cc9f0', size: 0.5 },
  { symbol: 'GOOGLx', position: [-0.8, -2.5, 1.4], color: '#a78bfa', size: 0.48 },
  { symbol: 'METAx', position: [3.6, -0.3, -1.4], color: '#3fb98a', size: 0.54 },
  { symbol: 'COINx', position: [-3.1, 0.2, -1.2], color: '#f59e0b', size: 0.44 },
];

function buildInitialNodes(): NodeData[] {
  const universe = getAllAssets();
  return NODE_LAYOUTS.map((layout) => {
    const asset = universe.find((a) => a.tokenizedAsset.symbol === layout.symbol);
    return {
      symbol: layout.symbol,
      name: asset?.tokenizedAsset.name || layout.symbol,
      position: layout.position,
      color: layout.color,
      size: layout.size,
      score: asset?.riskScore.overall ?? 80,
      price: asset?.quote.price ?? 150,
      change: asset?.quote.changePct24h ?? 0,
      sector: asset?.tokenizedAsset.underlying.sector || 'Equity',
    };
  });
}

function SleekAssetNode({ data, index }: { data: NodeData; index: number }) {
  const router = useRouter();
  const groupRef = useRef<THREE.Group>(null);
  const outerMeshRef = useRef<THREE.Mesh>(null);
  const coreMeshRef = useRef<THREE.Mesh>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  const nodeColor = useMemo(() => new THREE.Color(data.color), [data.color]);
  const glowColor = useMemo(() => new THREE.Color(data.color).multiplyScalar(1.4), [data.color]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (groupRef.current) {
      groupRef.current.position.y = data.position[1] + Math.sin(t * 0.7 + index * 1.1) * 0.16;
    }
    if (outerMeshRef.current) {
      outerMeshRef.current.rotation.y = t * 0.25;
      const targetScale = hovered ? 1.18 : 1;
      outerMeshRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.1);
    }
    if (coreMeshRef.current) {
      coreMeshRef.current.rotation.x = -t * 0.5;
      coreMeshRef.current.rotation.z = t * 0.3;
    }
    if (ring1Ref.current) {
      ring1Ref.current.rotation.x = t * 0.4;
      ring1Ref.current.rotation.y = t * 0.6;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.x = -t * 0.3;
      ring2Ref.current.rotation.z = t * 0.5;
    }
  });

  return (
    <group
      ref={groupRef}
      position={data.position}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
      onClick={(e) => {
        e.stopPropagation();
        router.push(`/market/${data.symbol}`);
      }}
    >
      <mesh ref={outerMeshRef}>
        <sphereGeometry args={[data.size, 32, 32]} />
        <meshPhysicalMaterial
          color={nodeColor}
          emissive={nodeColor}
          emissiveIntensity={hovered ? 0.8 : 0.35}
          roughness={0.15}
          metalness={0.2}
          clearcoat={1}
          clearcoatRoughness={0.1}
          transmission={0.4}
          thickness={0.8}
        />
      </mesh>

      <mesh ref={coreMeshRef}>
        <icosahedronGeometry args={[data.size * 0.55, 1]} />
        <meshStandardMaterial
          color="#ffffff"
          emissive={glowColor}
          emissiveIntensity={hovered ? 1.2 : 0.6}
          roughness={0.2}
          metalness={0.8}
          wireframe={!hovered}
        />
      </mesh>

      <mesh ref={ring1Ref}>
        <torusGeometry args={[data.size * 1.45, 0.018, 12, 64]} />
        <meshBasicMaterial color={nodeColor} transparent opacity={hovered ? 0.8 : 0.45} />
      </mesh>

      <mesh ref={ring2Ref} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[data.size * 1.25, 0.012, 8, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={hovered ? 0.5 : 0.2} />
      </mesh>

      <pointLight color={nodeColor} distance={3} intensity={hovered ? 2.5 : 1} />

      <Html
        position={[0, -data.size * 1.65, 0]}
        center
        distanceFactor={11}
        style={{
          transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
          pointerEvents: 'none',
          opacity: hovered ? 1 : 0.88,
          transform: hovered ? 'scale(1.08)' : 'scale(1)',
        }}
      >
        <div className="flex flex-col items-center select-none whitespace-nowrap">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/15 bg-black/80 backdrop-blur-md shadow-xl text-[11px] font-sans">
            <span className="font-bold tracking-tight text-white">{data.symbol}</span>
            <span className="text-zinc-300 tabular-nums">${data.price.toFixed(2)}</span>
            <span className={data.change >= 0 ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
              {data.change >= 0 ? '+' : ''}{data.change.toFixed(1)}%
            </span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px]">
              {data.score}
            </span>
          </div>
        </div>
      </Html>
    </group>
  );
}

function CentralShieldCore() {
  const shieldRef = useRef<THREE.Group>(null);
  const ringGroupRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (shieldRef.current) {
      shieldRef.current.rotation.y = t * 0.3;
      shieldRef.current.rotation.x = Math.sin(t * 0.4) * 0.12;
    }
    if (ringGroupRef.current) {
      ringGroupRef.current.rotation.z = -t * 0.2;
      ringGroupRef.current.rotation.x = t * 0.15;
    }
  });

  return (
    <group position={[0, 0, 0]}>
      <group
        ref={shieldRef}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
      >
        <mesh>
          <octahedronGeometry args={[0.75, 1]} />
          <meshPhysicalMaterial
            color="#3fb98a"
            emissive="#3fb98a"
            emissiveIntensity={hovered ? 0.9 : 0.5}
            roughness={0.1}
            metalness={0.7}
            clearcoat={1}
            wireframe
          />
        </mesh>
        <mesh scale={0.65}>
          <octahedronGeometry args={[0.75, 0]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive="#4cc9f0"
            emissiveIntensity={0.6}
            metalness={0.9}
            roughness={0.2}
          />
        </mesh>
      </group>

      <group ref={ringGroupRef}>
        <mesh rotation={[Math.PI / 4, 0, 0]}>
          <torusGeometry args={[1.5, 0.02, 16, 96]} />
          <meshBasicMaterial color="#3fb98a" transparent opacity={0.35} />
        </mesh>
        <mesh rotation={[-Math.PI / 4, Math.PI / 3, 0]}>
          <torusGeometry args={[1.8, 0.015, 12, 96]} />
          <meshBasicMaterial color="#4cc9f0" transparent opacity={0.25} />
        </mesh>
      </group>

      <pointLight color="#3fb98a" intensity={3} distance={5} />
      <pointLight color="#4cc9f0" intensity={1.5} distance={4} />

      <Html position={[0, -1.45, 0]} center distanceFactor={11}>
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-emerald-500/30 bg-black/85 backdrop-blur-md shadow-2xl text-[10px] font-mono text-emerald-300 uppercase tracking-widest pointer-events-none whitespace-nowrap">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
          MITIGATOR CORE
        </div>
      </Html>
    </group>
  );
}

function ConnectionConstellations({ nodes }: { nodes: NodeData[] }) {
  const lines = useMemo(() => {
    const pairs: [NodeData, NodeData][] = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const dist = Math.hypot(
          nodes[i].position[0] - nodes[j].position[0],
          nodes[i].position[1] - nodes[j].position[1],
          nodes[i].position[2] - nodes[j].position[2]
        );
        if (dist < 5.6) pairs.push([nodes[i], nodes[j]]);
      }
    }
    return pairs;
  }, [nodes]);

  return (
    <>
      {lines.map((pair, i) => {
        const points = [
          new THREE.Vector3(...pair[0].position),
          new THREE.Vector3(...pair[1].position),
        ];
        return (
          <Line
            key={i}
            points={points}
            color={pair[0].color === pair[1].color ? pair[0].color : '#4cc9f0'}
            lineWidth={0.8}
            transparent
            opacity={0.18}
          />
        );
      })}
    </>
  );
}

function FloatingDustField() {
  const pointsRef = useRef<THREE.Points>(null);

  const [positions, colors] = useMemo(() => {
    const count = 350;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const colorA = new THREE.Color('#3fb98a');
    const colorB = new THREE.Color('#4cc9f0');

    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 22;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 22;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 22;

      const mixed = Math.random() > 0.5 ? colorA : colorB;
      col[i * 3] = mixed.r;
      col[i * 3 + 1] = mixed.g;
      col[i * 3 + 2] = mixed.b;
    }
    return [pos, col];
  }, []);

  useFrame((state) => {
    if (pointsRef.current) {
      pointsRef.current.rotation.y = state.clock.elapsedTime * 0.02;
    }
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={positions.length / 3} array={positions} itemSize={3} />
        <bufferAttribute attach="attributes-color" count={colors.length / 3} array={colors} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial size={0.035} vertexColors transparent opacity={0.5} sizeAttenuation />
    </points>
  );
}

function SceneContent({ interactive = true, nodes }: { interactive?: boolean; nodes: NodeData[] }) {
  const { camera } = useThree();

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (interactive) {
      const targetX = -1.6 + state.pointer.x * 0.5 + Math.sin(t * 0.1) * 0.3;
      const targetY = state.pointer.y * 0.4 + Math.cos(t * 0.08) * 0.25;
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetX, 0.05);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, 0.05);
      camera.lookAt(-1.6, 0, 0);
    }
  });

  return (
    <>
      <ambientLight intensity={0.45} />
      <directionalLight position={[10, 15, 10]} intensity={1.2} color="#ffffff" />
      <pointLight position={[-10, -5, -8]} intensity={0.6} color="#4cc9f0" />
      <pointLight position={[8, 8, 8]} intensity={0.9} color="#3fb98a" />

      <Stars radius={45} depth={40} count={900} factor={3} fade speed={0.4} />
      <FloatingDustField />

      {/* Offset constellation cleanly to the right showcase area on desktop */}
      <group position={[0.4, -0.1, 0]}>
        <CentralShieldCore />
        <ConnectionConstellations nodes={nodes} />
        {nodes.map((node, i) => (
          <SleekAssetNode key={node.symbol} data={node} index={i} />
        ))}
      </group>

      <OrbitControls
        target={[-1.6, 0, 0]}
        enableZoom={false}
        enablePan={false}
        autoRotate
        autoRotateSpeed={0.22}
        minPolarAngle={Math.PI / 3.2}
        maxPolarAngle={Math.PI / 1.7}
      />
    </>
  );
}

export function MarketUniverse({
  className = '',
  interactive = true,
}: {
  className?: string;
  interactive?: boolean;
}) {
  const [nodes, setNodes] = useState<NodeData[]>(buildInitialNodes);

  useEffect(() => {
    let active = true;
    fetch('/api/prices')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !Array.isArray(data?.data)) return;
        const priceMap = new Map<string, { price: number; changePct24h: number }>();
        for (const item of data.data) {
          priceMap.set(item.symbol, {
            price: Number(item.price),
            changePct24h: Number(item.changePct24h ?? 0),
          });
        }
        setNodes((prev) =>
          prev.map((n) => {
            const live = priceMap.get(n.symbol);
            return live && live.price > 0
              ? { ...n, price: live.price, change: live.changePct24h }
              : n;
          })
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className={`relative w-full h-full min-h-[560px] ${className}`}>
      <Canvas
        camera={{ position: [-1.6, 0, 10.5], fov: 46 }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      >
        <Suspense fallback={null}>
          <SceneContent interactive={interactive} nodes={nodes} />
        </Suspense>
      </Canvas>
    </div>
  );
}
