/* स्क्रीन, लॉबी पैनल, HUD और मैच लूप */
(function () {
  'use strict';
  const CONFIG_URL = 'https://raw.githubusercontent.com/adminboys132-lang/Car/main/config/admin.json';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* स्टोरेज बंद */ } };

  let P = load('pf_profile', null);
  if (P) P = Object.assign(Store.defaults(), P);
  let config = load('pf_config', {});
  Shop.config = () => config;
  const S = Object.assign({ sfx: 0.6, music: 0.2, sens: 0.005, scopeSens: 0.002, scale: 1, fps: 60, far: 180 }, load('pf_settings', {}));
  let email = '';
  let lastReport = '';
  const save = () => { if (P) { store('pf_profile', P); report(); } };
  /* कंट्रोलर की सूची के लिए; ईमेल या पासवर्ड कभी नहीं */
  function report(force) {
    const d = { uid: P.uid, name: P.name, tokens: P.tokens, diamonds: P.diamonds, prime: Store.primeLevel(P), rank: P.rank, wins: P.wins };
    const key = JSON.stringify(d);
    if (key === lastReport && !force) return;
    lastReport = key; Net.report(Object.assign(d, { at: Date.now() }));
  }

  function show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('show', s.id === id));
    if (id === 'lobby') startLobby();
  }
  const badgeFor = l => 'img/badge_' + (l >= 7 ? 'crown' : l >= 5 ? 'v' : l >= 3 ? 'star' : 'shield') + '.png';

  /* ---------- बैन / कंट्रोलर कॉन्फ़िग ---------- */
  function checkAdmin() {
    if (!P) return false;
    const now = Date.now();
    Store.applyDecay(P, now);
    if (Store.applyConfig(P, config, now)) refresh();
    save();
    const ban = Store.activeBan(config, P.uid, now);
    if (ban) {
      stopMatch(); Net.leave(); $('panel').classList.remove('show');
      $('banText').textContent = 'UID ' + P.uid + ' · कारण: ' + (ban.reason || '-') + ' · ' + (ban.until === null ? 'हमेशा के लिए' : new Date(ban.until).toLocaleString('hi-IN') + ' तक');
      show('banned');
    } else if ($('banned').classList.contains('show')) enterLobby();
    return !!ban;
  }
  async function sync() {
    try {
      const r = await fetch(CONFIG_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) { config = await r.json(); store('pf_config', config); showNews(); if ($('lobby').classList.contains('show')) refresh(); }
    } catch (e) { /* ऑफ़लाइन: पिछला कॉन्फ़िग लागू रहेगा */ }
    checkAdmin();
  }

  /* कंट्रोलर की घोषणा वाली इमेज: हर नई इमेज एक बार */
  function showNews() {
    const n = config.news;
    if (!P || !n || n.id === P.seenNews || !/^config\/news\/[a-z0-9_-]{1,40}\.jpg$/.test(n.image) || !$('lobby').classList.contains('show')) return;
    $('newsImg').src = Shop.url(n.image); $('news').classList.add('show');
    $('newsClose').onclick = () => { $('news').classList.remove('show'); P.seenNews = n.id; save(); };
  }

  /* ---------- लॉगिन -> नाम -> गेम ---------- */
  $('loginForm').onsubmit = e => {
    e.preventDefault();
    email = $('email').value.trim();
    if (!email || !$('pass').value) return alert('कोई भी ईमेल और पासवर्ड लिखें');
    $('pass').value = '';
    Voice.unlock();
    if (P) { P.email = email; P.loggedIn = true; save(); enterLobby(); } else show('nameScreen');
  };
  $('nameForm').onsubmit = e => {
    e.preventDefault();
    const name = $('nick').value.trim();
    if (!name) return;
    P = Store.newProfile(email, name, Date.now()); P.loggedIn = true; save(); enterLobby();
  };
  function enterLobby() {
    Voice.unlock(); show('lobby'); Voice.setVolume(S.sfx, S.music); refresh();
    if (!checkAdmin()) Net.listen(who()).then(() => report(true)).catch(() => { /* ऑफ़लाइन */ });
    showNews();
  }

  function refresh() {
    if (!P) return;
    const l = Store.primeLevel(P);
    $('me').innerHTML = '<img src="' + badgeFor(l) + '" alt=""><span><b>' + esc(P.name) + '</b><br>UID ' + P.uid + ' · Prime ' + l + '</span>';
    $('money').innerHTML = '🪙 ' + P.tokens + ' &nbsp; 💎 ' + P.diamonds;
    drawSlots();
  }
  const who = () => ({ uid: P.uid, name: P.name, bundle: P.bundle, look: P.look, gun: P.gun, streak: P.streak });
  const party = () => Net.room && Net.room.members.length ? Net.room.members : [who()];
  function drawSlots() {
    $('slots').innerHTML = party().map(m => '<div>' + esc(m.name) + (m.streak >= 3 ? ' 🔥' + m.streak : '') + (Net.room && m.uid === Net.room.host ? ' 👑' : '') + '</div>').join('');
    $('inviteBtn').textContent = Net.room ? '👥 रूम ' + Net.room.code + ' · ' + Net.room.members.length + '/4' : '➕ दोस्त बुलाएँ';
  }

  /* ---------- लॉबी के 3D रोबोट ---------- */
  let lobbyGL = null, lobbyMesh = null, lobbyRaf = 0, dance = 0, danceMotion = 'dance';
  function startLobby() {
    cancelAnimationFrame(lobbyRaf);
    try {
      if (!lobbyGL) {
        lobbyGL = new GL.Renderer($('lobby3d'));
        const m = new GL.Mesh();
        m.box(-14, -0.4, -9, 14, 0, 3, [0.16, 0.2, 0.34]);
        for (let i = -6; i <= 6; i++) m.box(i * 2 - 0.7, 0, -9, i * 2 + 0.7, 2 + (i * i * 7) % 4, -8, [0.12, 0.16, 0.3]);
        for (let i = -3; i <= 3; i++) m.box(i * 2.2 - 0.03, 0.001, -8, i * 2.2 + 0.03, 0.01, 3, [0.3, 0.7, 1]);
        lobbyMesh = lobbyGL.upload(m);
      }
    } catch (e) { return; }
    let last = 0, t = 0;
    const loop = now => {
      if (!$('lobby').classList.contains('show')) return;
      lobbyRaf = requestAnimationFrame(loop);
      if (now - last < 32) return;
      t += Math.min(0.1, (now - last) / 1000); dance -= Math.min(0.1, (now - last) / 1000); last = now;
      lobbyGL.begin([0, 1.9, 5.2], [0, -0.14, -1], 0.85, 60, S.scale, [0.07, 0.1, 0.22]);
      lobbyGL.mesh(lobbyMesh);
      const list = party();
      list.forEach((m, i) => {
        const x = (i - (list.length - 1) / 2) * 1.5, look = Store.BUNDLES.find(b => b.id === m.bundle) || Store.BUNDLES[0];
        lobbyGL.box(x, 0, 0, 0, 0, 0.03, 0, 1.2, 0.06, 1.2, [1.3, 1, 0.25]);
        const mine = m.uid === P.uid, mo = mine && dance > 0 ? GLB.motion(danceMotion, t) : { dy: 0, yaw: 0, roll: 0, pitch: 0, sy: 1 };
        const yaw = Math.sin(t * 0.5 + i) * 0.4 + mo.yaw, model = m.look !== 'robot' && (Shop.model(lobbyGL, m.look) || Shop.model(lobbyGL, 'sigmax'));
        if (model) {
          lobbyGL.model(model, { x, y: 0.06 + mo.dy, z: 0, yaw, size: 2.1, pitch: mo.pitch, roll: mo.roll, sy: mo.sy });
          const gun = !(mine && dance > 0) && Shop.model(lobbyGL, m.gun);
          if (gun) lobbyGL.model(gun, { x: x + 0.42, y: 0.95, z: 0.25, yaw: 0.5, size: 0.8, long: true });
        } else Game.robot(lobbyGL, { x, y: 0.06, z: 0, yaw, stance: 0, walk: 0, emote: mine ? dance : 0 }, look.shirt, [0.2, 1, 1], t);
      });
    };
    lobbyRaf = requestAnimationFrame(loop);
  }

  /* ---------- पैनल ---------- */
  let current = '', luckMsg = '';
  const body = $('panelBody');
  const row = (html, btns) => '<div class="row"><span>' + html + '</span>' + (btns || '') + '</div>';
  const btn = (act, arg, label, on, off) => '<button data-act="' + act + '" data-arg="' + esc(arg) + '"' + (on ? ' class="on"' : '') + (off ? ' disabled' : '') + '>' + label + '</button>';

  function friendProfile(f) {
    const n = [...f.uid].reduce((s, c) => s * 31 + c.charCodeAt(0) | 0, 7) >>> 0;
    return { rank: 200 + n % 4000, level: 1 + n % 8, kills: n % 900, wins: n % 80 };
  }
  const tier = r => r >= 4000 ? 'Legend' : r >= 2500 ? 'Heroic' : r >= 1200 ? 'Diamond' : r >= 500 ? 'Gold' : 'Bronze';
  const profileCode = () => btoa(unescape(encodeURIComponent(JSON.stringify({ uid: P.uid, name: P.name, prime: Store.primeLevel(P), tokens: P.tokens, diamonds: P.diamonds, rank: P.rank, kills: P.kills, wins: P.wins, matches: P.matches, ads: P.totalAds, at: Date.now() }))));

  const thumb = i => i.image ? '<img class="thumb" src="' + esc(Shop.url(i.image)) + '" alt="">' : '<span style="flex:0;font-size:30px">' + (i.kind === 'gun' ? '🔫' : '🤖') + '</span>';
  const price = i => (i.currency === 'tokens' ? '🪙 ' : '💎 ') + (i.price | 0);
  function itemRow(i) {
    const slot = i.kind === 'gun' ? P.gun : P.look;
    const b = !Store.owns(P, i) ? btn('buy', i.id, price(i) + ' ख़रीदें') : !Shop.downloaded(i) ? btn('download', i.id, '⬇️ डाउनलोड') : btn('equip', i.id, slot === i.id ? 'लगा है' : 'लगाएँ', slot === i.id);
    return '<div class="row">' + thumb(i) + '<span><b>' + esc(i.name) + '</b><br>' + (i.kind === 'gun' ? 'बंदूक' : 'कैरेक्टर') + '</span>' + b + '</div>';
  }

  const PANELS = {
    shop: ['🛒 शॉप', () => {
      const items = Store.catalog(config).filter(i => !Store.owns(P, i));
      return (items.length ? items.map(itemRow).join('') : row('अभी नए कैरेक्टर या बंदूक नहीं हैं')) + '<b>इमोट</b>' +
        Store.EMOTES.filter(e => e.price && !P.emotes.includes(e.id)).map(e => row(e.icon + ' ' + e.name, btn('buyEmote', e.id, '💎 ' + e.price))).join('');
    }],
    wallet: ['👜 वॉलेट', () => Store.catalog(config).filter(i => Store.owns(P, i)).map(itemRow).join('')],
    tasks: ['📋 टास्क', () => (config.missions || []).map(t => {
      const i = Shop.find(t.item);
      if (!i) return '';
      const done = P.claimed.includes(t.id), ready = P.matches >= t.games;
      return '<div class="row">' + thumb(i) + '<span><b>' + (t.games | 0) + ' मैच खेलें → ' + esc(i.name) + '</b><br>' + Math.min(P.matches, t.games | 0) + '/' + (t.games | 0) + '</span>' + btn('claim', t.id, done ? 'मिल चुका' : 'लें', false, done || !ready) + '</div>';
    }).join('') || row('अभी कोई टास्क नहीं है')],
    luck: ['🎡 Luck Royale', () => {
      const total = Store.LUCK_POOL.reduce((s, x) => s + x.weight, 0);
      const label = x => x.type === 'tokens' ? '🪙 ' + x.amount : (x.type === 'emote' ? Store.EMOTES : x.type === 'bundle' ? Store.BUNDLES : Store.CHARACTERS).find(i => i.id === x.id).name;
      return row('<b>ऐड स्पिन</b> (डायमंड नहीं लगते)', btn('spinAd', 1, '1 स्पिन · 1 ऐड') + btn('spinAd', 10, '10 स्पिन · 8 ऐड')) +
        row('<b>डायमंड स्पिन</b>', btn('spinGem', 1, '1 · 💎50', false, P.diamonds < 50) + btn('spinGem', 10, '10 · 💎400', false, P.diamonds < 400)) +
        (luckMsg ? '<div class="row"><span>' + luckMsg + '</span></div>' : '') +
        row(Store.spinItems(config).map(i => '⭐ ' + esc(i.name) + ' — औसतन ' + (i.spin | 0) + ' स्पिन में 1').concat(Store.LUCK_POOL.map(x => label(x) + ' — ' + (x.weight / total * 100).toFixed(0) + '%')).join('<br>'));
    }],
    topup: ['💎 टॉप-अप', () => row('1 ऐड देखें → 💎 100 (असली पैसे नहीं लगते)', btn('topup', 1, 'ऐड देखें')) +
      row('5 ऐड देखें → 💎 600', btn('topup', 5, '5 ऐड')) + row('टोकन से किट: 🪙 100 → 💎 50', btn('swapTok', '', 'बदलें', false, P.tokens < 100))],
    prime: ['👑 Prime', () => {
      const l = Store.primeLevel(P), next = Store.PRIME_ADS[l];
      const left = l > 1 ? Math.max(0, P.decayAt + Store.DECAY_MS - Date.now()) : 0;
      return row('<img class="badge" src="' + badgeFor(l) + '"> <b>Prime ' + l + '</b> · ' + (l < 8 ? 'अगले लेवल के लिए ' + (next - P.primeAds) + ' ऐड बाकी' : 'सबसे ऊँचा लेवल')) +
        (l > 1 ? row('⏳ ' + Math.floor(left / 3600000) + ' घंटे ' + Math.floor(left / 60000) % 60 + ' मिनट बाद 1 लेवल घटेगा') : '') +
        row('ऐड देखकर Prime बढ़ाएँ', btn('primeAd', '', 'ऐड देखें', false, P.primeAds >= Store.PRIME_ADS[7])) +
        row(Store.PRIME_ADS.map((n, i) => 'Prime ' + (i + 1) + ': कुल ' + n + ' ऐड').join('<br>'));
    }],
    chars: ['🧍 कैरेक्टर (अधिकतम 5) और बंडल', () => Store.CHARACTERS.map(c => {
      const own = P.characters.includes(c.id), on = P.loadout.includes(c.id);
      return row(c.icon + ' <b>' + c.name + '</b> — ' + c.desc, btn('char', c.id, own ? (on ? 'लगा है' : 'लगाएँ') : 'Luck Royale', on, !own));
    }).join('') + Store.BUNDLES.map(b => { const own = P.bundles.includes(b.id); return row('👕 ' + b.name, btn('bundle', b.id, own ? (P.bundle === b.id ? 'पहना है' : 'पहनें') : 'Luck Royale', P.bundle === b.id, !own)); }).join('')],
    emotes: ['😂 इमोट', () => Store.EMOTES.map(e => { const own = P.emotes.includes(e.id); return row('<span style="font-size:28px">' + e.icon + '</span> ' + e.name, btn('lobbyEmote', e.id, own ? 'चलाएँ' : e.price ? 'शॉप में' : 'Luck Royale', false, !own)); }).join('')],
    friends: ['👥 दोस्त', () => row('आपका UID: <b>' + P.uid + '</b>', btn('copy', P.uid, 'कॉपी')) +
      '<input id="fuid" inputmode="numeric" maxlength="9" placeholder="दोस्त का 9 अंकों का UID"><input id="fname" maxlength="14" placeholder="दोस्त का नाम">' + btn('addFriend', '', 'दोस्त जोड़ें') +
      '<small>इनवाइट तभी पहुँचता है जब दोस्त लॉबी में हो और उसने भी आपका UID जोड़ा हो।</small>' +
      P.friends.map(f => row('<b>' + esc(f.name) + '</b> · ' + f.uid, btn('profile', f.uid, 'प्रोफ़ाइल') + btn('invite', f.uid, 'इनवाइट'))).join('')],
    board: ['🏆 लीडरबोर्ड (Legend Top 1 से)', () => {
      const list = [];
      ['राजा_King', 'Sher', 'Toofan', 'Bijli', 'Viper', 'Cobra', 'Ninja', 'Baaz', 'Rocky', 'Golu'].forEach((n, i) => list.push({ name: n + ' (बॉट)', rank: 6200 - i * 540 }));
      list.push({ name: P.name + ' (आप)', rank: P.rank, me: true });
      list.sort((a, b) => b.rank - a.rank);
      return list.map((x, i) => row('<b>#' + (i + 1) + '</b> ' + (x.me ? '<b style="color:#ffc93c">' + esc(x.name) + '</b>' : esc(x.name)) + ' · ' + tier(x.rank) + ' · ' + x.rank)).join('') + '<small>अभी ऑनलाइन सर्वर नहीं है, इसलिए बाकी नाम बॉट हैं।</small>';
    }],
    me: ['🪪 मेरी प्रोफ़ाइल', () => row(esc(P.name) + '<br>UID ' + P.uid + '<br>' + esc(P.email) + '<br>' + tier(P.rank) + ' ' + P.rank + ' · किल ' + P.kills + ' · जीत ' + P.wins + '/' + P.matches + ' · ऐड ' + P.totalAds) +
      row('कंट्रोलर में जाँच के लिए प्रोफ़ाइल कोड', btn('copy', profileCode(), 'कॉपी')) + btn('logout', '', 'लॉगआउट')],
    party: ['👥 दोस्तों के साथ (अधिकतम 4)', () => {
      const R = Net.room;
      if (!R) return btn('create', '', '➕ रूम बनाएँ') + '<input id="rcode" inputmode="numeric" maxlength="6" placeholder="दोस्त का 6 अंकों का रूम कोड">' + btn('join', '', 'रूम में जुड़ें') +
        '<small>ऑनलाइन खेल एक सार्वजनिक टेस्ट सर्वर से चलता है: रूम कोड सिर्फ़ दोस्तों को दें।</small>';
      return row('रूम कोड <b style="font-size:22px">' + R.code + '</b>', btn('copy', R.code, 'कॉपी')) +
        (R.members.length ? R.members.map(m => row((m.uid === R.host ? '👑 ' : '') + esc(m.name) + ' · ' + m.uid)).join('') : row('जुड़ रहे हैं…')) +
        row('<span id="vstat">' + Voice.status + '</span>', btn('mic', '', 'माइक', Voice.micOn)) +
        (R.isHost ? P.friends.map(f => row(esc(f.name), btn('invite', f.uid, 'इनवाइट'))).join('') + '<small>अब PLAY NOW से मोड चुनें।</small>' : '<small>होस्ट मैच शुरू करेगा।</small>') +
        btn('leaveRoom', '', 'रूम छोड़ें');
    }],
    room: ['🏠 कस्टम रूम', () => row('नक्शा', '<select id="rmap"><option value="cs">CS फैक्ट्री</option><option value="br">BR द्वीप</option><option value="duel">1v1 रूम</option><option value="clock">क्लॉक टावर</option></select>') +
      row('हर टीम में', '<select id="rper"><option>4</option><option>3</option><option>2</option></select>') +
      row('दोस्त', '<select id="rside"><option value="same">मेरी टीम में</option><option value="vs">दोनों टीमों में</option></select>') +
      btn('roomStart', '', 'शुरू करें') + '<small>खाली जगह बॉट भरते हैं। 1v1 में सिर्फ़ 2 खिलाड़ी होते हैं।</small>'],
    settings: ['⚙️ सेटिंग', () => {
      const slider = (k, label, min, max, step) => row(label, '<input type="range" data-set="' + k + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + S[k] + '">');
      const pick = (k, label, opts) => row(label, '<select data-set="' + k + '">' + opts.map(o => '<option value="' + o[0] + '"' + (S[k] === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>');
      return pick('scale', 'ग्राफ़िक्स', [[0.6, 'लो'], [1, 'मीडियम'], [1.5, 'हाई']]) + pick('far', 'देखने की दूरी', [[120, 'कम'], [180, 'मध्यम'], [260, 'ज़्यादा']]) +
        pick('fps', 'FPS', [[30, '30'], [60, '60']]) + slider('sfx', 'साउंड (SFX)', 0, 1, 0.05) + slider('music', 'म्यूज़िक', 0, 1, 0.05) +
        slider('sens', 'सेंसिटिविटी', 0.002, 0.012, 0.0005) + slider('scopeSens', 'स्कोप सेंसिटिविटी', 0.0008, 0.006, 0.0002) + btn('hud', '', '🕹️ बटन लेआउट (HUD) बदलें') + btn('profile_me', '', '🪪 मेरी प्रोफ़ाइल') + row('आवाज़ जाँच', [0, 1, 2, 3, 4, 5, 6].map(i => btn('testSound', i, '🔊' + (i + 1))).join(''));
    }]
  };

  function open(name) {
    current = name;
    $('panelTitle').textContent = PANELS[name][0];
    body.innerHTML = PANELS[name][1]();
    $('panel').classList.add('show');
  }
  const redraw = () => { save(); refresh(); if ($('panel').classList.contains('show')) open(current); };
  function spin(n) {
    const got = [];
    for (let i = 0; i < n; i++) got.push(esc(Store.grant(P, Store.rollLuck(Math.random, config))));
    luckMsg = '🎉 ' + got.join('<br>');
    Voice.sfx('win');
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); alert('कॉपी हो गया'); }
    catch (e) { prompt('इसे कॉपी करें', text); }
  }

  const ACT = {
    spinAd: async n => { n = +n; if (await Ads.watch(n === 10 ? 8 : 1)) { spin(n); redraw(); } },
    spinGem: n => { const cost = +n === 10 ? 400 : 50; if (P.diamonds < cost) return; P.diamonds -= cost; spin(+n); redraw(); },
    topup: async n => { if (await Ads.watch(+n)) { P.diamonds += +n === 5 ? 600 : 100; redraw(); } },
    swapTok: () => { if (P.tokens >= 100) { P.tokens -= 100; P.diamonds += 50; redraw(); } },
    primeAd: async () => { await Ads.watch(1, () => { Store.addPrimeAd(P, Date.now()); save(); }); redraw(); },
    char: id => {
      const i = P.loadout.indexOf(id);
      if (i >= 0) P.loadout.splice(i, 1); else if (P.loadout.length < 5) P.loadout.push(id); else return alert('अधिकतम 5 कैरेक्टर');
      redraw();
    },
    bundle: id => { P.bundle = id; redraw(); },
    lobbyEmote: id => { $('panel').classList.remove('show'); dance = 3; danceMotion = Store.EMOTES.find(e => e.id === id).motion; },
    buy: id => {
      const i = Shop.find(id);
      if (!i || Store.owns(P, i)) return;
      const cur = i.currency === 'tokens' ? 'tokens' : 'diamonds';
      if (P[cur] < i.price) return alert(cur === 'tokens' ? 'टोकन कम हैं' : 'डायमंड कम हैं');
      if (!confirm(i.name + ' ' + i.price + (cur === 'tokens' ? ' टोकन' : ' डायमंड') + ' में ख़रीदें?')) return;
      P[cur] -= i.price; P.items.push(i.id); save(); refresh(); open('wallet');
    },
    buyEmote: id => {
      const e = Store.EMOTES.find(x => x.id === id);
      if (P.emotes.includes(id) || P.diamonds < e.price) return alert('डायमंड कम हैं');
      if (!confirm(e.name + ' ' + e.price + ' डायमंड में ख़रीदें?')) return;
      P.diamonds -= e.price; P.emotes.push(id); redraw();
    },
    download: async (id, button) => {
      const i = Shop.find(id);
      if (button) { button.disabled = true; button.textContent = 'डाउनलोड हो रहा है…'; }
      try { await Shop.download(i); redraw(); } catch (e) { alert(e.message); redraw(); }
    },
    equip: id => { const i = Shop.find(id); if (i && Store.owns(P, i)) { P[i.kind === 'gun' ? 'gun' : 'look'] = id; redraw(); if (Net.room) Net.update(who()); } },
    claim: id => {
      const t = (config.missions || []).find(m => m.id === id), i = t && Shop.find(t.item);
      if (!i || P.claimed.includes(id) || P.matches < t.games) return;
      P.claimed.push(id); if (!P.items.includes(i.id)) P.items.push(i.id); redraw(); alert('🎁 मिल गया: ' + i.name);
    },
    copy,
    addFriend: () => {
      const uid = $('fuid').value.trim(), name = $('fname').value.trim();
      if (!/^\d{9}$/.test(uid) || uid === P.uid) return alert('सही 9 अंकों का UID लिखें');
      if (P.friends.some(f => f.uid === uid)) return alert('यह दोस्त पहले से है');
      P.friends.push({ uid, name: (name || 'दोस्त').slice(0, 14) }); redraw();
    },
    invite: async uid => {
      try {
        if (!Net.room) await Net.create(who());
        if (!Net.room.isHost) return alert('सिर्फ़ होस्ट इनवाइट कर सकता है');
        Net.invite(uid); open('party');
      } catch (e) { alert(e.message); }
    },
    profile: uid => {
      const f = P.friends.find(x => x.uid === uid), d = friendProfile(f);
      alert(f.name + '\nUID ' + uid + '\n(डेमो आँकड़े, सर्वर नहीं है)\nPrime ' + d.level + ' · ' + tier(d.rank) + ' ' + d.rank + '\nकिल ' + d.kills + ' · जीत ' + d.wins);
    },
    logout: () => { P.loggedIn = false; save(); $('panel').classList.remove('show'); show('login'); },
    mic: async () => { await Voice.toggle(); redraw(); },
    testSound: i => { Voice.unlock(); Voice.play(+i); },
    create: async () => { try { await Net.create(who()); Voice.start(); open('party'); } catch (e) { alert(e.message); } },
    join: async code => {
      code = code || $('rcode').value.trim();
      if (!/^\d{6}$/.test(code)) return alert('6 अंकों का कोड लिखें');
      try { await Net.join(code, who()); Voice.start(); open('party'); } catch (e) { alert(e.message); }
    },
    leaveRoom: () => { Net.leave(); open('party'); },
    hud: () => { $('panel').classList.remove('show'); editHud(); },
    profile_me: () => open('me'),
    roomStart: () => startMatch($('rmap').value, +$('rper').value, $('rside').value === 'same')
  };
  body.onclick = e => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act](b.dataset.arg, b); };
  body.onchange = e => {
    const k = e.target.dataset.set;
    if (!k) return;
    S[k] = +e.target.value; store('pf_settings', S); Voice.setVolume(S.sfx, S.music);
  };
  $('panelClose').onclick = () => { $('panel').classList.remove('show'); luckMsg = ''; };
  document.querySelectorAll('[data-panel]').forEach(b => b.onclick = () => open(b.dataset.panel));
  document.querySelectorAll('[data-play]').forEach(b => b.onclick = () => startMatch(b.dataset.play, 4, true));
  $('playNow').onclick = () => {
    if (Net.room && !Net.room.isHost) return alert('होस्ट के शुरू करने का इंतज़ार करें');
    $('panel').classList.remove('show'); show('modes');
  };
  $('modesBack').onclick = () => { $('panel').classList.remove('show'); show('lobby'); };
  $('lobbyMic').onclick = () => Voice.toggle();
  $('me').onclick = () => open('me');
  /* रोज़ का तोहफ़ा: 24 घंटे में एक बार */
  $('gift').onclick = () => {
    const wait = (P.giftAt || 0) + 86400000 - Date.now();
    if (wait > 0) return alert('अगला तोहफ़ा ' + Math.ceil(wait / 3600000) + ' घंटे बाद');
    P.giftAt = Date.now(); P.tokens += 50; P.diamonds += 50; save(); refresh(); Voice.sfx('win');
    alert('🎁 रोज़ का तोहफ़ा: 🪙 50 और 💎 50');
  };

  /* ---------- HUD लेआउट (स्क्रीन के प्रतिशत में) ---------- */
  const DEF = { joy: [14, 74], fire: [87, 68], scope: [93, 46], jump: [94, 85], crouch: [85, 89], prone: [76, 90], reload: [76, 72], swap: [66, 88], heal: [34, 88], skill: [78, 52], car: [68, 62], mic: [93, 22], emote: [85, 24] };
  let hud = Object.assign({}, load('pf_hud', {})), editing = false, selected = null;
  function applyHud() {
    for (const id in DEF) {
      const [x, y, s] = hud[id] || DEF[id], el = $(id);
      el.style.left = x + '%'; el.style.top = y + '%'; el.style.setProperty('--s', s || 1);
    }
  }
  function editHud() {
    editing = true; show('match'); $('match').classList.add('editing'); $('result').style.display = 'none';
    BUTTONS.forEach(id => $(id).style.display = ''); $('jump').textContent = 'कूद'; $('jump').classList.remove('drop'); applyHud();
  }
  $('hudSize').oninput = e => { if (!selected) return; const c = hud[selected] || DEF[selected]; hud[selected] = [c[0], c[1], +e.target.value]; applyHud(); };
  $('hudSave').onclick = () => { store('pf_hud', hud); alert('HUD सेव हो गया'); };
  $('hudReset').onclick = () => { hud = {}; store('pf_hud', hud); applyHud(); };
  $('hudExit').onclick = () => { editing = false; hud = load('pf_hud', {}); $('match').classList.remove('editing'); document.querySelectorAll('.sel').forEach(x => x.classList.remove('sel')); show('lobby'); };

  /* ---------- टच कंट्रोल (मल्टी-टच) ---------- */
  let G = null, renderer = null, staticMesh = null, raf = 0;
  const pointers = new Map();
  function setJoy(x, y) {
    const r = $('joy').getBoundingClientRect();
    let dx = (x - r.left - r.width / 2) / (r.width / 2), dy = (y - r.top - r.height / 2) / (r.height / 2);
    const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    $('joy').firstChild.style.transform = 'translate(' + dx * 35 + 'px,' + dy * 35 + 'px)';
    if (G) { G.input.jx = dx; G.input.jy = -dy; }
  }
  $('match').addEventListener('pointerdown', e => {
    const el = e.target.closest('.hb');
    if (editing) {
      if (!el) return;
      document.querySelectorAll('.sel').forEach(x => x.classList.remove('sel')); el.classList.add('sel');
      selected = el.id; $('hudSize').value = (hud[selected] || DEF[selected])[2] || 1;
      pointers.set(e.pointerId, { kind: 'drag', id: el.id });
      return e.preventDefault();
    }
    if (!G) return;
    if (el) {
      e.preventDefault();
      const id = el.id;
      if (id === 'joy') { pointers.set(e.pointerId, { kind: 'joy' }); setJoy(e.clientX, e.clientY); }
      else if (id === 'fire') { G.input.fire = true; pointers.set(e.pointerId, { kind: 'fire', x: e.clientX, y: e.clientY }); }
      else if (id === 'mic') Voice.toggle();
      else if (id === 'emote') $('emoteBar').classList.toggle('show');
      else G.act(id);
    } else if (e.target.id === 'lookArea') pointers.set(e.pointerId, { kind: 'look', x: e.clientX, y: e.clientY });
  });
  window.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (p.kind === 'drag') {
      const c = hud[p.id] || DEF[p.id];
      hud[p.id] = [Math.max(3, Math.min(97, e.clientX / innerWidth * 100)), Math.max(5, Math.min(95, e.clientY / innerHeight * 100)), c[2]];
      applyHud();
    } else if (p.kind === 'joy') setJoy(e.clientX, e.clientY);
    else if (G) { /* fire बटन दबाकर भी निशाना घुमा सकते हैं */
      G.look(e.clientX - p.x, e.clientY - p.y, G.me.scope ? S.scopeSens : S.sens); p.x = e.clientX; p.y = e.clientY;
    }
  });
  function release(e) {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (!p) return;
    if (p.kind === 'joy') { $('joy').firstChild.style.transform = ''; if (G) G.input.jx = G.input.jy = 0; }
    if (p.kind === 'fire' && G) G.input.fire = false;
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);

  /* कीबोर्ड/माउस (कंप्यूटर पर जाँच के लिए) */
  const keys = {};
  const KEYMAP = { Space: 'jump', KeyC: 'crouch', KeyZ: 'prone', KeyR: 'reload', KeyQ: 'swap', KeyH: 'heal', KeyE: 'skill', KeyF: 'car', KeyV: 'scope' };
  function keyMove() { if (G) { G.input.jx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0); G.input.jy = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0); } }
  window.addEventListener('keydown', e => { if (!G) return; keys[e.code] = true; if (/^Key[WASD]$/.test(e.code)) keyMove(); if (e.code === 'KeyJ') G.input.fire = true; if (KEYMAP[e.code] && !e.repeat) G.act(KEYMAP[e.code]); });
  window.addEventListener('keyup', e => { keys[e.code] = false; if (/^Key[WASD]$/.test(e.code)) keyMove(); if (e.code === 'KeyJ' && G) G.input.fire = false; });

  Voice.onchange = () => {
    $('mic').textContent = Voice.micOn ? '🎙️' : '🔇'; $('mic').classList.toggle('on', Voice.micOn);
    $('lobbyMic').textContent = $('mic').textContent; $('lobbyMic').classList.toggle('on', Voice.micOn);
    if ($('vstat')) $('vstat').textContent = Voice.status;
    if (G) { G.message = Voice.status; G.msgT = 2; }
  };

  /* ---------- रूम की घटनाएँ ---------- */
  const signal = (m, to) => Net.send(m, to);
  Net.onroster = () => {
    const R = Net.room; if (!R || !P) return;
    /* छोटे UID वाला कॉल लगाता है ताकि दोनों एक साथ न लगाएँ */
    for (const m of R.members) if (m.uid !== P.uid && P.uid < m.uid) Voice.call(m.uid, signal);
    drawSlots();
    if (current === 'party' && $('panel').classList.contains('show') && !(document.activeElement && document.activeElement.tagName === 'INPUT')) open('party');
  };
  Net.onleft = uid => { Voice.drop(uid); if (G) G.leftPlayer(uid); };
  Net.onclosed = reason => {
    Voice.dropAll();
    if (G && online) leave();
    if (P) drawSlots();
    if (current === 'party' && $('panel').classList.contains('show')) open('party');
    if (reason) alert(reason);
  };
  let asking = false;
  Net.oninvite = (from, code) => {
    const f = P && P.friends.find(x => x.uid === from);
    if (!f || asking || G || (Net.room && Net.room.code === code)) return; // सिर्फ़ जोड़े हुए दोस्त
    asking = true;
    const yes = confirm(f.name + ' ने रूम में बुलाया है। जुड़ें?');
    asking = false;
    if (yes) ACT.join(code);
  };
  Net.onmsg = (m, from, fromHost) => {
    if (m.t === 'rtc') return Voice.signal(from, m, signal);
    if (m.t === 'start' && fromHost && !Net.room.isHost) return launch(m);
    if (m.t === 'end' && fromHost) { if (G) leave(); return; }
    if (G && online) G.receive(m, from, fromHost);
  };

  /* ---------- मैच ---------- */
  let online = false;
  function startMatch(mode, perSide, together) {
    $('panel').classList.remove('show');
    if (checkAdmin()) return;
    const R = Net.room;
    if (R && !R.isHost) return alert('होस्ट के शुरू करने का इंतज़ार करें');
    let humans = party().map(m => ({ uid: m.uid, name: m.name, bundle: m.bundle, look: m.look, gun: m.gun }));
    if (mode === 'duel' && humans.length > 2) return alert('1v1 में सिर्फ़ 2 खिलाड़ी हो सकते हैं');
    /* BR टीम: अकेले हों तो चुना हुआ; 2 दोस्त = 2; 3 या 4 दोस्त = 4 */
    if (mode === 'br' && together) perSide = humans.length === 1 ? +$('squad').value : humans.length === 2 ? 2 : 4;
    else if (humans.length > 1 && together && mode !== 'duel') perSide = Math.max(perSide, humans.length);
    const m = { t: 'start', mode, seed: 1 + Math.floor(Math.random() * 1e9), list: Game.roster(mode, perSide, humans, together) };
    if (R) { R.playing = true; Net.send(m); }
    launch(m);
  }
  function launch(m) {
    if (!['br', 'cs', 'duel', 'clock'].includes(m.mode) || !Array.isArray(m.list) || m.list.length > 60) return;
    const list = m.list.map(e => ({ name: String(e.name).slice(0, 14), team: Math.max(0, Math.min(9, e.team | 0)), uid: e.uid ? String(e.uid) : null, bundle: e.bundle, look: String(e.look || 'sigmax'), gun: String(e.gun || 'basic') }));
    const index = list.findIndex(e => e.uid === P.uid);
    if (index < 0 || Store.activeBan(config, P.uid, Date.now())) return;
    stopMatch(); $('panel').classList.remove('show');
    show('match'); $('result').style.display = 'none'; $('emoteBar').classList.remove('show');
    online = !!Net.room && list.filter(e => e.uid).length > 1;
    try {
      if (!renderer) renderer = new GL.Renderer($('gl'));
      G = Game.create({ mode: m.mode, list, me: index, seed: m.seed | 0, profile: P, models: Shop.model, isHost: !Net.room || Net.room.isHost, net: online ? x => Net.send(x) : null }, { end: endMatch });
    } catch (e) { alert('मैच शुरू नहीं हुआ: ' + e.message); show('lobby'); return; }
    renderer.free(staticMesh); staticMesh = renderer.upload(G.world.mesh);
    applyHud();
    $('emoteBar').innerHTML = P.emotes.map(id => { const e = Store.EMOTES.find(x => x.id === id); return '<button data-e="' + e.id + '">' + e.icon + '</button>'; }).join('');
    let last = performance.now(), count = 3.2;
    const loop = now => {
      if (!G) return;
      raf = requestAnimationFrame(loop);
      if (now - last < 1000 / S.fps - 3) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (count > 0) count -= dt; else G.update(dt);
      $('count').textContent = count > 0.2 ? Math.min(3, Math.ceil(count - 0.2)) : '';
      G.draw(renderer, staticMesh, S); drawHud();
    };
    raf = requestAnimationFrame(loop);
  }
  function stopMatch() { cancelAnimationFrame(raf); G = null; pointers.clear(); $('joy').firstChild.style.transform = ''; }
  function endMatch(r) {
    const tokens = 10 + r.kills * 5 + (r.win ? 50 : 0), rank = Math.max(-30, (r.win ? 120 : 10) + r.kills * 15 - (r.win ? 0 : 30));
    P.tokens += tokens; P.rank = Math.max(0, P.rank + rank); P.kills += r.kills; P.matches++; if (r.win) P.wins++; P.streak = r.win ? P.streak + 1 : 0; save(); if (Net.room) Net.update(who());
    const el = $('result');
    el.innerHTML = '<div class="raja small">राजा</div><h2>' + (r.win ? '🏆 जीत!' : 'हार') + '</h2><p>' + (r.mode === 'cs' ? 'स्कोर ' + r.score[0] + ' - ' + r.score[1] : 'स्थान #' + r.place) +
      '<br>किल ' + r.kills + ' · 🪙 +' + tokens + ' · रैंक ' + (rank >= 0 ? '+' : '') + rank + '</p><button>लॉबी</button>';
    el.style.display = 'flex';
    el.querySelector('button').onclick = leave;
  }
  function leave() {
    const R = Net.room, wasOnline = online;
    stopMatch(); online = false;
    if (R && wasOnline) {
      if (R.isHost) { R.playing = false; Net.send({ t: 'end' }); }
      else if (!$('result').style.display.includes('flex')) Net.leave(); // बीच में छोड़ा
    }
    if (R && R.isHost) R.playing = false;
    $('result').style.display = 'none'; show('lobby'); refresh();
  }
  $('quit').onclick = () => { if (confirm('मैच छोड़ें?')) leave(); };
  $('emoteBar').onclick = e => { const b = e.target.closest('[data-e]'); if (b && G) { G.act('emote', b.dataset.e); $('emoteBar').classList.remove('show'); } };

  const map = $('map').getContext('2d');
  const BUTTONS = ['joy', 'fire', 'scope', 'jump', 'crouch', 'prone', 'reload', 'swap', 'heal', 'skill', 'car', 'mic', 'emote'];
  /* हालत के हिसाब से सिर्फ़ काम के बटन */
  function buttonsFor() {
    const me = G.me;
    if (me.dead) return ['mic'];
    if (me.air === 1) return ['jump'];
    if (me.air === 2) return ['joy', 'mic'];
    if (me.carIdx >= 0) return ['joy', 'car', 'mic'];
    if (G.swimming(me)) return ['joy', 'mic', 'emote'];
    const list = BUTTONS.filter(b => b !== 'car');
    if (G.nearCar() >= 0) list.push('car');
    return list;
  }
  function drawHud() {
    const me = G.me, w = G.weapon(), id = me.weapons[me.slot];
    $('hpBar').firstChild.style.width = me.hp + '%'; $('hpBar').lastChild.textContent = Math.ceil(me.hp) + ' HP';
    $('ammo').textContent = w.name + ' ' + me.ammo[id] + '/' + me.reserve + ' · 💊' + me.heals + (me.reloadT > 0 ? ' · रीलोड…' : '') + (me.healT > 0 ? ' · हीलिंग…' : '');
    $('info').textContent = G.br ? 'ज़िंदा ' + G.alive() + ' · किल ' + me.kills : 'आप ' + G.score[me.team] + ' - ' + G.score[1 - me.team] + ' दुश्मन · राउंड ' + G.round + ' · किल ' + me.kills;
    const out = G.br && !me.air && Math.hypot(me.x - G.zone.x, me.z - G.zone.z) > G.zone.r;
    $('zoneInfo').textContent = !G.br ? '' : out ? '⚠️ ज़ोन के बाहर!' : G.time < 30 ? '🔵 ज़ोन ' + Math.ceil(30 - G.time) + 's में सिकुड़ेगा' : '🔵 ज़ोन ' + Math.round(G.zone.r) + 'm';
    $('msg').textContent = me.dead ? 'आप गिर गए · साथी को देख रहे हैं' : G.msgT > 0 ? G.message : G.swimming(me) ? '🏊 तैर रहे हैं · HP धीरे भर रहा है' : '';
    $('bigEmote').textContent = G.emoteT > 0 ? G.emoteIcon : '';
    $('cross').classList.toggle('hit', G.hitT > 0);
    $('cross').style.display = me.air || me.dead ? 'none' : '';
    const visible = buttonsFor();
    for (const id of BUTTONS) $(id).style.display = visible.includes(id) ? '' : 'none';
    const label = me.air === 1 ? '🪂 उतरें' : 'कूद';
    if ($('jump').textContent !== label) $('jump').textContent = label;
    $('jump').classList.toggle('drop', me.air === 1);
    $('bars').style.display = $('map').style.display = me.air === 1 ? 'none' : '';
    const lv = Voice.level();
    $('mic').style.boxShadow = lv > 0.04 ? '0 0 ' + (8 + lv * 30) + 'px #2ecc71' : 'none';
    const mates = G.ents.filter(e => e.team === me.team && !e.isPlayer);
    $('squad').innerHTML = mates.map(e => (e.dead ? '💀 ' : '🟢 ') + esc(e.name) + ' ' + Math.ceil(e.hp)).join('<br>') + (online ? '<br>' + (Voice.micOn ? '🎙️ माइक चालू' : '🔇 माइक बंद') : '');
    const k = 58 / (G.br ? 200 : G.world.half), dot = (o, c, s) => { map.fillStyle = c; map.fillRect(60 + o.x * k - s / 2, 60 + o.z * k - s / 2, s, s); };
    map.clearRect(0, 0, 120, 120);
    if (G.br) {
      map.fillStyle = '#15558f'; map.fillRect(0, 0, 120, 120); map.fillStyle = '#3f7a35'; map.fillRect(60 - 180 * k, 60 - 180 * k, 360 * k, 360 * k);
      map.strokeStyle = '#fff'; map.lineWidth = 2; map.beginPath(); map.arc(60 + G.zone.x * k, 60 + G.zone.z * k, G.zone.r * k, 0, 7); map.stroke();
      G.cars.forEach(c => dot(c, '#f0f', 3));
    }
    const radar = P.loadout.includes('zoya') ? 999 : G.br ? 60 : 999;
    G.ents.forEach(e => {
      if (e.dead || e.air === 1) return;
      if (e.team === me.team) dot(e, e.isPlayer ? '#fff' : '#2f6', e.isPlayer ? 6 : 4);
      else if (Math.hypot(e.x - me.x, e.z - me.z) < radar) dot(e, '#f22', 4);
    });
  }

  /* Android का बैक बटन */
  window.onAndroidBack = () => {
    if ($('ad').classList.contains('show')) return true;
    if ($('panel').classList.contains('show')) { $('panel').classList.remove('show'); return true; }
    if ($('modes').classList.contains('show')) { show('lobby'); return true; }
    if ($('match').classList.contains('show')) { if (editing) $('hudExit').click(); else if (G && G.over) leave(); else $('quit').click(); return true; }
    return false;
  };
  window.__pf = { get game() { return G; }, get profile() { return P; } };

  document.querySelector('.badges').innerHTML = ['v', 'crown', 'shield', 'star'].map(n => '<img src="img/badge_' + n + '.png" alt="">').join('');
  setTimeout(() => { if (P && P.loggedIn) enterLobby(); else show('login'); sync(); }, 1800);
  setInterval(sync, 60000);
})();
