import { I, N } from './assets.js';
const $ = q => document.querySelector(q), $$ = q => document.querySelectorAll(q);
export const CARS = {
  pepper: { name: 'Перец', s: [85, 95, 70], driver: 'red' },
  black: { name: 'Ночь', s: [95, 75, 60], driver: 'black', paint: 0x07080c },
  white: { name: 'Иней', s: [70, 80, 95], driver: 'white', paint: 0xdfe6ee },
};
export const key = {};
export let car = 'pepper', map = 'forest';

// звук
const ac = new AudioContext(), gains = {}, buf = {};
for (const g of ['vm', 'vs', 'vc']) (gains[g] = ac.createGain()).connect(ac.destination);
const volume = () => { for (const g in gains) gains[g].gain.value = $('#' + g).value / 100; };
volume();
export const ready = Promise.all(Object.keys(N).map(async n => {
  try { buf[n] = await ac.decodeAudioData(await (await fetch(`sounds/${n}.wav`)).arrayBuffer()); }
  catch { console.warn('нет звука', n); }
}));
export function play(n, loop = false, level = loop ? 0.5 : 0.8) {
  const s = ac.createBufferSource(), v = ac.createGain();
  if (buf[n]) s.buffer = buf[n];
  s.loop = loop; v.gain.value = level;
  s.connect(v).connect(gains[n.includes('music') ? 'vm' : n.startsWith('crowd') ? 'vc' : 'vs']); s.start();
  return { src: s, set: (x, rate = 1) => { v.gain.value = x; s.playbackRate.value = rate; }, stop: () => s.stop() };
}
let music = null;
const startMusic = () => { if (!music && $('#menu.on,#set.on,#snd.on')) music = play('menu_music_loop', true); };
addEventListener('pointerdown', () => { ac.resume(); ready.then(startMusic); });

// экраны
export function show(id) {
  $$('section').forEach(e => e.classList.toggle('on', e.id === id));
  $('#game').classList.toggle('race', id === 'start' || id === 'win');
  if (id === 'start' || id === 'win') { music?.stop(); music = null; } else startMusic();
  for (const k in key) key[k] = false;
}
export const option = id => $(`#${id} .sel`).textContent;
export const setting = n => [...$$('#t2 .opt')][n].querySelector('.sel').textContent;

function pick(c) {
  car = c; $('#name').textContent = CARS[c].name; $('#car').src = 'data:image/webp;base64,' + I[c];
  $$('.st i').forEach((e, n) => e.style.setProperty('--v', CARS[c].s[n] + '%'));
  $$('[data-c]').forEach(b => b.classList.toggle('sel', b.dataset.c === c));
}
pick(car);
$$('[data-c]').forEach(b => b.onclick = () => { play('ui_click'); pick(b.dataset.c); });
$$('[data-t],.opt button').forEach(b => b.onclick = () => {
  play('ui_click'); [...b.parentNode.children].forEach(x => x.classList.toggle('sel', x === b));
  if (b.dataset.t) $$('.tab').forEach(t => t.classList.toggle('on', t.id === b.dataset.t));
});
$$('[data-d]').forEach(b => b.onclick = () => {
  const i = b.parentNode.querySelector('input');
  i.value = Math.max(0, Math.min(100, +i.value + +b.dataset.d)); i.nextElementSibling.value = i.value; play('ui_click'); volume();
});
for (const n in N) {
  const b = document.createElement('button'); b.textContent = N[n]; let on = null;
  b.onclick = () => { if (on) { on.stop(); on = null; } else { const s = play(n, n.endsWith('loop')); if (n.endsWith('loop')) on = s; } b.classList.toggle('sel', !!on); };
  $('#list').append(b);
}

const maps = document.createElement('div'); maps.className = 'row';
for (const [id, name] of [['forest', 'Лес'], ['oval', 'Овал']]) {
  const b = document.createElement('button'); b.textContent = name; b.className = id === map ? 'sel' : '';
  b.onclick = () => { map = id; play('ui_click'); [...maps.children].forEach(x => x.classList.toggle('sel', x === b)); };
  maps.append(b);
}
$('.side').prepend(maps);

// управление
function hold(el, k) {
  el.onpointerdown = e => { e.preventDefault(); key[k] = true; el.classList.add('on'); };
  el.onpointerup = el.onpointerleave = el.onpointercancel = () => { key[k] = false; el.classList.remove('on'); };
}
const [left, right] = $$('#arrows .hb');
hold(left, 'l'); hold(right, 'r'); hold($('#gas'), 'g'); hold($('#brk'), 'b'); hold($('#drift'), 'd'); hold($('#nitro'), 'n');
const keys = { KeyW: 'g', ArrowUp: 'g', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', Space: 'd', ShiftLeft: 'n' };
addEventListener('keydown', e => key[keys[e.code]] = true);
addEventListener('keyup', e => key[keys[e.code]] = false);

const wheel = $('#wheel'); let last = null, turn = 0, tilt = 0;
const angle = e => { const r = wheel.getBoundingClientRect(); return Math.atan2(e.clientY - r.y - r.height / 2, e.clientX - r.x - r.width / 2) * 180 / Math.PI; };
wheel.onpointerdown = e => { wheel.setPointerCapture(e.pointerId); wheel.style.transition = ''; last = angle(e); };
wheel.onpointermove = e => {
  if (last === null) return;
  const a = angle(e); turn = Math.max(-120, Math.min(120, turn + ((a - last + 540) % 360 - 180))); last = a;
  wheel.style.transform = `rotate(${turn}deg)`;
};
wheel.onpointerup = wheel.onpointercancel = () => { last = null; turn = 0; wheel.style.transition = '.25s'; wheel.style.transform = ''; };
addEventListener('deviceorientation', e => {
  if (e.beta === null) return;
  const side = (screen.orientation?.angle ?? window.orientation) % 360;
  const deg = Math.asin(Math.sin(e.beta * Math.PI / 180)) * 180 / Math.PI;
  tilt = (side === 90 ? -deg : deg) / 25;
});
export const askGyro = () => { if (option('ctl') === 'Гироскоп') globalThis.DeviceOrientationEvent?.requestPermission?.().catch(() => {}); };
// +1 влево, -1 вправо
export function steer() {
  const k = (key.l ? 1 : 0) - (key.r ? 1 : 0), c = option('ctl');
  const v = c === 'Руль' ? -turn / 90 : c === 'Гироскоп' ? tilt : 0;
  return Math.max(-1, Math.min(1, k || v));
}
export function hud() {
  const c = option('ctl');
  for (const [id, v, d] of [['arrows', 'Стрелки', 'flex'], ['wheel', 'Руль', 'block'], ['gyro', 'Гироскоп', 'block']]) $('#' + id).style.display = c === v ? d : 'none';
  $('#gas').style.display = option('auto') === 'Вкл' ? 'none' : 'flex';
}
function fit() {
  const s = $('#safe'), W = s.clientWidth, H = s.clientHeight, w = Math.max(720, Math.min(940, 400 * W / H));
  $('#game').style.width = w + 'px'; $('#game').style.transform = `translate(-50%,-50%) scale(${Math.min(W / w, H / 400)})`;
}
addEventListener('resize', fit); fit();
