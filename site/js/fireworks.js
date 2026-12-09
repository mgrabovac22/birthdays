import * as THREE from "three";
import { outputChunk, pointScale } from "./glow.js";

const TAU = Math.PI * 2;
const GOLD = new THREE.Color("#ffc46e");
const WHITE = new THREE.Color("#fff3e2");
const SPARK = 0;
const ROCKET = 1;
const STROBE = 2;
const SPLITTER = 3;
const FLASH = 4;
export const SHELLS = ["peony", "ring", "willow", "crossette", "double", "chrysanthemum", "heart", "palm"];

export function createFireworks(scene, capacity = 4200) {
  const position = new Float32Array(capacity * 3);
  const velocity = new Float32Array(capacity * 3);
  const color = new Float32Array(capacity * 3);
  const age = new Float32Array(capacity).fill(Infinity);
  const life = new Float32Array(capacity);
  const size = new Float32Array(capacity);
  const drag = new Float32Array(capacity);
  const gravity = new Float32Array(capacity);
  const trail = new Float32Array(capacity);
  const mode = new Uint8Array(capacity);
  const payload = new Array(capacity);
  let cursor = 0;
  let awake = false;
  let fresh = false;
  let onBurst;

  const drawPosition = new Float32Array(capacity * 3);
  const drawColor = new Float32Array(capacity * 3);
  const drawSize = new Float32Array(capacity);
  const pointGeometry = new THREE.BufferGeometry();
  const pointAttributes = [
    ["position", drawPosition, 3], ["aColor", drawColor, 3], ["aSize", drawSize, 1],
  ].map(([name, array, width]) => {
    const attribute = new THREE.BufferAttribute(array, width).setUsage(THREE.DynamicDrawUsage);
    pointGeometry.setAttribute(name, attribute);
    return attribute;
  });
  const points = new THREE.Points(pointGeometry, new THREE.ShaderMaterial({
    uniforms: { uScale: pointScale },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uScale;
      attribute vec3 aColor;
      attribute float aSize;
      varying vec3 vColor;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.);
        gl_PointSize = max(1.2, aSize * uScale / -view.z);
        vColor = aColor;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - .5) * 2.;
        float core = 1. - smoothstep(0., .34, d);
        float halo = pow(max(0., 1. - d), 2.3);
        gl_FragColor = vec4(vColor * (.55 + core * 1.25), clamp(core + halo * .55, 0., 1.));
        ${outputChunk}
      }`,
  }));
  points.frustumCulled = false;

  const linePosition = new Float32Array(capacity * 6);
  const lineColor = new Float32Array(capacity * 6);
  const lineAlpha = new Float32Array(capacity * 2);
  const lineGeometry = new THREE.BufferGeometry();
  const lineAttributes = [
    ["position", linePosition, 3], ["aColor", lineColor, 3], ["aAlpha", lineAlpha, 1],
  ].map(([name, array, width]) => {
    const attribute = new THREE.BufferAttribute(array, width).setUsage(THREE.DynamicDrawUsage);
    lineGeometry.setAttribute(name, attribute);
    return attribute;
  });
  const lines = new THREE.LineSegments(lineGeometry, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aColor;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        gl_FragColor = vec4(vColor, vAlpha);
        ${outputChunk}
      }`,
  }));
  lines.frustumCulled = false;
  const group = new THREE.Group();
  group.add(lines, points);
  scene.add(group);

  function spawn(x, y, z, vx, vy, vz, tint, intensity, lifetime, radius, resistance, fall, streak, kind = SPARK) {
    const i = cursor;
    cursor = (cursor + 1) % capacity;
    const j = i * 3;
    position[j] = x; position[j + 1] = y; position[j + 2] = z;
    velocity[j] = vx; velocity[j + 1] = vy; velocity[j + 2] = vz;
    color[j] = tint.r * intensity; color[j + 1] = tint.g * intensity; color[j + 2] = tint.b * intensity;
    age[i] = 0;
    life[i] = lifetime;
    size[i] = radius;
    drag[i] = resistance;
    gravity[i] = fall;
    trail[i] = streak;
    mode[i] = kind;
    payload[i] = undefined;
    awake = true;
    fresh = true;
    return i;
  }

  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const jitter = (amount) => (Math.random() - .5) * amount;

  function flash(x, y, z, scale, tint = WHITE) {
    spawn(x, y, z, 0, 0, 0, tint, 4.5, .26, 1.5 * scale, 0, 0, 0, FLASH);
    spawn(x, y, z, 0, 0, 0, tint, 1.2, .55, 3.4 * scale, 0, 0, 0, FLASH);
  }

  function sphere(x, y, z, count, speed, a, b, options = {}) {
    const { lifetime = 1.6, kind = SPARK, streak = .07, resistance = 1.45, fall = 1.05, radius = .085, intensity = 2.4 } = options;
    const offset = Math.random() * TAU;
    for (let i = 0; i < count; i += 1) {
      const k = (i + .5) / count;
      const u = 1 - 2 * k;
      const ring = Math.sqrt(1 - u * u);
      const angle = i * 2.39996 + offset;
      const s = speed * (.9 + Math.random() * .2);
      spawn(x, y, z, Math.cos(angle) * ring * s, u * s, Math.sin(angle) * ring * s,
        i % 3 ? a : b, intensity, lifetime * (.82 + Math.random() * .36), radius, resistance, fall, streak, kind);
    }
  }

  function burst(x, y, z, type, palette, scale = 1) {
    const a = pick(palette);
    let b = pick(palette);
    if (b === a) b = palette[(palette.indexOf(a) + 2) % palette.length];
    flash(x, y, z, scale, a.clone().lerp(WHITE, .6));
    onBurst?.(type);
    switch (type) {
      case "ring": {
        const axis = new THREE.Vector3(jitter(1.2), jitter(1.2), 1).normalize();
        const u = new THREE.Vector3(1, 0, 0).cross(axis).normalize();
        const v = axis.clone().cross(u);
        for (let i = 0; i < 84; i += 1) {
          const angle = i / 84 * TAU;
          const s = 2.7 * scale;
          spawn(x, y, z, (Math.cos(angle) * u.x + Math.sin(angle) * v.x) * s, (Math.cos(angle) * u.y + Math.sin(angle) * v.y) * s,
            (Math.cos(angle) * u.z + Math.sin(angle) * v.z) * s, i % 2 ? a : b, 2.6, 1.5 + Math.random() * .4, .09, 1.5, .9, .06);
        }
        sphere(x, y, z, 26, .9 * scale, WHITE, b, { lifetime: 1.1, kind: STROBE, radius: .06 });
        break;
      }
      case "heart": {
        const tilt = jitter(.4);
        for (let i = 0; i < 110; i += 1) {
          const t = i / 110 * TAU;
          const hx = 16 * Math.sin(t) ** 3 / 17;
          const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17;
          const s = 2.55 * scale;
          spawn(x, y, z, (hx * Math.cos(tilt) - hy * Math.sin(tilt)) * s, (hx * Math.sin(tilt) + hy * Math.cos(tilt)) * s + .25,
            jitter(.25), i % 4 ? a : b, 2.8, 1.7 + Math.random() * .3, .095, 1.5, .55, .05);
        }
        sphere(x, y, z, 30, .7 * scale, WHITE, a, { lifetime: 1.2, kind: STROBE, radius: .055 });
        break;
      }
      case "willow":
        sphere(x, y, z, 96, 2.1 * scale, GOLD, GOLD.clone().lerp(a, .35), {
          lifetime: 2.9, streak: .2, resistance: 1.05, fall: 1.75, radius: .07, intensity: 2.1,
        });
        break;
      case "crossette":
        for (let i = 0; i < 14; i += 1) {
          const angle = i / 14 * TAU + jitter(.3);
          const lift = jitter(.9);
          const s = 2.5 * scale;
          const index = spawn(x, y, z, Math.cos(angle) * s, Math.sin(angle) * s + lift, jitter(1.4),
            i % 2 ? a : b, 2.7, .6 + Math.random() * .12, .11, 1.1, .75, .09, SPLITTER);
          payload[index] = [a, b];
        }
        break;
      case "double":
        sphere(x, y, z, 96, 2.85 * scale, a, a, { lifetime: 1.75 });
        sphere(x, y, z, 54, 1.35 * scale, b, WHITE, { lifetime: 1.35, radius: .075 });
        break;
      case "chrysanthemum":
        sphere(x, y, z, 120, 2.7 * scale, a, b, { lifetime: 1.9, kind: STROBE, streak: .11 });
        break;
      case "palm":
        for (let i = 0; i < 9; i += 1) {
          const angle = i / 9 * TAU + jitter(.2);
          for (let n = 0; n < 9; n += 1) {
            const s = (1.1 + n * .2) * scale;
            spawn(x, y, z, Math.cos(angle) * s, Math.sin(angle) * s + .9, jitter(.5),
              n % 3 ? GOLD : a, 2.4, 1.9 + Math.random() * .4, .08, 1.25, 1.45, .14);
          }
        }
        break;
      case "sparkle":
        for (let i = 0; i < 38; i += 1) {
          const angle = Math.random() * TAU;
          const lift = Math.random() * 2 - 1;
          const s = (.5 + Math.random() * 1.6) * scale;
          const ring = Math.sqrt(1 - lift * lift);
          spawn(x, y, z, Math.cos(angle) * ring * s, lift * s + .4, Math.sin(angle) * ring * s,
            pick(palette), 2.6, .55 + Math.random() * .5, .05, 2.2, .9, .045, i % 3 ? SPARK : STROBE);
        }
        break;
      default:
        sphere(x, y, z, 110, 2.65 * scale, a, b);
    }
  }

  function split(i) {
    const j = i * 3;
    const [a, b] = payload[i];
    payload[i] = undefined;
    const turn = Math.random() * TAU;
    for (let n = 0; n < 4; n += 1) {
      const angle = turn + n * TAU / 4;
      spawn(position[j], position[j + 1], position[j + 2], velocity[j] * .3 + Math.cos(angle) * 1.4,
        velocity[j + 1] * .3 + Math.sin(angle) * 1.4, jitter(.6), n % 2 ? a : b, 2.8, .75 + Math.random() * .3, .08, 1.4, 1, .07);
    }
    spawn(position[j], position[j + 1], position[j + 2], 0, 0, 0, WHITE, 3, .16, .5, 0, 0, 0, FLASH);
  }

  function update(dt) {
    if (!awake) return;
    fresh = false;
    let n = 0;
    for (let i = 0; i < capacity; i += 1) {
      if (!(age[i] < life[i])) continue;
      age[i] += dt;
      const j = i * 3;
      if (age[i] >= life[i]) {
        if (mode[i] === ROCKET) {
          const [type, palette, scale] = payload[i];
          payload[i] = undefined;
          burst(position[j], position[j + 1], position[j + 2], type, palette, scale);
        } else if (mode[i] === SPLITTER) split(i);
        continue;
      }
      const keep = Math.exp(-drag[i] * dt);
      velocity[j] *= keep;
      velocity[j + 1] = velocity[j + 1] * keep - gravity[i] * dt;
      velocity[j + 2] *= keep;
      position[j] += velocity[j] * dt;
      position[j + 1] += velocity[j + 1] * dt;
      position[j + 2] += velocity[j + 2] * dt;
      const t = age[i] / life[i];
      let bright = 1 - t * t;
      if (mode[i] === FLASH) bright = (1 - t) ** 3;
      else if (mode[i] === ROCKET) {
        bright = .8 + .4 * Math.random();
        if (Math.random() < dt * 75) {
          spawn(position[j] + jitter(.04), position[j + 1] - .05, position[j + 2], -velocity[j] * .08 + jitter(.5),
            -velocity[j + 1] * .12 + jitter(.3), jitter(.3), GOLD, 1.9, .3 + Math.random() * .35, .045, 2.6, 1.6, .035);
        }
      } else if (mode[i] === STROBE && t > .4) bright *= Math.sin(age[i] * 42 + i * 1.7) > .15 ? 1.45 : .06;
      const k = n * 3;
      drawPosition[k] = position[j];
      drawPosition[k + 1] = position[j + 1];
      drawPosition[k + 2] = position[j + 2];
      drawColor[k] = color[j] * bright;
      drawColor[k + 1] = color[j + 1] * bright * (1 - .18 * t);
      drawColor[k + 2] = color[j + 2] * bright * (1 - .35 * t);
      drawSize[n] = size[i] * (mode[i] === FLASH ? 1 + t * 1.6 : 1 - .45 * t);
      const l = n * 6;
      const streak = trail[i];
      linePosition[l] = position[j];
      linePosition[l + 1] = position[j + 1];
      linePosition[l + 2] = position[j + 2];
      linePosition[l + 3] = position[j] - velocity[j] * streak;
      linePosition[l + 4] = position[j + 1] - velocity[j + 1] * streak;
      linePosition[l + 5] = position[j + 2] - velocity[j + 2] * streak;
      for (let c = 0; c < 3; c += 1) {
        lineColor[l + c] = drawColor[k + c] * .75;
        lineColor[l + 3 + c] = drawColor[k + c] * .2;
      }
      lineAlpha[n * 2] = streak ? Math.min(1, bright) * .85 : 0;
      lineAlpha[n * 2 + 1] = 0;
      n += 1;
    }
    awake = n > 0 || fresh;
    pointGeometry.setDrawRange(0, n);
    lineGeometry.setDrawRange(0, n * 2);
    for (const [attributes, vertices] of [[pointAttributes, n], [lineAttributes, n * 2]]) {
      for (const attribute of attributes) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, Math.max(1, vertices) * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }

  return {
    group,
    get busy() { return awake; },
    set onBurst(value) { onBurst = value; },
    launch(x0, y0, z, x1, y1, type, palette, scale = 1) {
      const time = 1.05 + Math.random() * .4;
      const fall = 2.1;
      const index = spawn(x0, y0, z, (x1 - x0) / time, (y1 - y0) / time + .5 * fall * time, 0,
        GOLD, 2.4, time, .1, 0, fall, .06, ROCKET);
      payload[index] = [type, palette, scale];
    },
    burst,
    fountain(origin, amount, palette, spread = .55, lift = 2.1) {
      for (let i = 0; i < amount; i += 1) {
        const tint = Math.random() < .55 ? GOLD : Math.random() < .5 ? WHITE : pick(palette);
        spawn(origin.x + jitter(.05), origin.y, origin.z + jitter(.05), jitter(spread * 2), lift * (.65 + Math.random() * .55), jitter(spread * 2),
          tint, 2.6, .45 + Math.random() * .5, .045 + Math.random() * .025, 1.4, 3.1, .045, Math.random() < .3 ? STROBE : SPARK);
      }
    },
    stardust(origin, amount, palette) {
      for (let i = 0; i < amount; i += 1) {
        spawn(origin.x + jitter(.2), origin.y + jitter(.2), origin.z, jitter(.7), jitter(.7) + .15, jitter(.3),
          pick(palette), 2.4, .7 + Math.random() * .7, .05 + Math.random() * .04, 2, .25, .05, STROBE);
      }
    },
    update,
    reset() {
      age.fill(Infinity);
      payload.fill(undefined);
      awake = true;
      update(0);
    },
  };
}
