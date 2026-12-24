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
function build() {
  const group = new THREE.Group(), N = 360;
  const mat = color => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  // лента между двумя линиями (смещение, высота над полотном)
  function ribbon(d1, h1, d2, h2, color) {
    const p = [], ix = [];
    for (let i = 0; i <= N; i++) for (const [d, h] of [[d1, h1], [d2, h2]]) { const [x, z] = at(i / N, d); p.push(x, ground(x, z) + h, z); }
    for (let i = 0; i < N * 2; i += 2) ix.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
    group.add(new THREE.Mesh(g, mat(color)));
  }
  ribbon(-W, 0.02, -W / 2, 0.02, 0x45454d); ribbon(-W / 2, 0.02, W / 2, 0.02, 0x3b3b43); ribbon(W / 2, 0.02, W, 0.02, 0x45454d);
  ribbon(-W, 0.05, -W + 0.8, 0.05, 0xffc53d); ribbon(W - 0.8, 0.05, W, 0.05, 0xfff8f0);
  ribbon(W, 0, W, 1.2, 0xe8e8ee); ribbon(W, 1.2, W, 1.6, 0xff2e63); ribbon(-W, 0, -W, 1, 0xe8e8ee);
  ribbon(W + 2, 0, W + 26, 14, 0x6b6f86); ribbon(W + 26, 14, W + 26, 20, 0x2a2450);
  const field = new THREE.Mesh(new THREE.PlaneGeometry(900, 700).rotateX(-Math.PI / 2), mat(0x5d9a48)); field.position.y = -0.05; group.add(field);
  // клетчатая финишная черта
  for (let i = 0; i < 4; i++) for (let j = 0; j < 24; j++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat((i + j) % 2 ? 0x111111 : 0xffffff));
    m.position.set(i - 2, 0.08, R - W + j + 0.5); group.add(m);
  }
  // зрители на трибунах
  const count = 4000, fans = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 1.4, 0.9), mat(0xffffff), count);
  const o = new THREE.Object3D(), c = new THREE.Color(), colors = [0xd9412b, 0xf2c14e, 0x4f8fc0, 0xeef2e6, 0x7bb661];
  for (let i = 0; i < count; i++) {
    const row = i % 8, [x, z] = at(Math.floor(i / 8) / (count / 8), W + 4 + row * 2.8);
    o.position.set(x, ground(x, z) + (2 + row * 2.8) * 14 / 24 + 0.7, z); o.updateMatrix();
    fans.setMatrixAt(i, o.matrix); fans.setColorAt(i, c.set(colors[(i * 7) % 5]));
  }
  fans.frustumCulled = false; group.add(fans);
  // прожекторы
  for (let i = 0; i < 12; i++) {
    const [x, z] = at(i / 12, W + 32), y = ground(x, z);
    for (const [w, h, py, color] of [[1, 34, 17, 0x888899], [8, 4, 36, 0xfff3c0]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1), mat(color)); m.position.set(x, y + py, z); m.lookAt(0, y + py, 0); group.add(m);
    }
  }
  let left = 0;
  return { group, celebrate: s => left = s, update: dt => { left -= dt; fans.position.y = left > 0 ? Math.abs(Math.sin(left * 9)) * 0.8 : 0; } };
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
