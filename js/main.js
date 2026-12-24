import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadSpectators } from './spectators.js';
import * as ui from './ui.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { speedway } from './speedway.js';
const { key, play } = ui, $ = q => document.querySelector(q);
let G = { x0: -145, z0: -105, W: 291, D: 211 };
let CP = [[28.4, 60.3], [-79.4, 53.7], [-74.7, -41.6], [29.3, -69.4]], FINISH = [110.2, 7], START = [108.9, 12, Math.atan2(-0.963, -0.269)];

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.domElement.id = 'view'; document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc4e8); scene.fog = new THREE.Fog(0x9fc4e8, 90, 320);
scene.add(new THREE.HemisphereLight(0xdfefff, 0x55603a, 1.8));
const sun = new THREE.DirectionalLight(0xfff0d0, 1.8); sun.position.set(40, 80, 20); scene.add(sun);
const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 600);
function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15; renderer.shadowMap.enabled = true;
const envMap = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 60 }); scene.add(sun.target);
const loader = new GLTFLoader();
const goBtn = $('[data-s=start]'); goBtn.textContent = 'Загрузка…'; goBtn.disabled = true;
const [track, hb] = await Promise.all([
  loader.loadAsync('map/forest_track_v6.glb'),
  fetch('map/height.bin').then(r => r.arrayBuffer()),
]).catch(e => { goBtn.textContent = 'Ошибка загрузки'; throw e; });
const data = new Float32Array(hb), N = G.W * G.D;
const cell = (x, z) => [Math.max(0, Math.min(G.W - 1.001, x - G.x0)), Math.max(0, Math.min(G.D - 1.001, z - G.z0))];
function forestGround(x, z) {
  const [u, v] = cell(x, z), i = u | 0, j = v | 0, a = u - i, b = v - j, p = j * G.W + i;
  return (data[p] * (1 - a) + data[p + 1] * a) * (1 - b) + (data[p + G.W] * (1 - a) + data[p + G.W + 1] * a) * b;
}
const forestRoad = (x, z) => { const [u, v] = cell(x, z); return data[N + Math.round(v) * G.W + Math.round(u)] > 0; };

// сетка препятствий, клетка 0.5 м
const SW = G.W * 2, SD = G.D * 2, solid = new Uint8Array(SW * SD);
function mark(x, z) {
  const i = Math.floor((x - G.x0) * 2), j = Math.floor((z - G.z0) * 2);
  if (i >= 0 && j >= 0 && i < SW && j < SD) solid[j * SW + i] = 1;
}
const HARD = /^(guardrail|fence_rails|post|tyres|hay|rock|barrel|log_stack|fallen_tree|stump|billboard|pit_house|commentator_tower|truck|bridge|arrow_|danger)/;
track.scene.updateMatrixWorld(true);
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), q = new THREE.Vector3();
track.scene.traverse(o => {
  if (/^tree_(el|dub)_\d+$/.test(o.name)) {
    o.getWorldPosition(q); const r = 0.45 * o.scale.x;
    for (let x = -r; x <= r; x += 0.25) for (let z = -r; z <= r; z += 0.25) if (x * x + z * z <= r * r) mark(q.x + x, q.z + z);
  }
  if (!o.isMesh || !(HARD.test(o.name) || HARD.test(o.parent.name))) return;
  const p = o.geometry.attributes.position, ix = o.geometry.index, count = ix ? ix.count : p.count;
  for (let t = 0; t < count; t += 3) {
    [va, vb, vc].forEach((v, k) => v.fromBufferAttribute(p, ix ? ix.getX(t + k) : t + k).applyMatrix4(o.matrixWorld));
    const n = Math.min(60, Math.ceil(Math.max(va.distanceTo(vb), va.distanceTo(vc), vb.distanceTo(vc)) / 0.3) || 1);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      q.copy(va).multiplyScalar(1 - (i + j) / n).addScaledVector(vb, i / n).addScaledVector(vc, j / n);
      const h = q.y - forestGround(q.x, q.z);
      if (h > 0.35 && h < 1.5) mark(q.x, q.z);
    }
  }
});
// выталкивает круг из препятствий, возвращает смещение
function forestPush(x, z, r) {
  let px = 0, pz = 0;
  for (let j = Math.floor((z - r - G.z0) * 2); j <= (z + r - G.z0) * 2; j++)
    for (let i = Math.floor((x - r - G.x0) * 2); i <= (x + r - G.x0) * 2; i++) {
      if (!solid[j * SW + i]) continue;
      const dx = x + px - (G.x0 + i / 2 + 0.25), dz = z + pz - (G.z0 + j / 2 + 0.25), d = Math.hypot(dx, dz), over = r + 0.2 - d;
      if (over > 0 && d > 0.001) { px += dx / d * over; pz += dz / d * over; }
    }
  return [px, pz];
}

// деревья и прочие копии объединяем, чтобы телефон не тормозил
const forest = new THREE.Group(); scene.add(forest);
const groups = new Map();
track.scene.traverse(o => { if (o.isMesh) { const k = o.geometry.uuid + o.material.uuid; (groups.get(k) || groups.set(k, []).get(k)).push(o); } });
for (const list of groups.values()) {
  const m = new THREE.InstancedMesh(list[0].geometry, list[0].material, list.length);
  list.forEach((o, i) => m.setMatrixAt(i, o.matrixWorld)); m.computeBoundingSphere(); m.receiveShadow = true; forest.add(m);
}

const FOREST = { G, ground: forestGround, onRoad: forestRoad, push: forestPush, CP, FINISH, START, laps: 1, speed: 1, radius: 12 };
let T, ground, onRoad, push, START_, oval = null;
async function setTrack(id) {
  if (id === 'oval' && !oval) { oval = await speedway.build(loader); scene.add(oval.group); }
  T = id === 'oval' ? speedway : FOREST;
  ({ G, ground, onRoad, push, CP, FINISH, START: START_ } = T);
  forest.visible = T === FOREST;
  const arena = T === speedway;
  scene.environment = arena ? env : null; scene.fog.color.set(arena ? 0x8a5a72 : 0x9fc4e8);
  renderer.toneMapping = arena ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; renderer.toneMappingExposure = 1.15;
  lampLight.visible = arena; if (oval) oval.group.visible = T === speedway;
  const night = T !== FOREST;
  scene.fog.color.set(night ? 0xc98a78 : 0x9fc4e8); scene.fog.near = night ? 200 : 90; scene.fog.far = night ? 900 : 320;
  sun.color.set(night ? 0xffd2a0 : 0xfff0d0); sun.intensity = night ? 2.4 : 1.8; camera.far = T === FOREST ? 600 : 1200; camera.updateProjectionMatrix();
}

// отражения заката, свет и тень для овала
const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
const envSky = new THREE.SphereGeometry(10, 32, 16), ec = [], c1 = new THREE.Color(), hi = new THREE.Color(0x6a7cff), mid = new THREE.Color(0xffc9a0), low = new THREE.Color(0x2a2a33);
for (let i = 0; i < envSky.attributes.position.count; i++) { const h = envSky.attributes.position.getY(i) / 10; c1.copy(mid).lerp(h > 0 ? hi : low, Math.min(1, Math.abs(h) * 2)); ec.push(c1.r, c1.g, c1.b); }
envSky.setAttribute('color', new THREE.Float32BufferAttribute(ec, 3));
envScene.add(new THREE.Mesh(envSky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
for (let i = 0; i < 8; i++) { const lamp = new THREE.Mesh(new THREE.PlaneGeometry(2, 0.7), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 7.5, 6) })); lamp.position.set(Math.cos(i * 0.785) * 8, 4, Math.sin(i * 0.785) * 8); lamp.lookAt(0, 0, 0); envScene.add(lamp); }
const env = pmrem.fromScene(envScene, 0.02).texture;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const lampLight = new THREE.DirectionalLight(0xffe6bd, 0.7); lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024);
Object.assign(lampLight.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 40 }); scene.add(lampLight, lampLight.target);

const car = new THREE.Group(); car.rotation.order = 'YZX'; scene.add(car);
const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false }));
shadow.scale.set(2.4, 1, 1.2); shadow.position.y = 0.04; car.add(shadow);
const cache = {};
let cur = null;
async function loadCar(id) {
  if (cache[id]) return cache[id];
  const c = ui.CARS[id];
  let file = id === 'pepper' ? null : await loader.loadAsync(`cars/sportcar_${id}.glb`).catch(() => null);
  const recolor = !file && c.paint !== undefined;
  file ||= await loader.loadAsync('cars/sportcar_pepper.glb');
  const model = file.scene;
  if (recolor) model.traverse(o => {
    if (/chili|stem/.test(o.name)) o.visible = false;
    if (o.material && /^paint/.test(o.material.name)) { o.material = o.material.clone(); o.material.color.set(c.paint); }
  });
  const driver = await loader.loadAsync(`drivers/driver_${c.driver}.glb`).then(g => g.scene).catch(() => null);
  if (driver) model.add(driver);
  model.traverse(o => { if (o.isMesh && !/^fx_/.test(o.name)) { o.castShadow = true; if (o.material.isMeshStandardMaterial) { o.material.envMap = envMap; o.material.envMapIntensity = 0.7; } } });
  const mixer = new THREE.AnimationMixer(model), fx = {};
  for (const n of ['dust_start', 'drift', 'dust_brake', 'nitro', 'smoke']) {
    const obj = model.getObjectByName('fx_' + n), clip = THREE.AnimationClip.findByName(file.animations, n);
    if (obj) { obj.visible = false; fx[n] = { obj, action: clip && mixer.clipAction(clip) }; }
  }
  const wheels = ['FL', 'FR', 'RL', 'RR'].map(n => model.getObjectByName('wheel_' + n)).filter(Boolean);
  return cache[id] = { model, driver, mixer, fx, wheels, stats: c.s };
}
function effect(n, on) {
  const f = cur?.fx[n]; if (!f || f.obj.visible === on) return;
  f.obj.visible = on; if (f.action) on ? f.action.reset().play() : f.action.stop();
}

let crowd = null;
loadSpectators(forest, { isPlaying: false, stop() {}, play: () => play('crowd_cheer') }).then(c => crowd = c).catch(e => console.warn(e));

const pos = new THREE.Vector3(), want = new THREE.Vector3(), look = new THREE.Vector3();
let yaw, move, speed, state = 'wait', time, next, nitro, smoke, run = 0, braking, boosting, snap, loops = {};
function reset() {
  run++; [pos.x, pos.z, yaw] = START_; move = yaw; speed = time = next = smoke = 0; nitro = 3; state = 'wait'; snap = true;
  Object.values(loops).forEach(l => l.stop()); loops = {};
  for (const n in cur?.fx || {}) effect(n, false);
}
setTrack('forest'); reset();
const wait = ms => new Promise(r => setTimeout(r, ms));
async function start() {
  reset(); const id = run; await setTrack(ui.map); if (id !== run) return; [pos.x, pos.z, yaw] = START_; move = yaw; drawMap();
  ui.askGyro(); ui.show('start'); ui.hud(); $('#num').style.display = ''; $('#num').textContent = '…'; $('.spd b').textContent = 0;
  renderer.setPixelRatio(Math.min(devicePixelRatio, { 'Высокое': 1.5, 'Среднее': 1.15, 'Низкое': 0.8 }[ui.setting(0)]));
  shadow.visible = false; sun.castShadow = ui.setting(1) === 'Вкл'; $('#fps').hidden = ui.setting(3) !== 'Вкл';
  const [next_] = await Promise.all([loadCar(ui.car), ui.ready]);
  if (id !== run) return;
  if (cur) car.remove(cur.model);
  next_.model.traverse(o => { if (o.isMesh) o.castShadow = !/^fx_/.test(o.name) && !/^fx_/.test(o.parent.name); });
  cur = next_; car.add(cur.model);
  for (const t of ['3', '2', '1']) { $('#num').textContent = t; play('countdown'); await wait(900); if (id !== run) return; }
  $('#num').textContent = 'Старт!'; play('go'); state = 'race';
  for (const n of ['engine_idle_loop', 'engine_high_loop', 'gravel_loop', 'forest_loop', 'crowd_idle_loop']) loops[n] = play(n, true, 0);
  await wait(800); if (id === run) $('#num').style.display = 'none';
}
goBtn.textContent = 'Гонка'; goBtn.disabled = false;
goBtn.onclick = () => { play('ui_click'); start(); };
$('#again').onclick = () => { play('ui_click'); start(); };
document.querySelectorAll('[data-s]').forEach(b => {
  if (b !== goBtn) b.onclick = () => { play(b.dataset.s === 'menu' ? 'ui_back' : 'ui_click'); if (b.dataset.s === 'menu') reset(); if (b.dataset.s === 'win') return; ui.show(b.dataset.s); };
});
$('[data-s=win]').hidden = true;

function step(dt) {
  const racing = state === 'race', [sp, ac, dr] = cur.stats;
  const brake = racing ? !!key.b : speed > 1;
  const gas = racing && !brake && (key.g || ui.option('auto') === 'Вкл');
  const road = onRoad(pos.x, pos.z), boost = racing && !!key.n && nitro > 0;
  nitro = boost ? nitro - dt : Math.min(3, nitro + dt * 0.2);
  const top = (road ? 45 * T.speed * sp / 85 : 18) + (boost ? 15 : 0);
  speed += ((gas ? 14 * ac / 85 : 0) + (boost ? 18 : 0) - (brake ? (speed > 0 ? 28 : 8) : 0)) * dt;
  speed -= speed * (gas || brake ? 0.12 : 0.6) * dt;
  if (speed > top) speed += (top - speed) * Math.min(1, dt * 2.5);
  speed = Math.max(racing ? -10 : 0, speed);
  const drift = racing && !!key.d && Math.abs(speed) > 10, turn = racing ? ui.steer() : 0;
  yaw += turn * (drift ? 1.9 + dr / 200 : 1.6) * Math.max(-1, Math.min(1, speed / 12)) / (1 + Math.abs(speed) / 60) * dt;
  move += Math.atan2(Math.sin(yaw - move), Math.cos(yaw - move)) * Math.min(1, dt * (drift ? 2 : 9));
  const parts = Math.max(1, Math.ceil(Math.abs(speed) * dt / 0.4));
  let hit = 0;
  for (let s = 0; s < parts; s++) {
    pos.x = Math.max(G.x0 + 3, Math.min(G.x0 + G.W - 4, pos.x + Math.cos(move) * speed * dt / parts));
    pos.z = Math.max(G.z0 + 3, Math.min(G.z0 + G.D - 4, pos.z - Math.sin(move) * speed * dt / parts));
    for (const off of [1.35, 0, -1.35]) {
      const [px, pz] = push(pos.x + Math.cos(yaw) * off, pos.z - Math.sin(yaw) * off, 0.9), d = Math.hypot(px, pz);
      if (!d) continue;
      pos.x += px; pos.z += pz;
      const into = -(Math.cos(move) * px - Math.sin(move) * pz) / d * Math.sign(speed);
      if (into > 0) { hit = Math.max(hit, Math.abs(speed) * into); speed *= 1 - 0.55 * into * into / parts - 0.02 * into; }
    }
  }
  smoke -= dt;
  if (hit > 9 && smoke < 1) { play('crash'); navigator.vibrate?.(80); smoke = 1.6; }

  if (boost && !boosting) play('nitro');
  if (brake && !braking && speed > 12 && racing) play('brake');
  boosting = boost; braking = brake;
  if (drift && !loops.drift) loops.drift = play('drift_loop', true);
  if (!drift && loops.drift) { loops.drift.stop(); delete loops.drift; }
  const k = Math.min(1, Math.abs(speed) / 40);
  loops.engine_idle_loop?.set(0.45 * (1 - k), 0.9 + k);
  loops.engine_high_loop?.set(0.45 * k, 0.7 + k * 0.8);
  loops.gravel_loop?.set(road ? 0 : 0.6 * Math.min(1, Math.abs(speed) / 10));
  loops.forest_loop?.set(0.25);
  loops.crowd_idle_loop?.set(Math.max(0, 1 - Math.hypot(pos.x - FINISH[0], pos.z - FINISH[1]) / 80) * 0.6);
  effect('nitro', boost); effect('drift', drift); effect('dust_brake', brake && speed > 8);
  effect('dust_start', gas && speed > 0.5 && speed < 10); effect('smoke', smoke > 0);

  if (!racing) return;
  time += dt;
  const t = CP[next] || FINISH;
  if (Math.hypot(pos.x - t[0], pos.z - t[1]) < T.radius) {
    if (next < CP.length) { next++; play('checkpoint'); }
    else {
      state = 'finish'; play('win_fanfare'); if (T === FOREST) crowd?.celebrate(7); else { oval.celebrate(7); play('crowd_cheer'); }
      $('#time').textContent = `${time.toFixed(1)} с`; ui.show('win');
    }
  }
  $('.spd b').textContent = Math.round(Math.abs(speed) * 3.6);
  $('#cp').textContent = T.laps > 1 ? `${time.toFixed(1)} с · круг ${Math.min(T.laps, 1 + Math.floor(next / 4))}/${T.laps}` : `${time.toFixed(1)} с · ${next}/${CP.length}`;
  $('#nitro').style.opacity = 0.35 + 0.65 * nitro / 3;
}

// мини-карта из той же маски дороги
const roadMap = document.createElement('canvas');
function drawMap() {
  roadMap.width = G.W; roadMap.height = G.D;
  const rg = roadMap.getContext('2d'); rg.fillStyle = '#fff8f0';
  for (let j = 0; j < G.D; j++) for (let i = 0; i < G.W; i++) if (onRoad(G.x0 + i, G.z0 + j)) rg.fillRect(i, j, 1, 1);
}
const mm = $('#mm').getContext('2d');
function minimap() {
  mm.clearRect(0, 0, 228, 228); mm.save(); mm.translate(114, 114);
  mm.rotate(yaw - Math.PI / 2); mm.scale(2.2, 2.2); mm.translate(-(pos.x - G.x0), -(pos.z - G.z0));
  mm.drawImage(roadMap, 0, 0);
  const t = CP[next] || FINISH; mm.fillStyle = '#ffc53d'; mm.beginPath(); mm.arc(t[0] - G.x0, t[1] - G.z0, 5, 0, 7); mm.fill(); mm.restore();
  mm.fillStyle = '#ff2e63'; mm.beginPath(); mm.moveTo(114, 100); mm.lineTo(124, 126); mm.lineTo(104, 126); mm.fill();
}

const clock = new THREE.Clock();
let frames = 0, since = 0;
renderer.setAnimationLoop(() => {
  const real = clock.getDelta(), dt = Math.min(real, 0.05);
  if (state !== 'wait') step(dt);
  const fx = Math.cos(yaw), fz = -Math.sin(yaw);
  const front = ground(pos.x + fx * 1.4, pos.z + fz * 1.4), back = ground(pos.x - fx * 1.4, pos.z - fz * 1.4), y = (front + back) / 2;
  car.position.set(pos.x, y, pos.z); const rx = Math.sin(yaw), rz = Math.cos(yaw), roll = Math.atan2(ground(pos.x - rx, pos.z - rz) - ground(pos.x + rx, pos.z + rz), 2);
  car.rotation.set(roll, yaw, Math.atan2(front - back, 2.8));
  lampLight.position.set(pos.x + 6, y + 14, pos.z + 4); lampLight.target.position.set(pos.x, y, pos.z);
  lampLight.castShadow = shadow.visible;
  sun.position.set(pos.x + 8, y + 18, pos.z + 6); sun.target.position.set(pos.x, y, pos.z);
  cur?.wheels.forEach(w => w.rotation.z -= speed * dt / 0.36);
  cur?.mixer.update(dt); crowd?.update(dt); oval?.update(dt);
  const view = ui.setting(2);
  if (cur?.driver) cur.driver.visible = view !== 'Кабина';
  if (view === 'Сзади') {
    want.set(pos.x - Math.cos(move) * 5.4, y + 2.15, pos.z + Math.sin(move) * 5.4);
    want.y = Math.max(want.y, ground(want.x, want.z) + 1.2);
    snap ? camera.position.copy(want) : camera.position.lerp(want, Math.min(1, dt * 8));
    camera.lookAt(pos.x + fx * 1.5, y + 0.9, pos.z + fz * 1.5);
  } else {
    car.updateMatrixWorld();
    camera.position.copy(car.localToWorld(view === 'Кабина' ? want.set(-0.15, 1.18, 0.34) : want.set(0.7, 1.25, 0)));
    camera.lookAt(car.localToWorld(look.set(10, 0.8, view === 'Кабина' ? 0.34 : 0)));
  }
  snap = false;
  frames++; since += real; if (since > 0.5) { $('#fps').textContent = Math.round(frames / since) + ' FPS'; frames = since = 0; }
  if (state === 'race') minimap();
  renderer.render(scene, camera);
});
window.__game = { renderer, pos, get T() { return T; }, get next() { return next; }, get state() { return state; }, get speed() { return speed; } };
