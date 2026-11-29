'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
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

type AssetSceneObjects = {
  symbol: string;
  baseY: number;
  group: THREE.Group;
  outerMesh: THREE.Mesh;
  outerMat: THREE.MeshPhysicalMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  ring1: THREE.Mesh;
  ring1Mat: THREE.MeshBasicMaterial;
  ring2: THREE.Mesh;
  ring2Mat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  labelAnchor: THREE.Object3D;
};

export function MarketUniverse({
  className = '',
  interactive = true,
}: {
  className?: string;
  interactive?: boolean;
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const coreLabelRef = useRef<HTMLDivElement | null>(null);
  const [nodes, setNodes] = useState<NodeData[]>(buildInitialNodes);
  const [hoveredSymbol, setHoveredSymbol] = useState<string | null>(null);
  const hoveredSymbolRef = useRef<string | null>(null);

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

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 560;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 200);
    camera.position.set(-1.6, 0, 10.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(-1.6, 0, 0);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.22;
    controls.minPolarAngle = Math.PI / 3.2;
    controls.maxPolarAngle = Math.PI / 1.7;
    controls.update();

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.2);
    directionalLight.position.set(10, 15, 10);
    const accentCyan = new THREE.PointLight(0x4cc9f0, 0.6);
    accentCyan.position.set(-10, -5, -8);
    const accentEmerald = new THREE.PointLight(0x3fb98a, 0.9);
    accentEmerald.position.set(8, 8, 8);
    scene.add(ambientLight, directionalLight, accentCyan, accentEmerald);

    // Background Stars
    const starCount = 900;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 25 + Math.random() * 45;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPositions[i * 3 + 2] = r * Math.cos(phi);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.14,
      transparent: true,
      opacity: 0.65,
      sizeAttenuation: true,
    });
    const starPoints = new THREE.Points(starGeo, starMat);
    scene.add(starPoints);

    // Floating Dust Field
    const dustCount = 350;
    const dustPos = new Float32Array(dustCount * 3);
    const dustColors = new Float32Array(dustCount * 3);
    const colorA = new THREE.Color('#3fb98a');
    const colorB = new THREE.Color('#4cc9f0');
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 22;
      dustPos[i * 3 + 1] = (Math.random() - 0.5) * 22;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 22;
      const mixed = Math.random() > 0.5 ? colorA : colorB;
      dustColors[i * 3] = mixed.r;
      dustColors[i * 3 + 1] = mixed.g;
      dustColors[i * 3 + 2] = mixed.b;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.04,
      vertexColors: true,
      transparent: true,
      opacity: 0.5,
      sizeAttenuation: true,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    // Constellation Root
    const rootGroup = new THREE.Group();
    rootGroup.position.set(0.4, -0.1, 0);
    scene.add(rootGroup);

    // Central Shield Core
    const coreRoot = new THREE.Group();
    const shieldGroup = new THREE.Group();
    const outerOctGeo = new THREE.OctahedronGeometry(0.75, 1);
    const outerOctMat = new THREE.MeshPhysicalMaterial({
      color: '#3fb98a',
      emissive: '#3fb98a',
      emissiveIntensity: 0.5,
      roughness: 0.1,
      metalness: 0.7,
      clearcoat: 1,
      wireframe: true,
    });
    const innerOctGeo = new THREE.OctahedronGeometry(0.75, 0);
    const innerOctMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#4cc9f0',
      emissiveIntensity: 0.6,
      metalness: 0.9,
      roughness: 0.2,
    });
    const innerOctMesh = new THREE.Mesh(innerOctGeo, innerOctMat);
    innerOctMesh.scale.setScalar(0.65);
    shieldGroup.add(new THREE.Mesh(outerOctGeo, outerOctMat), innerOctMesh);

    const coreRingsGroup = new THREE.Group();
    const coreRing1Geo = new THREE.TorusGeometry(1.5, 0.02, 16, 96);
    const coreRing1Mat = new THREE.MeshBasicMaterial({ color: '#3fb98a', transparent: true, opacity: 0.35 });
    const coreRing1 = new THREE.Mesh(coreRing1Geo, coreRing1Mat);
    coreRing1.rotation.set(Math.PI / 4, 0, 0);

    const coreRing2Geo = new THREE.TorusGeometry(1.8, 0.015, 12, 96);
    const coreRing2Mat = new THREE.MeshBasicMaterial({ color: '#4cc9f0', transparent: true, opacity: 0.25 });
    const coreRing2 = new THREE.Mesh(coreRing2Geo, coreRing2Mat);
    coreRing2.rotation.set(-Math.PI / 4, Math.PI / 3, 0);
    coreRingsGroup.add(coreRing1, coreRing2);

    const coreLight1 = new THREE.PointLight('#3fb98a', 3, 5);
    const coreLight2 = new THREE.PointLight('#4cc9f0', 1.5, 4);
    const coreLabelAnchor = new THREE.Object3D();
    coreLabelAnchor.position.set(0, -1.45, 0);
    coreRoot.add(shieldGroup, coreRingsGroup, coreLight1, coreLight2, coreLabelAnchor);
    rootGroup.add(coreRoot);

    // Constellation Lines
    const lineObjects: { geo: THREE.BufferGeometry; mat: THREE.LineBasicMaterial }[] = [];
    for (let i = 0; i < NODE_LAYOUTS.length; i++) {
      for (let j = i + 1; j < NODE_LAYOUTS.length; j++) {
        const a = NODE_LAYOUTS[i];
        const b = NODE_LAYOUTS[j];
        const dist = Math.hypot(
          a.position[0] - b.position[0],
          a.position[1] - b.position[1],
          a.position[2] - b.position[2]
        );
        if (dist < 5.6) {
          const geo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(...a.position),
            new THREE.Vector3(...b.position),
          ]);
          const mat = new THREE.LineBasicMaterial({
            color: a.color === b.color ? a.color : '#4cc9f0',
            transparent: true,
            opacity: 0.2,
          });
          rootGroup.add(new THREE.Line(geo, mat));
          lineObjects.push({ geo, mat });
        }
      }
    }

    // Asset Nodes
    const clickableMeshes: THREE.Mesh[] = [];
    const assetObjects: AssetSceneObjects[] = [];
    const disposables: { dispose: () => void }[] = [
      starGeo,
      starMat,
      dustGeo,
      dustMat,
      outerOctGeo,
      outerOctMat,
      innerOctGeo,
      innerOctMat,
      coreRing1Geo,
      coreRing1Mat,
      coreRing2Geo,
      coreRing2Mat,
    ];

    for (const layout of NODE_LAYOUTS) {
      const nodeColor = new THREE.Color(layout.color);
      const glowColor = new THREE.Color(layout.color).multiplyScalar(1.4);

      const group = new THREE.Group();
      group.position.set(...layout.position);

      const outerGeo = new THREE.SphereGeometry(layout.size, 32, 32);
      const outerMat = new THREE.MeshPhysicalMaterial({
        color: nodeColor,
        emissive: nodeColor,
        emissiveIntensity: 0.35,
        roughness: 0.15,
        metalness: 0.2,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        transmission: 0.4,
        thickness: 0.8,
      });
      const outerMesh = new THREE.Mesh(outerGeo, outerMat);
      outerMesh.userData.symbol = layout.symbol;
      clickableMeshes.push(outerMesh);

      const coreGeo = new THREE.IcosahedronGeometry(layout.size * 0.55, 1);
      const coreMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: glowColor,
        emissiveIntensity: 0.6,
        roughness: 0.2,
        metalness: 0.8,
        wireframe: true,
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.userData.symbol = layout.symbol;
      clickableMeshes.push(coreMesh);

      const ring1Geo = new THREE.TorusGeometry(layout.size * 1.45, 0.018, 12, 64);
      const ring1Mat = new THREE.MeshBasicMaterial({ color: nodeColor, transparent: true, opacity: 0.45 });
      const ring1 = new THREE.Mesh(ring1Geo, ring1Mat);

      const ring2Geo = new THREE.TorusGeometry(layout.size * 1.25, 0.012, 8, 48);
      const ring2Mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.2 });
      const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
      ring2.rotation.set(Math.PI / 2, 0, 0);

      const light = new THREE.PointLight(nodeColor, 1, 3);

      const labelAnchor = new THREE.Object3D();
      labelAnchor.position.set(0, -layout.size * 1.65, 0);

      group.add(outerMesh, coreMesh, ring1, ring2, light, labelAnchor);
      rootGroup.add(group);

      disposables.push(outerGeo, outerMat, coreGeo, coreMat, ring1Geo, ring1Mat, ring2Geo, ring2Mat);
      assetObjects.push({
        symbol: layout.symbol,
        baseY: layout.position[1],
        group,
        outerMesh,
        outerMat,
        coreMesh,
        coreMat,
        ring1,
        ring1Mat,
        ring2,
        ring2Mat,
        light,
        labelAnchor,
      });
    }

    // Pointer Interaction (Raycasting + Parallax)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(0, 0);
    let pointerActive = false;
    let downX = 0;
    let downY = 0;

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      pointerActive = true;
    };

    const handlePointerMove = (e: PointerEvent) => {
      updatePointer(e.clientX, e.clientY);
      if (!interactive) return;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      const hitSymbol = (hits[0]?.object?.userData?.symbol as string | undefined) ?? null;
      if (hitSymbol !== hoveredSymbolRef.current) {
        hoveredSymbolRef.current = hitSymbol;
        setHoveredSymbol(hitSymbol);
        renderer.domElement.style.cursor = hitSymbol ? 'pointer' : 'grab';
      }
    };

    const handlePointerLeave = () => {
      pointerActive = false;
      if (hoveredSymbolRef.current !== null) {
        hoveredSymbolRef.current = null;
        setHoveredSymbol(null);
        renderer.domElement.style.cursor = 'auto';
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!interactive) return;
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved > 6) return;
      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      const hitSymbol = hits[0]?.object?.userData?.symbol as string | undefined;
      if (hitSymbol) {
        router.push(`/market/${hitSymbol}`);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    // Resize Observer
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = entry.contentRect.width;
      const h = entry.contentRect.height;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // Animation Loop
    const clock = new THREE.Clock();
    const tempVec = new THREE.Vector3();
    const targetScaleVec = new THREE.Vector3();
    let frameId = 0;

    const projectLabel = (anchor: THREE.Object3D, el: HTMLDivElement | null, cw: number, ch: number) => {
      if (!el) return;
      anchor.getWorldPosition(tempVec);
      tempVec.project(camera);
      if (tempVec.z > 1) {
        el.style.visibility = 'hidden';
        return;
      }
      el.style.visibility = 'visible';
      const x = (tempVec.x * 0.5 + 0.5) * cw;
      const y = (-tempVec.y * 0.5 + 0.5) * ch;
      el.style.left = `${x.toFixed(1)}px`;
      el.style.top = `${y.toFixed(1)}px`;
    };

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      starPoints.rotation.y = t * 0.008;
      dustPoints.rotation.y = t * 0.02;

      shieldGroup.rotation.y = t * 0.3;
      shieldGroup.rotation.x = Math.sin(t * 0.4) * 0.12;
      coreRingsGroup.rotation.z = -t * 0.2;
      coreRingsGroup.rotation.x = t * 0.15;

      const activeHover = hoveredSymbolRef.current;

      for (let i = 0; i < assetObjects.length; i++) {
        const obj = assetObjects[i];
        const isHovered = activeHover === obj.symbol;

        obj.group.position.y = obj.baseY + Math.sin(t * 0.7 + i * 1.1) * 0.16;
        obj.outerMesh.rotation.y = t * 0.25;

        const targetScale = isHovered ? 1.18 : 1;
        targetScaleVec.setScalar(targetScale);
        obj.outerMesh.scale.lerp(targetScaleVec, 0.1);
        obj.outerMat.emissiveIntensity = isHovered ? 0.8 : 0.35;

        obj.coreMesh.rotation.x = -t * 0.5;
        obj.coreMesh.rotation.z = t * 0.3;
        obj.coreMat.emissiveIntensity = isHovered ? 1.2 : 0.6;
        obj.coreMat.wireframe = !isHovered;

        obj.ring1.rotation.x = t * 0.4;
        obj.ring1.rotation.y = t * 0.6;
        obj.ring1Mat.opacity = isHovered ? 0.8 : 0.45;

        obj.ring2.rotation.x = -t * 0.3;
        obj.ring2.rotation.z = t * 0.5;
        obj.ring2Mat.opacity = isHovered ? 0.5 : 0.2;

        obj.light.intensity = isHovered ? 2.5 : 1;
      }

      if (interactive) {
        const px = pointerActive ? pointer.x : 0;
        const py = pointerActive ? pointer.y : 0;
        const targetX = -1.6 + px * 0.5 + Math.sin(t * 0.1) * 0.3;
        const targetY = py * 0.4 + Math.cos(t * 0.08) * 0.25;
        camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetX, 0.05);
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, 0.05);
      }

      controls.update();
      camera.updateMatrixWorld();
      renderer.render(scene, camera);

      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw > 0 && ch > 0) {
        projectLabel(coreLabelAnchor, coreLabelRef.current, cw, ch);
        for (const obj of assetObjects) {
          projectLabel(obj.labelAnchor, labelRefs.current[obj.symbol], cw, ch);
        }
      }
    };

    animate();

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      for (const item of disposables) item.dispose();
      for (const line of lineObjects) {
        line.geo.dispose();
        line.mat.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [interactive, router]);

  return (
    <div ref={containerRef} className={`relative w-full h-full min-h-[560px] overflow-hidden ${className}`}>
      {/* Projected 3D Pill Labels */}
      <div
        ref={coreLabelRef}
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-10"
        style={{ left: '55%', top: '52%' }}
      >
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-emerald-500/30 bg-black/85 backdrop-blur-md shadow-2xl text-[10px] font-mono text-emerald-300 uppercase tracking-widest whitespace-nowrap">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
          MITIGATOR CORE
        </div>
      </div>

      {nodes.map((node) => {
        const isHovered = hoveredSymbol === node.symbol;
        return (
          <div
            key={node.symbol}
            ref={(el) => {
              labelRefs.current[node.symbol] = el;
            }}
            className="pointer-events-none absolute z-10 transition-transform duration-200"
            style={{
              left: '55%',
              top: '50%',
              opacity: isHovered ? 1 : 0.88,
              transform: `translate(-50%, -50%) scale(${isHovered ? 1.08 : 1})`,
            }}
          >
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/15 bg-black/80 backdrop-blur-md shadow-xl text-[11px] font-sans whitespace-nowrap select-none">
              <span className="font-bold tracking-tight text-white">{node.symbol}</span>
              <span className="text-zinc-300 tabular-nums">${node.price.toFixed(2)}</span>
              <span className={node.change >= 0 ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                {node.change >= 0 ? '+' : ''}
                {node.change.toFixed(1)}%
              </span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px]">
                {node.score}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
