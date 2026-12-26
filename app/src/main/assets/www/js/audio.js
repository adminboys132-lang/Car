/* साउंड, माइक और रूम के साथियों से वॉइस चैट (WebRTC) */
(function () {
  'use strict';
  let ctx, musicTimer, stream, analyser;
  const vol = { sfx: 0.6, music: 0.2 };
  const A = { micOn: false, status: 'माइक बंद', onchange: () => {} };

  function ac() { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  function tone(freq, dur, type, v) {
    if (v <= 0) return;
    const c = ac(), o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = v * 0.3;
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + dur);
  }
  /* पुराने गेम से निकली आवाज़ें; न लोड हों तो बीप बजती है */
  const CLIPS = { rifle: 0, smg: 1, pistol: 1, shotgun: 2, sniper: 2, reload: 3, hit: 6 };
  const buffers = [];
  function loadClips() {
    for (let i = 0; i < 7; i++) fetch('snd/c' + i + '.wav').then(r => r.arrayBuffer()).then(b => ac().decodeAudioData(b)).then(b => { buffers[i] = b; }).catch(() => {});
  }
  A.play = i => {
    if (!buffers[i] || vol.sfx <= 0) return false;
    const c = ac(), src = c.createBufferSource(), g = c.createGain();
    src.buffer = buffers[i]; g.gain.value = vol.sfx * 0.7; src.connect(g); g.connect(c.destination); src.start();
    return true;
  };
  A.sfx = (name, weapon) => {
    if (A.play(CLIPS[weapon || name])) return;
    const m = { shot: [150, 0.09, 'square'], hit: [700, 0.06, 'triangle'], reload: [300, 0.15, 'sawtooth'],
      loot: [900, 0.12, 'sine'], skill: [520, 0.4, 'sine'], win: [660, 0.6, 'triangle'], hurt: [90, 0.15, 'sawtooth'] }[name];
    if (m) tone(m[0], m[1], m[2], vol.sfx);
  };
  A.setVolume = (s, m) => {
    vol.sfx = s; vol.music = m;
    clearInterval(musicTimer);
    let i = 0; const notes = [262, 330, 392, 330, 294, 370, 440, 370];
    if (m > 0) musicTimer = setInterval(() => { if (ctx && !document.hidden) tone(notes[i++ % 8] / 2, 0.45, 'sine', vol.music); }, 500);
  };
  let loaded = false;
  A.unlock = () => { ac(); if (!loaded) { loaded = true; loadClips(); } };

  async function openMic() {
    if (stream) return true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      analyser = ac().createAnalyser(); analyser.fftSize = 256;
      ac().createMediaStreamSource(stream).connect(analyser);
      return true;
    } catch (e) { return false; }
  }
  A.toggle = async () => {
    const real = await openMic();
    A.micOn = !A.micOn;
    if (stream) stream.getAudioTracks().forEach(t => t.enabled = A.micOn);
    if (A.micOn && !real) { A.status = 'सिमुलेशन: माइक की अनुमति नहीं मिली'; A.onchange(); } else status();
  };
  A.level = () => {
    if (!A.micOn || !analyser) return 0;
    const d = new Uint8Array(analyser.frequencyBinCount); analyser.getByteFrequencyData(d);
    return d.reduce((s, x) => s + x, 0) / d.length / 128;
  };

  /* रूम के हर साथी से सीधा ऑडियो कनेक्शन; सिग्नल रूम के ज़रिए जाते हैं */
  const peers = new Map();
  function status() {
    const up = [...peers.values()].filter(p => p.pc.connectionState === 'connected').length;
    A.status = (A.micOn ? '🎙️ माइक चालू' : '🔇 माइक बंद') + (peers.size ? (up ? ' · ' + up + ' दोस्त से जुड़े' : ' · आवाज़ जुड़ रही है…') : '');
    A.onchange();
  }
  function peer(id, send) {
    if (peers.has(id)) return peers.get(id);
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const P = { pc, wait: [], audio: new Audio() };
    peers.set(id, P);
    pc.onicecandidate = e => { if (e.candidate) send({ t: 'rtc', ice: e.candidate.toJSON() }, id); };
    pc.ontrack = e => { P.audio.srcObject = e.streams[0] || new MediaStream([e.track]); P.audio.play().catch(() => {}); };
    pc.onconnectionstatechange = status;
    return P;
  }
  const attach = pc => { if (stream) stream.getTracks().forEach(t => { if (!pc.getSenders().some(s => s.track === t)) pc.addTrack(t, stream); }); };
  let chain = Promise.resolve();
  const queue = job => (chain = chain.then(job).catch(() => {}));
  /* माइक चालू करें (रूम में आते ही) */
  A.start = () => queue(async () => { if (await openMic()) { A.micOn = true; stream.getAudioTracks().forEach(t => t.enabled = true); } status(); });
  A.call = (id, send) => queue(async () => {
    if (peers.has(id)) return;
    const { pc } = peer(id, send);
    attach(pc);
    if (!stream) pc.addTransceiver('audio', { direction: 'recvonly' });
    await pc.setLocalDescription(await pc.createOffer());
    send({ t: 'rtc', sdp: { type: 'offer', sdp: pc.localDescription.sdp } }, id);
  });
  A.signal = (id, m, send) => queue(async () => {
    const P = peer(id, send), pc = P.pc;
    if (m.sdp) {
      await pc.setRemoteDescription(m.sdp);
      if (m.sdp.type === 'offer') {
        attach(pc);
        await pc.setLocalDescription(await pc.createAnswer());
        send({ t: 'rtc', sdp: { type: 'answer', sdp: pc.localDescription.sdp } }, id);
      }
      for (const c of P.wait.splice(0)) await pc.addIceCandidate(c);
    } else if (m.ice) {
      if (pc.remoteDescription) await pc.addIceCandidate(m.ice); else P.wait.push(m.ice);
    }
    status();
  });
  A.drop = id => { const P = peers.get(id); if (P) { P.pc.close(); P.audio.srcObject = null; peers.delete(id); status(); } };
  A.dropAll = () => { [...peers.keys()].forEach(A.drop); };
  window.Voice = A;
})();
