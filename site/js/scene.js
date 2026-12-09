import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { figureOrigin } from "./birthday-screens.js";
import { createFireworks, SHELLS } from "./fireworks.js";
import { flareTexture, glowClock, glowSprite, hdr, makeFlame, outputChunk, pointScale, shockwave, sparklePoints } from "./glow.js";
import { createNameMarquee } from "./name-marquee.js";
import { createPartyAtmosphere } from "./party-atmosphere.js";
import { randomFrom } from "./themes.js";
import { createSkyEffects } from "./sky-effects.js";

const TAU = Math.PI * 2;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = (start, end, value) => THREE.MathUtils.smoothstep(value, start, end);
const WHITE = new THREE.Color("#ffffff");

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

function lacquer(color, metalness = .22, roughness = .3) {
  return new THREE.MeshPhysicalMaterial({ color, metalness, roughness, clearcoat: .7, clearcoatRoughness: .2 });
}

function satin(color, options = {}) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: .42,
    metalness: .14,
    clearcoat: .55,
    clearcoatRoughness: .26,
    sheen: .8,
    sheenColor: new THREE.Color(color).lerp(WHITE, .55),
    sheenRoughness: .42,
    ...options,
  });
}

function goldLeaf(color = "#f6c97f") {
  return new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: .2, clearcoat: .4 });
}

function starlight(color, intensity = 1) {
  return new THREE.MeshBasicMaterial({ color: hdr(color, intensity) });
}

function starShape(points, inside, outside) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 2 * points; i += 1) {
    const angle = Math.PI / 2 + (i * Math.PI) / points;
    const radius = i % 2 ? inside : outside;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  return shape;
}

function starGeometry(points, inside, outside, depth, bevel) {
  const geometry = new THREE.ExtrudeGeometry(starShape(points, inside, outside), {
    depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel * 1.2, bevelSegments: 4,
  });
  geometry.center();
  return geometry;
}

function tube(parent, points, radius, material, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  return mesh(parent, new THREE.TubeGeometry(curve, 64, radius, 8, closed), material);
}

function dispose(object) {
  const resources = new Set();
  object.traverse((child) => {
    if (child.geometry && !child.isSprite && !child.geometry.userData.shared) resources.add(child.geometry);
    if (child.material) resources.add(child.material);
    for (const texture of child.userData.textures ?? []) resources.add(texture);
  });
  for (const resource of resources) resource.dispose();
  object.removeFromParent();
}

function shaderMaterial(uniforms, vertexShader, fragmentShader, options = {}) {
  return new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, ...options,
  });
}

const surfaceVertex = `
  varying vec3 vNormal, vView;
  varying vec2 vUv;
  varying vec3 vPos;
  void main() {
    vUv = uv;
    vPos = position;
    vec4 view = modelViewMatrix * vec4(position, 1.);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-view.xyz);
    gl_Position = projectionMatrix * view;
  }`;

function makeEnvelope(group, colors, initial) {
  const width = 4.35;
  const height = 2.8;
  const base = new THREE.Color(colors[0]).offsetHSL(0, .12, -.14);
  const jacket = satin(base, { metalness: .38, side: THREE.DoubleSide });
  const dark = satin(base.clone().multiplyScalar(.42), { metalness: .3, side: THREE.DoubleSide });
  const edge = satin(base.clone().lerp(new THREE.Color("#fff2e4"), .36), { metalness: .34, side: THREE.DoubleSide });
  const gold = goldLeaf(colors[1]);
  const card = new THREE.Group();
  const flap = new THREE.Group();
  const seal = new THREE.Group();
  group.add(card, flap, seal);

  function triangle(parent, vertices, material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices.flat(), 3));
    geometry.computeVertexNormals();
    return mesh(parent, geometry, material);
  }

  mesh(group, new THREE.BoxGeometry(width, height, .17), dark, 0, 0, -.2);
  triangle(group, [[-width / 2, height / 2, .1], [-width / 2, -height / 2, .1], [.09, -.25, .13]], jacket);
  triangle(group, [[width / 2, -height / 2, .1], [width / 2, height / 2, .1], [-.09, -.25, .13]], dark);
  triangle(group, [[-width / 2, -height / 2, .11], [width / 2, -height / 2, .11], [0, .22, .23]], jacket);
  for (const [a, b] of [[[-width / 2, -height / 2], [0, .22]], [[width / 2, -height / 2], [0, .22]]]) {
    tube(group, [new THREE.Vector3(a[0], a[1], .13), new THREE.Vector3(b[0], b[1], .25)], .014, gold);
  }
  flap.position.set(0, height / 2, .13);
  triangle(flap, [[-width / 2, 0, 0], [0, -1.67, .16], [width / 2, 0, 0]], edge);
  tube(flap, [new THREE.Vector3(-width / 2, 0, .01), new THREE.Vector3(0, -1.67, .17), new THREE.Vector3(width / 2, 0, .01)], .016, gold);
  seal.position.set(0, -.17, .35);
  const wax = new THREE.MeshPhysicalMaterial({ color: base.clone().multiplyScalar(.5), roughness: .32, clearcoat: 1, clearcoatRoughness: .15 });
  mesh(seal, new THREE.CylinderGeometry(.33, .37, .12, 48), wax).rotation.x = Math.PI / 2;
  mesh(seal, new THREE.TorusGeometry(.3, .03, 8, 48), wax, 0, 0, .06);
  mesh(seal, starGeometry(4, .07, .19, .03, .015), gold, 0, 0, .085);
  const paper = satin("#fff3e6", { roughness: .62, metalness: 0, clearcoat: .2 });
  mesh(card, new THREE.BoxGeometry(3.94, 2.41, .065), paper);

  const ink = starlight(colors[0], 1.15);
  mesh(card, starGeometry(4, .13, .34, .02, .012), gold, 0, .43, .05);
  // Use an untextured decorative monogram so recipient data never enters a texture.
  const monogram = new THREE.Group();
  const strokes = 3 + (initial % 3);
  for (let i = 0; i < strokes; i += 1) {
    const angle = i * TAU / strokes;
    mesh(monogram, new THREE.SphereGeometry(.04, 12, 8), gold, Math.cos(angle) * .54, Math.sin(angle) * .54, 0);
  }
  monogram.position.set(0, .43, .039);
  card.add(monogram);
  for (let i = 0; i < 3; i += 1) mesh(card, new THREE.PlaneGeometry(1.9 - i * .34, .035), ink, 0, -.23 - i * .2, .038);
  const light = glowSprite(colors[3], 4.2, .75);
  light.material.opacity = 0;
  light.position.set(0, .35, .05);
  group.add(light);
  return { card, flap, seal, light };
}

function makeJewel(group, colors, rng) {
  const jewel = mesh(group, starGeometry(5, .72, 1.58, .29, .14), new THREE.MeshPhysicalMaterial({
    color: colors[0], metalness: .72, roughness: .16, clearcoat: 1, clearcoatRoughness: .05,
    iridescence: .55, iridescenceIOR: 1.5, emissive: colors[0], emissiveIntensity: .05,
  }));
  mesh(jewel, new THREE.TorusGeometry(.31, .028, 8, 48), starlight(colors[3], 2.6), 0, 0, .34);
  mesh(jewel, new THREE.OctahedronGeometry(.22), starlight(colors[3], 3.4), 0, 0, .39);
  const spark = glowSprite("#fff3dc", 1.5, 1.6);
  spark.position.z = .5;
  jewel.add(spark);
  const halo = glowSprite(colors[0], 7, .28);
  halo.position.z = -.9;
  group.add(halo);
  const rings = [1.87, 2.17].map((radius, index) => {
    const ring = mesh(group, new THREE.TorusGeometry(radius, .014, 6, 160), starlight(colors[index + 2], 1.9));
    const satellite = mesh(ring, new THREE.OctahedronGeometry(.104), starlight(colors[index + 1], 3), radius, 0);
    satellite.add(glowSprite(colors[index + 1], 1, 1.3));
    return ring;
  });
  const glitter = sparklePoints(130, (i, random) => {
    const angle = random() * TAU;
    const radius = 2.2 + random() * 1.4;
    return [Math.cos(angle) * radius, (random() - .5) * 1.1, Math.sin(angle) * radius * .6];
  }, colors, rng);
  group.add(glitter);
  return (time) => {
    jewel.rotation.y = time * .66;
    jewel.rotation.z = Math.sin(time * 1.2) * .21;
    rings[0].rotation.set(.45, time * .47, time * .37);
    rings[1].rotation.set(-.75, time * -.38, time * -.51);
    glitter.rotation.y = -time * .3;
    halo.material.opacity = .75 + .25 * Math.sin(time * 2.1);
  };
}

function makeCake(group, colors, rng, fx) {
  const fondant = (color) => satin(color, { roughness: .55, metalness: 0, clearcoat: .25, sheen: .3 });
  const icing = new THREE.MeshPhysicalMaterial({
    color: "#fff3ee", roughness: .28, clearcoat: .9, clearcoatRoughness: .2, sheen: .5, sheenColor: "#ffe7f0",
  });
  const piping = lacquer(colors[3], .1, .35);
  const platter = new THREE.MeshPhysicalMaterial({ color: colors[2], metalness: .9, roughness: .17 });
  const gold = goldLeaf();
  mesh(group, new THREE.CylinderGeometry(1.8, 1.5, .14, 80), platter, 0, -1.33);
  mesh(group, new THREE.TorusGeometry(1.78, .045, 10, 120), gold, 0, -1.26).rotation.x = Math.PI / 2;
  const tiers = [[1.43, .73, -.87], [1.02, .56, -.2], [.65, .49, .33]];
  const tierColors = [colors[0], new THREE.Color(colors[0]).lerp(new THREE.Color(colors[3]), .55), colors[0]];
  const drips = [];
  const pearls = [];
  const sprinkles = [];
  tiers.forEach(([radius, height, y], tier) => {
    mesh(group, new THREE.CylinderGeometry(radius, radius * 1.03, height, 80), fondant(tierColors[tier]), 0, y);
    mesh(group, new THREE.CylinderGeometry(radius * 1.018, radius * 1.018, .1, 80), icing, 0, y + height / 2 - .02);
    mesh(group, new THREE.TorusGeometry(radius * 1.02, .05, 10, 80), piping, 0, y - height / 2 + .06).rotation.x = Math.PI / 2;
    const count = Math.round(radius * 26);
    for (let i = 0; i < count; i += 1) {
      const angle = (i + rng() * .3) / count * TAU;
      const length = .07 + rng() * .26;
      drips.push([Math.cos(angle) * radius * 1.02, y + height / 2 - .04 - length / 2, Math.sin(angle) * radius * 1.02, length]);
    }
    const beads = Math.round(radius * 34);
    for (let i = 0; i < beads; i += 1) {
      const angle = i / beads * TAU;
      pearls.push([Math.cos(angle) * radius * 1.06, y - height / 2 + .11, Math.sin(angle) * radius * 1.06, i % 2]);
    }
    const inner = tiers[tier + 1]?.[0] ?? .15;
    for (let i = 0; i < 34; i += 1) {
      const angle = rng() * TAU;
      const distance = lerp(inner + .06, radius * .96, rng());
      sprinkles.push([Math.cos(angle) * distance, y + height / 2 + .035, Math.sin(angle) * distance, rng() * TAU]);
    }
  });
  const dummy = new THREE.Object3D();
  const dripMesh = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.052, 1, 4, 10), icing, drips.length);
  drips.forEach(([x, y, z, length], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, length, 1);
    dummy.updateMatrix();
    dripMesh.setMatrixAt(i, dummy.matrix);
  });
  group.add(dripMesh);
  const pearlMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(.058, 12, 9), new THREE.MeshPhysicalMaterial({
    color: "#ffffff", metalness: .5, roughness: .18, clearcoat: 1, iridescence: .5,
  }), pearls.length);
  const pearlTint = [new THREE.Color("#fff4ec"), new THREE.Color(colors[1])];
  pearls.forEach(([x, y, z, kind], i) => {
    dummy.position.set(x, y, z);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    pearlMesh.setMatrixAt(i, dummy.matrix);
    pearlMesh.setColorAt(i, pearlTint[kind]);
  });
  group.add(pearlMesh);
  const sprinkleMesh = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.017, .07, 3, 6), lacquer("#ffffff", .1, .3), sprinkles.length);
  const sprinkleColors = [...colors, "#ffffff", "#7fe0ff"].map((color) => new THREE.Color(color));
  sprinkles.forEach(([x, y, z, turn], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(Math.PI / 2, 0, turn);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    sprinkleMesh.setMatrixAt(i, dummy.matrix);
    sprinkleMesh.setColorAt(i, sprinkleColors[i % sprinkleColors.length]);
  });
  group.add(sprinkleMesh);

  const candleWax = fondant(colors[1]);
  const stripe = lacquer("#fff8f0", .05, .3);
  const flames = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = i * TAU / 6 + .3;
    const x = Math.cos(angle) * .43;
    const z = Math.sin(angle) * .43;
    const height = .3 + rng() * .2;
    const top = .575;
    mesh(group, new THREE.CylinderGeometry(.04, .04, height, 14), candleWax, x, top + height / 2, z);
    tube(group, Array.from({ length: 20 }, (_, n) => {
      const t = n / 19;
      return new THREE.Vector3(x + Math.cos(t * TAU * 2.2) * .042, top + t * height, z + Math.sin(t * TAU * 2.2) * .042);
    }), .011, stripe);
    mesh(group, new THREE.CylinderGeometry(.006, .008, .05, 6), starlight("#3a2a2a"), x, top + height + .025, z);
    const flame = makeFlame(.19, .055);
    flame.group.position.set(x, top + height + .03, z);
    group.add(flame.group);
    flames.push(flame);
  }
  mesh(group, new THREE.CylinderGeometry(.012, .012, .82, 8), gold, 0, .575 + .41, 0);
  const tip = new THREE.Object3D();
  tip.position.set(0, 1.42, 0);
  group.add(tip);
  const sparklerGlow = glowSprite("#ffe2a8", 1.4, 2.2);
  sparklerGlow.position.copy(tip.position);
  group.add(sparklerGlow);
  const emblem = mesh(group, starGeometry(5, .11, .25, .05, .02), gold, 0, -.84, 1.47);
  emblem.rotation.x = -.05;
  return (time, bloom, since, delta) => {
    flames.forEach(({ group: flame, halo }, i) => {
      flame.scale.setScalar(smooth(.2, .8, bloom));
      halo.material.opacity = .78 + .22 * Math.sin(time * 9 + i * 2.1) * Math.cos(time * 5.7 + i);
    });
    sparklerGlow.material.opacity = .65 + .35 * Math.random();
    sparklerGlow.scale.setScalar(1.15 + Math.random() * .4);
    if (bloom > .8) fx.fountain(tip, fx.rate(95, delta), .5, 2);
  };
}

function atmosphereMaterial(color) {
  return shaderMaterial({ uColor: { value: hdr(color, 1.25) } }, surfaceVertex, `
    uniform vec3 uColor;
    varying vec3 vNormal, vView;
    void main() {
      float t = clamp(-normalize(vNormal).z, 0., 1.);
      float glow = pow(smoothstep(0., .55, t), 2.) * (1. - smoothstep(.55, .95, t));
      gl_FragColor = vec4(uColor, glow * .85);
      ${outputChunk}
    }`, { side: THREE.BackSide, blending: THREE.AdditiveBlending });
}

function rimMaterial(color) {
  return shaderMaterial({ uColor: { value: hdr(color, .7) } }, surfaceVertex, `
    uniform vec3 uColor;
    varying vec3 vNormal, vView;
    void main() {
      float rim = pow(clamp(1. - abs(dot(normalize(vNormal), normalize(vView))), 0., 1.), 3.);
      gl_FragColor = vec4(uColor, rim);
      ${outputChunk}
    }`, { blending: THREE.AdditiveBlending });
}

function planetTexture(colors, rng) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  const palette = [colors[2], colors[0], colors[1], colors[2], colors[3]]
    .map((color, index) => new THREE.Color(color).offsetHSL(0, .25, index === 4 ? -.08 : -.28).getStyle());
  const gradient = context.createLinearGradient(0, 0, 0, 256);
  let stop = 0;
  while (stop < 1) {
    gradient.addColorStop(stop, palette[Math.floor(rng() * palette.length)]);
    stop += .035 + rng() * .08;
  }
  gradient.addColorStop(1, palette[0]);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 256);
  const copy = document.createElement("canvas");
  copy.width = 512;
  copy.height = 256;
  copy.getContext("2d").drawImage(canvas, 0, 0);
  for (let y = 0; y < 256; y += 1) {
    const shift = Math.sin(y * .09) * 12 + Math.sin(y * .031 + 1) * 18;
    for (const offset of [-512, 0, 512]) context.drawImage(copy, 0, y, 512, 1, shift + offset, y, 512, 1);
  }
  for (let i = 0; i < 46; i += 1) {
    context.globalAlpha = .08 + rng() * .14;
    context.fillStyle = rng() < .3 ? "#ffffff" : palette[i % 4];
    context.beginPath();
    context.ellipse(40 + rng() * 432, rng() * 256, 30 + rng() * 120, 1 + rng() * 3.5, 0, 0, TAU);
    context.fill();
  }
  const x = 160 + rng() * 190;
  const y = 150 + rng() * 40;
  const storm = context.createRadialGradient(x, y, 2, x, y, 30);
  storm.addColorStop(0, "#fff6ec");
  storm.addColorStop(.45, colors[1]);
  storm.addColorStop(1, "rgba(0,0,0,0)");
  context.globalAlpha = .75;
  context.fillStyle = storm;
  context.save();
  context.translate(x, y);
  context.scale(1.8, .7);
  context.translate(-x, -y);
  context.fillRect(x - 32, y - 32, 64, 64);
  context.restore();
  context.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeAuroraCurtain(group, color, tint, layer) {
  const segments = 80;
  const positions = new THREE.BufferAttribute(new Float32Array((segments + 1) * 6), 3);
  const uvs = new Float32Array((segments + 1) * 4);
  const indices = [];
  for (let i = 0; i <= segments; i += 1) {
    uvs.set([i / segments, 0, i / segments, 1], i * 4);
    if (i < segments) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  const material = shaderMaterial({
    uColor: { value: hdr(color, 1.5) }, uTint: { value: hdr(tint, 1.2) }, uTime: glowClock, uLayer: { value: layer },
  }, `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`, `
    uniform vec3 uColor, uTint;
    uniform float uTime, uLayer;
    varying vec2 vUv;
    void main() {
      float rays = .5 + .5 * sin(vUv.x * 96. + uTime * (1.2 + uLayer * .3) + sin(vUv.x * 17. - uTime * .6 + uLayer) * 3.);
      rays = mix(.35, 1., rays * rays);
      float fade = pow(clamp(1. - vUv.y, 0., 1.), 1.7) * smoothstep(0., .06, vUv.y);
      float ends = pow(max(0., sin(vUv.x * 3.14159)), 1.4);
      vec3 color = mix(uColor, uTint, smoothstep(.1, .9, vUv.y));
      gl_FragColor = vec4(color, fade * ends * rays * .62);
      ${outputChunk}
    }`, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const curtain = mesh(group, geometry, material);
  curtain.frustumCulled = false;
  return (time) => {
    for (let i = 0; i <= segments; i += 1) {
      const fraction = i / segments;
      const x = (fraction - .5) * (9.2 + layer * .8);
      const wave = Math.cos(fraction * 8.4 - time * .62 + layer * 1.8);
      const y = 1.05 + wave * (.32 + layer * .08) + .22 * layer;
      const z = -2.6 - layer * .55 + .7 * Math.cos(fraction * 7.6 + .8 * layer + time * .42);
      positions.setXYZ(i * 2, x, y, z);
      positions.setXYZ(i * 2 + 1, x + .35 * wave, y + 2.1 + .3 * Math.sin(fraction * 6 + time * .5), z - .7);
    }
    positions.needsUpdate = true;
  };
}

function makePlanet(group, colors, rng) {
  const world = new THREE.Group();
  group.add(world);
  const texture = planetTexture(colors, rng);
  const planet = mesh(world, new THREE.SphereGeometry(1.18, 72, 48), new THREE.MeshPhysicalMaterial({
    map: texture, color: "#c9c4d6", roughness: .74, clearcoat: .3, clearcoatRoughness: .5,
  }));
  planet.userData.textures = [texture];
  mesh(planet, new THREE.SphereGeometry(1.19, 48, 32), rimMaterial(new THREE.Color(colors[0]).offsetHSL(0, .2, -.2)));
  mesh(world, new THREE.SphereGeometry(1.42, 48, 32), atmosphereMaterial(new THREE.Color(colors[0]).offsetHSL(0, .2, -.15)));
  const tilt = new THREE.Group();
  tilt.rotation.set(1.18, -.32, -.24);
  world.add(tilt);
  mesh(tilt, new THREE.RingGeometry(1.52, 2.5, 180, 1), shaderMaterial({
    uInner: { value: hdr(colors[3], 1.1) }, uOuter: { value: hdr(colors[2], 1.1) },
  }, surfaceVertex, `
    uniform vec3 uInner, uOuter;
    varying vec3 vPos;
    void main() {
      float t = (length(vPos.xy) - 1.52) / .98;
      float bands = .55 + .45 * sin(t * 52. + sin(t * 13.) * 2.);
      bands *= .55 + .45 * sin(t * 17. + 1.);
      float edge = smoothstep(0., .05, t) * smoothstep(1., .82, t);
      float gap = smoothstep(.025, 0., abs(t - .63));
      gl_FragColor = vec4(mix(uInner, uOuter, t), edge * bands * (1. - gap * .92) * .82);
      ${outputChunk}
    }`, { side: THREE.DoubleSide }));
  const dust = sparklePoints(170, (i, random) => {
    const angle = random() * TAU;
    const radius = 1.55 + random() * 1.05;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius, (random() - .5) * .05];
  }, colors, rng, { size: .06, intensity: 2 });
  tilt.add(dust);
  const moon = mesh(world, new THREE.SphereGeometry(.22, 32, 24), new THREE.MeshPhysicalMaterial({
    color: colors[3], roughness: .45, sheen: 1, sheenColor: "#ffffff", clearcoat: .5,
  }));
  moon.add(glowSprite(colors[3], 1.3, .8));
  const vivid = colors.map((color) => new THREE.Color(color).offsetHSL(0, .3, -.22));
  const curtains = [2, 0, 1].map((color, layer) => makeAuroraCurtain(group, vivid[color], vivid[(color + 1) % 4], layer));
  return (time) => {
    world.rotation.set(.11, 0, Math.sin(time * .45) * .1);
    planet.rotation.y = time * .26;
    dust.rotation.z = time * .18;
    moon.position.set(Math.cos(time * 1.05) * 2.6, .55 * Math.sin(time * 1.05), Math.sin(time * 1.05) * 1.6);
    for (const curtain of curtains) curtain(time);
  };
}

function polkaTexture(base, dot) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d");
  context.fillStyle = new THREE.Color(base).getStyle();
  context.fillRect(0, 0, 256, 256);
  context.fillStyle = new THREE.Color(dot).getStyle();
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      context.beginPath();
      context.arc(32 + x * 64 + (y % 2) * 32, 32 + y * 64, 9, 0, TAU);
      context.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeGift(group, colors, rng, fx) {
  const deep = colors.map((color) => new THREE.Color(color).offsetHSL(0, .3, -.24));
  const pattern = polkaTexture(deep[0], new THREE.Color(colors[3]).lerp(WHITE, .3));
  const paper = satin("#ffffff", { map: pattern, roughness: .4, clearcoat: .75, clearcoatRoughness: .18, sheen: .35 });
  const lidPaper = satin(deep[2], { clearcoat: .8, clearcoatRoughness: .16, sheen: .35 });
  const ribbon = new THREE.MeshPhysicalMaterial({ color: "#f3c873", metalness: .85, roughness: .22, clearcoat: 1, clearcoatRoughness: .08, sheen: .6, sheenColor: "#ffffff" });
  const width = 2.25;
  const height = 1.9;
  const depth = 1.98;
  const body = new THREE.Group();
  group.add(body);
  const box = mesh(body, new THREE.BoxGeometry(width, height, depth), paper, 0, -.35);
  box.userData.textures = [pattern];
  mesh(body, new THREE.BoxGeometry(.3, height + .015, depth + .02), ribbon, 0, -.35);
  mesh(body, new THREE.BoxGeometry(width + .02, height + .015, .3), ribbon, 0, -.35);
  const lid = new THREE.Group();
  group.add(lid);
  mesh(lid, new THREE.BoxGeometry(width + .16, .36, depth + .16), lidPaper);
  mesh(lid, new THREE.BoxGeometry(.32, .372, depth + .18), ribbon);
  mesh(lid, new THREE.BoxGeometry(width + .18, .372, .32), ribbon);
  for (const direction of [-1, 1]) {
    const points = [];
    for (let i = 0; i <= 24; i += 1) {
      const angle = i / 24 * TAU;
      points.push(new THREE.Vector3(direction * (1 - Math.cos(angle)) * .46, .22 + .31 * Math.sin(angle) + .26 * (1 - Math.cos(angle)), Math.sin(angle) * .27));
    }
    tube(lid, points, .07, ribbon, true);
    tube(lid, [
      new THREE.Vector3(0, .24, .05), new THREE.Vector3(direction * .22, .12, .26),
      new THREE.Vector3(direction * .42, -.05, .46), new THREE.Vector3(direction * .5, -.2, .55),
    ], .045, ribbon);
  }
  mesh(lid, new THREE.SphereGeometry(.13, 20, 14), ribbon, 0, .25, .02);
  const glow = glowSprite(colors[3], 3.4, 2);
  glow.position.y = .62;
  group.add(glow);
  const rays = new THREE.Group();
  rays.position.y = .58;
  group.add(rays);
  const rayMaterial = shaderMaterial({ uColor: { value: hdr(colors[3], 1.8) }, uStrength: { value: 0 }, uTime: glowClock }, `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`, `
    uniform vec3 uColor;
    uniform float uStrength, uTime;
    varying vec2 vUv;
    void main() {
      float fade = pow(clamp(1. - vUv.y, 0., 1.), 1.6) * smoothstep(0., .05, vUv.y);
      float side = pow(max(0., sin(vUv.x * 3.14159)), 3.);
      float flicker = .78 + .22 * sin(uTime * 3.1 + vUv.y * 7.);
      gl_FragColor = vec4(uColor, fade * side * flicker * uStrength * .7);
      ${outputChunk}
    }`, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const beam = new THREE.PlaneGeometry(.62, 4.6);
  beam.translate(0, 2.3, 0);
  for (let i = 0; i < 9; i += 1) {
    const pivot = new THREE.Group();
    pivot.rotation.set(0, i / 9 * Math.PI, (i % 2 ? 1 : -1) * (.08 + rng() * .2));
    pivot.add(new THREE.Mesh(beam, rayMaterial));
    rays.add(pivot);
  }
  const gem = mesh(group, starGeometry(5, .2, .46, .14, .06), new THREE.MeshPhysicalMaterial({
    color: colors[3], emissive: colors[3], emissiveIntensity: 1.4, metalness: .3, roughness: .2, clearcoat: 1,
  }));
  gem.add(glowSprite(colors[3], 2.4, 1.4));
  const origin = new THREE.Object3D();
  origin.position.y = .62;
  group.add(origin);
  return (time, bloom, since, delta) => {
    const t = Math.max(0, since - .45);
    const open = t <= 0 ? 0 : 1 - Math.exp(-4.6 * t) * Math.cos(8.5 * t);
    const settled = clamp(open, 0, 1);
    lid.position.set(-.55 * open, .73 + open * (1.3 + .1 * Math.sin(time * 2)), -.32 * open);
    lid.rotation.set(-.14 * open, .34 * open, .34 * open + .06 * Math.sin(time * 1.3) * settled);
    body.scale.set(1 + .05 * Math.sin(Math.min(t, .5) * Math.PI * 4) * (1 - settled), 1, 1);
    rays.scale.set(1, settled, 1);
    rays.rotation.y = time * .28;
    rayMaterial.uniforms.uStrength.value = settled;
    glow.material.opacity = settled * (.75 + .25 * Math.sin(time * 4.2));
    gem.position.y = .5 + 1.55 * settled + .16 * Math.sin(time * 3);
    gem.rotation.set(.2 * Math.sin(time), time * 1.6, 0);
    gem.scale.setScalar(Math.max(.001, settled));
    if (settled > .7) fx.fountain(origin, fx.rate(32, delta), .75, 2.5);
  };
}

function makeStarCore(group, colors, rng) {
  const core = mesh(group, new THREE.IcosahedronGeometry(.4, 4), new THREE.MeshPhysicalMaterial({
    color: colors[3], emissive: colors[3], emissiveIntensity: 2.2, roughness: .25, clearcoat: 1, iridescence: .8,
  }));
  const hot = glowSprite("#fff6e6", 2.1, 2.2);
  const halo = glowSprite(colors[0], 5.5, .6);
  const flares = [0, 1].map((index) => {
    const flare = glowSprite(index ? colors[0] : colors[3], index ? 2.8 : 4, index ? .9 : 1.4, flareTexture());
    group.add(flare);
    return flare;
  });
  group.add(halo, hot);
  const shells = [1.45, 2.05].map((radius, index) => {
    const shell = sparklePoints(index ? 90 : 60, (i, random) => {
      const u = random() * 2 - 1;
      const angle = random() * TAU;
      const ring = Math.sqrt(1 - u * u);
      const r = radius * (.85 + random() * .3);
      return [Math.cos(angle) * ring * r, u * r, Math.sin(angle) * ring * r];
    }, colors, rng, { size: .08, intensity: 2.6 });
    group.add(shell);
    return shell;
  });
  const comets = [0, 1, 2].map((index) => {
    const comet = glowSprite(colors[index + 1], .85, 2.4);
    group.add(comet);
    return comet;
  });
  return (time) => {
    const pulse = 1 + .14 * Math.sin(time * 3.2);
    core.scale.setScalar(pulse);
    core.rotation.set(time * .5, time * .7, 0);
    hot.scale.setScalar(2.1 * pulse);
    halo.material.opacity = .7 + .3 * Math.sin(time * 1.7);
    flares[0].material.rotation = time * .22;
    flares[1].material.rotation = -time * .35 + .4;
    flares[0].scale.setScalar(3.8 + .6 * Math.sin(time * 2.3));
    shells[0].rotation.set(time * .2, time * .32, 0);
    shells[1].rotation.set(-time * .14, -time * .21, .3);
    comets.forEach((comet, index) => {
      const angle = time * (1.1 + index * .3) + index * TAU / 3;
      const tilt = .5 + index * .45;
      comet.position.set(Math.cos(angle) * 1.8, Math.sin(angle) * 1.8 * Math.cos(tilt), Math.sin(angle) * 1.8 * Math.sin(tilt));
    });
  };
}

function particleCloud() {
  const count = 680;
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  const uniforms = { uTime: { value: 0 }, uRatio: { value: 1 }, uReveal: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uTime, uRatio, uReveal;
      attribute vec3 aColor;
      attribute float aPhase, aSize;
      varying vec3 vColor;
      varying float vPulse, vShape;
      void main() {
        vec3 point = position;
        point.x += cos(uTime * .61 + aPhase) * (.10 + .22 * uReveal);
        point.y += sin(uTime * .79 + aPhase) * (.10 + .24 * uReveal);
        point.z += sin(uTime * .33 + aPhase) * .32;
        vec4 view = modelViewMatrix * vec4(point, 1.);
        vPulse = .30 + .70 * pow(max(0., .5 + .5 * sin(uTime * (1.25 + mod(aPhase, 1.)) + aPhase)), 3.);
        vColor = aColor;
        vShape = aSize;
        gl_PointSize = uRatio * aSize * (13. / -view.z) * (1. + .21 * uReveal);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec3 vColor;
      varying float vPulse, vShape;
      void main() {
        vec2 p = abs(gl_PointCoord - .5);
        float d = length(p);
        float halo = pow(max(0., 1. - 2. * d), 2.4);
        float core = 1. - smoothstep(.035, .12, d);
        float cross = pow(max(0., 1. - 2.3 * max(p.x, p.y)), 3.)
          * exp(-43. * min(p.x, p.y));
        float alpha = halo * .48 + core * .8;
        float boost = 1.;
        if (vShape > 7.) {
          alpha += 1.6 * cross;
          boost = 2.4;
        }
        gl_FragColor = vec4(vColor * boost, clamp(alpha * vPulse, 0., 1.));
        ${outputChunk}
      }`,
  });
  const object = new THREE.Points(geometry, material);
  object.frustumCulled = false;

  function setTheme(theme) {
    const rng = randomFrom(theme.seed);
    const palette = theme.colors.map((color) => new THREE.Color(color));
    for (let i = 0; i < count; i += 1) {
      const angle = rng() * TAU;
      const radius = 1.9 + rng() * 5.5;
      const noise = (rng() - .5) * 1.8;
      let x = Math.cos(angle) * radius;
      let y = Math.sin(angle) * radius * .55 + noise;
      if (theme.orbit === "wave") y = Math.sin(x * .85 + angle) * 1.6 + noise * 2;
      if (theme.orbit === "comet") y = x * .43 + noise * (1.1 + Math.abs(x) * .23);
      if (theme.orbit === "bloom") y *= Math.cos(angle * 3) * 1.6;
      if (theme.orbit === "arch") y = y * .59 + 2 - x * x * .075;
      if (theme.orbit === "rings") y = Math.sin(angle) * radius * .43 + Math.floor(rng() * 4) - 1.5;
      if (theme.orbit === "figure8") y = Math.sin(angle * 2) * radius * .49 + noise;
      if (i % 4 === 0) {
        x = (rng() - .5) * 19;
        y = (rng() - .5) * 11;
      }
      positions.set([x, y, (rng() - .5) * 4 - 1.4], i * 3);
      palette[i % palette.length].clone().lerp(WHITE, .25).toArray(colors, i * 3);
      phases[i] = rng() * 21;
      sizes[i] = i % 16 ? 1.7 + rng() * 4 : 8 + rng() * 9;
    }
    for (const attribute of Object.values(geometry.attributes)) attribute.needsUpdate = true;
  }
  return { object, uniforms, setTheme };
}

// Paper confetti with air drag, sway and tumbling so it flutters down instead of dropping.
function confetti(scene) {
  const count = 360;
  let cursor = 0;
  let active = true;
  const particles = Array.from({ length: count }, () => ({ age: Infinity }));
  const object = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, .58),
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, metalness: .55, roughness: .32 }),
    count,
  );
  object.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  object.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i += 1) object.setColorAt(i, WHITE);
  scene.add(object);

  function render(dt) {
    if (!active) return;
    active = false;
    particles.forEach((particle, i) => {
      dummy.scale.setScalar(0);
      if (particle.age < particle.life) {
        active = true;
        particle.age += dt;
        const keep = Math.exp(-2.5 * dt);
        particle.vx *= keep;
        particle.vy = particle.vy * keep - 4.4 * dt;
        particle.vz *= keep;
        const { age, size, life, phase } = particle;
        particle.x += (particle.vx + Math.sin(age * particle.sway + phase) * .55) * dt;
        particle.y += particle.vy * dt;
        particle.z += particle.vz * dt;
        dummy.position.set(particle.x, particle.y, particle.z);
        dummy.scale.set(size, size, size).multiplyScalar(1 - smooth(life * .72, life, age));
        dummy.rotation.set(age * particle.spin[0] + phase, age * particle.spin[1], phase + age * particle.spin[2]);
      }
      dummy.updateMatrix();
      object.setMatrixAt(i, dummy.matrix);
    });
    object.instanceMatrix.needsUpdate = true;
  }

  function burst(x, y, z, amount, power, palette) {
    active = true;
    for (let i = 0; i < amount; i += 1) {
      const angle = Math.random() * TAU;
      const speed = (.38 + Math.random() * .9) * power;
      const particle = particles[cursor];
      Object.assign(particle, {
        x, y, z,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed + 1.4,
        vz: (Math.random() - .5) * speed,
        age: 0,
        life: 2.2 + Math.random() * 1.6,
        size: .07 + Math.random() * .09,
        phase: angle,
        sway: 2.5 + Math.random() * 3,
        spin: [3 + Math.random() * 7, 2 + Math.random() * 5, 1 + Math.random() * 4],
      });
      object.setColorAt(cursor, palette[i % palette.length]);
      cursor = (cursor + 1) % count;
    }
    object.instanceColor.needsUpdate = true;
  }

  function reset() {
    for (const particle of particles) particle.age = Infinity;
    active = true;
    render(0);
  }
  reset();
  return { render, burst, reset };
}

function makeOrbits(scene) {
  const group = new THREE.Group();
  const count = 5;
  const tails = [];
  for (let i = 0; i < count; i += 1) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(34 * 3), 3));
    const material = new THREE.LineBasicMaterial({ color: "#ffc79d", transparent: true, opacity: .42, blending: THREE.AdditiveBlending });
    const tail = new THREE.Line(geometry, material);
    tail.frustumCulled = false;
    group.add(tail);
    const gem = mesh(group, new THREE.OctahedronGeometry(.075 - i * .013), starlight("#ffc79d"));
    const shine = glowSprite("#ffc79d", .7 - i * .08, 1.4);
    gem.add(shine);
    tails.push({ tail, gem, shine });
  }
  scene.add(group);
  const point = new THREE.Vector3();

  function render(time, theme, opened, anchor, scale) {
    const strength = opened ? 1.04 : 1.24;
    group.position.copy(anchor).multiplyScalar(.92);
    group.scale.setScalar(scale);
    tails.forEach(({ tail, gem }, index) => {
      const coordinates = tail.geometry.attributes.position;
      const phase = (theme.seed % 1000) / 1000 * TAU + index * 2.08;
      for (let n = 0; n < coordinates.count; n += 1) {
        const t = time * (.49 + index * .11) + phase - (n / coordinates.count) * (.51 + index * .18);
        const x = Math.cos(t) * (3.4 + .3 * index) * strength;
        const z = Math.sin(t) * 1.85;
        let y = Math.sin(t) * (1.62 + .18 * index) + x * (.23 - index * .17);
        if (theme.orbit === "wave" || theme.orbit === "figure8") y = Math.sin(t * 2) * (1.3 + .27 * index);
        if (theme.orbit === "bloom") y *= Math.cos(t * 3);
        if (theme.orbit === "arch") y = y * .55 + 2 - x * x * .093;
        if (theme.orbit === "comet") y = y * .42 + x * .55;
        point.set(x, y, z);
        coordinates.setXYZ(n, point.x, point.y, point.z);
        if (n === 0) gem.position.copy(point);
      }
      coordinates.needsUpdate = true;
      gem.rotation.set(time * .64, time * 1.55, time * .34);
      gem.scale.setScalar(.65 + .43 * Math.sin(time * 2.7 + index));
    });
  }

  function setPalette(colors) {
    tails.forEach(({ tail, gem, shine }, index) => {
      const color = colors[(index + 1) % colors.length];
      tail.material.color.copy(color);
      gem.material.color.copy(color).multiplyScalar(2.6);
      shine.material.color.copy(color).multiplyScalar(1.4);
    });
  }
  return { render, setPalette };
}

function makeConstellations(scene) {
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.Float32BufferAttribute(new Float32Array(32 * 2 * 3), 3);
  geometry.setAttribute("position", positions);
  const material = new THREE.LineBasicMaterial({
    transparent: true, opacity: .42, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const links = new THREE.LineSegments(geometry, material);
  links.frustumCulled = false;
  const lights = new THREE.Group();
  const lamp = new THREE.OctahedronGeometry(.055);
  const lampMaterial = starlight("#ffd4ab");
  const stars = Array.from({ length: 20 }, () => mesh(lights, lamp, lampMaterial));
  const group = new THREE.Group();
  group.add(links, lights);
  scene.add(group);

  function setTheme(theme) {
    const rng = randomFrom(theme.seed ^ 0xff73a3);
    material.color.set(theme.colors[2]);
    lampMaterial.color.set(theme.colors[3]).multiplyScalar(2.4);
    const centers = [[-3.25, 1.9], [3.25, 1.85], [-3.55, -1.2], [3.55, -1.12]];
    let n = 0;
    for (const [index, [x, y]] of centers.entries()) {
      const cluster = stars.slice(index * 5, index * 5 + 5);
      for (const [i, star] of cluster.entries()) {
        const angle = i * TAU / cluster.length + (rng() - .5);
        const radius = .37 + rng() * .54;
        star.position.set(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, -1.6 - rng() * 2);
        star.scale.setScalar(.55 + rng() * .9);
      }
      const extra = rng() > .45 ? [[0, 2], [2, 4]] : [[0, 3]];
      for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4], ...extra]) {
        const start = cluster[a].position;
        const end = cluster[b].position;
        positions.setXYZ(n++, start.x, start.y, start.z);
        positions.setXYZ(n++, end.x, end.y, end.z);
      }
    }
    geometry.setDrawRange(0, n);
    positions.needsUpdate = true;
  }

  function render(time, opened) {
    group.visible = opened;
    group.rotation.z = .06 * Math.sin(time * .41);
    lights.rotation.y = .013 * Math.cos(time * .55);
    material.opacity = .34 + .19 * Math.sin(time * 1.32);
  }
  return { setTheme, render };
}

export function createScene(host, options) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "high-performance" });
  if (!context) throw new Error("WebGL 2 is unavailable.");
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, .1, 60);
  const viewOffset = new THREE.Vector3();
  const ray = new THREE.Vector3();
  const aim = new THREE.Vector2();
  const worldPoint = new THREE.Vector3();
  const sky = particleCloud();
  const orbits = makeOrbits(scene);
  const constellations = makeConstellations(scene);
  const bursts = confetti(scene);
  const fireworks = createFireworks(scene);
  const skyEffects = createSkyEffects(scene);
  const party = createPartyAtmosphere(scene);
  const marquee = createNameMarquee(scene);
  const waves = [shockwave(), shockwave()];
  const figure = new THREE.Group();
  const envelope = new THREE.Group();
  const centerpiece = new THREE.Group();
  const white = new THREE.HemisphereLight("#ffede7", "#5a2850", 1.05);
  const rim = new THREE.DirectionalLight("#ffb4e2", 3.4);
  const keyLight = new THREE.DirectionalLight("#fff0d2", 2.9);
  const fill = new THREE.DirectionalLight("#b598ff", 1.2);
  const warm = new THREE.PointLight("#ffb066", 0, 9, 1.4);
  const builders = { envelope: makeJewel, cake: makeCake, aurora: makePlanet, gift: makeGift, fireworks: makeStarCore };
  let theme;
  let colors;
  let paused = options.paused;
  let onScreen = true;
  let available = true;
  let frameId = 0;
  let previousTime;
  let elapsed = 0;
  let revealStart = -Infinity;
  let didBurst = false;
  let nextFirework = Infinity;
  let nextMeteor = Infinity;
  let nameBurst = false;
  let halfWidth = 4;
  let halfHeight = 4;
  let baseDistance = 12.5;
  let wide = true;
  let cardSeed;
  let animators;
  let activity;
  let wave = 0;
  let useBloom = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  let maxRatio = 1.8;
  let samples = 0;
  let slowFrames = 0;
  let environment;
  let ready = false;

  rim.position.set(4, 2, -3);
  keyLight.position.set(-4, 6, 7);
  fill.position.set(4, -3, 5);
  figure.add(envelope, centerpiece);
  scene.add(white, rim, keyLight, fill, warm, sky.object, figure, ...waves);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = .9;
  camera.position.z = 12.5;
  host.replaceChildren(canvas);

  function buildEnvironment() {
    const generator = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    environment?.dispose();
    environment = generator.fromScene(room, .04);
    scene.environment = environment.texture;
    scene.environmentIntensity = .42;
    room.dispose?.();
    generator.dispose();
  }
  buildEnvironment();

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .62, .45, 1.45);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const fx = {
    rate: (perSecond, delta) => Math.floor(perSecond * delta + Math.random()),
    fountain(object, amount, spread = .55, lift = 2.1) {
      if (paused || activity || amount <= 0) return;
      object.getWorldPosition(worldPoint);
      const scale = figure.scale.x;
      fireworks.fountain(worldPoint, amount, colors, spread * scale, lift * scale);
    },
  };
  fireworks.onBurst = (type) => options.onFirework?.(type);

  function makeCardObjects() {
    for (const group of [envelope, centerpiece]) {
      if (!group.children.length) continue;
      const previous = new THREE.Group();
      previous.add(...group.children.slice());
      dispose(previous);
    }
    if (cardSeed === undefined) return;
    const rng = randomFrom(cardSeed);
    const palette = theme.colors.slice();
    let offset = theme.id === "envelope" ? 0 : Math.floor(rng() * palette.length);
    while (offset-- > 0) palette.push(palette.shift());
    const stationery = theme.id === "envelope" ? makeEnvelope(envelope, palette, cardSeed) : undefined;
    const centerpieceMove = builders[theme.id](centerpiece, palette, rng, fx);
    animators = { ...stationery, centerpieceMove };
  }

  function emitWave(position, scale, color = colors[3]) {
    const ring = waves[wave];
    wave = (wave + 1) % waves.length;
    ring.position.copy(position);
    ring.userData = { start: elapsed, scale };
    ring.material.uniforms.uColor.value.copy(color);
    ring.visible = true;
  }

  function launchRocket(show) {
    const depth = -2.6 - Math.random() * 1.8;
    const reach = (baseDistance - depth) / baseDistance;
    const width = halfWidth * reach;
    const height = halfHeight * reach;
    let x;
    let y;
    if (show) {
      x = lerp(-.82, .82, Math.random());
      y = lerp(wide ? .02 : -.1, .72, Math.random());
    } else if (!wide) {
      x = lerp(-.7, .7, Math.random());
      y = lerp(-.38, .04, Math.random());
    } else if (theme.id === "aurora") {
      x = (Math.random() < .5 ? -1 : 1) * lerp(.55, .86, Math.random());
      y = lerp(-.12, .36, Math.random());
    } else {
      x = Math.sign(theme.wide[0]) * lerp(.2, .86, Math.random());
      y = lerp(.12, .7, Math.random());
    }
    const shells = show ? SHELLS : ["peony", "ring", "willow", "double", "chrysanthemum", "palm", "heart", "heart"];
    const type = shells[Math.floor(Math.random() * shells.length)];
    fireworks.launch(x * width + (Math.random() - .5) * width * .3, -height * 1.06, depth, x * width, y * height, type, colors,
      (show ? 1.08 : .88) * clamp(height / 4.6, .62, 1.3));
  }

  function paint(delta = 0) {
    if (!available || !ready) return;
    const opened = cardSeed !== undefined;
    const time = elapsed - revealStart;
    glowClock.value = elapsed;
    sky.uniforms.uTime.value = elapsed;
    sky.uniforms.uReveal.value = opened ? 1 : 0;
    const anchor = figure.position;
    orbits.render(elapsed, theme, opened, anchor, figure.scale.x);
    constellations.render(elapsed, opened && !activity);
    skyEffects.render(elapsed, camera.aspect, camera.position.z, paused);
    party.render(elapsed, time, halfWidth, halfHeight, opened, activity);
    viewOffset.lerp(aim, paused ? 1 : 1 - Math.exp(-7.5 * delta));
    const intro = opened && !paused ? 1 - smooth(0, 2.3, time) : 0;
    const drift = paused ? 0 : 1;
    camera.position.x = viewOffset.x * .48 + Math.sin(elapsed * .13) * .24 * drift;
    camera.position.y = viewOffset.y * .32 + Math.cos(elapsed * .17) * .15 * drift;
    camera.position.z = baseDistance * (1 + .16 * intro * intro * intro);
    camera.lookAt(0, 0, 0);
    const hasEnvelope = theme.id === "envelope";
    marquee.render(time, hasEnvelope && opened && !activity, halfWidth, halfHeight, camera.position.z, wide, anchor);
    const introTime = hasEnvelope ? .64 : .03;
    envelope.visible = hasEnvelope && opened && !activity && time < 1.65;
    centerpiece.visible = opened && !activity && time > introTime;
    warm.intensity = 0;
    if (opened) {
      const { card, flap, seal, light, centerpieceMove } = animators;
      if (hasEnvelope) {
        const rise = smooth(.21, .98, time);
        const flight = smooth(.91, 1.65, time);
        envelope.position.set(flight * -4, Math.sin(time * 3) * .075 - flight * 4.2 - .21, flight * .8);
        envelope.rotation.set(-.09 + flight * -.48, .13 + flight * .63, .14 + .28 * flight);
        envelope.scale.setScalar((.82 + smooth(0, .33, time) * .18) * (1 - .46 * flight));
        flap.rotation.x = -2.88 * smooth(.13, .71, time);
        seal.visible = time < .28;
        card.position.set(0, rise * 2.9 - .14, -.09 + rise * .28);
        card.rotation.z = -.22 * rise;
        light.position.y = .35 + rise * 1.6;
        light.material.opacity = smooth(.1, .55, time) * (1 - smooth(.9, 1.4, time));
      }
      const bloomIn = smooth(introTime, introTime + .84, time);
      const pop = Math.sin(Math.PI * bloomIn) * Math.exp(-bloomIn * 1.2);
      centerpiece.position.set(0, -.19 + Math.sin(elapsed * 1.72) * .15 - (1 - bloomIn) * 1.75, .15);
      const spin = theme.id === "aurora" ? .07 * Math.sin(elapsed * .5) : elapsed * .44;
      centerpiece.rotation.set(.08 - viewOffset.y * .16, spin + viewOffset.x * .25 + (1 - bloomIn) * 1.4, .055 * Math.sin(elapsed));
      centerpiece.scale.setScalar(.2 + bloomIn * .8 + .22 * pop);
      centerpieceMove(elapsed, bloomIn, time, paused ? 0 : delta);
      if (theme.id === "cake") {
        warm.position.set(anchor.x, anchor.y + 1.6 * figure.scale.x, 1.6);
        warm.intensity = 2.6 * bloomIn * (.9 + .1 * Math.sin(elapsed * 13));
      }
      if (!didBurst && time > .91 && !paused && !activity) {
        didBurst = true;
        bursts.burst(anchor.x, anchor.y + .58, 1.8, 120, 5.3, colors);
        bursts.burst(anchor.x - 1, anchor.y + 1.4, .1, 46, 3.5, colors);
        emitWave(worldPoint.set(anchor.x, anchor.y, .4), 9 * figure.scale.x);
      }
      if (time > nextFirework && !paused && !activity) {
        const show = theme.id === "fireworks";
        const count = show ? (Math.random() < .2 ? 3 : Math.random() < .5 ? 2 : 1) : 1;
        for (let i = 0; i < count; i += 1) launchRocket(show);
        nextFirework = time + (show ? .6 + Math.random() * .75 : 2.5 + Math.random() * 1.8);
      }
      if (hasEnvelope && !nameBurst && !activity && !paused && time > 2.04) {
        nameBurst = true;
        bursts.burst(halfWidth * (wide ? .17 : 0), halfHeight * (wide ? .45 : -.18), 2.5, 95, 4.7, colors);
        fireworks.burst(halfWidth * (wide ? .17 : 0), halfHeight * (wide ? .45 : -.18), 1.2, "sparkle", colors, 1.6);
      }
      if (elapsed > nextMeteor && !paused && !activity) {
        skyEffects.shower(theme, elapsed);
        nextMeteor = elapsed + 9.5 + theme.seed % 5;
      }
    }
    waves.forEach((ring) => {
      if (!ring.visible) return;
      const progress = (elapsed - ring.userData.start) / 1.05;
      ring.visible = progress < 1 && !paused;
      ring.material.uniforms.uProgress.value = clamp(progress, 0, 1);
      ring.scale.setScalar(ring.userData.scale);
      ring.quaternion.copy(camera.quaternion);
    });
    fireworks.update(paused ? 0 : delta);
    bursts.render(delta);
    if (useBloom) composer.render(delta);
    else renderer.render(scene, camera);
  }

  function frame(time) {
    frameId = 0;
    const delta = previousTime === undefined ? 0 : Math.min((time - previousTime) / 1000, .05);
    previousTime = time;
    elapsed += delta;
    paint(delta);
    if (samples < 180 && elapsed > 2.5) {
      samples += 1;
      if (delta > .045) slowFrames += 1;
      if (samples === 180 && slowFrames > 100) {
        useBloom = false;
        maxRatio = 1.3;
        resize();
      }
    }
    schedule();
  }

  function schedule() {
    if (ready && available && onScreen && !paused && !document.hidden && !frameId) frameId = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(frameId);
    frameId = 0;
    previousTime = undefined;
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, maxRatio, Math.sqrt(1_650_000 / (width * height)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    camera.aspect = width / height;
    baseDistance = clamp(10.5 / camera.aspect, 12.5, 27);
    camera.position.z = baseDistance;
    halfHeight = baseDistance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    halfWidth = halfHeight * camera.aspect;
    pointScale.value = height * ratio / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    wide = width >= 780;
    const [x, y, magnitude] = figureOrigin(theme, width);
    const scale = magnitude * (width >= 780 ? clamp(halfWidth / 4.75, .79, 1.38) : Math.min(1.26, halfWidth * .37));
    figure.position.set(halfWidth * x, halfHeight * y, 0);
    figure.scale.setScalar(scale);
    skyEffects.placeCandle(figure.position, scale);
    sky.object.scale.set(Math.max(1, halfWidth / 6), Math.max(1, halfHeight / 5), 1);
    camera.updateProjectionMatrix();
    sky.uniforms.uRatio.value = ratio;
    paint();
  }

  function setTheme(value) {
    theme = value;
    colors = value.colors.map((color) => new THREE.Color(color));
    sky.setTheme(theme);
    orbits.setPalette(colors);
    constellations.setTheme(theme);
    skyEffects.setTheme(theme);
    party.setTheme(theme);
    makeCardObjects();
    resize();
  }

  setTheme(options.theme);
  new ResizeObserver(resize).observe(host);
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) schedule();
    else stop();
  }).observe(host);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else schedule();
  });
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    available = false;
    stop();
    options.availability(false);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    available = true;
    buildEnvironment();
    options.availability(true);
    resize();
    schedule();
  });
  // Compile every scene's shaders in parallel up front: ANGLE compiles are slow and would otherwise stall each first visit.
  const warmup = new THREE.Group();
  scene.add(warmup);
  for (const build of Object.values(builders)) build(warmup.add(new THREE.Group()).children.at(-1), theme.colors, randomFrom(7), fx);
  makeEnvelope(warmup.add(new THREE.Group()).children.at(-1), theme.colors, 7);
  const hidden = [];
  scene.traverse((child) => {
    if (child.visible) return;
    hidden.push(child);
    child.visible = true;
  });
  renderer.compileAsync(scene, camera).catch(() => {}).then(() => {
    for (const child of hidden) child.visible = false;
    warmup.visible = false;
    ready = true;
    options.availability(true);
    resize();
    schedule();
  });

  function screenPoint(x, y, depth = 2.5) {
    camera.updateMatrixWorld();
    ray.set(clamp(x, -1, 1), clamp(y, -1, 1), .2).unproject(camera).sub(camera.position).normalize();
    const distance = (depth - camera.position.z) / ray.z;
    return worldPoint.set(camera.position.x + ray.x * distance, camera.position.y + ray.y * distance, depth);
  }

  function scatter(x, y, count, power) {
    const point = screenPoint(x, y);
    bursts.burst(point.x, point.y, point.z, count, power, colors);
    return point;
  }

  return {
    get available() { return available; },
    setTheme,
    setPaused(value) {
      paused = value;
      if (paused) {
        stop();
        aim.set(0, 0);
        bursts.reset();
        fireworks.reset();
        skyEffects.stopMeteors();
        didBurst = true;
        paint();
      } else schedule();
    },
    aim(x, y) { aim.set(x, y); },
    scatter(x, y) {
      const point = scatter(x, y, 30, 3.6);
      fireworks.burst(point.x, point.y, point.z, "sparkle", colors, .85);
      emitWave(point, 2.2);
    },
    paintStardust(x, y) {
      const point = screenPoint(x, y);
      fireworks.stardust(point, 7, colors);
      bursts.burst(point.x, point.y, point.z, 2, 1.1, colors);
    },
    celebrate(x, y) {
      const point = scatter(x, y, 110, 5.45);
      fireworks.burst(point.x, point.y, point.z - 1, "heart", colors, 1.15);
      emitWave(point, 5);
      for (let i = 0; i < 3; i += 1) launchRocket(true);
    },
    shower() {
      skyEffects.shower(theme, elapsed);
      nextMeteor = elapsed + 10;
    },
    setActivity(value, extinguished) {
      activity = value;
      skyEffects.setActivity(value, extinguished, elapsed);
      if (activity && cardSeed !== undefined && elapsed - revealStart < 1.65) {
        revealStart = elapsed - 2;
        didBurst = true;
      }
      paint();
    },
    reveal(seed, name = "") {
      if (cardSeed !== seed) {
        cardSeed = seed;
        makeCardObjects();
      }
      didBurst = paused;
      nameBurst = paused;
      revealStart = paused ? elapsed - 2 : elapsed;
      nextFirework = theme.id === "envelope" ? 5.4 : theme.id === "fireworks" ? .45 : 1.5;
      nextMeteor = elapsed + 2.7;
      if (theme.id === "envelope") marquee.set(name, theme.colors);
      bursts.reset();
      paint();
    },
  };
}
