/* हर ऐड 30 सेकंड; बंद करने का बटन उसके बाद। ऐड अलग sandbox में चलता है ताकि गेम का डेटा न पढ़ सके। */
(function () {
  'use strict';
  const SECONDS = 30;
  let busy = false;
  function one(label) {
    return new Promise(resolve => {
      const box = document.getElementById('ad'), timer = document.getElementById('adTimer'), close = document.getElementById('adClose');
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
      frame.src = 'ad.html';
      document.getElementById('adSlot').replaceChildren(frame);
      box.classList.add('show'); close.style.display = 'none';
      let seen = 0, last = Date.now();
      const id = setInterval(() => {
        const now = Date.now(); if (!document.hidden) seen += Math.min(now - last, 500); last = now;
        const left = Math.ceil((Ads.seconds * 1000 - seen) / 1000);
        timer.textContent = label + (left > 0 ? ' · ' + left + ' सेकंड' : ' · पूरा हुआ');
        if (left <= 0) { clearInterval(id); close.style.display = 'inline-block'; }
      }, 200);
      close.onclick = () => { box.classList.remove('show'); document.getElementById('adSlot').replaceChildren(); resolve(); };
    });
  }
  const Ads = {
    seconds: SECONDS,
    /* count ऐड लगातार दिखाता है; हर पूरे ऐड पर onEach */
    async watch(count, onEach) {
      if (busy) return false;
      if (!navigator.onLine) { alert('ऐड के लिए इंटरनेट चालू करें'); return false; }
      busy = true;
      try { for (let i = 1; i <= count; i++) { await one('ऐड ' + i + '/' + count); if (onEach) onEach(); } }
      finally { busy = false; }
      return true;
    }
  };
  window.Ads = Ads;
})();
