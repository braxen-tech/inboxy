"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { TEMPLATE_TRAITS, type SiteTemplate } from "@/lib/store-theme";

/**
 * The hero's 3D piece. Loaded only on desktop, only when visible and never with prefers-reduced-motion
 * (see CreatorHero3D). No textures or HDR files: everything is generated, so nothing extra downloads.
 */

/** Smaller when it sits on the portrait's corner, full size when it is the hero's only image. */
const withPhotoScale = (offset: [number, number, number]) => (offset[0] === 0 && offset[1] === 0 ? 1 : 0.5);

function usePointer() {
  const { pointer } = useThree();
  return pointer;
}

/** Editorial: a slow, liquid sculpture lit like a studio object. */
function Sculpture({ color, offset }: { color: string; offset: [number, number, number] }) {
  const ref = useRef<THREE.Mesh>(null);
  const pointer = usePointer();
  useFrame((_, dt) => {
    if (!ref.current) return;
    ref.current.rotation.y += dt * 0.12;
    ref.current.rotation.x = THREE.MathUtils.lerp(ref.current.rotation.x, pointer.y * 0.3, 0.04);
    ref.current.rotation.z = THREE.MathUtils.lerp(ref.current.rotation.z, -pointer.x * 0.2, 0.04);
  });
  return (
    <Float speed={1.1} rotationIntensity={0.25} floatIntensity={0.7}>
      <mesh ref={ref} position={offset} scale={withPhotoScale(offset)}>
        <torusKnotGeometry args={[0.9, 0.32, 220, 32, 2, 3]} />
        <meshPhysicalMaterial color={color} roughness={0.22} metalness={0.35} clearcoat={1} clearcoatRoughness={0.15} />
      </mesh>
    </Float>
  );
}

/** Noite: a full-bleed glow shader inside the hero that follows the pointer. */
function Glow({ color }: { color: string }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const { viewport } = useThree();
  const pointer = usePointer();
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uMouse: { value: new THREE.Vector2(0, 0) },
      uColor: { value: new THREE.Color(color) },
    }),
    [color],
  );
  useFrame((_, dt) => {
    if (!mat.current) return;
    mat.current.uniforms.uTime.value += dt;
    mat.current.uniforms.uMouse.value.lerp(new THREE.Vector2(pointer.x, pointer.y), 0.05);
  });
  return (
    <mesh scale={[viewport.width, viewport.height, 1]}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial
        ref={mat}
        transparent
        uniforms={uniforms}
        vertexShader={`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`}
        fragmentShader={`
          uniform float uTime; uniform vec2 uMouse; uniform vec3 uColor; varying vec2 vUv;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
          float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
            return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
          void main(){
            vec2 uv = vUv; vec2 m = uMouse * .5 + .5;
            float n = noise(uv * 3. + uTime * .08) * .6 + noise(uv * 7. - uTime * .05) * .4;
            float d = distance(uv, m);
            float glow = smoothstep(.55, 0., d) * .9 + n * .35;
            float ring = smoothstep(.02, 0., abs(distance(uv, vec2(.72,.42)) - .26 - sin(uTime*.4)*.02)) * .35;
            vec3 col = uColor * (glow + ring);
            gl_FragColor = vec4(col, clamp(glow + ring, 0., .85));
          }`}
      />
    </mesh>
  );
}

/** Estúdio: playful rounded blocks in the brand color, tumbling slowly. */
function Blocks({ color, offset }: { color: string; offset: [number, number, number] }) {
  const group = useRef<THREE.Group>(null);
  const pointer = usePointer();
  const base = useMemo(() => new THREE.Color(color), [color]);
  const light = useMemo(() => base.clone().lerp(new THREE.Color("#ffffff"), 0.55), [base]);
  const dark = useMemo(() => base.clone().lerp(new THREE.Color("#1a1023"), 0.45), [base]);
  useFrame((_, dt) => {
    if (!group.current) return;
    group.current.rotation.y += dt * 0.15;
    group.current.rotation.x = THREE.MathUtils.lerp(group.current.rotation.x, pointer.y * 0.35, 0.05);
  });
  const items: { pos: [number, number, number]; size: number; c: THREE.Color; r: number }[] = [
    { pos: [0, 0, 0], size: 1.5, c: base, r: 0.3 },
    { pos: [1.5, 1.0, -0.6], size: 0.7, c: light, r: 0.2 },
    { pos: [-1.4, -0.9, 0.4], size: 0.8, c: dark, r: 0.25 },
    { pos: [-1.2, 1.2, -0.8], size: 0.45, c: light, r: 0.15 },
    { pos: [1.3, -1.2, 0.6], size: 0.5, c: base, r: 0.18 },
  ];
  return (
    <group ref={group} scale={0.72} position={offset}>
      {items.map((it, i) => (
        <Float key={i} speed={1 + i * 0.3} rotationIntensity={1.2} floatIntensity={1.1}>
          <RoundedBox args={[it.size, it.size, it.size]} radius={it.size * 0.22} smoothness={6} position={it.pos} rotation={[i, i * 0.6, 0]}>
            <meshStandardMaterial color={it.c} roughness={0.35} metalness={0.1} />
          </RoundedBox>
        </Float>
      ))}
    </group>
  );
}

export default function HeroScene({ template, color, withPhoto }: { template: SiteTemplate; color: string; withPhoto: boolean }) {
  const scene = TEMPLATE_TRAITS[template].scene3d;
  // With a portrait on the right, the object peeks out from the photo's lower-left corner instead of hiding behind it.
  const offset: [number, number, number] = withPhoto ? (scene === "sculpture" ? [0.1, -1.35, 0] : [-0.6, -1.25, 0]) : [0, 0, 0];
  const ortho = scene === "glow";
  return (
    <Canvas
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={ortho ? { position: [0, 0, 5], fov: 50 } : { position: [0, 0, 6], fov: 40 }}
      style={{ pointerEvents: "none" }}
    >
      <ambientLight intensity={scene === "blocks" ? 0.8 : 0.5} />
      <directionalLight position={[4, 5, 6]} intensity={2.2} />
      <directionalLight position={[-5, -2, -4]} intensity={0.8} color="#b9c4ff" />
      {scene === "sculpture" && <Sculpture color={color} offset={offset} />}
      {scene === "glow" && <Glow color={color} />}
      {scene === "blocks" && <Blocks color={color} offset={offset} />}
    </Canvas>
  );
}
