import { Canvas, useFrame } from "@react-three/fiber";
import {
  OrbitControls,
  PerspectiveCamera,
  useGLTF,
  useTexture,
  Sky,
  Trail,
  Cylinder,
  Box,
  Extrude,
  Environment,
  ContactShadows,
  Plane,
  Detailed,
} from "@react-three/drei";
import { Suspense, useState, useEffect, useMemo, useRef, useCallback } from "react";
import * as THREE from "three";
import { DoubleSide, RepeatWrapping, Shape, Path as LinePath, BackSide } from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";

// ═══════════════════════════════════════════════════════════════════════════════
// OFFICIAL FARMBOT GENESIS CONFIG (from three_d_garden/config.ts)
// ═══════════════════════════════════════════════════════════════════════════════
const CFG = {
  sizePreset: "Genesis",
  botSizeX: 2720,
  botSizeY: 1230,
  botSizeZ: 500,
  bedWallThickness: 40,
  bedHeight: 300,
  ccSupportSize: 50,
  beamLength: 1500,
  columnLength: 500,
  zAxisLength: 1000,
  bedXOffset: 140,
  bedYOffset: 20,
  bedZOffset: 0,
  zGantryOffset: 140,
  bedWidthOuter: 1360,
  bedLengthOuter: 3000,
  legSize: 100,
  legsFlush: true,
  extraLegsX: 1,
  extraLegsY: 0,
  soilHeight: 500,
  bedBrightness: 8,
  soilBrightness: 12,
};

// ═══════════════════════════════════════════════════════════════════════════════
// HELPERS (from three_d_garden/helpers.ts)
// ═══════════════════════════════════════════════════════════════════════════════
const threeSpace = (position, max) => position - max / 2;
const zZero = CFG.columnLength + 40 - CFG.zGantryOffset; // = 500+40-140 = 400
const extrusionWidth = 20;
const utmRadius = 35;
const xTrackPadding = 280;

const TS = (pos, max) => threeSpace(pos, max);
const BXO = CFG.bedXOffset;
const BYO = CFG.bedYOffset;
const BLO = CFG.bedLengthOuter;
const BWO = CFG.bedWidthOuter;

const LIB_DIR = "/3D/lib/";

// ═══════════════════════════════════════════════════════════════════════════════
// TEXTURES
// ═══════════════════════════════════════════════════════════════════════════════
function useGrassTexture() {
  const tex = useTexture("/3D/textures/grass.avif");
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(200, 200);
  return tex;
}

function useWoodTexture(repeatX = 0.0003, repeatY = 0.003) {
  const tex = useTexture("/3D/textures/wood.avif");
  const cloned = useMemo(() => {
    const t = tex.clone();
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    return t;
  }, [tex, repeatX, repeatY]);
  return cloned;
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

// ═══════════════════════════════════════════════════════════════════════════════
// SVG SHAPE LOADER HOOK
// ═══════════════════════════════════════════════════════════════════════════════
function useSVGShapes() {
  const [shapes, setShapes] = useState({
    track: null,
    beam: null,
    column: null,
    zAxis: null,
  });

  useEffect(() => {
    const loader = new SVGLoader();

    // Track shape
    loader.load("/3D/shapes/track.svg", (svg) => {
      const smallCutout = SVGLoader.createShapes(svg.paths[0])[0];
      const largeCutout = SVGLoader.createShapes(svg.paths[1])[0];
      const outline = SVGLoader.createShapes(svg.paths[2])[0];
      outline.holes.push(smallCutout);
      outline.holes.push(largeCutout);
      setShapes((prev) => ({ ...prev, track: outline }));
    });

    // Beam shape
    loader.load("/3D/shapes/beam.svg", (svg) => {
      const outline = SVGLoader.createShapes(svg.paths[0])[0];
      for (let i = 1; i <= 5; i++) {
        const hole = SVGLoader.createShapes(svg.paths[i])[0];
        outline.holes.push(hole);
      }
      setShapes((prev) => ({ ...prev, beam: outline }));
    });

    // Column shape
    loader.load("/3D/shapes/column.svg", (svg) => {
      const outline = SVGLoader.createShapes(svg.paths[3])[0];
      for (let i = 0; i < 3; i++) {
        const hole = SVGLoader.createShapes(svg.paths[i])[0];
        outline.holes.push(hole);
      }
      setShapes((prev) => ({ ...prev, column: outline }));
    });

    // Z-Axis shape
    loader.load("/3D/shapes/z_axis.svg", (svg) => {
      const hole = SVGLoader.createShapes(svg.paths[1])[0];
      const outline = SVGLoader.createShapes(svg.paths[0])[0];
      outline.holes.push(hole);
      setShapes((prev) => ({ ...prev, zAxis: outline }));
    });
  }, []);

  return shapes;
}

// ═══════════════════════════════════════════════════════════════════════════════
// BED STRUCTURE (from three_d_garden/bed/bed.tsx)
// ═══════════════════════════════════════════════════════════════════════════════
const bedStructure2D = (botSize) => {
  const { x, y, thickness } = botSize;
  const shape = new Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0, y);
  shape.lineTo(x, y);
  shape.lineTo(x, 0);
  shape.lineTo(0, 0);

  const hole = new LinePath();
  hole.moveTo(thickness, thickness);
  hole.lineTo(thickness, y - thickness);
  hole.lineTo(x - thickness, y - thickness);
  hole.lineTo(x - thickness, thickness);
  hole.lineTo(thickness, thickness);
  shape.holes.push(hole);

  return shape;
};

function Bed() {
  const bedWood = useWoodTexture(0.0003, 0.003);
  const legWood = useWoodTexture(0.02, 0.05);
  const soil = useSoilTexture();

  const botSize = {
    x: BLO,
    y: BWO,
    z: CFG.botSizeZ,
    thickness: CFG.bedWallThickness,
  };
  const bedShape = useMemo(() => bedStructure2D(botSize), []);
  const bedColor = "#bbb"; // brightness 8

  // Leg positions (with extra center leg)
  const thickness = CFG.bedWallThickness;
  const legXPositions = useMemo(() => {
    const positions = [
      thickness + CFG.legSize / 2,
      BLO - CFG.legSize / 2 - thickness,
    ];
    if (CFG.extraLegsX > 0) {
      for (let i = 1; i <= CFG.extraLegsX; i++) {
        positions.push((BLO / (CFG.extraLegsX + 1)) * i);
      }
    }
    return positions.sort((a, b) => a - b);
  }, []);

  const legYPositions = [
    thickness + CFG.legSize / 2,
    BWO - CFG.legSize / 2 - thickness,
  ];

  return (
    <group name="bed-group">
      {/* Wooden Bed Frame */}
      <Extrude
        name="bed"
        castShadow
        receiveShadow
        args={[bedShape, { steps: 1, depth: CFG.bedHeight, bevelEnabled: false }]}
        position={[TS(0, BLO), TS(0, BWO), -CFG.bedHeight]}
      >
        <meshPhongMaterial map={bedWood} color={bedColor} side={DoubleSide} />
      </Extrude>

      {/* Bed underside */}
      <Plane
        name="bed-underside"
        args={[BLO, BWO]}
        castShadow
        position={[TS(BLO / 2, BLO), TS(BWO / 2, BWO), -CFG.bedHeight + 1]}
      >
        <meshPhongMaterial side={DoubleSide} shininess={0} color="black" />
      </Plane>

      {/* Soil Surface */}
      <mesh
        name="soil"
        receiveShadow
        position={[
          TS(BLO / 2, BLO),
          TS(BWO / 2, BWO),
          -CFG.bedHeight + CFG.soilHeight,
        ]}
        rotation={[0, 0, 0]}
      >
        <planeGeometry args={[BLO - thickness * 2, BWO - thickness * 2]} />
        <meshPhongMaterial
          map={soil}
          color="#fff"
          side={DoubleSide}
          shininess={0}
        />
      </mesh>

      {/* CC (Cable Carrier) Support beams on left side */}
      <Box
        name="lower-cc-support"
        castShadow
        receiveShadow
        args={[BLO / 2, CFG.ccSupportSize, CFG.ccSupportSize]}
        position={[
          TS(BLO / 4, BLO),
          TS(-CFG.ccSupportSize / 2, BWO),
          -Math.min(150, CFG.bedHeight / 2) - CFG.ccSupportSize / 2,
        ]}
      >
        <meshPhongMaterial map={legWood} color={bedColor} side={DoubleSide} />
      </Box>
      <Box
        name="upper-cc-support"
        castShadow
        receiveShadow
        args={[BLO / 2, CFG.ccSupportSize, CFG.ccSupportSize]}
        position={[
          TS((BLO * 3) / 4, BLO),
          TS(-CFG.ccSupportSize / 2, BWO),
          -50 - CFG.ccSupportSize / 2,
        ]}
      >
        <meshPhongMaterial map={legWood} color={bedColor} side={DoubleSide} />
      </Box>

      {/* Legs */}
      {legXPositions.map((lx, xi) =>
        legYPositions.map((ly, yi) => (
          <Box
            key={`leg-${xi}-${yi}`}
            name="bed-leg"
            castShadow
            receiveShadow
            args={[CFG.legSize, CFG.legSize, CFG.legsFlush ? CFG.bedHeight : CFG.bedHeight]}
            position={[
              TS(lx, BLO),
              TS(ly, BWO),
              -(CFG.legsFlush ? CFG.bedHeight : CFG.bedHeight) / 2 - (CFG.legsFlush ? 0 : CFG.bedHeight),
            ]}
          >
            <meshPhongMaterial map={legWood} color={bedColor} />
          </Box>
        ))
      )}
    </group>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// GROUND
// ═══════════════════════════════════════════════════════════════════════════════
function Ground() {
  const grass = useGrassTexture();
  return (
    <mesh
      rotation={[0, 0, 0]}
      position={[0, 0, -CFG.bedHeight - 5]}
      receiveShadow
    >
      <planeGeometry args={[80000, 80000]} />
      <meshStandardMaterial map={grass} roughness={1} />
    </mesh>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// GLB MESH LOADER (Safe)
// ═══════════════════════════════════════════════════════════════════════════════
function GLBPart({ url, nodeName, position, rotation, scale = 1000, color = "silver" }) {
  let result;
  try {
    result = useGLTF(url);
  } catch (e) {
    return null;
  }
  const { nodes, materials } = result;
  if (!nodes) return null;

  const geo = nodeName
    ? nodes[nodeName]?.geometry
    : nodes[Object.keys(nodes).find((k) => nodes[k]?.geometry)]?.geometry;

  if (!geo) return null;

  const mat = materials ? materials[Object.keys(materials)[0]] : null;

  return (
    <mesh
      geometry={geo}
      position={position}
      rotation={rotation}
      scale={typeof scale === "number" ? [scale, scale, scale] : scale}
      castShadow
    >
      {mat ? (
        <meshPhongMaterial color={color} side={DoubleSide} />
      ) : (
        <meshPhongMaterial color={color} side={DoubleSide} />
      )}
    </mesh>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// BOT ASSEMBLY (from three_d_garden/bot/bot.tsx - OFFICIAL GEOMETRY)
// ═══════════════════════════════════════════════════════════════════════════════
function BotAssembly({ botX, botY, botZ, svgShapes, waterActive }) {
  const aluminumTex = useAluminumTexture();
  const { track: trackShape, beam: beamShape, column: columnShape, zAxis: zAxisShape } = svgShapes;

  const x = botX;
  const y = botY;
  const z = botZ;

  const {
    botSizeX,
    botSizeY,
    botSizeZ,
    columnLength,
    zAxisLength,
    beamLength,
    zGantryOffset,
  } = CFG;

  const zDir = 1; // negativeZ = false

  // ─── TRACKS (X-axis rails) ────────────────────────────────────────────
  const TrackExtrusion = ({ index, trackY }) => {
    if (!trackShape) return null;
    const bedColumnYOffset = 0;
    return (
      <Extrude
        name={`track-${index}`}
        castShadow
        args={[trackShape, { steps: 1, depth: botSizeX + xTrackPadding, bevelEnabled: false }]}
        position={[
          TS(index === 0 ? botSizeX + xTrackPadding / 2 : -xTrackPadding / 2, BLO) + BXO,
          TS(trackY + (index === 0 ? 2.5 : 17.5), BWO),
          2,
        ]}
        rotation={[
          -Math.PI / 2,
          index === 0 ? -Math.PI / 2 : Math.PI / 2,
          0,
        ]}
      >
        <meshPhongMaterial color="white" map={aluminumTex} side={DoubleSide} />
      </Extrude>
    );
  };

  // ─── COLUMNS (vertical extrusions on each side) ───────────────────────
  const ColumnExtrusion = ({ index, colY }) => {
    if (!columnShape) return null;
    const bedColumnYOffset = 0;
    return (
      <Extrude
        name={`column-${index}`}
        castShadow
        args={[columnShape, { steps: 1, depth: columnLength, bevelEnabled: false }]}
        position={[
          TS(x - extrusionWidth - 12, BLO) + BXO,
          TS(colY + bedColumnYOffset, BWO),
          30,
        ]}
        rotation={[0, 0, Math.PI / 2]}
      >
        <meshPhongMaterial color="white" map={aluminumTex} side={DoubleSide} />
      </Extrude>
    );
  };

  // ─── GANTRY BEAM (horizontal beam across Y) ──────────────────────────
  const BeamExtrusion = () => {
    if (!beamShape) return null;
    return (
      <Extrude
        name="gantry-beam"
        castShadow
        args={[beamShape, { steps: 1, depth: beamLength, bevelEnabled: false }]}
        position={[
          TS(x - extrusionWidth - 12, BLO) + BXO,
          TS(-extrusionWidth + BWO, BWO),
          columnLength + 40,
        ]}
        rotation={[-Math.PI / 2, -Math.PI / 2, 0]}
      >
        <meshPhongMaterial color="white" map={aluminumTex} side={DoubleSide} />
      </Extrude>
    );
  };

  // ─── Z AXIS EXTRUSION ─────────────────────────────────────────────────
  const ZAxisExtrusion = () => {
    if (!zAxisShape) return null;
    return (
      <Extrude
        name="z-axis"
        castShadow
        args={[zAxisShape, { steps: 1, depth: zAxisLength, bevelEnabled: false }]}
        position={[
          TS(x, BLO) + BXO,
          TS(y + utmRadius, BWO) + BYO,
          zZero - zDir * z,
        ]}
        rotation={[0, 0, 0]}
      >
        <meshPhongMaterial color="white" map={aluminumTex} side={DoubleSide} />
      </Extrude>
    );
  };

  // ─── WATER PARTICLES ──────────────────────────────────────────────────
  const WaterParticles = () => {
    const groupRef = useRef();
    const particlesRef = useRef([]);
    const count = 30;

    useEffect(() => {
      particlesRef.current = Array.from({ length: count }, () => ({
        offset: Math.random() * Math.PI * 2,
        speed: 0.5 + Math.random() * 1.5,
        radius: 2 + Math.random() * 8,
        y: Math.random(),
      }));
    }, []);

    useFrame((_, delta) => {
      if (!groupRef.current || !waterActive) return;
      const children = groupRef.current.children;
      for (let i = 0; i < children.length; i++) {
        const p = particlesRef.current[i];
        if (!p) continue;
        p.y += delta * p.speed * 400;
        if (p.y > 300) p.y = 0;
        const angle = p.offset + p.y * 0.02;
        children[i].position.set(
          Math.cos(angle) * p.radius,
          Math.sin(angle) * p.radius,
          -p.y
        );
      }
    });

    if (!waterActive) return null;
    return (
      <group
        ref={groupRef}
        position={[
          TS(x + 11, BLO) + BXO,
          TS(y, BWO) + BYO,
          zZero - zDir * z - 20,
        ]}
      >
        {Array.from({ length: count }, (_, i) => (
          <mesh key={i}>
            <sphereGeometry args={[2, 4, 4]} />
            <meshBasicMaterial color="#3b82f6" transparent opacity={0.7} />
          </mesh>
        ))}
      </group>
    );
  };

  // Track Y positions
  const leftTrackY = 0 - extrusionWidth;
  const rightTrackY = BWO;

  return (
    <group name="FarmBot-Assembly">
      {/* ═══ X-AXIS TRACKS ═══ */}
      <TrackExtrusion index={0} trackY={leftTrackY} />
      <TrackExtrusion index={1} trackY={rightTrackY} />

      {/* ═══ BELT CLIPS (x-stop min/max) ═══ */}
      {[0, 1].map((index) => {
        const trackYB = index === 0 ? leftTrackY : rightTrackY;
        const bedColumnYOffset = 0;
        return (
          <group key={`belt-clips-${index}`}>
            <GLBPart
              url="/3D/models/belt_clip.glb"
              nodeName="Belt_Clip_-_Slim"
              position={[
                TS(-132, BLO) + BXO,
                TS(trackYB + 10 + bedColumnYOffset, BWO),
                2 + (index === 0 ? 0 : 5),
              ]}
              rotation={[0, index === 0 ? 0 : Math.PI, (index === 0 ? 1 : -1) * Math.PI / 2]}
            />
            <GLBPart
              url="/3D/models/belt_clip.glb"
              nodeName="Belt_Clip_-_Slim"
              position={[
                TS(botSizeX - 5 + xTrackPadding / 2, BLO) + BXO,
                TS(trackYB + 10 + bedColumnYOffset, BWO),
                2 + (index === 0 ? 5 : 0),
              ]}
              rotation={[0, index === 0 ? Math.PI : 0, (index === 0 ? 1 : -1) * Math.PI / 2]}
            />
          </group>
        );
      })}

      {/* ═══ GANTRY (moving along X) ═══ */}
      {[0, 1].map((index) => {
        const colY = index === 0 ? leftTrackY : rightTrackY;
        return (
          <group key={`gantry-side-${index}`}>
            {/* Column */}
            <ColumnExtrusion index={index} colY={colY} />

            {/* Gantry Wheel Plate (GLB) */}
            <GLBPart
              url="/3D/models/gantry_wheel_plate.glb"
              nodeName="Gantry_Wheel_Plate"
              position={[
                TS(x - 42, BLO) + BXO,
                TS(colY + (index === 0 ? 0 : extrusionWidth + 5) - 2 - (index === 0 ? 1 : 0), BWO),
                -30,
              ]}
              rotation={[0, 0, Math.PI / 2 + (index === 0 ? Math.PI : 0)]}
              scale={[1000, 1000 * (index === 0 ? -1 : 1), 1000]}
            />

            {/* Bracket (GLB) */}
            <GLBPart
              url={index === 0 ? "/3D/models/left_bracket.glb" : "/3D/models/right_bracket.glb"}
              nodeName={index === 0 ? "Left_Gantry_Corner_Bracket" : "Right_Gantry_Corner_Bracket"}
              position={[
                TS(x - extrusionWidth - 12, BLO) + BXO,
                TS(colY - (index === 0 ? 0 : 170), BWO),
                columnLength - 30,
              ]}
              rotation={[Math.PI / 2, Math.PI / 2, 0]}
            />

            {/* Horizontal Motor Housing (GLB) */}
            <GLBPart
              url="/3D/models/horizontal_motor_housing.glb"
              nodeName="75mm_Horizontal_Motor_Housing"
              position={[
                TS(x - 68, BLO) + BXO,
                TS(colY - (index === 0 ? 5 : -25), BWO),
                columnLength + 80,
              ]}
              rotation={[0, Math.PI, index === 0 ? 0 : Math.PI]}
            />

            {/* Motor Pulley */}
            <Cylinder
              name="motorPulley"
              args={[8, 8, 40]}
              position={[
                TS(x - 63, BLO) + BXO,
                TS(colY - (index === 0 ? 5 : -25), BWO),
                columnLength + 55,
              ]}
            >
              <meshPhongMaterial color="#999" />
            </Cylinder>
          </group>
        );
      })}

      {/* ═══ GANTRY BEAM ═══ */}
      <BeamExtrusion />

      {/* ═══ CROSS-SLIDE (GLB, moves along Y) ═══ */}
      <GLBPart
        url="/3D/models/cross_slide.glb"
        nodeName="Cross-Slide_Plate"
        position={[
          TS(x - 1.5, BLO) + BXO,
          TS(y + 5, BWO) + BYO,
          columnLength + 105,
        ]}
        rotation={[0, 0, Math.PI / 2]}
      />

      {/* ═══ Z-AXIS ═══ */}
      <ZAxisExtrusion />

      {/* Z-Axis Motor Mount (GLB) */}
      <GLBPart
        url="/3D/models/z_axis_motor_mount.glb"
        nodeName="Z-Axis_Motor_Mount"
        position={[
          TS(x + 5, BLO) + BXO,
          TS(y + utmRadius - 65, BWO) + BYO,
          zZero - zDir * z + zAxisLength - 80,
        ]}
        rotation={[0, 0, Math.PI]}
      />

      {/* Z Motor Housing (GLB) */}
      <GLBPart
        url="/3D/models/housing_vertical.glb"
        nodeName="80mm_Vertical_Motor_Housing"
        position={[
          TS(x + 4, BLO) + BXO,
          TS(y + utmRadius - 47, BWO) + BYO,
          zZero - zDir * z + zAxisLength - 80,
        ]}
        rotation={[0, 0, Math.PI]}
      />

      {/* Leadscrew */}
      <Cylinder
        name="leadscrew"
        args={[4, 4, zAxisLength - 200]}
        position={[
          TS(x + 6, BLO) + BXO,
          TS(y - 30, BWO) + BYO,
          zZero - zDir * z + zAxisLength / 2,
        ]}
        rotation={[Math.PI / 2, 0, 0]}
      >
        <meshPhongMaterial color="#555" />
      </Cylinder>

      {/* Shaft coupler */}
      <Cylinder
        name="shaftCoupler"
        args={[10, 10, 25]}
        position={[
          TS(x + 5, BLO) + BXO,
          TS(y - 30, BWO) + BYO,
          zZero - zDir * z + zAxisLength - 120 + 12.5,
        ]}
        rotation={[Math.PI / 2, 0, 0]}
      >
        <meshPhongMaterial color="silver" />
      </Cylinder>

      {/* Z-Stop Min/Max (GLB) */}
      <GLBPart
        url="/3D/models/z_stop.glb"
        nodeName="Z-Axis_Hardstop"
        position={[
          TS(x - 5, BLO) + BXO,
          TS(y + utmRadius + extrusionWidth / 2, BWO) + BYO,
          zZero - zDir * z - 30 + zGantryOffset,
        ]}
        rotation={[0, Math.PI / 2, 0]}
      />
      <GLBPart
        url="/3D/models/z_stop.glb"
        nodeName="Z-Axis_Hardstop"
        position={[
          TS(x - 5, BLO) + BXO,
          TS(y + utmRadius + extrusionWidth / 2, BWO) + BYO,
          zZero - zDir * z + botSizeZ + 140 + zGantryOffset,
        ]}
        rotation={[0, Math.PI / 2, 0]}
      />

      {/* ═══ UTM HEAD (GLB with Trail) ═══ */}
      <Trail
        width={500}
        length={100}
        color="#10b981"
        attenuation={(t) => Math.pow(t, 3)}
        decay={0.5}
      >
        <group
          name="UTM"
          position={[
            TS(x + 11, BLO) + BXO,
            TS(y, BWO) + BYO,
            zZero - zDir * z + 35 / 2 - 19,
          ]}
          rotation={[0, 0, Math.PI / 2]}
          scale={1000}
        >
          <GLBPart
            url="/3D/models/utm.glb"
            nodeName="M5_Barb"
            position={[0, 0, 0]}
            rotation={[0, 0, 0]}
            scale={1}
            color="#888"
          />
        </group>
      </Trail>

      {/* ═══ X-Axis CC Mount (GLB) ═══ */}
      <GLBPart
        url="/3D/models/x_axis_cc_mount.glb"
        nodeName="X-Axis_CC_Mount"
        position={[
          TS(x - 32, BLO) + BXO,
          TS(-12, BWO),
          -40,
        ]}
        rotation={[0, 0, Math.PI / 2]}
      />

      {/* ═══ VACUUM PUMP COVER (GLB) ═══ */}
      <GLBPart
        url="/3D/models/vacuum_pump_cover.glb"
        position={[
          TS(x + 12, BLO) + BXO,
          TS(y + 55, BWO) + BYO,
          zZero - zDir * z + 490,
        ]}
        rotation={[0, 0, Math.PI / 2]}
      />

      {/* ═══ CAMERA MOUNT (two halves GLB) ═══ */}
      <group
        name="camera"
        rotation={[Math.PI, 0, 0]}
        position={[
          TS(x + extrusionWidth + 3, BLO) + BXO,
          TS(y + utmRadius, BWO) + BYO,
          -(zZero - zDir * z - 140 + zGantryOffset + 20),
        ]}
      >
        <GLBPart
          url="/3D/models/camera_mount_half.glb"
          nodeName="Camera_Mount_Half"
          position={[0, 0, -40]}
          rotation={[0, 0, 0]}
        />
        <GLBPart
          url="/3D/models/camera_mount_half.glb"
          nodeName="Camera_Mount_Half"
          position={[0, 0, 0]}
          rotation={[0, Math.PI, 0]}
        />
      </group>

      {/* ═══ WATER FLOW ANIMATION ═══ */}
      <WaterParticles />
    </group>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// PLANTS
// ═══════════════════════════════════════════════════════════════════════════════
const PLANTS = [
  { x: 250, y: 250, r: 65, color: "#22c55e", h: 110, name: "Domates" },
  { x: 600, y: 400, r: 55, color: "#16a34a", h: 90, name: "Biber" },
  { x: 500, y: 900, r: 50, color: "#86efac", h: 70, name: "Marul" },
  { x: 1000, y: 300, r: 70, color: "#4ade80", h: 130, name: "Patlıcan" },
  { x: 1200, y: 800, r: 45, color: "#a3e635", h: 65, name: "Havuç" },
  { x: 1800, y: 500, r: 60, color: "#34d399", h: 100, name: "Kabak" },
  { x: 2000, y: 200, r: 50, color: "#6ee7b7", h: 80, name: "Fasulye" },
  { x: 2400, y: 700, r: 55, color: "#2dd4bf", h: 95, name: "Salatalık" },
];

function Plants() {
  const soilTop = -CFG.bedHeight + CFG.soilHeight;
  return (
    <group name="plants">
      {PLANTS.map((p, i) => (
        <group
          key={i}
          position={[
            TS(p.x + BXO, BLO),
            TS(p.y + BYO, BWO),
            soilTop,
          ]}
        >
          {/* Stem */}
          <Cylinder
            args={[3, 5, p.h, 6]}
            position={[0, 0, p.h / 2]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow
          >
            <meshStandardMaterial color="#166534" />
          </Cylinder>
          {/* Canopy */}
          <mesh position={[0, 0, p.h]} castShadow>
            <sphereGeometry args={[p.r * 0.4, 12, 12]} />
            <meshStandardMaterial color={p.color} roughness={0.8} />
          </mesh>
          {/* Leaves (small sphere clusters) */}
          {[0, 1, 2].map((li) => {
            const angle = (li / 3) * Math.PI * 2;
            const lr = p.r * 0.25;
            return (
              <mesh
                key={li}
                position={[
                  Math.cos(angle) * lr,
                  Math.sin(angle) * lr,
                  p.h * 0.7,
                ]}
                castShadow
              >
                <sphereGeometry args={[p.r * 0.2, 8, 8]} />
                <meshStandardMaterial color={p.color} roughness={0.9} />
              </mesh>
            );
          })}
        </group>
      ))}
    </group>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// ANIMATED BOT POSITION (smooth spring interpolation)
// ═══════════════════════════════════════════════════════════════════════════════
function AnimatedBot({ targetX, targetY, targetZ, svgShapes, waterActive }) {
  const ref = useRef({ x: 0, y: 0, z: 0 });
  const [pos, setPos] = useState({ x: 0, y: 0, z: 0 });

  useFrame((_, delta) => {
    const lerp = 1 - Math.pow(0.001, delta);
    ref.current.x += (targetX - ref.current.x) * lerp;
    ref.current.y += (targetY - ref.current.y) * lerp;
    ref.current.z += (targetZ - ref.current.z) * lerp;

    // Only re-render when position changes meaningfully
    if (
      Math.abs(ref.current.x - pos.x) > 0.5 ||
      Math.abs(ref.current.y - pos.y) > 0.5 ||
      Math.abs(ref.current.z - pos.z) > 0.5
    ) {
      setPos({ x: ref.current.x, y: ref.current.y, z: ref.current.z });
    }
  });

  return (
    <BotAssembly
      botX={pos.x}
      botY={pos.y}
      botZ={pos.z}
      svgShapes={svgShapes}
      waterActive={waterActive}
    />
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN SCENE
// ═══════════════════════════════════════════════════════════════════════════════
function FarmBotScene({ botX, botY, botZ, waterActive }) {
  const svgShapes = useSVGShapes();

  const camTarget = useMemo(
    () => [
      TS(BLO / 2, BLO) + BXO,
      TS(BWO / 2, BWO) + BYO,
      200,
    ],
    []
  );
  const camPos = useMemo(
    () => [
      TS(BLO / 2, BLO) + BXO + 2500,
      TS(BWO / 2, BWO) + BYO - 2800,
      2000,
    ],
    []
  );

  return (
    <>
      <Sky sunPosition={[10000, 8000, 5000]} />
      <ambientLight intensity={0.5} />
      <directionalLight
        position={[5000, -4000, 6000]}
        intensity={1.8}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-5000}
        shadow-camera-right={5000}
        shadow-camera-top={5000}
        shadow-camera-bottom={-5000}
      />
      <pointLight position={[-2000, 3000, 4000]} intensity={0.4} color="#87ceeb" />
      <hemisphereLight skyColor="#87ceeb" groundColor="#362907" intensity={0.3} />

      <Ground />
      <Bed />
      <Plants />

      <AnimatedBot
        targetX={botX}
        targetY={botY}
        targetZ={botZ}
        svgShapes={svgShapes}
        waterActive={waterActive}
      />

      <PerspectiveCamera
        makeDefault
        position={camPos}
        fov={40}
        near={10}
        far={100000}
        up={[0, 0, 1]}
      />
      <OrbitControls
        target={camTarget}
        enableDamping
        dampingFactor={0.15}
        maxPolarAngle={Math.PI / 2.05}
        minDistance={500}
        maxDistance={20000}
      />
      <ContactShadows
        opacity={0.4}
        scale={10000}
        blur={2.5}
        far={500}
        position={[0, 0, -CFG.bedHeight - 4]}
      />
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// LOADING SCREEN
// ═══════════════════════════════════════════════════════════════════════════════
function LoadingFallback() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950">
      <div className="relative">
        <div className="w-16 h-16 border-4 border-emerald-500/20 rounded-full animate-spin border-t-emerald-400" />
        <div className="absolute inset-0 w-16 h-16 border-4 border-transparent rounded-full animate-ping border-t-emerald-500/30" />
      </div>
      <p className="mt-6 text-emerald-400 text-xs font-mono tracking-[0.3em] uppercase animate-pulse">
        3D Digital Twin Yükleniyor...
      </p>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// EXPORT: MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════
export default function FarmBotVisualizer({ coords, waterActive = false }) {
  const [bot, setBot] = useState({ x: 0, y: 0, z: 0 });
  const [fps, setFps] = useState(0);

  useEffect(() => {
    if (coords) setBot(coords);
  }, [coords]);

  // FPS counter (external)
  const frameTimesRef = useRef([]);
  const handleCreated = useCallback(({ gl }) => {
    gl.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const animate = () => {
      const now = performance.now();
      frameTimesRef.current.push(now);
      // Keep last 60 frames
      while (
        frameTimesRef.current.length > 0 &&
        frameTimesRef.current[0] < now - 1000
      ) {
        frameTimesRef.current.shift();
      }
      setFps(frameTimesRef.current.length);
      requestAnimationFrame(animate);
    };
    animate();
  }, []);

  return (
    <div className="relative w-full h-[600px] bg-slate-950 rounded-[32px] overflow-hidden shadow-2xl border border-slate-700/50">
      {/* Glow effect */}
      <div className="absolute inset-0 rounded-[32px] pointer-events-none z-10"
        style={{
          boxShadow: "inset 0 0 60px rgba(16, 185, 129, 0.05), inset 0 1px 0 rgba(255,255,255,0.05)",
        }}
      />

      <Canvas shadows gl={{ antialias: true }} onCreated={handleCreated}>
        <Suspense fallback={null}>
          <FarmBotScene
            botX={bot.x}
            botY={bot.y}
            botZ={bot.z}
            waterActive={waterActive}
          />
        </Suspense>
      </Canvas>

      {/* Loading overlay (shown until Canvas mounts) */}
      <Suspense fallback={<LoadingFallback />}>
        <></>
      </Suspense>

      {/* ═══ HUD OVERLAY ═══ */}
      <div className="absolute top-5 left-5 pointer-events-none z-20">
        <div className="bg-black/70 backdrop-blur-xl px-5 py-3 rounded-2xl border border-emerald-500/20">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-emerald-400 text-[9px] font-mono font-black tracking-[0.25em] uppercase">
              Digital Twin Active
            </span>
          </div>
          <div className="text-[10px] font-mono text-slate-500">
            FarmBot Genesis v1.7 • {fps} FPS
          </div>
        </div>
      </div>

      {/* Position Display */}
      <div className="absolute bottom-5 left-5 pointer-events-none z-20">
        <div className="bg-black/70 backdrop-blur-xl p-4 rounded-2xl border border-emerald-500/20 font-mono">
          <div className="grid grid-cols-3 gap-4">
            {[
              { axis: "X", value: bot.x, color: "text-red-400", bg: "bg-red-500/10" },
              { axis: "Y", value: bot.y, color: "text-blue-400", bg: "bg-blue-500/10" },
              { axis: "Z", value: bot.z, color: "text-green-400", bg: "bg-green-500/10" },
            ].map(({ axis, value, color, bg }) => (
              <div key={axis} className={`${bg} rounded-xl px-3 py-2 text-center`}>
                <div className={`text-[9px] ${color} font-black tracking-widest mb-1`}>{axis}</div>
                <div className="text-white text-sm font-bold">{Math.round(value)}</div>
                <div className="text-slate-500 text-[8px]">mm</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Model Info */}
      <div className="absolute bottom-5 right-5 pointer-events-none z-20">
        <div className="bg-black/50 backdrop-blur-xl px-4 py-2 rounded-xl border border-slate-700/50">
          <div className="text-[9px] font-mono text-slate-500 space-y-0.5">
            <p>Bed: {BLO}×{BWO}mm</p>
            <p>Travel: {CFG.botSizeX}×{CFG.botSizeY}×{CFG.botSizeZ}mm</p>
          </div>
        </div>
      </div>

      {/* Top-right corner label */}
      <div className="absolute top-5 right-5 pointer-events-none z-20">
        <div className="bg-emerald-500/10 backdrop-blur-xl px-4 py-2 rounded-xl border border-emerald-500/20">
          <span className="text-emerald-400 text-[10px] font-black tracking-[0.15em]">
            🌱 GARDEN BED 3D
          </span>
        </div>
      </div>
    </div>
  );
}