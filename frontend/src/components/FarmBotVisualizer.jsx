import React, { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, Gltf, Grid } from '@react-three/drei';

const FarmBotVisualizer = ({ coords }) => {
  // mm -> Three.js birimi
  const xPos = coords.x * 0.001;
  const yPos = coords.y * 0.001;
  const zPos = coords.z * 0.001;

  // Matematiksel sabit (90 derece)
  const deg90 = Math.PI / 2;

  return (
    <div className="w-full h-[400px] bg-slate-900 rounded-[32px] overflow-hidden relative border border-slate-800 shadow-2xl">
      {/* İyileştirilmiş HUD Etiketi */}
      <div className="absolute top-5 left-5 z-10 pointer-events-none font-mono text-[11px] text-emerald-400 bg-black/50 p-3 rounded-2xl backdrop-blur-sm border border-emerald-900/50">
        <p className="font-black uppercase text-emerald-500 tracking-widest mb-1">Live Coordinates</p>
        <p>X: {coords.x}mm</p>
        <p>Y: {coords.y}mm</p>
        <p>Z: {coords.z}mm</p>
      </div>

      <Canvas 
        shadows={false} // ❌ Gölgeler kapalı (Performans için)
        gl={{ 
          antialias: false, // ❌ Kenar yumuşatma kapalı (FPS için)
          powerPreference: "high-performance" // ⚡ Ekran kartına yüklen
        }}
      >
        <Suspense fallback={null}>
          <PerspectiveCamera makeDefault position={[4, 4, 4]} fov={45} />
          
          {/* Temel ışıklar */}
          <ambientLight intensity={1} />
          <pointLight position={[5, 5, 5]} intensity={2} />

          <group position={[0, 0, 0]}>
            <Gltf 
              src="/assets/models/farmbot.glb" 
              scale={1} // Ölçeği 1'de tutuyoruz
              position={[xPos, yPos, zPos]} 
              // 🚀 MODELİ YATIRMA VE HİZALAMA
              // [X, Y, Z] -> X etrafında -90, Y etrafında 90 derece döndür
              rotation={[-deg90, 0, 0]} 
            />
          </group>

          {/* Hafif Izgara */}
          <Grid 
            infiniteGrid 
            fadeDistance={15} 
            cellColor="#334155" 
            sectionColor="#475569" 
            cellSize={0.5}
            sectionSize={1}
          />

          <OrbitControls 
          makeDefault 
          enableDamping={false} // Yumuşatmayı kapattık (FPS için)
          />
        </Suspense>
      </Canvas>
    </div>
  );
};

export default FarmBotVisualizer;