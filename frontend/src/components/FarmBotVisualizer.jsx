import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  OrbitControls,
  PerspectiveCamera,
  useGLTF,
  useTexture,
  Sky,
  Extrude,
  Html,
} from "@react-three/drei";
import React, { Suspense, useState, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { DoubleSide, RepeatWrapping } from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import axios from "axios";
import PlantsPanel from './Panels/PlantsPanel';
import WeedsPanel from './Panels/WeedsPanel';

// 🔴 ERROR BOUNDARY EKLENTİSİ (SİYAH EKRANIN SEBEBİNİ GÖSTERİR)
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
  tex.repeat.set(200, 200);
  return tex;
}
function useSoilTexture() {
  const tex = useTexture("/3D/textures/soil.avif");
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(0.003, 0.003);
  return tex;
}
function useAluminumTexture() {
  const tex = useTexture("/3D/textures/aluminum.avif");
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(0.01, 0.0003);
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
      <meshPhongMaterial color={color} side={DoubleSide} />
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
           <mesh>
             <circleGeometry args={[visualRadius, 32]} />
             <meshBasicMaterial color="#ef4444" transparent opacity={showWeedSpread ? 0.2 : 0} />
           </mesh>
           <mesh>
             <ringGeometry args={[visualRadius - 2, visualRadius, 32]} />
             <meshBasicMaterial color="#ef4444" transparent opacity={showWeedSpread ? 0.5 : 0.1} />
           </mesh>
           <Html center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
              <div className="w-6 h-6 rounded-full bg-red-950/90 border border-red-500 flex items-center justify-center text-[10px] shadow-xl">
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
    if (is2D) {
      return (
        <group key={p.id} position={[x, y, 5]} {...eventHandlers} scale={scale}>
           <mesh rotation={[0, 0, 0]}>
             <circleGeometry args={[visualRadius, 32]} />
             <meshBasicMaterial color="#10b981" transparent opacity={showPlantSpread ? 0.15 : 0} />
           </mesh>
           <mesh rotation={[0, 0, 0]}>
             <ringGeometry args={[visualRadius - 2, visualRadius, 32]} />
             <meshBasicMaterial color="#10b981" transparent opacity={showPlantSpread ? 0.4 : 0.1} />
           </mesh>
           <Html center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
              <div className="w-8 h-8 rounded-full bg-emerald-950/90 border-2 border-emerald-500 flex items-center justify-center text-sm shadow-xl">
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
            <meshStandardMaterial color="#10b981" transparent opacity={0.1} />
            <meshStandardMaterial color="#10b981" transparent opacity={0.25} wireframe />
          </mesh>
        )}

        <mesh position={[0, 0, Math.max(5, r / 4)]}>
          <sphereGeometry args={[Math.max(4, r / 4), 16, 16]} />
          <meshStandardMaterial color="#22c55e" />
        </mesh>
        <Html center position={[0, 0, Math.max(15, r / 2 + 10)]} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <div className="w-8 h-8 rounded-full bg-emerald-950/90 border-2 border-emerald-500 flex items-center justify-center text-sm shadow-xl" title={p.openfarm_slug}>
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
      <mesh position={[0, 0, 2]}>
        <boxGeometry args={[20, 20, 20]} />
        <meshStandardMaterial color="#3b82f6" />
      </mesh>
    </group>
  );
}

// DIGITAL TWIN DATA
function DigitalTwinEcosystem({ token, onSelectPoint, refreshTrigger, showPlantSpread, showWeedSpread, selectedPoint, is2D }) {
  const [points, setPoints] = useState([]);
  useEffect(() => {
    if (!token) return;
    axios.get("https://my.farmbot.io/api/points", { headers: { Authorization: `Bearer ${token}` } })
      .then(res => setPoints(res.data))
      .catch(err => console.error("Failed to fetch points", err));
  }, [token, refreshTrigger]);

  return <group name="FarmBot-Ecosystem">{points.map(p => <PointItem key={p.id} p={p} baseZ={-CFG.bedHeight + CFG.soilHeight} onSelectPoint={onSelectPoint} showPlantSpread={showPlantSpread} showWeedSpread={showWeedSpread} selectedPoint={selectedPoint} is2D={is2D} />)}</group>;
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

// BOT ASSEMBLY
function BotAssembly({ botX, botY, botZ, svgShapes, waterActive }) {
  const aluminumTex = useAluminumTexture();
  const { track: trackShape, beam: beamShape, column: columnShape, zAxis: zAxisShape } = svgShapes;
  const { botSizeX, columnLength, zAxisLength, beamLength, zGantryOffset } = CFG;

  const WaterParticles = () => {
    const groupRef = useRef();
    const particlesRef = useRef([]);
    const timer = useMemo(() => new SimpleTimer(), []);

    useEffect(() => {
      particlesRef.current = Array.from({ length: 30 }, () => ({
        offset: Math.random() * Math.PI * 2,
        speed: 0.5 + Math.random() * 1.5,
        radius: 2 + Math.random() * 8,
        y: Math.random() * 300,
      }));
    }, []);

    useFrame(() => {
      if (!groupRef.current || !waterActive) return;
      timer.update();
      const delta = timer.getDelta();
      groupRef.current.children.forEach((child, i) => {
        const p = particlesRef.current[i];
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
    <group name="FarmBot-Hierarchy">
      {[0, 1].map(i => (
        <group key={i}>
          {trackShape && (
            <Extrude args={[trackShape, { steps: 1, depth: botSizeX + xTrackPadding, bevelEnabled: false }]} position={[TS(i === 0 ? botSizeX + xTrackPadding / 2 : -xTrackPadding / 2, BLO) + BXO, TS(i === 0 ? -extrusionWidth : BWO, BWO) + (i === 0 ? 2.5 : 17.5), 2]} rotation={[-Math.PI / 2, i === 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
              <meshPhongMaterial color="white" map={aluminumTex} side={DoubleSide} />
            </Extrude>
          )}
        </group>
      ))}

      <group name="Gantry-X" position={[botX || 0, 0, 0]}>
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
            <meshPhongMaterial color="white" map={aluminumTex} />
          </Extrude>
        )}

        <group name="CrossSlide-Y" position={[0, botY || 0, 0]}>
          <GLBPart url="/3D/models/cross_slide.glb" position={[TS(-1.5, BLO) + BXO, TS(5, BWO) + BYO, columnLength + 105]} rotation={[0, 0, Math.PI / 2]} />
          <group name="ZAxis-Z" position={[0, utmRadius, (botZ || 0)]}>
            {zAxisShape && <Extrude args={[zAxisShape, { steps: 1, depth: zAxisLength, bevelEnabled: false }]} position={[TS(0, BLO) + BXO, TS(0, BWO) + BYO, zZero]}><meshPhongMaterial color="white" map={aluminumTex} /></Extrude>}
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

function AnimatedBot({ targetX, targetY, targetZ, svgShapes, waterActive }) {
  const ref = useRef({ x: 0, y: 0, z: 0 });
  const [pos, setPos] = useState({ x: 0, y: 0, z: 0 });
  const timer = useMemo(() => new SimpleTimer(), []);

  useFrame(() => {
    timer.update();
    const delta = timer.getDelta();
    const lerp = 1 - Math.pow(0.001, delta);
    ref.current.x += ((targetX || 0) - ref.current.x) * lerp;
    ref.current.y += ((targetY || 0) - ref.current.y) * lerp;
    ref.current.z += ((targetZ || 0) - ref.current.z) * lerp;
    setPos({ x: ref.current.x, y: ref.current.y, z: ref.current.z });
  });

  return <BotAssembly botX={pos.x} botY={pos.y} botZ={pos.z} svgShapes={svgShapes} waterActive={waterActive} />;
}

function FarmBotScene({ botX, botY, botZ, waterActive, token, onSelectPoint, refreshTrigger, showPlantSpread, showWeedSpread, selectedPoint, is2D, isDarkMode }) {
  const shapes = useSVGShapes();
  const grass = useGrassTexture();
  const soil = useSoilTexture();

  const BLO = CFG.bedLengthOuter;
  const BWO = CFG.bedWidthOuter;
  const BXO = CFG.bedXOffset;
  const BYO = CFG.bedYOffset;

  const centerX = TS(BLO / 2, BLO) + BXO;
  const centerY = TS(BWO / 2, BWO) + BYO;

  return (
    <>
      <CameraManager is2D={is2D} centerX={centerX} centerY={centerY} />
      <Sky sunPosition={[10000, 8000, 5000]} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[5000, -4000, 6000]} intensity={1.5} castShadow />

      <mesh rotation={[0, 0, 0]} position={[0, 0, is2D ? -2 : -CFG.bedHeight - 5]} receiveShadow>
        <planeGeometry args={[80000, 80000]} /><meshStandardMaterial color={is2D ? (isDarkMode ? "#020617" : "#f8fafc") : "white"} map={is2D ? null : grass} />
      </mesh>

      <mesh position={[0, 0, is2D ? 0 : -CFG.bedHeight + CFG.soilHeight]} receiveShadow>
        <planeGeometry args={[BLO, BWO]} />
        <meshStandardMaterial color={is2D ? (isDarkMode ? "#1e293b" : "#e2e8f0") : "white"} map={is2D ? null : soil} />
      </mesh>
      
      {is2D && (
         <gridHelper args={[BLO, 20, isDarkMode ? "#334155" : "#cbd5e1", isDarkMode ? "#1e293b" : "#f1f5f9"]} rotation={[Math.PI / 2, 0, 0]} position={[centerX, centerY, 1]} />
      )}

      <DigitalTwinEcosystem token={token} onSelectPoint={onSelectPoint} refreshTrigger={refreshTrigger} showPlantSpread={showPlantSpread} showWeedSpread={showWeedSpread} selectedPoint={selectedPoint} is2D={is2D} />
      
      {is2D ? (
        <group position={[TS(botX, BLO) + BXO, TS(botY, BWO) + BYO, 15]}>
           {/* 2D Bot Indicator - More Prominent Crosshair Style */}
           <mesh>
             <circleGeometry args={[60, 32]} />
             <meshBasicMaterial color="#10b981" transparent opacity={0.3} />
           </mesh>
           <mesh>
             <ringGeometry args={[55, 65, 32]} />
             <meshBasicMaterial color="#10b981" />
           </mesh>
           <mesh>
             <ringGeometry args={[75, 80, 32]} />
             <meshBasicMaterial color="#10b981" transparent opacity={0.4} />
           </mesh>
           <pointLight color="#10b981" intensity={2} distance={200} />
        </group>
      ) : (
        <AnimatedBot targetX={botX} targetY={botY} targetZ={botZ} svgShapes={shapes} waterActive={waterActive} />
      )}

      <PerspectiveCamera makeDefault position={[centerX + 2500, centerY - 2800, 2000]} near={10} far={100000} fov={40} up={[0, 0, 1]} />
      <OrbitControls makeDefault target={[centerX, centerY, is2D ? 0 : 200]} enableDamping />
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

export default function FarmBotVisualizer({ coords, waterActive = false, token, refreshTrigger, onGo, activePanel, onPanelClose, t, isDarkMode }) {
  const [bot, setBot] = useState({ x: 0, y: 0, z: 0 });
  const [selectedPoint, setSelectedPoint] = useState(null);
  const [showPlantSpread, setShowPlantSpread] = useState(false);
  const [showWeedSpread, setShowWeedSpread] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [is2D, setIs2D] = useState(false);

  useEffect(() => {
    if (coords && coords.x !== undefined) setBot(coords);
  }, [coords]);

  return (
    <div className="relative w-full h-full bg-slate-950 rounded-[32px] overflow-hidden shadow-2xl border border-slate-700/50">
      <ErrorBoundary>
        <Canvas shadows={{ type: THREE.PCFShadowMap }} gl={{ antialias: true }}>
          <Suspense fallback={<LoadingFallback />}>
            <FarmBotScene botX={bot.x} botY={bot.y} botZ={bot.z} waterActive={waterActive} token={token} onSelectPoint={setSelectedPoint} refreshTrigger={refreshTrigger} showPlantSpread={showPlantSpread} showWeedSpread={showWeedSpread} selectedPoint={selectedPoint} is2D={is2D} isDarkMode={isDarkMode} />
          </Suspense>
        </Canvas>

        {activePanel === 'plants' && (
            <div className="absolute top-0 right-0 h-full w-[350px] z-20 animate-in slide-in-from-right duration-300">
                <PlantsPanel isOpen={true} onClose={onPanelClose} token={token} currentCoords={bot} isFloating={true} t={t} />
            </div>
        )}

        {activePanel === 'weeds' && (
            <div className="absolute top-0 right-0 h-full w-[350px] z-20 animate-in slide-in-from-right duration-300">
                <WeedsPanel isOpen={true} onClose={onPanelClose} token={token} currentCoords={bot} isFloating={true} t={t} />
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
             className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-xl border ${isSettingsOpen ? 'bg-emerald-500 text-white border-emerald-400' : 'bg-black/60 text-emerald-400 border-emerald-500/30 hover:bg-black/80'}`}
           >
             <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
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
      </div>

      <div className="absolute bottom-5 right-5 z-10 flex p-1 bg-black/60 backdrop-blur-xl rounded-2xl border border-slate-700 shadow-2xl">
        <button
          onClick={() => setIs2D(false)}
          className={`px-8 py-3 rounded-xl font-black text-sm transition-all ${!is2D ? 'bg-emerald-500 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
        >
          3D
        </button>
        <button
          onClick={() => setIs2D(true)}
          className={`px-8 py-3 rounded-xl font-black text-sm transition-all ${is2D ? 'bg-emerald-500 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
        >
          2D
        </button>
      </div>

      {selectedPoint && (
        <div className="absolute top-5 right-5 w-[380px] bg-[#1a291f] rounded-lg border border-[#2b3f32] shadow-2xl z-[9999] font-sans">

          {/* HEADER */}
          <div className="flex justify-between items-center p-4 border-b border-[#2b3f32]">
            <div className="flex items-center gap-3">
              <button onClick={() => setSelectedPoint(null)} className="text-white hover:text-gray-300">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
              </button>
              <h3 className="text-white font-bold text-[22px]" style={{ fontFamily: 'Georgia, serif' }}>
                Edit {selectedPoint.name || selectedPoint.pointer_type === 'Plant' ? (selectedPoint.openfarm_slug ? selectedPoint.openfarm_slug.charAt(0).toUpperCase() + selectedPoint.openfarm_slug.slice(1) : 'Plant') : selectedPoint.pointer_type}
              </h3>
            </div>
            <button className="text-gray-400 hover:text-red-400">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
            </button>
          </div>

          <div className="p-3 flex flex-col gap-3 max-h-[500px] overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
            {/* PLANT TYPE */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3">
              <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">{t.plantType}</label>
              <div className="flex items-center gap-2 text-white text-sm underline decoration-gray-400 cursor-pointer hover:text-emerald-300">
                {(() => {
                   const slug = (selectedPoint.openfarm_slug || "").toLowerCase();
                   const name = (selectedPoint.name || "").toLowerCase();
                   return t.plantNames[slug] || t.plantNames[name] || selectedPoint.name || selectedPoint.openfarm_slug;
                })()}
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
              </div>
            </div>

            {/* STARTED / STATUS / AGE */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3 flex gap-4">
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">{t.started}</label>
                <div className="flex items-center bg-white rounded-sm px-2 h-8">
                  <input type="text" value={new Date(selectedPoint.created_at || Date.now()).toLocaleDateString()} readOnly className="w-full bg-transparent text-black text-sm outline-none" />
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                </div>
              </div>
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">{t.status}</label>
                <select className="w-full bg-white text-black h-8 rounded-sm text-sm outline-none px-1">
                  <option>{selectedPoint.plant_stage === 'planted' ? t.planted : selectedPoint.plant_stage === 'planned' ? t.planned : selectedPoint.plant_stage === 'harvested' ? t.harvested : selectedPoint.plant_stage || t.planted}</option>
                  <option value="planned">{t.planned}</option>
                  <option value="harvested">{t.harvested}</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">{t.age}</label>
                <div className="text-white text-sm mt-1">3 {t.daysOld}</div>
              </div>
            </div>

            {/* X Y Z */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3 flex gap-3 items-end">
              <div className="w-16">
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">X (mm)</label>
                <input type="number" value={Math.round(selectedPoint.x)} readOnly className="w-full bg-white text-black h-8 rounded-sm px-2 text-sm outline-none" />
              </div>
              <div className="w-16">
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">Y (mm)</label>
                <input type="number" value={Math.round(selectedPoint.y)} readOnly className="w-full bg-white text-black h-8 rounded-sm px-2 text-sm outline-none" />
              </div>
              <div className="w-16">
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">Z (mm) <span className="rounded-full border border-gray-400 text-gray-400 text-[8px] px-1 ml-0.5">?</span></label>
                <input type="number" value={Math.round(selectedPoint.z || 0)} readOnly className="w-full bg-[#e0e0e0] text-black h-8 rounded-sm px-2 text-sm outline-none cursor-not-allowed" />
              </div>
              <div className="flex flex-1 items-center h-8">
                <button onClick={() => {
                  if (onGo) onGo({ x: selectedPoint.x, y: selectedPoint.y, z: bot.z });
                }} className="bg-[#5a625e] hover:bg-[#6c7570] text-white text-[11px] font-bold h-full px-2 rounded-l-sm flex-1 whitespace-nowrap transition-colors">
                  {t.goXY}
                </button>
                <button className="bg-[#5a625e] hover:bg-[#6c7570] text-white h-full px-2 rounded-r-sm border-l border-[#444a47]">
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
                </button>
              </div>
            </div>

            {/* RADIUS DEPTH */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3 flex gap-4">
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">{t.radius} (mm)</label>
                <input type="number" value={Math.round(selectedPoint.radius)} readOnly className="w-full bg-white text-black h-8 rounded-sm px-2 text-sm outline-none" />
              </div>
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">{t.depth} (mm)</label>
                <input type="number" value={Math.round(selectedPoint.depth || 5)} readOnly className="w-full bg-[#e0e0e0] text-black h-8 rounded-sm px-2 text-sm outline-none cursor-not-allowed" />
              </div>
            </div>

            {/* WATER */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3 flex justify-between items-center">
              <label className="text-[10px] font-bold text-gray-300 uppercase">{t.water}</label>
              <select className="w-48 bg-white text-black h-8 rounded-sm text-sm outline-none px-1">
                <option>{t.none}</option>
              </select>
            </div>

            {/* SPREAD */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3 flex justify-between items-center">
              <label className="text-[10px] font-bold text-gray-300 uppercase">{t.spread}</label>
              <select className="w-48 bg-white text-black h-8 rounded-sm text-sm outline-none px-1">
                <option>{t.none}</option>
              </select>
            </div>

            {/* HEIGHT */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3 flex justify-between items-center">
              <label className="text-[10px] font-bold text-gray-300 uppercase">{t.height}</label>
              <select className="w-48 bg-white text-black h-8 rounded-sm text-sm outline-none px-1">
                <option>None</option>
              </select>
            </div>

          </div>
        </div>
      )}

      <div className="absolute bottom-5 left-5 grid grid-cols-3 gap-3 bg-black/70 backdrop-blur-xl p-4 rounded-2xl border border-emerald-500/20 shadow-xl pointer-events-none z-10">
        {['X', 'Y', 'Z'].map(a => (
          <div key={a} className="bg-emerald-500/10 px-3 py-2 rounded-xl text-center">
            <p className="text-[9px] text-emerald-500 font-bold">{a}</p>
            <p className="text-white text-sm font-bold">
              {Math.round(a === 'X' ? bot.x : a === 'Y' ? bot.y : bot.z)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}