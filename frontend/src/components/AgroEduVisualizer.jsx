import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  OrbitControls,
  PerspectiveCamera,
  useGLTF,
  useTexture,
  Sky,
  Extrude,
  Html,
  Environment,
  ContactShadows,
  BakeShadows,
  Stars,
}
  from "@react-three/drei";
import React, { Suspense, useState, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { DoubleSide, RepeatWrapping } from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import axios from "axios";
import PlantsPanel from './Panels/PlantsPanel';
import WeedsPanel from './Panels/WeedsPanel';
import DesignerPanel from './Panels/DesignerPanel';
import { CLOUD_URL } from '../config';
import { X, Leaf, Target } from 'lucide-react';

// ERROR BOUNDARY
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("3D CRASH:", error, errorInfo);
    this.setState({ errorInfo });
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full bg-slate-900 flex flex-col items-center justify-center p-8 gap-4 border-2 border-red-500 rounded-3xl">
          <h2 className="text-xl font-black text-red-500 tracking-widest">3D MOTORU ÇÖKTÜ</h2>
          <p className="text-red-400 font-bold mb-4">Aşağıdaki hatayı sisteme bildiriniz:</p>
          <div className="bg-black/50 p-6 rounded-2xl w-full max-w-2xl overflow-y-auto max-h-[300px] border border-red-500/30">
            <p className="text-red-200 font-mono text-sm mb-4">{this.state.error && this.state.error.toString()}</p>
            <pre className="text-red-500/70 font-mono text-xs">{this.state.errorInfo && this.state.errorInfo.componentStack}</pre>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// 🚀 ZAMANLAYICI
class SimpleTimer {
  constructor() {
    this.previousTime = performance.now() / 1000;
    this.delta = 0;
  }
  update() {
    const currentTime = performance.now() / 1000;
    this.delta = currentTime - this.previousTime;
    this.previousTime = currentTime;
  }
  getDelta() {
    return this.delta;
  }
}

const CFG = {
  botSizeX: 2720, botSizeY: 1230, botSizeZ: 500,
  bedHeight: 300, beamLength: 1500, columnLength: 500, zAxisLength: 1000,
  bedXOffset: 140, bedYOffset: 20, bedZOffset: 0, zGantryOffset: 140,
  bedWidthOuter: 1360, bedLengthOuter: 3000,
  soilHeight: 300,
  bedWallThickness: 40,
};

const threeSpace = (pos, max) => pos - max / 2;
const zZero = CFG.columnLength + 40 - CFG.zGantryOffset;
const extrusionWidth = 20;
const utmRadius = 35;
const xTrackPadding = 280;
const TS = (pos, max) => threeSpace(pos, max);
const BXO = CFG.bedXOffset; const BYO = CFG.bedYOffset;
const BLO = CFG.bedLengthOuter; const BWO = CFG.bedWidthOuter;

// TEXTURES
function useGrassTexture() {
  const tex = useTexture("/3D/textures/grass.avif");
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(100, 100);
  return tex;
}
function useSoilTexture() {
  const tex = useTexture("/3D/textures/soil.avif");
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(8, 4);
  return tex;
}
function useAluminumTexture() {
  const tex = useTexture("/3D/textures/aluminum.avif");
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(0.01, 0.0003);
  return tex;
}
function useWoodTexture() {
  const tex = useTexture("/3D/textures/wood.avif");
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(1, 1);
  return tex;
}

// SHAPE HELPERS
function useSVGShapes() {
  const [shapes, setShapes] = useState({ track: null, beam: null, column: null, zAxis: null });
  useEffect(() => {
    try {
      const loader = new SVGLoader();
      let trackObj, beamObj, columnObj, zAxisObj;
      loader.load("/3D/shapes/track.svg", (s) => {
        const o = SVGLoader.createShapes(s.paths[2])[0];
        o.holes.push(SVGLoader.createShapes(s.paths[0])[0], SVGLoader.createShapes(s.paths[1])[0]);
        trackObj = o;
        checkComplete();
      });
      loader.load("/3D/shapes/beam.svg", (s) => {
        const o = SVGLoader.createShapes(s.paths[0])[0];
        for (let i = 1; i <= 5; i++) o.holes.push(SVGLoader.createShapes(s.paths[i])[0]);
        beamObj = o;
        checkComplete();
      });
      loader.load("/3D/shapes/column.svg", (s) => {
        const o = SVGLoader.createShapes(s.paths[3])[0];
        for (let i = 0; i < 3; i++) o.holes.push(SVGLoader.createShapes(s.paths[i])[0]);
        columnObj = o;
        checkComplete();
      });
      loader.load("/3D/shapes/z_axis.svg", (s) => {
        const o = SVGLoader.createShapes(s.paths[0])[0];
        o.holes.push(SVGLoader.createShapes(s.paths[1])[0]);
        zAxisObj = o;
        checkComplete();
      });
      const checkComplete = () => {
        if (trackObj && beamObj && columnObj && zAxisObj) {
          setShapes({ track: trackObj, beam: beamObj, column: columnObj, zAxis: zAxisObj });
        }
      }
    } catch (err) {
      console.error("SVG Load Error", err);
    }
  }, []);
  return shapes;
}

function GLBPart({ url, nodeName, position, rotation, scale = 1000, color = "silver" }) {
  const { nodes } = useGLTF(url);
  const geo = nodeName ? nodes[nodeName]?.geometry : nodes[Object.keys(nodes).find(k => nodes[k]?.geometry)]?.geometry;
  if (!geo) return null;
  return (
    <mesh geometry={geo} position={position} rotation={rotation} scale={typeof scale === "number" ? [scale, scale, scale] : scale} castShadow>
      <meshStandardMaterial
        color={color}
        metalness={0.8}
        roughness={0.2}
        envMapIntensity={1}
        side={DoubleSide}
      />
    </mesh>
  );
}

const getPlantEmoji = (slug) => {
  if (!slug) return '🌱';
  const s = slug.toLowerCase();
  if (s.includes('tomato')) return '🍅';
  if (s.includes('carrot')) return '🥕';
  if (s.includes('broccoli')) return '🥦';
  if (s.includes('lettuce') || s.includes('spinach') || s.includes('kale')) return '🥬';
  if (s.includes('radish') || s.includes('beet')) return '🧄';
  if (s.includes('onion') || s.includes('garlic')) return '🧅';
  if (s.includes('potato')) return '🥔';
  if (s.includes('corn')) return '🌽';
  if (s.includes('pepper')) return '🌶️';
  if (s.includes('strawberry')) return '🍓';
  if (s.includes('cucumber') || s.includes('zucchini')) return '🥒';
  if (s.includes('eggplant')) return '🍆';
  if (s.includes('sunflower')) return '🌻';
  if (s.includes('mint') || s.includes('basil') || s.includes('herb')) return '🌿';
  if (s.includes('melon') || s.includes('watermelon')) return '🍉';
  if (s.includes('pea') || s.includes('bean')) return '🫛';
  return '🌱';
};

const getMaturitySpread = (slug, currentRadius) => {
  if (!slug) return currentRadius || 250;
  const s = slug.toLowerCase();

  // OpenFarm verilerine dayalı tahmini olgunluk yayılımı (mm cinsinden yarıçap)
  if (s.includes('tomato')) return 350;
  if (s.includes('cucumber')) return 200;
  if (s.includes('zucchini') || s.includes('squash') || s.includes('pumpkin')) return 500;
  if (s.includes('pepper') || s.includes('chili')) return 180;
  if (s.includes('lettuce') || s.includes('spinach') || s.includes('kale')) return 120;
  if (s.includes('strawberry')) return 100;
  if (s.includes('carrot') || s.includes('radish')) return 60;
  if (s.includes('broccoli') || s.includes('cauliflower')) return 300;
  if (s.includes('corn')) return 150;
  if (s.includes('potato')) return 250;
  if (s.includes('onion') || s.includes('garlic')) return 50;

  return Math.max(currentRadius || 0, 250); // Bilinmeyenler için güvenli varsayılan
};

// Ayrı bir bileşen olarak tanımlayalım ki her noktanın kendi hover state'i olsun
function PointItem({ p, baseZ, onSelectPoint, showPlantSpread, showWeedSpread, selectedPoint, is2D }) {
  const [hovered, setHovered] = useState(false);
  const x = TS(p.x, BLO) + BXO;
  const y = TS(p.y, BWO) + BYO;
  const isWeed = p.pointer_type === "Weed";
  const isPlant = p.pointer_type === "Plant";
  const r = p.radius || 0;
  const visualRadius = isPlant ? getMaturitySpread(p.openfarm_slug, r) : (r < 50 ? 100 : r);

  const eventHandlers = {
    onClick: (e) => { e.stopPropagation(); if (onSelectPoint) onSelectPoint(p); },
    onPointerOver: (e) => { e.stopPropagation(); document.body.style.cursor = 'pointer'; setHovered(true); },
    onPointerOut: (e) => { e.stopPropagation(); document.body.style.cursor = 'default'; setHovered(false); }
  };

  const ringOpacity = hovered ? 0.8 : 0.4;
  const isSelected = selectedPoint?.id === p.id;
  const scale = hovered || isSelected ? 1.3 : 1;

  if (isWeed) {
    if (is2D) {
      return (
        <group key={p.id} position={[x, y, 5]} {...eventHandlers} scale={scale}>
          {/* Glow Effect */}
          <mesh>
            <circleGeometry args={[visualRadius + 2, 32]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.1} />
          </mesh>
          <mesh>
            <circleGeometry args={[visualRadius, 32]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={showWeedSpread ? 0.2 : 0.05} />
          </mesh>
          <mesh>
            <ringGeometry args={[visualRadius - 2, visualRadius, 32]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={showWeedSpread ? 0.6 : 0.2} />
          </mesh>
          <Html center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
            <div className="w-6 h-6 rounded-full bg-red-950/90 border border-red-500 flex items-center justify-center text-[10px] shadow-2xl">
              🍄
            </div>
          </Html>
        </group>
      );
    }
    return (
      <group key={p.id} position={[x, y, baseZ]} {...eventHandlers} scale={scale}>
        <mesh position={[0, 0, 5]}>
          <boxGeometry args={[Math.max(40, r * 2), Math.max(40, r * 2), 40]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {showWeedSpread && (
          <mesh position={[0, 0, visualRadius / 2]} rotation={[Math.PI / 2, 0, 0]}>
            <sphereGeometry args={[visualRadius, 32, 32]} />
            <meshStandardMaterial color="#ef4444" transparent opacity={0.15} />
            <meshStandardMaterial color="#ef4444" transparent opacity={0.3} wireframe />
          </mesh>
        )}

        <mesh position={[0, 0, 5]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[4, 4, 10, 8]} />
          <meshStandardMaterial color="#ef4444" />
        </mesh>
        <Html center position={[0, 0, 15]} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <div className="w-6 h-6 rounded-full bg-red-950/90 border border-red-500 flex items-center justify-center text-[10px] shadow-xl">
            🍄
          </div>
        </Html>
      </group>
    );
  }

  if (isPlant) {
    const emoji = getPlantEmoji(p.openfarm_slug);
    const isInfected = p.plant_stage === 'infected';
    const primaryColor = isInfected ? "#ef4444" : "#10b981"; // Kırmızı (infected) veya Yeşil
    const secondaryColor = isInfected ? "#dc2626" : "#22c55e"; // Koyu Kırmızı veya Koyu Yeşil
    
    if (is2D) {
      return (
        <group key={p.id} position={[x, y, 5]} {...eventHandlers} scale={scale}>
          {/* Subtle Shadow/Glow */}
          <mesh>
            <circleGeometry args={[visualRadius + 3, 32]} />
            <meshBasicMaterial color={primaryColor} transparent opacity={0.1} />
          </mesh>
          <mesh rotation={[0, 0, 0]}>
            <circleGeometry args={[visualRadius, 32]} />
            <meshBasicMaterial color={primaryColor} transparent opacity={showPlantSpread ? 0.2 : 0.05} />
          </mesh>
          <mesh rotation={[0, 0, 0]}>
            <ringGeometry args={[visualRadius - 2, visualRadius, 32]} />
            <meshBasicMaterial color={primaryColor} transparent opacity={showPlantSpread ? 0.5 : 0.2} />
          </mesh>
          {isInfected && (
            <mesh rotation={[0, 0, 0]}>
              <ringGeometry args={[visualRadius + 4, visualRadius + 6, 32]} />
              <meshBasicMaterial color="#ef4444" transparent opacity={0.8} />
            </mesh>
          )}
          <Html center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
            <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-sm shadow-2xl transition-transform ${isInfected ? 'bg-red-950/90 border-red-500 animate-pulse' : 'bg-emerald-950/90 border-emerald-500'}`}>
              {emoji}
            </div>
          </Html>
        </group>
      );
    }
    return (
      <group key={p.id} position={[x, y, baseZ]} {...eventHandlers} scale={scale}>
        <mesh position={[0, 0, 5]}>
          <boxGeometry args={[Math.max(40, r * 2), Math.max(40, r * 2), 40]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {showPlantSpread && (
          <mesh position={[0, 0, visualRadius / 2]} rotation={[Math.PI / 2, 0, 0]}>
            <sphereGeometry args={[visualRadius, 32, 32]} />
            <meshStandardMaterial color={primaryColor} transparent opacity={0.1} />
            <meshStandardMaterial color={primaryColor} transparent opacity={0.25} wireframe />
          </mesh>
        )}

        <mesh position={[0, 0, Math.max(5, r / 4)]}>
          <sphereGeometry args={[Math.max(4, r / 4), 16, 16]} />
          <meshStandardMaterial color={secondaryColor} />
        </mesh>
        
        {isInfected && (
          <mesh position={[0, 0, Math.max(5, r / 4)]}>
            <sphereGeometry args={[Math.max(8, r / 3), 16, 16]} />
            <meshStandardMaterial color="#ef4444" transparent opacity={0.4} wireframe />
          </mesh>
        )}
        
        <Html center position={[0, 0, Math.max(15, r / 2 + 10)]} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-sm shadow-xl ${isInfected ? 'bg-red-950/90 border-red-500 animate-pulse' : 'bg-emerald-950/90 border-emerald-500'}`} title={p.openfarm_slug}>
            {emoji}
          </div>
        </Html>
      </group>
    );
  }

  if (p.pointer_type === "ToolSlot") {
    return (
      <group key={p.id} position={[x, y, is2D ? 5 : baseZ]} {...eventHandlers} scale={scale}>
        <mesh position={[0, 0, 5]}>
          <cylinderGeometry args={[20, 20, 10, 16]} />
          <meshStandardMaterial color="#64748b" />
        </mesh>
        <Html center position={[0, 0, 15]} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <div className="bg-slate-800 text-white text-[8px] font-black px-1.5 py-0.5 rounded shadow-xl border border-slate-600">
            SLOT
          </div>
        </Html>
      </group>
    );
  }

  return (
    <group key={p.id} position={[x, y, is2D ? 5 : baseZ]} {...eventHandlers} scale={scale}>
      <mesh position={[0, 0, 5]}>
        <boxGeometry args={[Math.max(40, r * 2), Math.max(40, r * 2), 40]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0, is2D ? 5 : 2]}>
        <boxGeometry args={[is2D ? 30 : 20, is2D ? 30 : 20, is2D ? 2 : 20]} />
        <meshStandardMaterial color="#3b82f6" />
      </mesh>
      {is2D && (
        <mesh position={[0, 0, 4]}>
          <boxGeometry args={[34, 34, 1]} />
          <meshBasicMaterial color="#3b82f6" transparent opacity={0.3} />
        </mesh>
      )}
    </group>
  );
}

// DIGITAL TWIN DATA
function DigitalTwinEcosystem({ token, onSelectPoint, refreshTrigger, showPlantSpread, showWeedSpread, selectedPoint, is2D }) {
  const [points, setPoints] = useState([]);
  useEffect(() => {
    if (!token) return;
    axios.get(`${CLOUD_URL}/api/points`, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => setPoints(res.data))
      .catch(err => console.error("Failed to fetch points", err));
  }, [token, refreshTrigger]);

  return <group name="AgroEdu-Ecosystem">{points.map(p => <PointItem key={p.id} p={p} baseZ={-CFG.bedHeight + CFG.soilHeight} onSelectPoint={onSelectPoint} showPlantSpread={showPlantSpread} showWeedSpread={showWeedSpread} selectedPoint={selectedPoint} is2D={is2D} />)}</group>;
}

// CAMERA MANAGER for 2D/3D Toggles
function CameraManager({ is2D, centerX, centerY }) {
  const { camera, controls } = useThree();

  useEffect(() => {
    if (!controls) return;

    if (is2D) {
      camera.position.set(centerX, centerY, 5000);
      controls.target.set(centerX, centerY, 0);
      controls.minPolarAngle = 0;
      controls.maxPolarAngle = 0;
      controls.enableRotate = false;
      controls.update();
    } else {
      camera.position.set(centerX + 2500, centerY - 2800, 2000);
      controls.target.set(centerX, centerY, 200);
      controls.minPolarAngle = 0;
      controls.maxPolarAngle = Math.PI / 2;
      controls.enableRotate = true;
      controls.update();
    }
  }, [is2D, camera, controls, centerX, centerY]);

  return null;
}

// 🛤️ TRAIL COMPONENT
function Trail({ points, is2D }) {
  const BLO = CFG.bedLengthOuter;
  const BWO = CFG.bedWidthOuter;
  const BXO = CFG.bedXOffset;
  const BYO = CFG.bedYOffset;

  if (!points || points.length < 2) return null;

  return (
    <group>
      {points.map((p, i) => {
        const opacity = Math.max(0, 1 - (Date.now() - p.t) / 5000);
        if (opacity <= 0) return null;
        return (
          <mesh key={i} position={[TS(p.x, BLO) + BXO, TS(p.y, BWO) + BYO, is2D ? 2 : 5]}>
            <circleGeometry args={[is2D ? 4 : 8, 8]} />
            <meshBasicMaterial color={is2D ? "#10b981" : "#ffffff"} transparent opacity={opacity * 0.4} />
          </mesh>
        );
      })}
    </group>
  );
}

// 🎯 TARGET MARKER
function TargetMarker({ pos, is2D }) {
  const BLO = CFG.bedLengthOuter;
  const BWO = CFG.bedWidthOuter;
  const BXO = CFG.bedXOffset;
  const BYO = CFG.bedYOffset;

  if (!pos) return null;

  return (
    <group position={[TS(pos.x, BLO) + BXO, TS(pos.y, BWO) + BYO, is2D ? 3 : 10]}>
      <mesh>
        <ringGeometry args={[100, 110, 32]} />
        <meshBasicMaterial color="#06b6d4" transparent opacity={0.6} />
      </mesh>
      <mesh>
        <circleGeometry args={[5, 16]} />
        <meshBasicMaterial color="#06b6d4" />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 4]}>
        <planeGeometry args={[40, 2]} />
        <meshBasicMaterial color="#06b6d4" />
      </mesh>
      <mesh rotation={[0, 0, -Math.PI / 4]}>
        <planeGeometry args={[40, 2]} />
        <meshBasicMaterial color="#06b6d4" />
      </mesh>
      <pointLight color="#06b6d4" intensity={10} distance={400} />
    </group>
  );
}

// BOT ASSEMBLY
function BotAssembly({ svgShapes, waterActive }) {
  const aluminumTex = useAluminumTexture();
  const { track: trackShape, beam: beamShape, column: columnShape, zAxis: zAxisShape } = svgShapes;
  const { botSizeX, columnLength, zAxisLength, beamLength, zGantryOffset } = CFG;

  const WaterParticles = () => {
    const groupRef = useRef();
    const particlesRef = useRef(Array.from({ length: 30 }, () => ({
      offset: Math.random() * Math.PI * 2,
      speed: 0.5 + Math.random() * 1.5,
      radius: 2 + Math.random() * 8,
      y: Math.random() * 300,
    })));
    const timer = useMemo(() => new SimpleTimer(), []);

    useFrame(() => {
      if (!groupRef.current || !waterActive) return;
      timer.update();
      const delta = timer.getDelta();
      groupRef.current.children.forEach((child, i) => {
        const p = particlesRef.current[i];
        if (!p) return;
        p.y += delta * p.speed * 400;
        if (p.y > 300) p.y = 0;
        const angle = p.offset + p.y * 0.02;
        child.position.set(Math.cos(angle) * p.radius, Math.sin(angle) * p.radius, -p.y);
      });
    });

    if (!waterActive) return null;
    return (
      <group ref={groupRef} position={[TS(11, BLO) + BXO, TS(0, BWO) + BYO, zZero - 20]}>
        {Array.from({ length: 30 }, (_, i) => (
          <mesh key={i}><sphereGeometry args={[2, 4, 4]} /><meshBasicMaterial color="#3b82f6" transparent opacity={0.7} /></mesh>
        ))}
      </group>
    );
  };

  return (
    <group name="AgroEdu-Hierarchy">
      {[0, 1].map(i => (
        <group key={i}>
          {trackShape && (
            <Extrude args={[trackShape, { steps: 1, depth: botSizeX + xTrackPadding, bevelEnabled: false }]} position={[TS(i === 0 ? botSizeX + xTrackPadding / 2 : -xTrackPadding / 2, BLO) + BXO, TS(i === 0 ? -extrusionWidth : BWO, BWO) + (i === 0 ? 2.5 : 17.5), 2]} rotation={[-Math.PI / 2, i === 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
              <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.1} map={aluminumTex} side={DoubleSide} />
            </Extrude>
          )}
        </group>
      ))}

      <group name="Gantry-X" position={[0, 0, 0]}>
        {[0, 1].map(i => {
          const colY = i === 0 ? -extrusionWidth : BWO;
          return (
            <group key={i}>
              {columnShape && <Extrude args={[columnShape, { steps: 1, depth: columnLength, bevelEnabled: false }]} position={[TS(-extrusionWidth - 12, BLO) + BXO, TS(colY, BWO), 30]} rotation={[0, 0, Math.PI / 2]}><meshPhongMaterial color="white" map={aluminumTex} /></Extrude>}
              <GLBPart url="/3D/models/gantry_wheel_plate.glb" position={[TS(-42, BLO) + BXO, TS(colY + (i === 0 ? 0 : 25) - 2, BWO), -30]} rotation={[0, 0, Math.PI / 2 + (i === 0 ? Math.PI : 0)]} scale={[1000, i === 0 ? -1000 : 1000, 1000]} />
              <GLBPart url={i === 0 ? "/3D/models/left_bracket.glb" : "/3D/models/right_bracket.glb"} position={[TS(-extrusionWidth - 12, BLO) + BXO, TS(colY - (i === 0 ? 0 : 170), BWO), columnLength - 30]} rotation={[Math.PI / 2, Math.PI / 2, 0]} />
            </group>
          )
        })}

        {beamShape && (
          <Extrude args={[beamShape, { steps: 1, depth: beamLength, bevelEnabled: false }]} position={[TS(-extrusionWidth - 8, BLO) + BXO, TS((BWO + beamLength) / 2, BWO) - 50, columnLength + 40]} rotation={[Math.PI / 2, 0, 0]}>
            <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.1} map={aluminumTex} />
          </Extrude>
        )}

        <group name="CrossSlide-Y" position={[0, 0, 0]}>
          <GLBPart url="/3D/models/cross_slide.glb" position={[TS(-1.5, BLO) + BXO, TS(5, BWO) + BYO, columnLength + 105]} rotation={[0, 0, Math.PI / 2]} />
          <group name="ZAxis-Z" position={[0, utmRadius, 0]}>
            {zAxisShape && <Extrude args={[zAxisShape, { steps: 1, depth: zAxisLength, bevelEnabled: false }]} position={[TS(0, BLO) + BXO, TS(0, BWO) + BYO, zZero]}><meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.1} map={aluminumTex} /></Extrude>}
            <GLBPart url="/3D/models/utm.glb" position={[TS(11, BLO) + BXO, TS(-utmRadius, BWO) + BYO, zZero + 35 / 2 - 19]} rotation={[0, 0, Math.PI / 2]} scale={1000} />
            <group rotation={[Math.PI, 0, 0]} position={[TS(extrusionWidth + 3, BLO) + BXO, TS(0, BWO) + BYO, -(zZero - 140 + zGantryOffset + 20)]}>
              <GLBPart url="/3D/models/camera_mount_half.glb" position={[0, 0, -40]} />
              <GLBPart url="/3D/models/camera_mount_half.glb" rotation={[0, Math.PI, 0]} />
            </group>
            <WaterParticles />
          </group>
        </group>
      </group>
    </group>
  );
}

function RaisedBedWalls({ centerX, centerY }) {
  const wood = useWoodTexture();
  const { bedHeight, bedLengthOuter, bedWidthOuter, bedWallThickness } = CFG;

  // Duvarları toprağın altına ve etrafına yerleştirelim
  return (
    <group position={[centerX, centerY, -bedHeight / 2]}>
      {/* Uzun Kenarlar (Yanlar) */}
      {[-1, 1].map(i => (
        <mesh key={`long-${i}`} position={[0, i * (bedWidthOuter / 2 + bedWallThickness / 2), 0]} castShadow receiveShadow>
          <boxGeometry args={[bedLengthOuter + bedWallThickness * 2, bedWallThickness, bedHeight]} />
          <meshStandardMaterial map={wood} color="#5d4037" roughness={0.8} />
        </mesh>
      ))}
      {/* Kısa Kenarlar (Baş ve Son) */}
      {[-1, 1].map(i => (
        <mesh key={`short-${i}`} position={[i * (bedLengthOuter / 2 + bedWallThickness / 2), 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[bedWallThickness, bedWidthOuter, bedHeight]} />
          <meshStandardMaterial map={wood} color="#5d4037" roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

function AnimatedBot({ targetX, targetY, targetZ, svgShapes, waterActive }) {
  const groupRef = useRef();
  const internalPos = useRef({ x: 0, y: 0, z: 0 });
  const timer = useMemo(() => new SimpleTimer(), []);

  useFrame(() => {
    timer.update();
    const delta = timer.getDelta();
    const lerp = 1 - Math.pow(0.001, delta);
    
    internalPos.current.x += ((targetX || 0) - internalPos.current.x) * lerp;
    internalPos.current.y += ((targetY || 0) - internalPos.current.y) * lerp;
    internalPos.current.z += ((targetZ || 0) - internalPos.current.z) * lerp;

    if (groupRef.current) {
      // Doğrudan ref üzerinden pozisyonları dağıtıyoruz (React render olmadan)
      const gantryX = groupRef.current.getObjectByName("Gantry-X");
      const crossSlideY = groupRef.current.getObjectByName("CrossSlide-Y");
      const zAxisZ = groupRef.current.getObjectByName("ZAxis-Z");

      if (gantryX) gantryX.position.x = internalPos.current.x;
      if (crossSlideY) crossSlideY.position.y = internalPos.current.y;
      if (zAxisZ) zAxisZ.position.z = internalPos.current.z;
    }
  });

  return (
    <group ref={groupRef}>
      <BotAssembly svgShapes={svgShapes} waterActive={waterActive} />
    </group>
  );
}

function AgroEduScene({ botX, botY, botZ, waterActive, token, onSelectPoint, refreshTrigger, showPlantSpread, showWeedSpread, selectedPoint, is2D, isDarkMode, isMoveToMode, onGo, markedPosition, setMarkedPosition, pathTrail }) {
  const shapes = useSVGShapes();
  const grass = useGrassTexture();
  const soil = useSoilTexture();

  const BLO = CFG.bedLengthOuter;
  const BWO = CFG.bedWidthOuter;
  const BXO = CFG.bedXOffset;
  const BYO = CFG.bedYOffset;

  const centerX = 0;
  const centerY = BYO;

  const clickTrackerRef = React.useRef({ lastTime: 0, clickCount: 0 });

  const handleGroundClick = (e) => {
    e.stopPropagation();
    
    // Calculate world coordinates from the intersection point
    const { x, y } = e.point;
    
    // Transform Three.js world coordinates back to FarmBot coordinates (mm)
    const fbX = Math.round((x - BXO) + BLO / 2);
    const fbY = Math.round((y - BYO) + BWO / 2);
    
    // Clamp coordinates to bed dimensions
    const clampedX = Math.max(0, Math.min(BLO, fbX));
    const clampedY = Math.max(0, Math.min(BWO, fbY));

    const now = Date.now();
    const tracker = clickTrackerRef.current;

    // Tıklamalar arası 400ms altındaysa sayacı arttır
    if (now - tracker.lastTime < 400) {
      tracker.clickCount += 1;
    } else {
      tracker.clickCount = 1;
    }
    tracker.lastTime = now;

    if (tracker.clickCount === 1) {
      // Tek Tıklama: Sadece gitme modundaysak noktayı işaretle
      if (isMoveToMode) {
        console.log("Marked Position (Single Click):", clampedX, clampedY, botZ);
        setMarkedPosition({ x: clampedX, y: clampedY, z: botZ });
      }
    } else if (tracker.clickCount === 3) {
      // ÜÇLÜ TIKLAMA: Doğrudan hızlı git! (Güvenli kısa yol)
      if (onGo) {
        const targetPos = { x: clampedX, y: clampedY, z: botZ };
        console.log("🚀 Üçlü Tıklama Tetiklendi - Doğrudan Git:", clampedX, clampedY, botZ);
        
        setMarkedPosition(targetPos);
        onGo(targetPos);
        
        // Hedef işaretçisini 2 saniye sonra otomatik kaldır
        setTimeout(() => {
          setMarkedPosition(null);
        }, 2000);
      }
      // Sayacı sıfırla
      tracker.clickCount = 0;
    }
  };

  return (
    <>
      <CameraManager is2D={is2D} centerX={centerX} centerY={centerY} />
      
      <Trail points={pathTrail} is2D={is2D} />
      <TargetMarker pos={markedPosition} is2D={is2D} />

      {!is2D && (
        <>
          <Sky distance={450000} sunPosition={[100, 20, 100]} inclination={0} azimuth={0.25} />
          <Environment preset={isDarkMode ? "night" : "city"} />
        </>
      )}

      <ambientLight intensity={isDarkMode ? 0.3 : 0.8} />
      <directionalLight
        position={[2000, -2000, 5000]}
        intensity={isDarkMode ? 0.5 : 1.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
      />

      {!is2D && <RaisedBedWalls centerX={centerX} centerY={centerY} />}


      <ContactShadows
        position={[centerX, centerY, -CFG.bedHeight + CFG.soilHeight + 5]}
        opacity={0.6}
        scale={BLO * 1.5}
        blur={2}
        far={1000}
        resolution={512}
        color="#000000"
      />


      <mesh rotation={[0, 0, 0]} position={[0, 0, is2D ? -10 : -CFG.bedHeight - 5]} receiveShadow>
        <planeGeometry args={[80000, 80000]} />
        <meshStandardMaterial color={is2D ? (isDarkMode ? "#020617" : "#cbd5e1") : "white"} map={is2D ? null : grass} />
      </mesh>

      <mesh 
        position={[centerX, centerY, is2D ? 0 : -CFG.bedHeight + CFG.soilHeight]} 
        receiveShadow
        onPointerDown={handleGroundClick}
      >
        <planeGeometry args={[BLO, BWO]} />
        <meshStandardMaterial color={is2D ? (isDarkMode ? "#3e2723" : "#6d4c41") : "#8c7355"} map={is2D ? null : soil} />
      </mesh>
      
      {is2D && (
         <group position={[centerX, centerY, 0.5]}>
           {/* Bed Border */}
           <mesh position={[0, 0, 0]}>
             <planeGeometry args={[BLO + 20, BWO + 20]} />
             <meshBasicMaterial color={isDarkMode ? "#334155" : "#94a3b8"} />
           </mesh>
           <mesh position={[0, 0, 0.1]} onPointerDown={handleGroundClick}>
             <planeGeometry args={[BLO, BWO]} />
             <meshBasicMaterial color={isDarkMode ? "#3e2723" : "#6d4c41"} />
           </mesh>

           <gridHelper 
             args={[BLO, 20, isDarkMode ? "#5d4037" : "#8d6e63", isDarkMode ? "#2d1b18" : "#5d4037"]} 
             rotation={[Math.PI / 2, 0, 0]} 
             position={[0, 0, 0.2]} 
           />
         </group>
      )}

      <DigitalTwinEcosystem token={token} onSelectPoint={onSelectPoint} refreshTrigger={refreshTrigger} showPlantSpread={showPlantSpread} showWeedSpread={showWeedSpread} selectedPoint={selectedPoint} is2D={is2D} />

      {is2D ? (
        <group position={[TS(botX, BLO) + BXO, TS(botY, BWO) + BYO, 50]} renderOrder={100}>
          {/* 2D Bot Indicator - High Visibility Cyan Visor */}
          <mesh renderOrder={101}>
            <ringGeometry args={[56, 64, 32]} />
            <meshBasicMaterial color="#FF0055" transparent opacity={1} depthTest={false} />
          </mesh>
          
          {/* Crosshair lines - Bolder */}
          <mesh position={[0, 0, 0]} renderOrder={102}>
            <planeGeometry args={[220, 3]} />
            <meshBasicMaterial color="#FF0055" transparent opacity={0.85} depthTest={false} />
          </mesh>
          <mesh position={[0, 0, 0]} renderOrder={102}>
            <planeGeometry args={[3, 220]} />
            <meshBasicMaterial color="#FF0055" transparent opacity={0.85} depthTest={false} />
          </mesh>

          {/* Decorative Corner Brackets - Thicker */}
          {[0, 1, 2, 3].map(i => (
            <group key={i} rotation={[0, 0, (i * Math.PI) / 2]} renderOrder={103}>
              <mesh position={[95, 95, 0]}>
                <planeGeometry args={[40, 4]} />
                <meshBasicMaterial color="#FF0055" transparent opacity={0.9} depthTest={false} />
              </mesh>
              <mesh position={[95, 95, 0]} rotation={[0, 0, Math.PI / 2]}>
                <planeGeometry args={[40, 4]} />
                <meshBasicMaterial color="#FF0055" transparent opacity={0.9} depthTest={false} />
              </mesh>
            </group>
          ))}

          {/* Outer Pulse Ring */}
          <mesh renderOrder={101}>
            <ringGeometry args={[120, 122, 32]} />
            <meshBasicMaterial color="#FF0055" transparent opacity={0.5} depthTest={false} />
          </mesh>
          
          <pointLight color="#FF0055" intensity={20} distance={600} />
        </group>
      ) : (
        <AnimatedBot targetX={botX} targetY={botY} targetZ={botZ} svgShapes={shapes} waterActive={waterActive} />
      )}

      <PerspectiveCamera makeDefault position={[centerX + 2500, centerY - 2800, 2000]} near={10} far={100000} fov={40} up={[0, 0, 1]} />
      <OrbitControls
        makeDefault
        target={[centerX, centerY, is2D ? 0 : 200]}
        enableDamping
        minPolarAngle={Math.PI / 4}
        maxPolarAngle={Math.PI / 2.1}
        minDistance={500}
        maxDistance={8000}
      />
    </>
  );
}

// Siyah Ekran Hatasını Engellemek İçin Fallback Mesh
function LoadingFallback() {
  return (
    <Html center>
      <div className="bg-black/90 text-emerald-400 font-mono text-sm px-8 py-5 rounded-3xl flex items-center justify-center gap-4 border border-emerald-500/30 whitespace-nowrap shadow-2xl">
        <span className="w-5 h-5 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin"></span>
        3D VARLIKLAR YÜKLENİYOR...
      </div>
    </Html>
  );
}

export default function AgroEduVisualizer({ coords, waterActive = false, token, refreshTrigger, onRefresh, onGo, activePanel, onPanelClose, t, isDarkMode }) {
  const [bot, setBot] = useState({ x: 0, y: 0, z: 0 });
  const [selectedPoint, setSelectedPoint] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSavePoint = async () => {
    if (!token || !selectedPoint) return;
    setIsSaving(true);
    try {
      await axios.put(`${CLOUD_URL}/api/points/${selectedPoint.id}`, {
        x: Number(selectedPoint.x),
        y: Number(selectedPoint.y),
        z: Number(selectedPoint.z),
        radius: Number(selectedPoint.radius),
        depth: Number(selectedPoint.depth),
        plant_stage: selectedPoint.plant_stage
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      // 3D Twin'i anında güncelle
      if (onRefresh) onRefresh();
      
      setSelectedPoint(null);
      if (onPanelClose) onPanelClose(); // If we want to refresh, the parent will handle it if we trigger something, but for now just closing is fine.
    } catch (err) {
      console.error("Kaydetme hatası:", err);
      alert(t.error || "Hata");
    } finally {
      setIsSaving(false);
    }
  };
  const [showPlantSpread, setShowPlantSpread] = useState(false);
  const [showWeedSpread, setShowWeedSpread] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [is2D, setIs2D] = useState(false);
  const [isMoveToMode, setIsMoveToMode] = useState(false);
  const [zUnlocked, setZUnlocked] = useState(false);

  const [markedPosition, setMarkedPosition] = useState(null);
  const [pathTrail, setPathTrail] = useState([]);

  useEffect(() => {
    if (coords && coords.x !== undefined) {
      setBot(coords);
      setPathTrail(prev => [{ ...coords, t: Date.now() }, ...prev].slice(0, 200));
    }
  }, [coords]);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setPathTrail(prev => prev.filter(p => now - p.t < 5000)); // 5 saniye kalsın
    }, 500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (activePanel === 'designer') {
      setIsMoveToMode(true);
    }
  }, [activePanel]);

  return (
    <div className="relative w-full h-full bg-slate-950 rounded-[32px] overflow-hidden shadow-2xl border border-slate-700/50">
      <ErrorBoundary>
        <Canvas 
          shadows={false}
          dpr={[1, 1.5]}
          gl={{ 
            powerPreference: "high-performance",
            antialias: true,
            preserveDrawingBuffer: true,
            alpha: true
          }}
          camera={{ position: [2000, 2000, 2000], fov: 40 }}
        >
          <Suspense fallback={<LoadingFallback />}>
            <AgroEduScene 
              botX={bot.x} botY={bot.y} botZ={bot.z} 
              waterActive={waterActive} token={token} 
              onSelectPoint={setSelectedPoint} refreshTrigger={refreshTrigger} 
              showPlantSpread={showPlantSpread} showWeedSpread={showWeedSpread} 
              selectedPoint={selectedPoint} is2D={is2D} isDarkMode={isDarkMode} 
              isMoveToMode={isMoveToMode} onGo={onGo}
              markedPosition={markedPosition} setMarkedPosition={setMarkedPosition}
              pathTrail={pathTrail}
            />
          </Suspense>
        </Canvas>

        {activePanel === 'plants' && (
          <div className="absolute top-0 right-0 h-full w-[350px] z-20 animate-in slide-in-from-right duration-300">
            <PlantsPanel isOpen={true} onClose={onPanelClose} token={token} currentCoords={bot} isFloating={true} t={t} onPlantSelect={setSelectedPoint} />
          </div>
        )}

        {activePanel === 'weeds' && (
          <div className="absolute top-0 right-0 h-full w-[350px] z-20 animate-in slide-in-from-right duration-300">
            <WeedsPanel isOpen={true} onClose={onPanelClose} token={token} currentCoords={bot} isFloating={true} t={t} />
          </div>
        )}

        {activePanel === 'designer' && (
          <div className="absolute top-0 right-0 h-full w-[350px] z-20 animate-in slide-in-from-right duration-300">
            <DesignerPanel 
               isOpen={true} 
               onClose={onPanelClose} 
               token={token} 
               currentCoords={markedPosition || { x: 0, y: 0, z: 0 }} 
               t={t} 
               onPlantsChanged={() => onRefresh && onRefresh()}
            />
          </div>
        )}
      </ErrorBoundary>

      <div className="absolute top-5 left-5 z-10 flex flex-col gap-3">
        <div className="bg-black/50 backdrop-blur-md px-4 py-2 rounded-full border border-emerald-500/30 flex items-center gap-2 shadow-lg">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span className="text-[10px] text-white font-black uppercase tracking-widest">{t.digitalTwinActive}</span>
        </div>

        {/* AYARLAR MENÜSÜ */}
        <div className="relative pointer-events-auto">
          <button
            onClick={() => setIsSettingsOpen(!isSettingsOpen)}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-xl border hover:-translate-y-1 active:scale-90 ${isSettingsOpen ? 'bg-emerald-500 text-white border-emerald-400' : 'bg-black/60 text-emerald-400 border-emerald-500/30 hover:bg-black/80'}`}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
          </button>

          {isSettingsOpen && (
            <div className="absolute top-12 left-0 w-64 bg-black/80 backdrop-blur-xl rounded-[24px] border border-emerald-500/20 p-5 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
              <h4 className="text-[10px] font-black text-emerald-500 uppercase tracking-widest mb-4 border-b border-emerald-500/20 pb-2">{t.settings}</h4>
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-white font-bold">{t.plants} {t.spread}</span>
                  <button
                    onClick={() => setShowPlantSpread(!showPlantSpread)}
                    className={`w-10 h-5 rounded-full transition-all relative ${showPlantSpread ? 'bg-emerald-500' : 'bg-slate-700'}`}
                  >
                    <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${showPlantSpread ? 'right-1' : 'left-1'}`}></div>
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-white font-bold">{t.weeds} {t.spread}</span>
                  <button
                    onClick={() => setShowWeedSpread(!showWeedSpread)}
                    className={`w-10 h-5 rounded-full transition-all relative ${showWeedSpread ? 'bg-red-500' : 'bg-slate-700'}`}
                  >
                    <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${showWeedSpread ? 'right-1' : 'left-1'}`}></div>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* MOVE TO MODE TOGGLE */}
        <div className="relative pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => {
              setIsMoveToMode(!isMoveToMode);
              if (isMoveToMode) setMarkedPosition(null);
            }}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-xl border hover:-translate-y-1 active:scale-90 ${isMoveToMode ? 'bg-cyan-500 text-white border-cyan-400' : 'bg-black/60 text-cyan-400 border-cyan-500/30 hover:bg-black/80'}`}
            title={isMoveToMode ? "Move To Mode Active" : "Enable Move To Mode"}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M13 19l-7.148-18.205 18.214 7.128-7.135 1.111 7.128 7.131-3.059 3.067-7.118-7.121z" /></svg>
          </button>

          {isMoveToMode && markedPosition && (
             <div className="flex items-center bg-black/40 backdrop-blur-xl rounded-full border border-white/10 p-1.5 shadow-2xl animate-in slide-in-from-left duration-300">
               <div className="px-5 py-2 flex items-center gap-3">
                 <span className="text-[10px] text-cyan-400 font-black uppercase tracking-widest">{t.zmm || "Z (mm)"}:</span>
                 <input 
                   type="number" 
                   value={markedPosition.z} 
                   onChange={(e) => setMarkedPosition({ ...markedPosition, z: Number(e.target.value) })}
                   className="w-16 bg-white/5 font-mono text-xs text-white outline-none border border-white/10 rounded-lg px-2 py-1 focus:border-cyan-500/50 transition-all"
                 />
               </div>
               <button
                 onClick={() => {
                   onGo(markedPosition);
                   setMarkedPosition(null);
                 }}
                 className="bg-emerald-500 hover:bg-emerald-400 hover:-translate-y-0.5 active:translate-y-0 active:scale-95 text-white px-8 py-3 rounded-full font-black text-[11px] uppercase tracking-widest transition-all flex items-center gap-2 shadow-[0_10px_20px_-5px_rgba(16,185,129,0.5)] border border-emerald-400/20"
               >
                 <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                 {t.go} ({markedPosition.x}, {markedPosition.y})
               </button>
             </div>
          )}
        </div>
      </div>

      <div className="absolute bottom-5 right-5 z-10 flex p-1.5 bg-black/60 backdrop-blur-xl rounded-2xl border border-slate-700 shadow-2xl gap-1">
        <button
          onClick={() => setIs2D(false)}
          className={`px-8 py-3 rounded-xl font-black text-sm transition-all hover:-translate-y-0.5 active:scale-95 ${!is2D ? 'bg-emerald-500 text-white shadow-[0_10px_20px_-5px_rgba(16,185,129,0.4)]' : 'text-slate-400 hover:text-white'}`}
        >
          3D
        </button>
        <button
          onClick={() => setIs2D(true)}
          className={`px-8 py-3 rounded-xl font-black text-sm transition-all hover:-translate-y-0.5 active:scale-95 ${is2D ? 'bg-emerald-500 text-white shadow-[0_10px_20px_-5px_rgba(16,185,129,0.4)]' : 'text-slate-400 hover:text-white'}`}
        >
          2D
        </button>
      </div>

      {selectedPoint && (
        <div 
          className={`absolute top-0 ${activePanel ? 'right-[350px]' : 'right-0'} h-full w-80 shadow-2xl z-[9999] flex flex-col border-l transition-all duration-300 animate-in slide-in-from-right ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-green-50/95 backdrop-blur-sm border-green-100'}`}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {/* HEADER */}
          <div className={`p-4 flex justify-between items-center border-b ${isDarkMode ? 'border-slate-800' : 'border-green-100'}`}>
            <h3 className={`text-base font-black tracking-tight flex items-center gap-2.5 ${isDarkMode ? 'text-white' : 'text-green-900'}`}>
              <span className="w-2 h-2 bg-green-500 rounded-full shadow-[0_0_8px_rgba(34,197,94,0.3)]"></span>
              {t.editPoint}
            </h3>
            <button 
              onClick={() => { setSelectedPoint(null); onPanelClose && onPanelClose(); }}
              className={`p-2 rounded-lg transition-all active:scale-90 ${isDarkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-white/50 text-green-600'}`}
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 p-4 flex flex-col gap-4 overflow-y-auto custom-scrollbar">
            {/* PLANT TYPE CARD */}
            <div className={`p-4 rounded-xl border transition-all ${isDarkMode ? 'bg-slate-800/50 border-slate-700/50' : 'bg-white/60 border-white/80 shadow-sm'}`}>
              <label className="block text-[9px] font-black text-green-600/50 mb-2 uppercase tracking-widest">{t.plantType}</label>
              <div className={`flex items-center gap-2 text-sm font-bold ${isDarkMode ? 'text-white' : 'text-green-900'}`}>
                <span className="underline decoration-green-500/20 underline-offset-4">
                  {(() => {
                    const slug = (selectedPoint.openfarm_slug || "").toLowerCase();
                    const name = (selectedPoint.name || "").toLowerCase();
                    return t.plantNames[slug] || t.plantNames[name] || selectedPoint.name || selectedPoint.openfarm_slug;
                  })()}
                </span>
                <Leaf size={14} className="text-green-500 opacity-40" />
              </div>
            </div>

            {/* STATUS & DATE ROW */}
            <div className={`p-4 rounded-xl border grid grid-cols-2 gap-4 ${isDarkMode ? 'bg-slate-800/50 border-slate-700/50' : 'bg-white/60 border-white/80 shadow-sm'}`}>
              <div className="flex flex-col gap-1.5">
                <label className="block text-[9px] font-black text-green-600/50 uppercase tracking-widest">{t.status}</label>
                <select 
                  value={selectedPoint.plant_stage || "planted"} 
                  onChange={(e) => setSelectedPoint({ ...selectedPoint, plant_stage: e.target.value })}
                  className={`w-full h-9 px-2 rounded-lg text-[11px] font-bold outline-none border transition-all ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-green-100 text-green-900'}`}
                >
                  <option value="planted">{t.planted}</option>
                  <option value="harvested">{t.harvested}</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="block text-[9px] font-black text-green-600/50 uppercase tracking-widest">{t.age}</label>
                <div className={`h-9 flex items-center px-3 rounded-lg text-[10px] font-black border ${isDarkMode ? 'bg-green-500/10 border-green-500/20 text-green-400' : 'bg-green-500/5 border-green-100 text-green-600'}`}>
                  3 {t.daysOld}
                </div>
              </div>
            </div>

            {/* LATEST IMAGE & TREATMENT PANEL */}
            {selectedPoint.latest_image_url && (
              <div className={`p-4 rounded-xl border flex flex-col gap-3 ${isDarkMode ? 'bg-slate-800/50 border-slate-700/50' : 'bg-white/60 border-white/80 shadow-sm'}`}>
                <label className="block text-[9px] font-black text-green-600/50 uppercase tracking-widest">Son Tarama (YOLO Vision)</label>
                <div className="w-full h-36 rounded-lg overflow-hidden border relative group">
                  <img src={selectedPoint.latest_image_url} alt="Plant Scan" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
                  {selectedPoint.plant_stage === 'infected' && (
                    <div className="absolute top-2 right-2 px-2 py-1 bg-red-500 text-white text-[9px] font-black rounded-md shadow-lg animate-pulse">
                      HASTALIK TESPİTİ
                    </div>
                  )}
                </div>
                {selectedPoint.treatment_sequence_id && selectedPoint.plant_stage === 'infected' && (
                  <button
                    onClick={async () => {
                      try {
                        await axios.post(`/control/execute_sequence/${selectedPoint.treatment_sequence_id}`, {}, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
                        alert('AI Tedavi reçetesi robota gönderildi! 🚀');
                      } catch (err) { alert(`Hata: ${err.message}`); }
                    }}
                    className="w-full py-2.5 bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-400 hover:to-rose-500 text-white text-xs font-black rounded-lg shadow-[0_0_15px_rgba(239,68,68,0.3)] transition-all flex justify-center items-center gap-2 mt-1"
                  >
                    <span>🚑</span>
                    AI TEDAVİYİ UYGULA
                  </button>
                )}
              </div>
            )}

            {/* COORDINATES PANEL - FIXED SYMMETRY */}
            <div className={`p-4 rounded-xl border flex flex-col gap-4 ${isDarkMode ? 'bg-slate-800/50 border-slate-700/50' : 'bg-white/60 border-white/80 shadow-sm'}`}>
              <label className="block text-[9px] font-black text-green-600/50 uppercase tracking-widest">{t.coordinates} (mm)</label>
              <div className="grid grid-cols-3 gap-3">
                {/* X AXIS */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[9px] font-black text-slate-400 uppercase ml-1">x</span>
                  <div className={`h-11 flex items-center rounded-xl overflow-hidden border transition-all ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-green-50 shadow-sm'}`}>
                    <input 
                      type="number" 
                      value={Math.round(selectedPoint.x || 0)} 
                      onChange={(e) => setSelectedPoint({ ...selectedPoint, x: e.target.value })}
                      className={`w-full h-full bg-transparent px-3 font-mono text-xs font-black outline-none ${isDarkMode ? 'text-white' : 'text-green-900'}`} 
                    />
                  </div>
                </div>

                {/* Y AXIS */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[9px] font-black text-slate-400 uppercase ml-1">y</span>
                  <div className={`h-11 flex items-center rounded-xl overflow-hidden border transition-all ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-green-50 shadow-sm'}`}>
                    <input 
                      type="number" 
                      value={Math.round(selectedPoint.y || 0)} 
                      onChange={(e) => setSelectedPoint({ ...selectedPoint, y: e.target.value })}
                      className={`w-full h-full bg-transparent px-3 font-mono text-xs font-black outline-none ${isDarkMode ? 'text-white' : 'text-green-900'}`} 
                    />
                  </div>
                </div>

                {/* Z AXIS WITH INTEGRATED LOCK */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[9px] font-black text-slate-400 uppercase ml-1">z</span>
                  <div className={`relative h-11 flex items-center rounded-xl border transition-all overflow-hidden ${zUnlocked ? (isDarkMode ? 'bg-green-500/10 border-green-500/30' : 'bg-green-50 border-green-200 shadow-sm') : (isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-green-50 shadow-sm')}`}>
                    <input 
                      type="text" 
                      value={selectedPoint.z === undefined ? 0 : selectedPoint.z}
                      onChange={(e) => zUnlocked && setSelectedPoint({ ...selectedPoint, z: e.target.value })}
                      readOnly={!zUnlocked}
                      className={`w-full h-full bg-transparent px-3 font-mono text-xs font-black outline-none ${zUnlocked ? (isDarkMode ? 'text-white' : 'text-green-900') : 'text-slate-400'}`} 
                    />
                    <button 
                      onClick={() => setZUnlocked(!zUnlocked)} 
                      className={`absolute right-1 top-1 bottom-1 px-2 rounded-lg transition-all active:scale-90 flex items-center justify-center ${zUnlocked ? 'bg-green-600 text-white shadow-lg animate-pulse' : 'bg-slate-100 text-slate-400 hover:bg-slate-200'}`}
                    >
                      {zUnlocked ? (
                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 9.9-1" /></svg>
                      ) : (
                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                      )}
                    </button>
                  </div>
                </div>
              </div>
              
              <div className="grid grid-cols-2 gap-3 mt-1">
                <button 
                  onClick={() => { if (onGo) onGo({ x: selectedPoint.x, y: selectedPoint.y, z: zUnlocked ? Number(selectedPoint.z || 0) : coords.z }); }} 
                  className={`h-12 text-white font-black rounded-xl uppercase text-[11px] tracking-widest transition-all shadow-lg active:scale-95 flex items-center justify-center gap-2 ${isDarkMode ? 'bg-slate-700 hover:bg-slate-600' : 'bg-emerald-600 hover:bg-emerald-500'}`}
                >
                  {t.goTo || "GİT"}
                </button>
                <button 
                  onClick={handleSavePoint}
                  disabled={isSaving}
                  className={`h-12 text-white font-black rounded-xl uppercase text-[11px] tracking-widest transition-all shadow-lg active:scale-95 flex items-center justify-center gap-2 ${isSaving ? 'opacity-50 cursor-not-allowed bg-blue-400' : 'bg-blue-500 hover:bg-blue-400 shadow-blue-500/30'}`}
                >
                  {isSaving ? "..." : (t.save || "KAYDET")}
                </button>
              </div>
            </div>

            {/* RADIUS & DEPTH */}
            <div className={`p-4 rounded-xl border grid grid-cols-2 gap-4 ${isDarkMode ? 'bg-slate-800/50 border-slate-700/50' : 'bg-white/60 border-white/80 shadow-sm'}`}>
              <div className="flex flex-col gap-1.5">
                <label className="block text-[9px] font-black text-green-600/50 uppercase tracking-widest">{t.radius} (mm)</label>
                <div className={`h-9 flex items-center rounded-lg overflow-hidden border ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-green-50'}`}>
                  <input 
                    type="number" 
                    value={Math.round(selectedPoint.radius || 0)} 
                    onChange={(e) => setSelectedPoint({ ...selectedPoint, radius: e.target.value })}
                    className={`w-full h-full bg-transparent px-3 font-mono text-[11px] font-bold outline-none ${isDarkMode ? 'text-white' : 'text-green-900'}`} 
                  />
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <label className="block text-[9px] font-black text-green-600/50 uppercase tracking-widest">{t.depth} (mm)</label>
                <div className={`h-9 flex items-center rounded-lg overflow-hidden border ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-green-50'}`}>
                  <input 
                    type="number" 
                    value={Math.round(selectedPoint.depth || 5)} 
                    onChange={(e) => setSelectedPoint({ ...selectedPoint, depth: e.target.value })}
                    className={`w-full h-full bg-transparent px-3 font-mono text-[11px] font-bold outline-none ${isDarkMode ? 'text-white' : 'text-green-900'}`} 
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="absolute bottom-5 left-5 grid grid-cols-3 gap-3 bg-black/70 backdrop-blur-xl p-4 rounded-2xl border border-green-500/20 shadow-xl pointer-events-none z-10">
        {['X', 'Y', 'Z'].map(a => (
          <div key={a} className="bg-green-500/10 px-3 py-2 rounded-xl text-center">
            <p className="text-[9px] text-green-500 font-bold">{a}</p>
            <p className="text-white text-sm font-black font-mono">
              {Math.round(a === 'X' ? coords.x : a === 'Y' ? coords.y : coords.z)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
