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
        if(trackObj && beamObj && columnObj && zAxisObj) {
          setShapes({ track: trackObj, beam: beamObj, column: columnObj, zAxis: zAxisObj });
        }
      }
    } catch(err) {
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
function DigitalTwinEcosystem({ token }) {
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

    if (isWeed) {
      return (
        <mesh key={p.id} position={[x, y, -CFG.bedHeight + CFG.soilHeight + 5]} castShadow>
          <cylinderGeometry args={[r, r, 10, 8]} />
          <meshStandardMaterial color="#ef4444" />
        </mesh>
      );
    } 
    if (isPlant) {
      return (
        <mesh key={p.id} position={[x, y, -CFG.bedHeight + CFG.soilHeight + Math.max(10, r/2)]} castShadow>
          <sphereGeometry args={[r, 16, 16]} />
          <meshStandardMaterial color="#22c55e" />
        </mesh>
      );
    }
    return (
      <mesh key={p.id} position={[x, y, -CFG.bedHeight + CFG.soilHeight + 2]} castShadow>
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

function FarmBotScene({ botX, botY, botZ, waterActive, token }) {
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

      <DigitalTwinEcosystem token={token} />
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
  
  useEffect(() => { 
    if (coords && coords.x !== undefined) setBot(coords); 
  }, [coords]);

  return (
    <div className="relative w-full h-[600px] bg-slate-950 rounded-[32px] overflow-hidden shadow-2xl border border-slate-700/50">
      <ErrorBoundary>
        <Canvas shadows={{ type: THREE.PCFShadowMap }} gl={{ antialias: true }}>
          <Suspense fallback={<LoadingFallback />}>
            <FarmBotScene botX={bot.x} botY={bot.y} botZ={bot.z} waterActive={waterActive} token={token} />
          </Suspense>
        </Canvas>
      </ErrorBoundary>
      
      <div className="absolute top-5 left-5 bg-black/70 backdrop-blur-xl px-5 py-3 rounded-2xl border border-emerald-500/20 font-mono text-emerald-400 text-[10px] pointer-events-none">
          ● DIGITAL TWIN ACTIVE
      </div>
      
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