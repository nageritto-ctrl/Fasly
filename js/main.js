import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadSpectators } from './spectators.js';

const CAR = 'cars/sportcar_pepper.glb';
const G = { x0: -145, z0: -105, W: 291, D: 211 };
const CP = [[28.4, 60.3], [-79.4, 53.7], [-74.7, -41.6], [29.3, -69.4]], FINISH = [110.2, 7];
const hud = document.querySelector('#hud'), goBtn = document.querySelector('#go');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc4e8);
scene.fog = new THREE.Fog(0x9fc4e8, 90, 320);
scene.add(new THREE.HemisphereLight(0xdfefff, 0x55603a, 1.8));
const sun = new THREE.DirectionalLight(0xfff0d0, 1.8); sun.position.set(40, 80, 20); scene.add(sun);
const camera = new THREE.PerspectiveCamera(65, 1, 0.3, 600);
function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// звуки
const ac = new AudioContext(), buf = {}, loops = {};
const names = ['engine_idle_loop', 'drift_loop', 'countdown', 'go', 'nitro', 'brake', 'checkpoint', 'win_fanfare', 'crowd_cheer'];
function play(n, loop = false) {
  if (!buf[n]) return null;
  const s = ac.createBufferSource(), v = ac.createGain();
  s.buffer = buf[n]; s.loop = loop; v.gain.value = loop ? 0.45 : 0.8;
  s.connect(v).connect(ac.destination); s.start(); return s;
}

// управление
const key = {};
for (const id of ['l', 'r', 'g', 'b', 'd', 'n']) {
  const e = document.getElementById(id);
  e.onpointerdown = () => key[id] = true;
  e.onpointerup = e.onpointerleave = e.onpointercancel = () => key[id] = false;
}
const map = { KeyW: 'g', ArrowUp: 'g', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', Space: 'd', ShiftLeft: 'n' };
addEventListener('keydown', e => key[map[e.code]] = true);
addEventListener('keyup', e => key[map[e.code]] = false);

async function load(url) {
  try { return await new GLTFLoader().loadAsync(url); }
  catch (e) { hud.textContent = 'Не загрузился файл: ' + url; throw e; }
}

// деревья и прочие копии объединяем, чтобы телефон не тормозил
function instance(root) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  root.traverse(o => {
    if (!o.isMesh) return;
    const k = o.geometry.uuid + o.material.uuid;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(o);
  });
  const out = new THREE.Group();
  for (const list of groups.values()) {
    const m = new THREE.InstancedMesh(list[0].geometry, list[0].material, list.length);
    list.forEach((o, i) => m.setMatrixAt(i, o.matrixWorld));
    m.computeBoundingSphere(); out.add(m);
  }
  return out;
}

const [track, carFile, hb] = await Promise.all([
  load('map/forest_track_v6.glb'), load(CAR),
  fetch('map/height.bin').then(r => { if (!r.ok) { hud.textContent = 'Нет файла map/height.bin'; throw 0; } return r.arrayBuffer(); })
]);
scene.add(instance(track.scene));
const data = new Float32Array(hb), N = G.W * G.D;
const cell = (x, z) => [Math.max(0, Math.min(G.W - 1.001, x - G.x0)), Math.max(0, Math.min(G.D - 1.001, z - G.z0))];
function ground(x, z) {
  const [u, v] = cell(x, z), i = u | 0, j = v | 0, a = u - i, b = v - j, p = j * G.W + i;
  return (data[p] * (1 - a) + data[p + 1] * a) * (1 - b) + (data[p + G.W] * (1 - a) + data[p + G.W + 1] * a) * b;
}
const onRoad = (x, z) => { const [u, v] = cell(x, z); return data[N + Math.round(v) * G.W + Math.round(u)] > 0; };

const car = new THREE.Group(), model = carFile.scene; car.add(model); scene.add(car);
car.rotation.order = 'YZX';
const wheels = ['FL', 'FR', 'RL', 'RR'].map(n => model.getObjectByName('wheel_' + n)).filter(Boolean);
const mixer = new THREE.AnimationMixer(model), fx = {};
for (const n of ['dust_start', 'drift', 'dust_brake', 'nitro', 'smoke']) {
  const obj = model.getObjectByName('fx_' + n), clip = THREE.AnimationClip.findByName(carFile.animations, n);
  if (obj) { obj.visible = false; fx[n] = { obj, action: clip && mixer.clipAction(clip) }; }
}
function effect(n, on) {
  const f = fx[n]; if (!f || f.obj.visible === on) return;
  f.obj.visible = on; if (f.action) on ? f.action.reset().play() : f.action.stop();
}

let crowd = null;
loadSpectators(scene, { isPlaying: false, stop() {}, play: () => play('crowd_cheer') })
  .then(c => crowd = c).catch(() => hud.textContent = 'Нет файла map/spectators.glb');

const pos = new THREE.Vector3(108.9, 0, 12);
let yaw = Math.atan2(-0.963, -0.269), speed = 0, move = yaw, state = 'wait', time = 0, next = 0, nitro = 3;
car.position.set(pos.x, ground(pos.x, pos.z), pos.z); car.rotation.y = yaw;

hud.textContent = 'Готово'; goBtn.hidden = false;
goBtn.onclick = async () => {
  if (state === 'finish') return location.reload();
  goBtn.hidden = true; state = 'count';
  ac.resume();
  await Promise.all(names.map(async n => {
    try { buf[n] = await ac.decodeAudioData(await (await fetch(`sounds/${n}.wav`)).arrayBuffer()); }
    catch (e) { console.warn('нет звука', n); }
  }));
  for (const t of ['3', '2', '1']) { hud.textContent = t; play('countdown'); await new Promise(r => setTimeout(r, 900)); }
  play('go'); loops.engine = play('engine_idle_loop', true); state = 'race';
};

const clock = new THREE.Clock(), want = new THREE.Vector3();
let braking = false, boosting = false;
function step(dt) {
  const gas = key.g ? 1 : 0, brake = key.b ? 1 : 0, road = onRoad(pos.x, pos.z);
  const boost = !!key.n && nitro > 0;
  if (boost) nitro -= dt; else nitro = Math.min(3, nitro + dt * 0.2);
  const top = (road ? 45 : 18) + (boost ? 15 : 0);
  speed += (gas * 14 + (boost ? 18 : 0) - brake * (speed > 0 ? 28 : 8)) * dt;
  speed -= speed * (gas || brake ? 0.12 : 0.6) * dt;
  if (speed > top) speed += (top - speed) * Math.min(1, dt * 2.5);
  speed = Math.max(-10, speed);
  const drift = !!key.d && Math.abs(speed) > 10;
  const turn = (key.l ? 1 : 0) - (key.r ? 1 : 0);
  yaw += turn * (drift ? 2.3 : 1.6) * Math.max(-1, Math.min(1, speed / 12)) / (1 + Math.abs(speed) / 60) * dt;
  move += Math.atan2(Math.sin(yaw - move), Math.cos(yaw - move)) * Math.min(1, dt * (drift ? 2 : 9));
  pos.x = Math.max(G.x0 + 2, Math.min(G.x0 + G.W - 3, pos.x + Math.cos(move) * speed * dt));
  pos.z = Math.max(G.z0 + 2, Math.min(G.z0 + G.D - 3, pos.z - Math.sin(move) * speed * dt));

  if (boost && !boosting) play('nitro');
  if (brake && !braking && speed > 12) play('brake');
  boosting = boost; braking = !!brake;
  if (drift && !loops.drift) loops.drift = play('drift_loop', true);
  if (!drift && loops.drift) { loops.drift.stop(); loops.drift = null; }
  if (loops.engine) loops.engine.playbackRate.value = 0.9 + Math.abs(speed) / 22;
  effect('nitro', boost); effect('drift', drift); effect('dust_brake', !!brake && speed > 8);

  if (state === 'race') {
    time += dt;
    const t = CP[next] || FINISH;
    if (Math.hypot(pos.x - t[0], pos.z - t[1]) < 12) {
      if (next < CP.length) { next++; play('checkpoint'); }
      else { state = 'finish'; play('win_fanfare'); crowd?.celebrate(7); goBtn.textContent = 'Ещё раз'; goBtn.hidden = false; }
    }
    hud.textContent = state === 'finish' ? `Финиш! ${time.toFixed(1)} с`
      : `${Math.round(Math.abs(speed) * 3.6)} км/ч   ${time.toFixed(1)} с   чекпоинт ${next}/${CP.length}`;
  }
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (state === 'race') step(dt);
  else if (state === 'finish') { key.g = key.n = key.d = key.l = key.r = false; key.b = speed > 1; const s = speed; speed = Math.max(0, s - 20 * dt); pos.x += Math.cos(move) * speed * dt; pos.z -= Math.sin(move) * speed * dt; }
  const fx2 = Math.cos(yaw), fz = -Math.sin(yaw);
  const front = ground(pos.x + fx2 * 1.4, pos.z + fz * 1.4), back = ground(pos.x - fx2 * 1.4, pos.z - fz * 1.4);
  car.position.set(pos.x, (front + back) / 2, pos.z);
  car.rotation.set(0, yaw, Math.atan2(front - back, 2.8));
  wheels.forEach(w => w.rotation.z -= speed * dt / 0.36);
  mixer.update(dt); crowd?.update(dt);
  want.set(pos.x - Math.cos(move) * 9, car.position.y + 3.6, pos.z + Math.sin(move) * 9);
  want.y = Math.max(want.y, ground(want.x, want.z) + 1.5);
  if (state === 'wait') camera.position.copy(want); else camera.position.lerp(want, Math.min(1, dt * 6));
  camera.lookAt(pos.x, car.position.y + 1.2, pos.z);
  renderer.render(scene, camera);
});
