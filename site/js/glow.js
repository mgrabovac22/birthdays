import * as THREE from "three";

// Pixels per world unit at distance 1; the scene updates it on resize so point sprites keep their size.
export const pointScale = { value: 900 };
export const glowClock = { value: 0 };

const outputChunk = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

let glowMap;
let flareMap;

function canvasTexture(size, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d"), size);
  return new THREE.CanvasTexture(canvas);
}

export function glowTexture() {
  glowMap ??= canvasTexture(128, (context, size) => {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(.12, "rgba(255,255,255,.62)");
    gradient.addColorStop(.36, "rgba(255,255,255,.17)");
    gradient.addColorStop(.7, "rgba(255,255,255,.04)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  });
  return glowMap;
}

export function flareTexture() {
  flareMap ??= canvasTexture(256, (context, size) => {
    context.translate(size / 2, size / 2);
    for (const [angle, length, thickness] of [[0, .5, .022], [Math.PI / 2, .5, .022], [Math.PI / 4, .22, .012], [-Math.PI / 4, .22, .012]]) {
      context.save();
      context.rotate(angle);
      const gradient = context.createLinearGradient(-size * length, 0, size * length, 0);
      gradient.addColorStop(0, "rgba(255,255,255,0)");
      gradient.addColorStop(.5, "rgba(255,255,255,1)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      context.fillStyle = gradient;
      context.beginPath();
      context.ellipse(0, 0, size * length, size * thickness, 0, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    const core = context.createRadialGradient(0, 0, 0, 0, 0, size * .16);
    core.addColorStop(0, "rgba(255,255,255,1)");
    core.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = core;
    context.fillRect(-size / 2, -size / 2, size, size);
  });
  return flareMap;
}

export function glowSprite(color, size, intensity = 1, map = glowTexture()) {
  const material = new THREE.SpriteMaterial({
    map,
    color: new THREE.Color(color).multiplyScalar(intensity),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(size);
  return sprite;
}

export function hdr(color, intensity) {
  return new THREE.Color(color).multiplyScalar(intensity);
}

// A twinkling field of star points; `place(i, random)` returns [x, y, z].
export function sparklePoints(count, place, colors, random = Math.random, { size = .085, intensity = 2.2 } = {}) {
  const positions = new Float32Array(count * 3);
  const tints = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const scales = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    positions.set(place(i, random), i * 3);
    new THREE.Color(colors[i % colors.length]).toArray(tints, i * 3);
    phases[i] = random() * 40;
    scales[i] = i % 9 ? .45 + random() * .7 : 1.4 + random() * .9;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(tints, 3));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: glowClock, uScale: pointScale, uSize: { value: size }, uIntensity: { value: intensity }, uOpacity: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uTime, uScale, uSize;
      attribute vec3 aColor;
      attribute float aPhase, aScale;
      varying vec3 vColor;
      varying float vTwinkle, vFlare;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.);
        vTwinkle = .25 + .75 * pow(max(0., .5 + .5 * sin(uTime * (1.6 + fract(aPhase) * 2.8) + aPhase)), 3.);
        vColor = aColor;
        vFlare = step(1.3, aScale);
        gl_PointSize = max(1.5, uSize * aScale * uScale / -view.z * (.7 + .5 * vTwinkle));
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform float uIntensity, uOpacity;
      varying vec3 vColor;
      varying float vTwinkle, vFlare;
      void main() {
        vec2 p = abs(gl_PointCoord - .5) * 2.;
        float d = length(p);
        float core = 1. - smoothstep(0., .32, d);
        float halo = pow(max(0., 1. - d), 2.6);
        float cross = vFlare * exp(-9. * min(p.x, p.y)) * (1. - max(p.x, p.y));
        float alpha = clamp(core + halo * .5 + cross * .9, 0., 1.) * vTwinkle * uOpacity;
        gl_FragColor = vec4(vColor * uIntensity, alpha);
        ${outputChunk}
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

// A camera-facing radial shader quad: ring shockwaves and soft light pools.
export function shockwave() {
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color() }, uProgress: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uProgress;
      varying vec2 vUv;
      void main() {
        float r = length(vUv - .5) * 2.;
        float radius = .08 + .92 * (1. - pow(max(0., 1. - uProgress), 3.));
        float width = .01 + .035 * uProgress;
        float d = r - radius;
        // A crisp leading edge with a soft wake trailing inwards.
        float ring = d > 0. ? smoothstep(width * .6, 0., d) : smoothstep(width * 3.2, 0., -d) * .55;
        float fill = (1. - smoothstep(0., radius, r)) * .06;
        float alpha = (ring + fill) * pow(max(0., 1. - uProgress), 2.);
        gl_FragColor = vec4(uColor * 1.3, alpha * .75);
        ${outputChunk}
      }`,
  });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  ring.visible = false;
  return ring;
}

let flameGeometry;

// A teardrop flame with a hot core, soft edge and a bloom halo.
export function makeFlame(height = .24, width = .07) {
  flameGeometry ??= new THREE.LatheGeometry(Array.from({ length: 18 }, (_, i) => {
    const t = i / 17;
    return new THREE.Vector2(2.3 * Math.sqrt(t) * (1 - t) ** 1.25, t);
  }), 20);
  flameGeometry.userData.shared = true;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uCore: { value: new THREE.Color("#fff6d2").multiplyScalar(3.2) },
      uEdge: { value: new THREE.Color("#ff8a3d").multiplyScalar(2.2) },
      uTime: glowClock,
      uSeed: { value: Math.random() * 10 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime, uSeed;
      varying float vY;
      varying vec3 vNormal, vView;
      void main() {
        vec3 p = position;
        float sway = sin(uTime * 8.3 + uSeed) * .5 + sin(uTime * 13.1 + uSeed * 2.) * .3;
        p.x += sway * .09 * p.y * p.y;
        p.y *= .92 + .1 * sin(uTime * 11. + uSeed);
        vY = position.y;
        vec4 view = modelViewMatrix * vec4(p, 1.);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-view.xyz);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform vec3 uCore, uEdge;
      varying float vY;
      varying vec3 vNormal, vView;
      void main() {
        float facing = clamp(abs(dot(normalize(vNormal), normalize(vView))), 0., 1.);
        float core = pow(facing, 2.2) * (1. - smoothstep(.25, .9, vY));
        vec3 color = mix(uEdge, uCore, core);
        float alpha = pow(facing, .7) * (1. - smoothstep(.55, 1., vY) * .75) * smoothstep(0., .06, vY + .02);
        gl_FragColor = vec4(color, alpha);
        ${outputChunk}
      }`,
  });
  const group = new THREE.Group();
  const flame = new THREE.Mesh(flameGeometry, material);
  flame.scale.set(width, height, width);
  const halo = glowSprite("#ffad66", height * 5.5, 1.25);
  halo.position.y = height * .42;
  const ember = glowSprite("#fff1c4", height * 1.6, 1.8);
  ember.position.y = height * .3;
  group.add(halo, flame, ember);
  return { group, flame, halo, ember };
}

export { outputChunk };
