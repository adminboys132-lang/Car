/* नक्शे: BR (बड़ा मैदान) और CS (फैक्ट्री एरीना) */
(function () {
  'use strict';
  function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

  function build(kind) {
    if (kind === 'clock') return clock();
    const R = rng(kind === 'br' ? 7 : 11), mesh = new GL.Mesh(), col = [];
    const half = kind === 'br' ? 240 : kind === 'duel' ? 14 : 34, step = kind === 'br' ? 10 : half / 4, n = Math.round(half * 2 / step);
    const sea = kind === 'br' ? -0.6 : undefined;
    const raw = (x, z) => {
      if (kind !== 'br') return 0;
      const h = 3 + 1.8 * Math.sin(x * 0.028) * Math.cos(z * 0.033) + 0.8 * Math.sin((x + z) * 0.051);
      const t = Math.max(0, Math.min(1, (Math.max(Math.abs(x), Math.abs(z)) - 170) / 20)); // किनारे के बाद समुद्र
      return h * (1 - t) - 4 * t;
    };
    const H = [];
    for (let i = 0; i <= n; i++) { H[i] = []; for (let j = 0; j <= n; j++) H[i][j] = raw(-half + i * step, -half + j * step); }
    /* ज़मीन की ऊँचाई ठीक उसी त्रिभुज से निकलती है जो दिखता है, इसलिए कोई धँसता नहीं */
    function ground(x, z) {
      let u = Math.max(0, Math.min(n - 1e-6, (x + half) / step)), v = Math.max(0, Math.min(n - 1e-6, (z + half) / step));
      const i = Math.floor(u), j = Math.floor(v); u -= i; v -= j;
      const a = H[i][j], b = H[i + 1][j], c = H[i + 1][j + 1], d = H[i][j + 1];
      return u > v ? a + (b - a) * u + (c - b) * v : a + (c - d) * u + (d - a) * v;
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = -half + i * step, z = -half + j * step;
      const a = [x, H[i][j], z], b = [x + step, H[i + 1][j], z], c = [x + step, H[i + 1][j + 1], z + step], d = [x, H[i][j + 1], z + step];
      const g = (i + j) % 2 ? [0.3, 0.55, 0.22] : [0.34, 0.6, 0.25];
      const colr = kind === 'br' ? (Math.min(a[1], b[1], c[1], d[1]) < 0.6 ? [0.82, 0.74, 0.5] : g) : [0.45, 0.45, 0.47];
      mesh.tri(a, c, b, colr); mesh.tri(a, d, c, colr);
    }
    if (sea !== undefined) for (let x = -600; x < 600; x += 30) for (let z = -600; z < 600; z += 30) // छोटे टुकड़े, ताकि धुंध सही लगे
      mesh.quad([x, sea, z], [x, sea, z + 30], [x + 30, sea, z + 30], [x + 30, sea, z], (x + z) / 30 % 2 ? [0.1, 0.42, 0.75] : [0.12, 0.46, 0.8]);
    /* ठोस डिब्बा: दिखता भी है और टकराता भी */
    function solid(cx, cz, w, h, d, color, base) {
      const y = base === undefined ? Math.min(ground(cx - w / 2, cz - d / 2), ground(cx + w / 2, cz + d / 2), ground(cx, cz)) - 0.3 : base;
      const top = (base === undefined ? ground(cx, cz) : base) + h;
      mesh.box(cx - w / 2, y, cz - d / 2, cx + w / 2, top, cz + d / 2, color);
      col.push({ x1: cx - w / 2, x2: cx + w / 2, z1: cz - d / 2, z2: cz + d / 2, y1: y, y2: top });
    }
    function tree(x, z) {
      const y = ground(x, z);
      solid(x, z, 0.6, 3, 0.6, [0.4, 0.26, 0.13]);
      mesh.cone(x, y + 2.2, z, 2.2, 3, [0.12, 0.4, 0.16]);
      mesh.cone(x, y + 3.8, z, 1.6, 2.6, [0.16, 0.48, 0.2]);
    }
    function house(cx, cz, color) {
      const w = 10, d = 9, h = 3.6;
      solid(cx, cz - d / 2, w, h, 0.5, color);
      solid(cx - w / 2, cz, 0.5, h, d, color);
      solid(cx + w / 2, cz, 0.5, h, d, color);
      solid(cx - 3.2, cz + d / 2, 3.6, h, 0.5, color);
      solid(cx + 3.2, cz + d / 2, 3.6, h, 0.5, color);
      mesh.cone(cx, ground(cx, cz) + h, cz, 8, 3, [0.6, 0.2, 0.15]);
    }
    if (kind === 'br') {
      const walls = [[0.85, 0.75, 0.55], [0.7, 0.75, 0.8], [0.8, 0.55, 0.4]];
      /* क्लॉक टावर (अपना डिज़ाइन) */
      { const g = ground(0, 0);
        solid(0, 0, 9, 4, 9, [0.55, 0.5, 0.45]); solid(0, 0, 6, 20, 6, [0.72, 0.6, 0.45]); solid(0, 0, 7.4, 26, 7.4, [0.6, 0.3, 0.22]);
        for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const face = (w, h, off, up, col) => mesh.box(dx * off - (dz ? w / 2 : 0.05), g + up - h / 2, dz * off - (dx ? w / 2 : 0.05), dx * off + (dz ? w / 2 : 0.05), g + up + h / 2, dz * off + (dx ? w / 2 : 0.05), col);
          face(4.6, 4.6, 3.75, 23, [1.5, 1.5, 1.4]); face(0.3, 1.9, 3.86, 23.9, [0.05, 0.05, 0.05]); face(1.5, 0.3, 3.86, 23, [0.05, 0.05, 0.05]);
        }
        mesh.cone(0, g + 26, 0, 6, 6, [0.2, 0.35, 0.5]); }
      for (const [vx, vz] of [[0, 0], [-110, -100], [115, -90], [-100, 110], [105, 105]])
        for (let k = 0; k < 4; k++) house(vx + (k % 2 ? 14 : -14) + R() * 4, vz + (k < 2 ? -13 : 13) + R() * 4, walls[k % 3]);
      for (let k = 0; k < 230; k++) {
        const x = (R() - 0.5) * 330, z = (R() - 0.5) * 330;
        if (col.some(c => x > c.x1 - 5 && x < c.x2 + 5 && z > c.z1 - 5 && z < c.z2 + 5)) continue;
        if (k % 5 === 0) solid(x, z, 2 + R() * 3, 1.2 + R(), 2 + R() * 3, [0.5, 0.5, 0.52]); else tree(x, z);
      }
    } else if (kind === 'duel') {
      const wall = [0.3, 0.32, 0.4];
      solid(0, -14, 30, 4, 1, wall); solid(0, 14, 30, 4, 1, wall); solid(-14, 0, 1, 4, 30, wall); solid(14, 0, 1, 4, 30, wall);
      solid(0, 0, 4, 2.4, 1, [0.62, 0.28, 0.2]);
      for (const [x, z] of [[-7, -4], [7, 4], [-6, 6], [6, -6]]) solid(x, z, 2, 1.3, 2, [0.55, 0.4, 0.22]);
    } else {
      const wall = [0.35, 0.36, 0.4];
      solid(0, -34, 70, 6, 1, wall); solid(0, 34, 70, 6, 1, wall); solid(-34, 0, 1, 6, 70, wall); solid(34, 0, 1, 6, 70, wall);
      /* फैक्ट्री: बीच की इमारत, दोनों तरफ़ दरवाज़े, चिमनियाँ और साइन */
      const brick = [0.62, 0.28, 0.2];
      for (const s of [-1, 1]) {
        solid(s * 9, 0, 0.6, 5, 12, brick);
        solid(s * 6, -6, 6, 5, 0.6, brick); solid(s * 6, 6, 6, 5, 0.6, brick);
        solid(s * 9, -5, 2, 11, 2, [0.5, 0.2, 0.16]);
        mesh.box(s * 9 - 1.2, 11, -6.2, s * 9 + 1.2, 11.8, -3.8, [0.2, 0.2, 0.2]);
      }
      solid(0, 0, 3, 1.4, 3, [0.8, 0.65, 0.1]);
      for (const [x, z] of [[-18, -10], [18, 10], [-12, 16], [12, -16], [-22, 6], [22, -6], [0, 18], [0, -18]])
        solid(x, z, 3, 1.5, 2.2, [0.55, 0.4, 0.22]);
      for (const x of [-29, 29]) for (const z of [-29, -10, 10, 29]) tree(x, z);
    }
    return { kind, half, mesh, col, ground, sea };
  }
  /* क्लॉक टावर: GLB मैप, टक्कर के डिब्बे clockmap.js से */
  function clock() {
    const K = window.CLOCK, h = K.half, mesh = new GL.Mesh(), col = [], grid = new Map(), G = 8;
    mesh.quad([-h, -0.6, -h], [-h, -0.6, h], [h, -0.6, h], [h, -0.6, -h], [0.32, 0.45, 0.24]);
    for (let i = 0; i < K.b.length; i += 6) {
      const [x, z, w, d, y1, y2] = K.b.slice(i, i + 6);
      const b = { x1: x * K.c, x2: (x + w) * K.c, z1: z * K.c, z2: (z + d) * K.c, y1: y1 * 0.4, y2: y2 * 0.4 };
      col.push(b);
      for (let p = Math.floor((b.x1 - 1) / G); p <= Math.floor((b.x2 + 1) / G); p++)
        for (let q = Math.floor((b.z1 - 1) / G); q <= Math.floor((b.z2 + 1) / G); q++) {
          const key = p + ',' + q;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(b);
        }
    }
    const near = (x, z) => grid.get(Math.floor(x / G) + ',' + Math.floor(z / G)) || [];
    const along = (o, d, max) => {
      const set = new Set();
      for (let t = 0; t <= Math.min(max, 2 * h) + 4; t += 4) for (const b of near(o[0] + d[0] * t, o[2] + d[2] * t)) set.add(b);
      return set;
    };
    return { kind: 'clock', half: h, mesh, col, near, along, ground: () => 0 };
  }
  window.World = { build };
})();
