import * as THREE from 'three';
const L = 120, R = 100, W = 12; // половина прямой, радиус поворота, половина ширины
const off = (x, z) => { const cx = Math.max(-L, Math.min(L, x)); return [x - cx, z, Math.hypot(x - cx, z) - R]; };
const bank = (x, d) => Math.max(0, Math.min(1, (Math.abs(x) - L + 40) / 60)) * Math.max(0, Math.min(2 * W, d + W)) * 0.25;
const ground = (x, z) => bank(x, off(x, z)[2]);
// точка на овале: s от 0 до 1, d — смещение наружу
const LEN = 4 * L + 2 * Math.PI * R;
function at(s, d) {
  let t = ((s % 1) + 1) % 1 * LEN; const r = R + d;
  if (t < 2 * L) return [t - L, r];
  t -= 2 * L; if (t < Math.PI * R) return [L + Math.sin(t / R) * r, Math.cos(t / R) * r];
  t -= Math.PI * R; if (t < 2 * L) return [L - t, -r];
  t = (t - 2 * L) / R; return [-L - Math.sin(t) * r, -Math.cos(t) * r];
}
async function build(loader) {
  const { scene } = await loader.loadAsync('map/speedway.glb');
  scene.updateMatrixWorld(true);
  const group = new THREE.Group(), lists = new Map(), fans = [];
  scene.traverse(o => { if (o.isMesh) { const k = o.geometry.uuid; (lists.get(k) || lists.set(k, []).get(k)).push(o); } });
  for (const list of lists.values()) {
    const m = new THREE.InstancedMesh(list[0].geometry, list[0].material, list.length);
    list.forEach((o, i) => m.setMatrixAt(i, o.matrixWorld)); m.computeBoundingSphere();
    m.receiveShadow = true; if (m.material.map) m.material.map.anisotropy = 8;
    if (list[0].name.startsWith('fan')) fans.push(m);
    group.add(m);
  }
  // вечернее небо
  const sky = new THREE.SphereGeometry(900, 32, 16), col = [], c = new THREE.Color(), top = new THREE.Color(0x1d2a6b), low = new THREE.Color(0xff9a62);
  for (let i = 0; i < sky.attributes.position.count; i++) { c.copy(low).lerp(top, Math.max(0, Math.min(1, sky.attributes.position.getY(i) / 320))); col.push(c.r, c.g, c.b); }
  sky.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  group.add(new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));
  let left = 0;
  return { group, celebrate: s => left = s, update: dt => { left -= dt; fans.forEach(f => f.position.y = left > 0 ? Math.abs(Math.sin(left * 9)) * 0.5 : 0); } };
}
const gate = s => at(s, 0);
const lap = [(2 * L + Math.PI * R / 2) / LEN, 0.5 + L / LEN, (4 * L + Math.PI * R * 1.5) / LEN, L / LEN].map(gate);
const gates = [...lap, ...lap, ...lap];
export const speedway = {
  G: { x0: -250, z0: -130, W: 500, D: 260 }, ground, build,
  onRoad: (x, z) => Math.abs(off(x, z)[2]) <= W,
  push(x, z, r) {
    const [dx, dz, d] = off(x, z), over = Math.abs(d) - (W - r);
    if (over <= 0) return [0, 0];
    const n = Math.hypot(dx, dz) || 1, k = -Math.sign(d) * over / n;
    return [dx * k, dz * k];
  },
  CP: gates.slice(0, -1), FINISH: gates.at(-1), START: [-30, R, 0], laps: 3, speed: 1.5, radius: 18,
};
