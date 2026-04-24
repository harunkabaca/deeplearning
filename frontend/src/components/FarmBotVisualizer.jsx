import { Canvas, useFrame } from "@react-three/fiber";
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

// DIGITAL TWIN DATA
function DigitalTwinEcosystem({ token, onSelectPoint }) {
  const [points, setPoints] = useState([]);
  useEffect(() => {
    if (!token) return;
    axios.get("https://my.farmbot.io/api/points", { headers: { Authorization: `Bearer ${token}` } })
      .then(res => setPoints(res.data))
      .catch(err => console.error("Failed to fetch points", err));
  }, [token]);

  const renderPoint = (p) => {
    const x = TS(p.x, BLO) + BXO;
    const y = TS(p.y, BWO) + BYO;
    const isWeed = p.pointer_type === "Weed";
    const isPlant = p.pointer_type === "Plant";
    const r = p.radius || 20;

    const eventHandlers = {
      onClick: (e) => { e.stopPropagation(); if(onSelectPoint) onSelectPoint(p); },
      onPointerOver: (e) => { e.stopPropagation(); document.body.style.cursor = 'pointer'; },
      onPointerOut: (e) => { e.stopPropagation(); document.body.style.cursor = 'default'; }
    };

    if (isWeed) {
      return (
        <mesh key={p.id} position={[x, y, -CFG.bedHeight + CFG.soilHeight + 5]} castShadow {...eventHandlers}>
          <cylinderGeometry args={[r, r, 10, 8]} />
          <meshStandardMaterial color="#ef4444" />
        </mesh>
      );
    }
    if (isPlant) {
      return (
        <mesh key={p.id} position={[x, y, -CFG.bedHeight + CFG.soilHeight + Math.max(10, r / 2)]} castShadow {...eventHandlers}>
          <sphereGeometry args={[r, 16, 16]} />
          <meshStandardMaterial color="#22c55e" />
        </mesh>
      );
    }
    return (
      <mesh key={p.id} position={[x, y, -CFG.bedHeight + CFG.soilHeight + 2]} castShadow {...eventHandlers}>
        <boxGeometry args={[20, 20, 20]} />
        <meshStandardMaterial color="#3b82f6" />
      </mesh>
    );
  };
  return <group name="FarmBot-Ecosystem">{points.map(renderPoint)}</group>;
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

function FarmBotScene({ botX, botY, botZ, waterActive, token, onSelectPoint }) {
  const shapes = useSVGShapes();
  const grass = useGrassTexture();
  const soil = useSoilTexture();

  return (
    <>
      <Sky sunPosition={[10000, 8000, 5000]} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[5000, -4000, 6000]} intensity={1.5} castShadow />

      <mesh rotation={[0, 0, 0]} position={[0, 0, -CFG.bedHeight - 5]} receiveShadow>
        <planeGeometry args={[80000, 80000]} /><meshStandardMaterial map={grass} />
      </mesh>

      <mesh position={[0, 0, -CFG.bedHeight + CFG.soilHeight]} receiveShadow>
        <planeGeometry args={[BLO, BWO]} /><meshStandardMaterial map={soil} />
      </mesh>

      <DigitalTwinEcosystem token={token} onSelectPoint={onSelectPoint} />
      <AnimatedBot targetX={botX} targetY={botY} targetZ={botZ} svgShapes={shapes} waterActive={waterActive} />

      <PerspectiveCamera makeDefault position={[TS(BLO / 2, BLO) + 2500, TS(BWO / 2, BWO) - 2800, 2000]} near={10} far={100000} fov={40} up={[0, 0, 1]} />
      <OrbitControls target={[TS(BLO / 2, BLO) + BXO, TS(BWO / 2, BWO) + BYO, 200]} enableDamping />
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

export default function FarmBotVisualizer({ coords, waterActive = false, token }) {
  const [bot, setBot] = useState({ x: 0, y: 0, z: 0 });
  const [selectedPoint, setSelectedPoint] = useState(null);

  useEffect(() => {
    if (coords && coords.x !== undefined) setBot(coords);
  }, [coords]);

  return (
    <div className="relative w-full h-full bg-slate-950 rounded-[32px] overflow-hidden shadow-2xl border border-slate-700/50">
      <ErrorBoundary>
        <Canvas shadows={{ type: THREE.PCFShadowMap }} gl={{ antialias: true }}>
          <Suspense fallback={<LoadingFallback />}>
            <FarmBotScene botX={bot.x} botY={bot.y} botZ={bot.z} waterActive={waterActive} token={token} onSelectPoint={setSelectedPoint} />
          </Suspense>
        </Canvas>
      </ErrorBoundary>

      <div className="absolute top-5 left-5 bg-black/70 backdrop-blur-xl px-5 py-3 rounded-2xl border border-emerald-500/20 font-mono text-emerald-400 text-[10px] pointer-events-none">
        ● DIGITAL TWIN ACTIVE
      </div>

      {selectedPoint && (
        <div className="absolute top-5 right-5 w-[380px] bg-[#1a291f] rounded-lg border border-[#2b3f32] shadow-2xl z-20 font-sans">
          
          {/* HEADER */}
          <div className="flex justify-between items-center p-4 border-b border-[#2b3f32]">
            <div className="flex items-center gap-3">
              <button onClick={() => setSelectedPoint(null)} className="text-white hover:text-gray-300">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
              </button>
              <h3 className="text-white font-bold text-[22px]" style={{ fontFamily: 'Georgia, serif' }}>
                 Edit {selectedPoint.name || selectedPoint.pointer_type === 'Plant' ? (selectedPoint.openfarm_slug ? selectedPoint.openfarm_slug.charAt(0).toUpperCase() + selectedPoint.openfarm_slug.slice(1) : 'Plant') : selectedPoint.pointer_type}
              </h3>
            </div>
            <button className="text-gray-400 hover:text-red-400">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
          
          <div className="p-3 flex flex-col gap-3 max-h-[500px] overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
            {/* PLANT TYPE */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3">
              <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">Plant Type</label>
              <div className="flex items-center gap-2 text-white text-sm underline decoration-gray-400 cursor-pointer hover:text-emerald-300">
                {selectedPoint.openfarm_slug ? selectedPoint.openfarm_slug.charAt(0).toUpperCase() + selectedPoint.openfarm_slug.slice(1) : selectedPoint.pointer_type}
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
              </div>
            </div>

            {/* STARTED / STATUS / AGE */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3 flex gap-4">
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">Started</label>
                <div className="flex items-center bg-white rounded-sm px-2 h-8">
                  <input type="text" value={new Date(selectedPoint.created_at || Date.now()).toLocaleDateString('tr-TR')} readOnly className="w-full bg-transparent text-black text-sm outline-none" />
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="black" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                </div>
              </div>
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">Status</label>
                <select className="w-full bg-white text-black h-8 rounded-sm text-sm outline-none px-1">
                  <option>{selectedPoint.plant_stage || "Planted"}</option>
                  <option>Planned</option>
                  <option>Harvested</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">Age</label>
                <div className="text-white text-sm mt-1">3 days old</div>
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
                  axios.post(`http://127.0.0.1:8000/move/absolute`, { x: selectedPoint.x, y: selectedPoint.y, z: 0, speed: 100 }).catch(() => {});
                }} className="bg-[#5a625e] hover:bg-[#6c7570] text-white text-[11px] font-bold h-full px-2 rounded-l-sm flex-1 whitespace-nowrap">
                  GO (X, Y)
                </button>
                <button className="bg-[#5a625e] hover:bg-[#6c7570] text-white h-full px-2 rounded-r-sm border-l border-[#444a47]">
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
                </button>
              </div>
            </div>

            {/* RADIUS DEPTH */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3 flex gap-4">
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">Radius (mm)</label>
                <input type="number" value={Math.round(selectedPoint.radius)} readOnly className="w-full bg-white text-black h-8 rounded-sm px-2 text-sm outline-none" />
              </div>
              <div className="flex-1">
                <label className="block text-[10px] font-bold text-gray-300 mb-1 uppercase">Depth (mm)</label>
                <input type="number" value={Math.round(selectedPoint.depth || 5)} readOnly className="w-full bg-[#e0e0e0] text-black h-8 rounded-sm px-2 text-sm outline-none cursor-not-allowed" />
              </div>
            </div>

            {/* WATER */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3 flex justify-between items-center">
              <label className="text-[10px] font-bold text-gray-300 uppercase">Water</label>
              <select className="w-48 bg-white text-black h-8 rounded-sm text-sm outline-none px-1">
                <option>None</option>
              </select>
            </div>
            
            {/* SPREAD */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3 flex justify-between items-center">
              <label className="text-[10px] font-bold text-gray-300 uppercase">Spread</label>
              <select className="w-48 bg-white text-black h-8 rounded-sm text-sm outline-none px-1">
                <option>None</option>
              </select>
            </div>

            {/* HEIGHT */}
            <div className="bg-[#24362a] border border-[#3a4e40] rounded-md p-3 flex justify-between items-center">
              <label className="text-[10px] font-bold text-gray-300 uppercase">Height</label>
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