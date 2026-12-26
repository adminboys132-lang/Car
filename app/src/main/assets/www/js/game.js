/* मैच: गति, टक्कर, बॉट, गाड़ियाँ, ज़ोन, राउंड, ऑनलाइन तालमेल */
(function () {
  'use strict';
  const WEAPONS = {
    pistol: { name: 'पिस्टल', dmg: 18, gap: 0.32, mag: 12, reload: 1.2, spread: 0.015 },
    smg: { name: 'SMG', dmg: 14, gap: 0.09, mag: 30, reload: 1.6, spread: 0.035 },
    rifle: { name: 'राइफल', dmg: 24, gap: 0.14, mag: 30, reload: 2, spread: 0.018 },
    shotgun: { name: 'शॉटगन', dmg: 11, gap: 0.8, mag: 6, reload: 2.4, spread: 0.07, pellets: 7 },
    sniper: { name: 'स्नाइपर', dmg: 90, gap: 1.3, mag: 5, reload: 2.8, spread: 0.003 }
  };
  const CARS = {
    sports: { name: 'स्पोर्ट्स कार', max: 28, acc: 16, turn: 2, r: 1.6, size: [2, 0.7, 4.2], color: [0.9, 0.1, 0.12] },
    suv: { name: 'SUV', max: 21, acc: 11, turn: 1.7, r: 1.8, size: [2.3, 1.3, 4.4], color: [0.15, 0.4, 0.75] },
    monster: { name: 'मॉन्स्टर ट्रक', max: 18, acc: 10, turn: 1.5, r: 2.2, size: [2.8, 1.4, 4.6], color: [0.55, 0.2, 0.7] }
  };
  const NAMES = ['Rocky', 'Sher', 'Tiger', 'Bijli', 'Toofan', 'Ninja', 'Chintu', 'Golu', 'Viper', 'Raka', 'Sonu', 'Jaggu', 'Baaz', 'Cobra'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const num = v => Number.isFinite(v) ? v : 0;

  /* खिलाड़ियों की सूची: दोस्त पहले, बाकी जगह बॉट */
  function roster(mode, per, humans, together) {
    if (mode === 'duel') per = 1;
    /* BR: कुल 50 खिलाड़ी */
    const teams = mode === 'br' ? Math.ceil(50 / per) : 2, list = [];
    humans.forEach((h, i) => list.push(Object.assign({}, h, { team: together && mode !== 'duel' ? 0 : i % 2 })));
    let bot = 0;
    for (let t = 0; t < teams; t++)
      for (let n = list.filter(e => e.team === t).length; n < per && !(mode === 'br' && list.length >= 50 && t > 1); n++, bot++)
        list.push({ name: NAMES[bot % NAMES.length] + (bot >= NAMES.length ? Math.floor(bot / NAMES.length) + 1 : ''), team: t, uid: null });
    return list;
  }

  /* किरण बनाम डिब्बा: दूरी या Infinity */
  function rayBox(o, d, b) {
    let t0 = 0, t1 = Infinity;
    const lo = [b.x1, b.y1, b.z1], hi = [b.x2, b.y2, b.z2];
    for (let i = 0; i < 3; i++) {
      const inv = 1 / (d[i] || 1e-9);
      let a = (lo[i] - o[i]) * inv, c = (hi[i] - o[i]) * inv;
      if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, c);
      if (t0 > t1) return Infinity;
    }
    return t0;
  }
  function wallDist(world, o, d, max) {
    let best = max;
    for (const b of world.along ? world.along(o, d, max) : world.col) { const t = rayBox(o, d, b); if (t < best) best = t; }
    for (let t = 1; t < best; t += 1.5) if (o[1] + d[1] * t < world.ground(o[0] + d[0] * t, o[2] + d[2] * t)) return t;
    return best;
  }
  /* खड़े होने लायक सतह: ज़मीन, तैरने का स्तर या पैरों के पास की पेटी */
  function floorAt(world, x, z, y) {
    let f = world.ground(x, z);
    if (world.sea !== undefined) f = Math.max(f, world.sea - 1.3);
    for (const b of world.near ? world.near(x, z) : world.col) if (x > b.x1 && x < b.x2 && z > b.z1 && z < b.z2 && b.y2 <= y + 0.6 && b.y2 > f) f = b.y2;
    return f;
  }
  function pushOut(world, e, r) {
    for (const b of world.near ? world.near(e.x, e.z) : world.col) {
      if (e.y >= b.y2 - 0.55 || e.y + 1.7 <= b.y1) continue;
      const cx = clamp(e.x, b.x1, b.x2), cz = clamp(e.z, b.z1, b.z2), dx = e.x - cx, dz = e.z - cz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-4) { e.x = cx + dx / d * r; e.z = cz + dz / d * r; }
      else {
        const s = [e.x - b.x1, b.x2 - e.x, e.z - b.z1, b.z2 - e.z], i = s.indexOf(Math.min(...s));
        if (i === 0) e.x = b.x1 - r; else if (i === 1) e.x = b.x2 + r; else if (i === 2) e.z = b.z1 - r; else e.z = b.z2 + r;
      }
    }
    const lim = world.half - 1;
    e.x = clamp(e.x, -lim, lim); e.z = clamp(e.z, -lim, lim);
  }

  /* रोबोट मॉडल */
  function robot(r, e, main, glow, time) {
    const y = e.y, yaw = e.yaw, metal = [0.32, 0.35, 0.42], dark = [0.12, 0.13, 0.17];
    const b = (lx, ly, lz, sx, sy, sz, c) => r.box(e.x, y, e.z, yaw, lx, ly, lz, sx, sy, sz, c);
    if (e.dead) { b(0, 0.18, 0, 0.7, 0.3, 1.4, dark); return b(0, 0.25, 0.9, 0.4, 0.4, 0.4, metal); }
    if (e.stance === 2) {
      b(0, 0.32, 0.1, 0.72, 0.4, 0.9, main); b(0, 0.45, 0.78, 0.4, 0.36, 0.4, metal); b(0, 0.47, 0.99, 0.32, 0.1, 0.04, glow);
      b(-0.2, 0.2, -0.85, 0.26, 0.26, 1, metal); b(0.2, 0.2, -0.85, 0.26, 0.26, 1, metal); return b(0.3, 0.35, 0.95, 0.12, 0.16, 0.9, dark);
    }
    const d = e.stance === 1 ? 0.35 : 0, sw = e.air ? 0.25 : Math.sin(e.walk) * 0.55, dance = e.emote > 0;
    const up = dance ? Math.abs(Math.sin(time * 8)) * 0.2 : 0, hip = 0.92 - d + up;
    for (const side of [-1, 1]) {
      const p = sw * side - (d ? 0.7 : 0);
      r.limb(e.x, y, e.z, yaw, side * 0.19, hip, 0, p, -0.22, 0.25, 0.44, 0.29, main);
      r.limb(e.x, y, e.z, yaw, side * 0.19, hip, 0, p * 0.7, -0.47, 0.19, 0.14, 0.22, dark);
      r.limb(e.x, y, e.z, yaw, side * 0.19, hip, 0, p * 0.7, -0.68, 0.22, 0.34, 0.26, metal);
      r.limb(e.x, y, e.z, yaw, side * 0.19, hip, 0, p * 0.7, -0.86, 0.27, 0.14, 0.42, dark);
    }
    const top = hip + 0.12;
    b(0, top, 0, 0.5, 0.2, 0.32, dark);
    b(0, top + 0.2, 0, 0.42, 0.24, 0.28, metal);
    b(0, top + 0.52, 0, 0.76, 0.46, 0.44, main);
    b(0, top + 0.54, 0.23, 0.2, 0.2, 0.04, glow);
    b(0, top + 0.5, -0.3, 0.46, 0.5, 0.18, dark);
    b(0, top + 0.8, 0, 0.16, 0.12, 0.16, dark);
    b(0, top + 1.04, 0, 0.44, 0.38, 0.42, metal);
    b(0, top + 1.07, 0.22, 0.36, 0.11, 0.04, glow);
    b(0, top + 1.25, 0, 0.5, 0.1, 0.46, main);
    b(0.17, top + 1.4, -0.1, 0.04, 0.24, 0.04, dark); b(0.17, top + 1.54, -0.1, 0.08, 0.08, 0.08, glow);
    for (const side of [-1, 1]) {
      const p = dance ? 2.7 + Math.sin(time * 8 + side) * 0.3 : -1.15 + (side < 0 ? -0.25 : 0);
      b(side * 0.53, top + 0.66, 0, 0.3, 0.24, 0.4, main);
      r.limb(e.x, y, e.z, yaw, side * 0.52, top + 0.6, 0, p * 0.6, -0.2, 0.18, 0.34, 0.2, metal);
      r.limb(e.x, y, e.z, yaw, side * 0.46, top + 0.6, 0, p, -0.52, 0.17, 0.3, 0.19, main);
      r.limb(e.x, y, e.z, yaw, side * 0.43, top + 0.6, 0, p, -0.73, 0.14, 0.14, 0.15, dark);
    }
    if (!dance) { b(0.26, top + 0.36, 0.66, 0.14, 0.18, 0.86, dark); b(0.26, top + 0.38, 1.18, 0.07, 0.07, 0.3, metal); b(0.26, top + 0.2, 0.55, 0.1, 0.2, 0.14, metal); }
    if (e.chute) {
      for (let i = -2; i <= 2; i++) b(i * 0.9, 4.3 - i * i * 0.14, 0, 0.92, 0.18, 2.2, i % 2 ? [0.95, 0.95, 0.95] : [0.95, 0.35, 0.1]);
      b(-1.1, 3.1, 0, 0.04, 2.2, 0.04, dark); b(1.1, 3.1, 0, 0.04, 2.2, 0.04, dark);
    }
  }

  function helicopter(r, h, time) {
    const green = [0.24, 0.36, 0.22], dk = [0.1, 0.11, 0.1], glass = [0.45, 0.75, 0.95], stripe = [0.95, 0.75, 0.15];
    const b = (lx, ly, lz, sx, sy, sz, c) => r.box(h.x, h.y, h.z, h.yaw, lx, ly, lz, sx, sy, sz, c);
    b(0, 0, 0, 2.4, 1.9, 3.4, green); b(0, -0.2, 2.2, 2.1, 1.45, 1.1, green); b(0, -0.45, 3.05, 1.5, 0.9, 0.7, green);
    b(0, 0.55, 2.3, 1.9, 0.75, 0.95, glass); b(0, 0.15, 3.05, 1.3, 0.45, 0.6, glass);
    for (const s of [-1, 1]) {
      b(s * 1.22, 0, -0.1, 0.04, 1.35, 1.5, dk); b(s * 1.23, -0.55, 0.9, 0.04, 0.22, 3.6, stripe);
      b(s * 1.15, -1.55, 0.4, 0.14, 0.14, 4.4, dk); b(s * 0.95, -1.2, 1.4, 0.1, 0.75, 0.1, dk); b(s * 0.95, -1.2, -0.8, 0.1, 0.75, 0.1, dk);
    }
    b(0, 0.35, -2.6, 0.9, 0.85, 2, green); b(0, 0.5, -4.9, 0.45, 0.45, 2.8, green);
    b(0, 1.2, -6.2, 0.16, 1.5, 0.7, green); b(0, 0.55, -5.8, 2, 0.1, 0.55, green); b(0, 1.75, -6.2, 0.18, 0.3, 0.72, stripe);
    for (let i = 0; i < 2; i++) r.limb(h.x, h.y, h.z, h.yaw, 0.25, 0.9, -6.2, time * 25 + i * Math.PI / 2, 0, 0.06, 1.7, 0.14, dk);
    b(0, 1.15, 0, 1.2, 0.45, 1.6, dk); b(0, 1.55, 0, 0.24, 0.4, 0.24, dk);
    for (let i = 0; i < 2; i++) r.box(h.x, h.y, h.z, time * 18 + i * Math.PI / 2, 0, 1.8, 0, 0.32, 0.06, 11, dk);
  }

  /* opts: {mode, list(roster), me(index), profile, seed, isHost, net(send)|null} */
  function Game(opts, hooks) {
    const p = opts.profile, br = opts.mode === 'br', isHost = opts.isHost !== false, net = opts.net || null;
    const world = World.build(opts.mode);
    const has = id => p.loadout.includes(id);
    let seed = (opts.seed || 1) % 2147483646 + 1;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const G = { world, br, mode: opts.mode, ents: [], cars: [], loot: [], tracers: [], time: 0, over: false, message: '', msgT: 0,
      zone: { x: 0, z: 0, r: br ? 200 : 999 }, round: 1, score: [0, 0], winner: -1, roundOver: 0, emoteIcon: '' };
    const zoneEnd = { x: (rand() - 0.5) * 160, z: (rand() - 0.5) * 160 };
    const say = (t, s) => { G.message = t; G.msgT = s || 2.5; };
    const input = { jx: 0, jy: 0, fire: false };
    G.input = input;

    const slots = {};
    G.ents = opts.list.map((q, i) => {
      slots[q.team] = (slots[q.team] || 0) + 1;
      return { id: i, team: q.team, slot: slots[q.team] - 1, name: q.name, uid: q.uid, human: !!q.uid, bundle: q.bundle, look: q.uid ? q.look : 'sigmax', gun: q.uid ? q.gun : 'basic', motion: 'dance', isPlayer: i === opts.me,
        x: 0, y: 0, z: 0, vy: 0, yaw: 0, hp: 100, dead: false, stance: 0, air: 0, cool: 1 + Math.random(), aim: 0, wander: 0, walk: 0, kills: 0, carIdx: -1, emote: 0, net: null };
    });
    const per = Math.max(...Object.values(slots));
    const me = G.ents[opts.me];
    G.me = me;
    /* जिसका मैं हिसाब रखता हूँ: खुद, और होस्ट हो तो बॉट */
    const mine = e => e.isPlayer || (!e.human && isHost);
    Object.assign(me, { weapons: ['pistol', br ? null : 'rifle'], slotW: br ? 0 : 1, ammo: {}, reserve: has('kabir') ? 180 : 120, reloadT: 0, heals: br ? 2 : 3,
      healT: 0, skillCd: 0, skillT: 0, pitch: -0.1, scope: false });
    for (const k in WEAPONS) me.ammo[k] = WEAPONS[k].mag;

    function place(e, x, z) { e.x = x; e.z = z; e.y = world.ground(x, z); pushOut(world, e, 0.45); e.y = floorAt(world, e.x, e.z, e.y); e.net = null; }

    function startRound() {
      const gap = opts.mode === 'clock' ? 30 : world.half - (opts.mode === 'duel' ? 4 : 6);
      for (const e of G.ents) {
        e.dead = false; e.hp = 100; e.vy = 0; e.air = 0; e.stance = 0;
        place(e, (e.slot - (per - 1) / 2) * 3, e.team ? gap : -gap);
        e.yaw = e.team ? Math.PI : 0;
      }
      me.pitch = -0.1; me.reloadT = 0; me.healT = 0;
      for (const k in WEAPONS) me.ammo[k] = WEAPONS[k].mag;
      if (!br) scatter(opts.mode === 'duel' ? 6 : 16, opts.mode === 'clock' ? 70 : world.half * 1.5);
      say('राउंड ' + G.round, 2);
    }

    /* ज़मीन पर हथियार और सामान */
    function scatter(count, spread) {
      const kinds = ['smg', 'rifle', 'shotgun', 'sniper', 'med', 'ammo'];
      G.loot.length = 0;
      for (let i = 0; i < count; i++) {
        const q = { x: (rand() - 0.5) * spread, z: (rand() - 0.5) * spread };
        q.y = world.ground(q.x, q.z); pushOut(world, q, 1);
        G.loot.push({ x: q.x, z: q.z, y: world.ground(q.x, q.z), type: kinds[i % kinds.length] });
      }
    }

    if (br) {
      G.heli = { x: -150, y: 60, z: -50, t: 0, yaw: Math.atan2(20, 6) };
      for (const e of G.ents) { e.air = 1; e.y = 60; }
      scatter(150, 320);
      Object.keys(CARS).forEach((k, i) => {
        for (const [x, z] of [[-25 + i * 12, 30], [60, -40 + i * 12], [-70 + i * 12, -50]])
          G.cars.push({ type: k, x, z, y: world.ground(x, z), yaw: 0, speed: 0 });
      });
      say('"उतरें" दबाकर हेलीकॉप्टर से कूदें', 6);
    } else startRound();

    function die(e, by) {
      if (e.dead) return;
      e.hp = 0; e.dead = true; e.carIdx = -1;
      if (by) { by.kills++; if (by === me) say('आपने ' + e.name + ' को गिराया 💥'); }
    }
    function damage(e, dmg) {
      if (e === me && has('neha')) dmg *= 0.8;
      e.hp -= dmg;
      if (e === me) Voice.sfx('hurt');
    }
    function hurt(e, dmg, by) {
      if (e.dead || G.winner >= 0 || G.roundOver) return;
      if (!mine(e)) { if (net) net({ t: 'hit', to: e.id, dmg, by: by ? by.id : -1, round: G.round }); return; }
      damage(e, dmg);
      if (e.hp > 0) return;
      die(e, by);
      if (net) net({ t: 'die', id: e.id, by: by ? by.id : -1, round: G.round });
    }

    function finish(win, place_) {
      if (G.over) return;
      G.over = true; input.fire = false;
      if (win) Voice.sfx('win');
      hooks.end({ win, kills: me.kills, place: place_, mode: G.mode, score: me.team ? [G.score[1], G.score[0]] : G.score.slice() });
    }
    function checkEnd() {
      const alive = new Set(G.ents.filter(e => !e.dead).map(e => e.team));
      if (br) {
        if (!alive.has(me.team)) finish(false, alive.size + 1);
        else if (alive.size === 1) finish(true, 1);
      } else if (isHost && alive.size < 2 && !G.roundOver && G.winner < 0) {
        const w = alive.has(0) ? 0 : 1;
        G.score[w]++; G.roundOver = 3;
      }
    }

    /* हिटस्कैन गोली */
    function shoot(from, origin, dir, dmg, skip) {
      let best = wallDist(world, origin, dir, 250), target = null;
      for (const e of G.ents) {
        if (e === from || e.dead || e.team === from.team || e.air === 1) continue;
        const h = e.stance === 2 ? 0.7 : e.stance === 1 ? 1.6 : 2.15;
        const t = rayBox(origin, dir, { x1: e.x - 0.55, x2: e.x + 0.55, y1: e.y, y2: e.y + h, z1: e.z - 0.55, z2: e.z + 0.55 });
        if (t > skip && t < best) { best = t; target = e; }
      }
      const a = [from.x, from.y + 1.4, from.z], b = [origin[0] + dir[0] * best, origin[1] + dir[1] * best, origin[2] + dir[2] * best];
      tracer(a, b);
      if (target) { hurt(target, dmg, from); if (from === me) { Voice.sfx('hit'); G.hitT = 0.12; } }
    }
    function tracer(a, b) { G.tracers.push({ a, b, t: 0.06 }); if (net) net({ t: 'shot', a: a.map(Math.round), b: b.map(Math.round) }); }

    G.weapon = () => WEAPONS[me.weapons[me.slotW]];
    G.swimming = e => world.sea !== undefined && !e.air && e.carIdx < 0 && e.y < world.sea - 0.5;
    G.camera = () => {
      let v = me;
      if (me.dead) v = G.ents.find(e => !e.dead && e.team === me.team) || G.ents.find(e => !e.dead) || me;
      const yaw = me.yaw, heli = me.air === 1, pt = heli ? -0.3 : me.pitch;
      const dir = [Math.sin(yaw) * Math.cos(pt), Math.sin(pt), Math.cos(yaw) * Math.cos(pt)];
      const car = me.carIdx >= 0;
      const d = me.scope ? 0.5 : heli ? 20 : car ? 10 : me.air ? 9 : 4.6;
      const h = heli ? 2 : car ? 3 : me.stance === 2 ? 0.9 : me.stance === 1 ? 1.7 : 2.3;
      const side = car || me.scope || heli ? 0 : 0.8;
      const pivot = [v.x - Math.cos(yaw) * side, v.y + h, v.z + Math.sin(yaw) * side];
      const back = me.scope ? -d : heli ? d : Math.min(d, wallDist(world, pivot, [-dir[0], -dir[1], -dir[2]], d + 0.3) - 0.3);
      const eye = [pivot[0] - dir[0] * back, pivot[1] - dir[1] * back, pivot[2] - dir[2] * back];
      eye[1] = Math.max(eye[1], world.ground(eye[0], eye[2]) + 0.3, world.sea === undefined ? -99 : world.sea + 0.4);
      return { eye, dir, back: Math.max(0, back) };
    };
    G.look = (dx, dy, sens) => {
      if (G.over) return;
      me.yaw -= dx * sens; me.pitch = clamp(me.pitch - dy * sens, -1.1, 0.8);
    };

    function fire() {
      const id = me.weapons[me.slotW], w = WEAPONS[id];
      if (me.cool > 0 || me.reloadT > 0 || me.healT > 0 || me.carIdx >= 0 || me.air || me.dead || G.swimming(me)) return;
      if (me.ammo[id] <= 0) { G.act('reload'); return; }
      me.ammo[id]--; me.cool = w.gap; Voice.sfx('shot', id);
      const cam = G.camera();
      const spread = w.spread * (me.scope ? 0.3 : 1) * (me.stance ? 0.6 : 1);
      for (let i = 0; i < (w.pellets || 1); i++) {
        const d = cam.dir.map(v => v + (Math.random() - 0.5) * spread * 2), l = Math.hypot(...d);
        shoot(me, cam.eye, d.map(v => v / l), w.dmg * (has('vikram') ? 1.15 : 1), cam.back);
      }
    }

    const taken = i => G.ents.some(e => e !== me && !e.dead && e.carIdx === i);
    G.nearCar = () => G.cars.findIndex((c, i) => dist(c, me) < 4.5 && !taken(i));

    G.act = (name, arg) => {
      if (G.over || me.dead) return;
      const id = me.weapons[me.slotW], car = me.carIdx >= 0;
      if (name === 'jump') {
        if (me.air === 1) { me.air = 2; me.x = G.heli.x; me.z = G.heli.z; me.y = G.heli.y - 3; say('पैराशूट अपने आप खुलेगा', 3); }
        else if (!car && !me.air && me.grounded && !G.swimming(me)) { me.stance = 0; me.vy = has('meera') ? 10 : 7.5; }
      }
      else if (name === 'crouch') me.stance = me.stance === 1 ? 0 : 1;
      else if (name === 'prone') me.stance = me.stance === 2 ? 0 : 2;
      else if (name === 'scope') me.scope = !me.scope && !car && !me.air;
      else if (name === 'reload') {
        if (me.reloadT <= 0 && me.ammo[id] < WEAPONS[id].mag && me.reserve > 0) { me.reloadT = WEAPONS[id].reload * (has('tara') ? 0.6 : 1); Voice.sfx('reload'); }
      }
      else if (name === 'swap') { if (me.weapons[1 - me.slotW]) { me.slotW = 1 - me.slotW; me.reloadT = 0; } else say('दूसरा हथियार नहीं है'); }
      else if (name === 'heal') {
        if (me.heals > 0 && me.hp < 100 && me.healT <= 0 && !car && !me.air) me.healT = 3;
        else if (me.heals <= 0) say('मेडकिट नहीं है');
      }
      else if (name === 'skill') {
        if (!has('dj')) say('हीलिंग स्किल के लिए DJ आरव को लोडआउट में लगाएँ (Luck Royale)');
        else if (me.skillCd <= 0) { me.skillT = 8; me.skillCd = 30; Voice.sfx('skill'); say('🎧 हीलिंग बीट चालू'); }
        else say('स्किल ' + Math.ceil(me.skillCd) + ' सेकंड बाद');
      }
      else if (name === 'car') {
        if (car) {
          const c = G.cars[me.carIdx]; me.carIdx = -1; c.speed = 0;
          me.x = c.x + Math.cos(c.yaw) * 3; me.z = c.z - Math.sin(c.yaw) * 3; me.y = c.y; pushOut(world, me, 0.45); me.y = floorAt(world, me.x, me.z, me.y + 1);
        } else {
          const i = G.nearCar();
          if (i >= 0 && !me.air) { const c = G.cars[i]; me.carIdx = i; me.stance = 0; me.scope = false; me.yaw = c.yaw; me.pitch = -0.2; say(CARS[c.type].name); }
        }
      }
      else if (name === 'emote') { const em = Store.EMOTES.find(x => x.id === arg) || Store.EMOTES[0]; G.emoteIcon = em.icon; G.emoteT = 3; me.emote = 3; me.motion = em.motion; if (net) net({ t: 'emote', id: me.id, m: em.motion }); }
    };

    function gravity(e, dt) {
      const floor = floorAt(world, e.x, e.z, e.y);
      e.vy -= 22 * dt; e.y += e.vy * dt;
      e.grounded = e.y <= floor + 0.02 || (e.vy <= 0 && e.y - floor < 0.45);
      if (e.grounded) { e.y = floor; e.vy = 0; }
    }
    function walk(e, mx, mz, speed, dt) {
      const nx = mx * speed * dt, nz = mz * speed * dt, steps = Math.max(1, Math.ceil(Math.hypot(nx, nz) / 0.3));
      for (let i = 0; i < steps; i++) { e.x += nx / steps; e.z += nz / steps; pushOut(world, e, 0.45); }
      if (mx || mz) e.walk += dt * speed * 1.6;
    }
    function descend(e, mx, mz, dt) {
      const floor = floorAt(world, e.x, e.z, e.y);
      e.chute = e.y - floor < 30;
      e.y -= (e.chute ? 7 : 22) * dt;
      walk(e, mx, mz, e.chute ? 11 : 16, dt);
      const f = floorAt(world, e.x, e.z, e.y);
      if (e.y <= f) { e.y = f; e.air = 0; e.vy = 0; e.chute = false; }
    }

    /* कूदने वाले के साथी बॉट साथ उतरते हैं; होस्ट के कूदते ही दुश्मन आसपास उतरते हैं */
    function dropBots() {
      for (const e of G.ents) {
        if (e.human || e.air !== 1) continue;
        const leader = G.ents.find(o => o.human && o.team === e.team);
        if (leader) {
          if (leader.air !== 1) { e.air = 2; e.x = leader.x + e.slot * 3; e.z = leader.z + 2; e.y = leader.y; }
        } else {
          const host = G.ents.find(o => o.human) || me;
          if (host.air !== 1) {
            const a = e.team * 2.4 + e.slot * 0.15, d = 45 + (e.team * 37) % 120;
            e.calm = 12; e.air = 2; e.x = clamp(host.x + Math.cos(a) * d, -160, 160); e.z = clamp(host.z + Math.sin(a) * d, -160, 160); e.y = 30 + e.slot * 3 + world.ground(e.x, e.z);
          }
        }
      }
    }

    function drive(dt) {
      const c = G.cars[me.carIdx], k = CARS[c.type];
      c.speed += input.jy * k.acc * dt;
      c.speed *= Math.pow(input.jy ? 0.85 : 0.3, dt);
      c.speed = clamp(c.speed, -k.max / 3, k.max);
      const turn = -input.jx * k.turn * dt * clamp(c.speed / 6, -1, 1);
      c.yaw += turn; me.yaw += turn;
      const total = c.speed * dt, steps = Math.max(1, Math.ceil(Math.abs(total) / 0.5));
      for (let i = 0; i < steps; i++) {
        const q = { x: c.x + Math.sin(c.yaw) * total / steps, z: c.z + Math.cos(c.yaw) * total / steps, y: c.y };
        const wx = q.x, wz = q.z;
        pushOut(world, q, k.r);
        const wet = world.sea !== undefined && world.ground(q.x, q.z) < world.sea - 0.4;
        if (wet) { c.speed *= -0.3; break; }
        const hit = Math.hypot(q.x - wx, q.z - wz) > 0.01;
        c.x = q.x; c.z = q.z;
        if (hit) { c.speed *= -0.25; break; }
      }
      /* चारों पहियों के नीचे की सबसे ऊँची ज़मीन पर, ताकि गाड़ी न धँसे */
      let y = world.ground(c.x, c.z);
      for (const sx of [-1, 1]) for (const sz of [-2, 2])
        y = Math.max(y, world.ground(c.x + Math.cos(c.yaw) * sx + Math.sin(c.yaw) * sz, c.z - Math.sin(c.yaw) * sx + Math.cos(c.yaw) * sz));
      c.y = y;
      me.x = c.x; me.y = c.y; me.z = c.z;
      if (Math.abs(c.speed) > 7) for (const e of G.ents) if (e.team !== me.team && !e.dead && !e.air && dist(e, c) < k.r + 0.5) hurt(e, 200, me);
    }

    function botThink(e, dt) {
      e.calm -= dt;
      const range = br ? 75 : 45;
      let target = null, best = Infinity;
      for (const o of G.ents) if (!o.dead && o.team !== e.team && !o.air) { const d = dist(e, o); if (d < best) { best = d; target = o; } }
      if (target) best = dist(e, target);
      e.look = (e.look || 0) - dt;
      if (e.look <= 0 || target !== e.target) {
        e.look = 0.35; e.target = target; e.sees = false;
        if (target && best < range) {
          const o = [e.x, e.y + 1.7, e.z], d = [target.x - e.x, target.y + 1.2 - o[1], target.z - e.z], l = Math.hypot(...d) || 1;
          e.sees = wallDist(world, o, d.map(v => v / l), l) >= l - 0.6;
        }
      }
      let gx, gz, speed = 4.2;
      if (target && e.sees) {
        e.yaw = Math.atan2(target.x - e.x, target.z - e.z);
        e.wander -= dt;
        if (e.wander <= 0) { e.wander = 1 + Math.random(); e.side = Math.random() < 0.5 ? -1 : 1; }
        const fwd = best > 16 ? 1 : best < 6 ? -1 : 0;
        gx = Math.sin(e.yaw) * fwd + Math.cos(e.yaw) * e.side * 0.6; gz = Math.cos(e.yaw) * fwd - Math.sin(e.yaw) * e.side * 0.6;
        e.cool -= dt; e.aim += dt;
        if (e.calm > 0) e.cool = Math.max(e.cool, 0.1);
        if (e.cool <= 0 && e.aim > (target.human ? 1.6 : 0.6)) {
          e.cool = (target.human ? 1 : 0.6) + Math.random() * 0.6;
          tracer([e.x, e.y + 1.4, e.z], [target.x, target.y + 1.1, target.z]);
          /* इंसानों पर बॉट का डैमेज कम रखा है */
          if (Math.random() < clamp(0.55 - best / 130, 0.1, 0.45) * (target.stance ? 0.7 : 1)) hurt(target, target.human ? 3 + Math.random() * 3 : 9 + Math.random() * 7, e);
        }
      } else {
        e.aim = 0;
        e.wander -= dt;
        const leader = br && G.ents.find(o => o.human && o.team === e.team && !o.dead);
        if (e.wander <= 0) {
          e.wander = 1.5 + Math.random() * 2;
          let tx = target ? target.x : G.zone.x, tz = target ? target.z : G.zone.z;
          if (leader && dist(e, leader) > 9) { tx = leader.x; tz = leader.z; }
          if (br && dist(e, G.zone) > G.zone.r - 5) { tx = G.zone.x; tz = G.zone.z; }
          e.heading = Math.atan2(tx - e.x, tz - e.z) + (Math.random() - 0.5) * 0.7;
        }
        e.yaw = e.heading || 0; gx = Math.sin(e.yaw); gz = Math.cos(e.yaw);
        if (leader) { if (dist(e, leader) < 5) gx = gz = 0; else speed = dist(e, leader) > 30 ? 8 : 5; }
      }
      const ox = e.x, oz = e.z;
      walk(e, gx, gz, speed, dt);
      if ((gx || gz) && Math.hypot(e.x - ox, e.z - oz) < speed * dt * 0.3) { e.heading = Math.random() * 6.28; e.wander = 1.2; e.side = -(e.side || 1); if (e.grounded && Math.random() < 0.05) e.vy = 7; }
      gravity(e, dt);
    }

    function pickup() {
      for (let i = G.loot.length - 1; i >= 0; i--) {
        const l = G.loot[i];
        if (dist(l, me) > 1.6 || Math.abs(l.y - me.y) > 2) continue;
        if (l.type === 'med') { if (me.heals >= 5) continue; me.heals++; say('+1 मेडकिट'); }
        else if (l.type === 'ammo') { me.reserve += 40; say('+40 गोलियाँ'); }
        else {
          if (me.weapons.includes(l.type)) me.reserve += 30;
          else { const s = me.weapons[1] ? me.slotW : 1; me.weapons[s] = l.type; me.slotW = s; me.ammo[l.type] = WEAPONS[l.type].mag; me.reloadT = 0; }
          say(WEAPONS[l.type].name + ' मिला');
        }
        Voice.sfx('loot'); G.loot.splice(i, 1);
      }
    }

    /* ---------- ऑनलाइन ---------- */
    let sendT = 0;
    function snapshot() {
      const m = { t: 's', round: G.round, e: G.ents.filter(mine).map(e => {
        const c = e.carIdx >= 0 ? G.cars[e.carIdx] : null;
        return [e.id, +e.x.toFixed(2), +e.y.toFixed(2), +e.z.toFixed(2), +e.yaw.toFixed(2), Math.round(e.hp), e.dead ? 1 : 0, e.stance, e.air, e.chute ? 1 : 0, e.carIdx, c ? +c.yaw.toFixed(2) : 0];
      }) };
      if (isHost) m.m = [G.round, G.score[0], G.score[1], G.winner, +G.time.toFixed(1)];
      return m;
    }
    /* दूसरे फ़ोन से आया संदेश; sender = उसका uid */
    G.receive = (m, sender, fromHost) => {
      const owns = e => e && (e.human ? e.uid === sender : fromHost);
      if (m.t === 's') {
        if (fromHost && Array.isArray(m.m)) {
          const [round, a, b, winner, time] = m.m.map(num);
          G.score = [a, b]; G.time = time;
          if (!br && round > G.round) { G.round = round; startRound(); }
          G.winner = winner;
        }
        if (m.round !== G.round) return;
        for (const row of Array.isArray(m.e) ? m.e : []) {
          const [id, x, y, z, yaw, hp, dead, stance, air, chute, carIdx, carYaw] = row.map(num), e = G.ents[id];
          if (!owns(e) || mine(e)) continue;
          if (!e.net || e.air === 1) { e.x = x; e.y = y; e.z = z; }
          e.net = { x, y, z }; e.yaw = yaw; e.stance = stance; e.air = air; e.chute = !!chute; e.carIdx = G.cars[carIdx] ? carIdx : -1;
          if (G.cars[carIdx]) G.cars[carIdx].yaw = carYaw;
          if (dead) die(e); else if (!e.dead) e.hp = hp;
        }
      } else if (m.round !== undefined && m.round !== G.round) return;
      else if (m.t === 'hit') {
        const e = G.ents[m.to];
        if (e && mine(e)) hurt(e, clamp(num(m.dmg), 0, 200), G.ents[m.by]);
      } else if (m.t === 'die') { const e = G.ents[m.id]; if (owns(e)) die(e, G.ents[m.by]); }
      else if (m.t === 'shot' && Array.isArray(m.a) && Array.isArray(m.b) && G.tracers.length < 40) G.tracers.push({ a: m.a.map(num), b: m.b.map(num), t: 0.08 });
      else if (m.t === 'emote') { const e = G.ents[m.id]; if (owns(e)) { e.emote = 3; e.motion = GLB.MOTIONS.includes(m.m) ? m.m : 'dance'; } }
    };
    G.leftPlayer = uid => { const e = G.ents.find(o => o.uid === uid); if (e && !e.dead) { die(e); say(e.name + ' चला गया'); } };

    G.update = dt => {
      /* होस्ट का नतीजा आने के बाद भी बाकी खिलाड़ियों के लिए खेल चलता रहता है */
      if (G.over && !(net && isHost)) return;
      G.time += dt; G.msgT -= dt; G.hitT -= dt; G.emoteT -= dt;
      for (const e of G.ents) e.emote -= dt;
      for (const t of G.tracers) t.t -= dt;
      G.tracers = G.tracers.filter(t => t.t > 0);
      if (net && (sendT -= dt) <= 0) { sendT = 0.1; net(snapshot()); }
      if (!br) {
        if (G.winner >= 0) return finish(G.winner === me.team, G.winner === me.team ? 1 : 2);
        if (G.roundOver) {
          G.roundOver -= dt; say('राउंड खत्म · ' + G.score[me.team] + ' - ' + G.score[1 - me.team], 1);
          if (G.roundOver <= 0) {
            G.roundOver = 0;
            if (G.score[0] === 4 || G.score[1] === 4) G.winner = G.score[0] === 4 ? 0 : 1;
            else { G.round++; startRound(); }
          }
          return;
        }
      }
      if (G.heli) {
        const h = G.heli; h.t += dt; h.x = -150 + h.t * 20; h.z = -50 + h.t * 6;
        if (me.air === 1) { me.x = h.x; me.y = h.y; me.z = h.z; if (h.x > 110) G.act('jump'); }
        for (const e of G.ents) if (e.human && !e.isPlayer && e.air === 1) { e.x = h.x; e.z = h.z; }
        if (h.x > 220) G.heli = null;
      }
      if (br) {
        if (isHost) dropBots();
        const k = clamp((G.time - 30) / 160, 0, 1);
        G.zone.r = 200 - 185 * k; G.zone.x = zoneEnd.x * k; G.zone.z = zoneEnd.z * k;
        for (const e of G.ents) if (mine(e) && !e.dead && !e.air && dist(e, G.zone) > G.zone.r) hurt(e, (e.human ? 2.5 : 4) * dt);
      }
      if (!me.dead) {
        me.cool -= dt; me.skillCd -= dt;
        if (me.skillT > 0) { me.skillT -= dt; me.hp = Math.min(100, me.hp + 6 * dt); }
        if (me.reloadT > 0) {
          me.reloadT -= dt;
          if (me.reloadT <= 0) { const id = me.weapons[me.slotW], n = Math.min(WEAPONS[id].mag - me.ammo[id], me.reserve); me.ammo[id] += n; me.reserve -= n; }
        }
        if (me.healT > 0) { me.healT -= dt; if (me.healT <= 0) { me.heals--; me.hp = Math.min(100, me.hp + 60); } }
        const fx = Math.sin(me.yaw), fz = Math.cos(me.yaw), swim = G.swimming(me);
        const mx = fx * input.jy - Math.cos(me.yaw) * input.jx, mz = fz * input.jy + Math.sin(me.yaw) * input.jx;
        const speed = (swim ? 3.2 : me.stance === 2 ? 1.6 : me.stance === 1 ? 3 : me.scope || me.healT > 0 ? 3.5 : 6.5) * (me.skillT > 0 ? 1.35 : 1);
        if (swim) { me.stance = 0; me.scope = false; me.hp = Math.min(100, me.hp + 2 * dt); }
        if (me.carIdx >= 0) drive(dt);
        else if (me.air === 2) descend(me, mx, mz, dt);
        else if (!me.air) { walk(me, mx, mz, speed, dt); gravity(me, dt); pickup(); }
        if (input.fire) fire();
      }
      for (const e of G.ents) {
        if (e.isPlayer || e.dead) continue;
        if (!mine(e)) {
          if (!e.net) continue;
          const k = Math.min(1, dt * 12), moved = Math.hypot(e.net.x - e.x, e.net.z - e.z);
          if (moved > 0.05) e.walk += moved * k * 1.6;
          e.x += (e.net.x - e.x) * k; e.y += (e.net.y - e.y) * k; e.z += (e.net.z - e.z) * k;
          if (e.carIdx >= 0) Object.assign(G.cars[e.carIdx], { x: e.x, y: e.y, z: e.z });
        }
        else if (e.air === 2) descend(e, 0, 0, dt);
        else if (!e.air) botThink(e, dt);
      }
      checkEnd();
    };
    G.alive = () => G.ents.filter(e => !e.dead).length;

    G.draw = (r, staticMesh, settings) => {
      const cam = G.camera(), far = br ? settings.far : 150;
      r.begin(cam.eye, cam.dir, me.scope ? (me.weapons[me.slotW] === 'sniper' ? 0.3 : 0.65) : 1.1, far, settings.scale);
      r.mesh(staticMesh);
      if (world.kind === 'clock') {
        if (r.clock === undefined) {
          r.clock = null;
          fetch('model/clock.glb').then(x => x.arrayBuffer()).then(b => r.loadModel(GLB.parse(b))).then(m => { r.clock = m; }).catch(() => { r.clock = undefined; });
        }
        if (r.clock) r.model(r.clock, { x: 0, y: CLOCK.y, z: 0, size: CLOCK.size });
      }
      const near = (o, d) => Math.abs(o.x - cam.eye[0]) < d && Math.abs(o.z - cam.eye[2]) < d;
      for (const e of G.ents) {
        if (e.air === 1 || (e.isPlayer && me.scope) || e.carIdx >= 0 || !near(e, far)) continue;
        const enemy = e.team !== me.team, look = Store.BUNDLES.find(b => b.id === (e.isPlayer ? p.bundle : e.bundle));
        const main = enemy ? [0.85, 0.14, 0.12] : e.human && look ? look.shirt : [0.15, 0.65, 0.35];
        const look3 = e.look !== 'robot' && opts.models && (opts.models(r, e.look) || opts.models(r, 'sigmax'));
        if (look3) {
          const down = e.dead || e.stance === 2, m = e.emote > 0 ? GLB.motion(e.motion, G.time) : { dy: 0, yaw: 0, roll: 0, pitch: 0, sy: 1 };
          const step = e.air || down ? 0 : Math.sin(e.walk);
          r.model(look3, { x: e.x, y: e.y + m.dy + Math.abs(step) * 0.07 + (down ? 0.25 : 0), z: e.z, yaw: e.yaw + m.yaw, size: 1.9,
            pitch: down ? 1.45 : m.pitch + (step ? 0.08 : 0), roll: m.roll + step * 0.06, sy: e.stance === 1 ? 0.7 : m.sy, tint: enemy ? [1.15, 0.55, 0.55] : [1, 1, 1] });
          const gun = !down && !(e.emote > 0) && (opts.models(r, e.gun) || opts.models(r, 'basic'));
          if (gun) {
            const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), gy = e.y + (e.stance === 1 ? 0.75 : 1.1);
            r.model(gun, { x: e.x - fz * 0.34 + fx * 0.3, y: gy, z: e.z + fx * 0.34 + fz * 0.3, yaw: e.yaw, size: 0.95, long: true });
          }
          if (e.chute) { for (let i = -2; i <= 2; i++) r.box(e.x, e.y, e.z, e.yaw, i * 0.9, 3.9 - i * i * 0.14, 0, 0.92, 0.18, 2.2, i % 2 ? [0.95, 0.95, 0.95] : [0.95, 0.35, 0.1]); }
        } else robot(r, e, main, enemy ? [1, 0.75, 0.1] : [0.2, 1, 1], G.time);
        if (!e.dead && !e.isPlayer && Math.abs(e.x - me.x) + Math.abs(e.z - me.z) < 110)
          r.box(e.x, e.y + 2.85, e.z, G.time * 3, 0, 0, 0, 0.24, 0.24, 0.24, enemy ? [1.6, 0.1, 0.1] : [0.2, 1.5, 0.3]);
      }
      G.cars.forEach((c, i) => {
        if (!near(c, far)) return;
        const k = CARS[c.type], [w, h, l] = k.size, base = c.type === 'monster' ? 1.2 : 0.45;
        const b = (lx, ly, lz, sx, sy, sz, col) => r.box(c.x, c.y, c.z, c.yaw, lx, ly, lz, sx, sy, sz, col);
        b(0, base + h / 2, 0, w, h, l, k.color);
        b(0, base + h + 0.35, c.type === 'suv' ? -0.3 : -0.5, w * 0.85, 0.7, l * (c.type === 'suv' ? 0.6 : 0.4), [0.2, 0.25, 0.3]);
        b(-w * 0.3, base + h / 2, l / 2, 0.35, 0.2, 0.06, [1.6, 1.5, 0.8]); b(w * 0.3, base + h / 2, l / 2, 0.35, 0.2, 0.06, [1.6, 1.5, 0.8]);
        const wr = c.type === 'monster' ? 1.5 : 0.8;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b(sx * w / 2, wr / 2, sz * l * 0.34, 0.45, wr, wr, [0.07, 0.07, 0.07]);
      });
      const lootColor = { med: [1, 0.2, 0.3], ammo: [0.9, 0.8, 0.2], smg: [0.3, 0.8, 1], rifle: [0.3, 1, 0.4], shotgun: [1, 0.5, 0.1], sniper: [0.8, 0.3, 1] };
      const floorGun = opts.models && opts.models(r, 'basic');
      for (const l of G.loot) if (near(l, 90)) {
        if (floorGun && WEAPONS[l.type]) { r.model(floorGun, { x: l.x, y: l.y + 0.35, z: l.z, yaw: G.time, size: 1.2, long: true, tint: lootColor[l.type].map(v => 0.6 + v) }); r.box(l.x, l.y, l.z, 0, 0, 0.04, 0, 0.9, 0.06, 0.9, lootColor[l.type]); }
        else r.box(l.x, l.y, l.z, G.time, 0, 0.45, 0, 0.5, 0.35, 0.7, lootColor[l.type]);
      }
      if (G.heli) helicopter(r, G.heli, G.time);
      if (br) for (let i = 0; i < 160; i++) {
        const a = i / 160 * Math.PI * 2, q = { x: G.zone.x + Math.cos(a) * G.zone.r, z: G.zone.z + Math.sin(a) * G.zone.r };
        if (!near(q, far)) continue;
        const y = Math.max(world.ground(q.x, q.z), world.sea);
        r.box(q.x, y, q.z, -a, 0, 8, 0, 0.35, 16, 0.35, [0.35, 0.65, 1.6]);
        r.box(q.x, y, q.z, -a, 0, 3 + (G.time * 4 + i) % 9, 0, 0.3, 0.25, Math.max(1, G.zone.r * 0.03), [0.5, 0.8, 1.6]);
      }
      for (const t of G.tracers) {
        const d = [t.b[0] - t.a[0], t.b[2] - t.a[2]], len = Math.hypot(d[0], d[1]), yaw = Math.atan2(d[0], d[1]);
        for (let i = 1; i < 6; i++) { const f = i / 6; r.box(t.a[0] + d[0] * f, t.a[1] + (t.b[1] - t.a[1]) * f, t.a[2] + d[1] * f, yaw, 0, 0, 0, 0.05, 0.05, Math.min(1, len / 8), [1.6, 1.4, 0.4]); }
      }
    };
    return G;
  }
  window.Game = { create: Game, roster, robot, WEAPONS, CARS };
})();
