/* kafka-player.js v3 (v2: phone sound player for background play; v3: turning the phone sideways fills the screen with the film on screen, and full screen no longer locks the orientation): sitewide film player, for every <video controls> on the site (post films, the owner's songs,
   Watch & Listen). Adds three buttons on the picture:
   - Full screen: whole screen, turned to the film's own shape (landscape for wide films) where the phone allows it.
     iPhone Safari cannot put a page element in full screen, so there the film fills the window instead.
   - Rotate: turns the film 90 degrees (locks the screen to landscape/portrait on Android, turns the picture itself elsewhere).
   - Mini player: picture-in-picture, so the film keeps playing in a small window over other tabs and apps.
   Turning a phone sideways while a film plays fills the screen with it; turning back returns to the post.
   Background play: the film keeps playing when the tab is hidden or the screen locks (lock-screen play/pause/seek
   through Media Session). If the browser pauses it anyway (iPhone does on lock), it resumes when the page is back. */
(function(){
  if (window.KPlayer) return;
  var NE = /^ne/.test(document.documentElement.lang || "") || /lang-ne/.test(document.body ? document.body.className : "");
  var L = NE
    ? {full: "पूरा स्क्रिनमा हेर्नुहोस्", exit: "पूरा स्क्रिन बन्द गर्नुहोस्", rot: "भिडियो घुमाउनुहोस्", mini: "सानो प्लेयरमा हेर्नुहोस्"}
    : {full: "Full screen", exit: "Leave full screen", rot: "Rotate the film", mini: "Mini player (keeps playing over other apps)"};
  var ICON = {
    full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    exit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
    rot: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4.5h-4.5"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>',
    mini: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="13" rx="2"/><rect x="12" y="11" width="7" height="5" rx="1"/></svg>'
  };
  var css = [
    ".kpx-host{position:relative}",
    ".kpx-bar{position:absolute;top:8px;right:8px;z-index:5;display:flex;gap:6px;transition:opacity .25s}",
    ".kpx-idle .kpx-bar{opacity:0;pointer-events:none}",
    ".kpx-b{appearance:none;border:0;margin:0;padding:0;width:34px;height:34px;border-radius:8px;background:rgba(0,0,0,.55);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;opacity:.9}",
    ".kpx-b:hover,.kpx-b:focus-visible{opacity:1;background:rgba(0,0,0,.78)}",
    ".kpx-b.on{background:#9a5047}",
    ".kpx-b svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}",
    "@media (max-width:640px){.kpl-col .kpx-bar{top:5px;right:5px;gap:4px}.kpl-col .kpx-b{width:28px;height:28px;border-radius:7px}.kpl-col .kpx-b svg{width:15px;height:15px}}",
    /* our own full view: used on iPhone, as the rotate fallback, and when a phone is turned sideways */
    ".kpx-full{position:fixed!important;top:0!important;left:0!important;right:auto!important;bottom:auto!important;width:100vw!important;height:100vh!important;height:100dvh!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;aspect-ratio:auto!important;border-radius:0!important;z-index:2147483000!important;background:#000!important;display:flex!important;align-items:center;justify-content:center;transform:none}",
    ".kpx-full video{width:100%!important;height:100%!important;max-height:none!important;object-fit:contain!important;background:#000!important}",
    ".kpx-full.kpx-rot{top:50%!important;left:50%!important;width:100vh!important;width:100dvh!important;height:100vw!important;transform:translate(-50%,-50%) rotate(90deg)!important}",
    ":fullscreen.kpx-host,:-webkit-full-screen.kpx-host{background:#000;display:flex;align-items:center;justify-content:center}",
    ":fullscreen.kpx-host video{width:100%;height:100%;object-fit:contain}",
    "html.kpx-open,html.kpx-open body{overflow:hidden!important}"
  ].join("");
  function addCss(){
    if (document.getElementById("kpx-css")) return;
    var st = document.createElement("style"); st.id = "kpx-css"; st.textContent = css; document.head.appendChild(st);
  }
  function noop(){}
  function fsEl(){ return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function exitFs(){ try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch(e){} }
  function canLock(){ return !!(screen.orientation && screen.orientation.lock); }
  function lock(kind){ try { if (canLock()) return screen.orientation.lock(kind); } catch(e){} return Promise.reject(); }
  function unlock(){ try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch(e){} }
  function shapeOf(v){ return (v.videoWidth && v.videoHeight && v.videoHeight > v.videoWidth) ? "portrait" : "landscape"; }
  function isLandscape(){ return window.innerWidth > window.innerHeight; }
  function isPhone(){ return Math.min(screen.width || 0, screen.height || 0) < 600 && (window.matchMedia ? matchMedia("(pointer:coarse)").matches : true); }

  var current = null;   // the film that last played
  var players = [];

  function enhance(v){
    if (!v || v.getAttribute("data-kpx")) return;
    if (!v.hasAttribute("controls")) return;
    var host = v.parentElement; if (!host) return;
    addCss();
    v.setAttribute("data-kpx", "1");
    v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", "");
    v.setAttribute("autopictureinpicture", ""); v.removeAttribute("disablepictureinpicture");
    host.classList.add("kpx-host");
    var bar = document.createElement("div"); bar.className = "kpx-bar";
    function btn(cls, label, icon){
      var b = document.createElement("button"); b.type = "button"; b.className = "kpx-b " + cls;
      b.setAttribute("aria-label", label); b.setAttribute("title", label); b.innerHTML = icon; bar.appendChild(b); return b;
    }
    var pipOk = (document.pictureInPictureEnabled && v.requestPictureInPicture) || typeof v.webkitSetPresentationMode === "function";
    var bMini = pipOk ? btn("kpx-mini", L.mini, ICON.mini) : null;
    var bRot = btn("kpx-rot-b", L.rot, ICON.rot);
    var bFull = btn("kpx-full-b", L.full, ICON.full);
    host.appendChild(bar);
    var P = {v: v, host: host, auto: false};
    players.push(P);

    /* the full view is lifted to <body> while open, so no card's filter or transform can trap it */
    var mark = null;
    function openOwn(rot){
      var playing = !v.paused;
      if (!host.classList.contains("kpx-full") && host.parentNode !== document.body){
        mark = document.createComment("kpx"); host.parentNode.insertBefore(mark, host); document.body.appendChild(host);
        if (playing && v.paused) v.play().catch(noop);
      }
      host.classList.add("kpx-full"); host.classList.toggle("kpx-rot", !!rot);
      document.documentElement.classList.add("kpx-open"); sync();
    }
    function closeOwn(){
      var playing = !v.paused;
      host.classList.remove("kpx-full", "kpx-rot"); document.documentElement.classList.remove("kpx-open"); P.auto = false;
      if (mark && mark.parentNode){ mark.parentNode.insertBefore(host, mark); mark.parentNode.removeChild(mark); }
      mark = null;
      if (playing && v.paused) v.play().catch(noop);
      sync();
    }
    function isOpen(){ return host.classList.contains("kpx-full") || fsEl() === host; }
    function sync(){
      var o = isOpen();
      bFull.innerHTML = o ? ICON.exit : ICON.full;
      bFull.setAttribute("aria-label", o ? L.exit : L.full); bFull.setAttribute("title", o ? L.exit : L.full);
      bRot.classList.toggle("on", host.classList.contains("kpx-rot"));
    }
    P.openOwn = openOwn; P.closeOwn = closeOwn;

    bFull.addEventListener("click", function(){
      if (host.classList.contains("kpx-full")){ if (fsEl()) exitFs(); closeOwn(); unlock(); return; }
      if (fsEl()){ exitFs(); unlock(); return; }
      var req = host.requestFullscreen || host.webkitRequestFullscreen;
      if (req){
        var r; try { r = req.call(host); } catch(e){ r = null; }
        /* v3: no orientation lock here, so turning the phone keeps working (the Rotate button is the one that locks) */
        if (r && r.then) r.then(noop).catch(function(){ openOwn(false); });
        else setTimeout(function(){ if (!fsEl()) openOwn(false); }, 300);
      } else openOwn(false);
    });

    bRot.addEventListener("click", function(){
      var want = isLandscape() ? "portrait" : "landscape";
      if (host.classList.contains("kpx-rot")){ host.classList.remove("kpx-rot"); sync(); return; }
      if (fsEl() === host && canLock()){ lock(want).catch(function(){ openOwn(true); }); return; }
      if (!fsEl() && canLock() && host.requestFullscreen && isPhone()){
        host.requestFullscreen().then(function(){ return lock(want); }).catch(function(){ openOwn(true); });
        return;
      }
      openOwn(true);
    });

    if (bMini) bMini.addEventListener("click", function(){
      if (v.webkitSetPresentationMode && !v.requestPictureInPicture){
        v.webkitSetPresentationMode(v.webkitPresentationMode === "picture-in-picture" ? "inline" : "picture-in-picture"); return;
      }
      if (document.pictureInPictureElement === v) document.exitPictureInPicture().catch(noop);
      else { if (v.paused) v.play().catch(noop); v.requestPictureInPicture().catch(noop); }
    });

    ["fullscreenchange", "webkitfullscreenchange"].forEach(function(n){
      document.addEventListener(n, function(){ if (!fsEl()) unlock(); sync(); });
    });
    document.addEventListener("keydown", function(e){ if (e.key === "Escape" && host.classList.contains("kpx-full")) closeOwn(); });

    /* buttons fade while the film plays and come back on touch or mouse movement */
    var idleT;
    function wake(){ host.classList.remove("kpx-idle"); clearTimeout(idleT); if (!v.paused) idleT = setTimeout(function(){ host.classList.add("kpx-idle"); }, 2600); }
    ["pointerdown", "pointermove", "touchstart", "focusin"].forEach(function(n){ host.addEventListener(n, wake, {passive: true}); });
    v.addEventListener("pause", function(){ clearTimeout(idleT); host.classList.remove("kpx-idle"); });

    /* background play.
       Phones (iPhone and Android) pause a <video> as soon as the screen locks or another app opens, and a page may not
       start it again from the background. Audio is allowed to carry on. So on phones the film's sound plays through a
       hidden <audio> of the same file, started by the same tap that starts the film, and the picture plays muted beside it.
       Lock the screen and the sound keeps going (with lock-screen controls); come back and the picture catches up.
       If the phone refuses the second player, the film just plays with its own sound, as before. */
    var A = null;
    P.mirrorOn = false;
    function srcOf(){ var so = v.querySelector("source"); return v.currentSrc || (so && so.src) || v.getAttribute("src") || ""; }
    function ensureA(){
      var s = srcOf(); if (!s) return null;
      if (!A){
        A = document.createElement("audio"); A.preload = "auto"; A.setAttribute("playsinline", ""); A.className = "kpx-sound";
        A.style.display = "none"; document.body.appendChild(A); P.A = A;
        A.addEventListener("ended", function(){ P.mirrorOn = false; P.wasPlaying = false; if (!v.paused) v.pause(); });
        A.addEventListener("pause", function(){
          /* paused from the lock screen or by the phone: stop the picture too once the page is back */
          if (P.mirrorOn && document.hidden) P.userPaused = true;
        });
      }
      if (A.getAttribute("src") !== s){ A.setAttribute("src", s); }
      return A;
    }
    /* iPhone lets a player make sound only if a tap started it once: the first tap on the film warms the sound player up */
    function prime(){
      if (P.primed || !isPhone() || !ensureA()) return;
      P.primed = true;
      A.muted = true;
      var pr; try { pr = A.play(); } catch(e){ pr = null; }
      function after(){ if (v.paused || !P.mirrorOn) A.pause(); A.muted = false; if (!v.paused && !P.mirrorOn) startMirror(); }
      if (pr && pr.then) pr.then(after, function(){ A.muted = false; }); else after();
    }
    host.addEventListener("touchend", prime, {passive: true});
    host.addEventListener("pointerup", prime, {passive: true});
    function startMirror(){
      if (!isPhone() || !ensureA()) return;
      A.muted = false;
      try { if (Math.abs(A.currentTime - v.currentTime) > 0.25) A.currentTime = v.currentTime; } catch(e){}
      A.playbackRate = v.playbackRate || 1;
      var pr; try { pr = A.play(); } catch(e){ pr = null; }
      if (pr && pr.then) pr.then(function(){ P.mirrorOn = true; P.ownMute = !v.muted; v.muted = true; setSession(P); }).catch(function(){ P.mirrorOn = false; });
    }
    function stopMirror(){ if (A && !A.paused) A.pause(); }
    P.time = function(){ return P.mirrorOn && A ? A.currentTime : v.currentTime; };

    v.addEventListener("play", function(){
      current = P; P.userPaused = false; P.wasPlaying = true; wake(); setSession(P);
      if (!document.hidden && (!P.mirrorOn || (A && A.paused))) startMirror();
    });
    v.addEventListener("pause", function(){
      if (v.ended) return;
      /* the phone pauses the picture when the screen locks; that is not the reader pressing pause */
      setTimeout(function(){
        if (!v.paused) return;
        if (document.hidden){
          if (!P.mirrorOn && P.wasPlaying && !P.userPaused) v.play().catch(noop);
          return;
        }
        P.wasPlaying = false; stopMirror();
      }, 350);
    });
    v.addEventListener("seeked", function(){ if (P.mirrorOn && A && !document.hidden){ try { A.currentTime = v.currentTime; } catch(e){} } });
    v.addEventListener("ratechange", function(){ if (A) A.playbackRate = v.playbackRate; });
    v.addEventListener("volumechange", function(){
      if (!P.mirrorOn || !A) return;
      if (P.ownMute){ P.ownMute = false; return; }
      /* the reader changed the sound on the film itself: give the sound back to the film */
      if (!v.muted){ P.mirrorOn = false; stopMirror(); }
      else A.muted = true;
    });
    v.addEventListener("timeupdate", function(){
      if (!P.mirrorOn || !A || A.paused || document.hidden || v.paused) return;
      if (Math.abs(A.currentTime - v.currentTime) > 0.6){ try { v.currentTime = A.currentTime; } catch(e){} }
    });
    v.addEventListener("ended", function(){ P.wasPlaying = false; stopMirror(); });
  }

  function setSession(P){
    if (!("mediaSession" in navigator)) return;
    var v = P.v, ms = navigator.mediaSession;
    try {
      var poster = v.getAttribute("poster");
      ms.metadata = new MediaMetadata({title: v.getAttribute("title") || document.title, artist: "बासभ · Kafkaintherun", artwork: poster ? [{src: poster, sizes: "512x512"}] : []});
      var A = function(){ return P.mirrorOn && P.A ? P.A : null; };
      function seek(t){ t = Math.max(0, Math.min(v.duration || 1e9, t)); if (A()) A().currentTime = t; v.currentTime = t; }
      var h = {
        play: function(){ P.userPaused = false; if (A()) A().play().catch(noop); v.play().catch(noop); },
        pause: function(){ P.userPaused = true; if (A()) A().pause(); v.pause(); },
        stop: function(){ P.userPaused = true; if (A()) A().pause(); v.pause(); },
        seekbackward: function(d){ seek((A() || v).currentTime - ((d && d.seekOffset) || 10)); },
        seekforward: function(d){ seek((A() || v).currentTime + ((d && d.seekOffset) || 10)); },
        seekto: function(d){ if (d && isFinite(d.seekTime)) seek(d.seekTime); },
        enterpictureinpicture: function(){ if (v.requestPictureInPicture) v.requestPictureInPicture().catch(noop); }
      };
      for (var k in h){ try { ms.setActionHandler(k, h[k]); } catch(e){} }
    } catch(e){}
  }
  /* page hidden and shown again */
  document.addEventListener("visibilitychange", function(){
    if (!current) return;
    var v = current.v;
    if (document.hidden) return;
    var A = current.mirrorOn ? current.A : null;
    if (A){
      if (A.paused || current.userPaused){ if (!v.paused) v.pause(); try { v.currentTime = A.currentTime; } catch(e){} return; }
      try { v.currentTime = A.currentTime; } catch(e){}
      if (v.paused){ current.ownMute = v.muted ? false : true; v.muted = true; v.play().catch(noop); }
      return;
    }
    if (current.wasPlaying && v.paused && !current.userPaused && !v.ended) v.play().catch(noop);
  });
  /* a phone turned sideways while a film plays: fill the screen with it; turned back: return to the post */
  var rt;
  function mostVisible(){
    var best = null, bestV = 0;
    players.forEach(function(Q){
      if (Q.host.classList.contains("kpx-full")) return;
      var r = Q.host.getBoundingClientRect(), vh = window.innerHeight || 1;
      var vis = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) / Math.max(1, r.height);
      if (vis > bestV){ bestV = vis; best = Q; }
    });
    /* only a film the reader has started: turning the phone while reading must not throw a film over the poem */
    return (best && bestV >= 0.5 && best.v.currentTime > 0 && !best.v.ended) ? best : null;
  }
  function onTurn(){
    clearTimeout(rt);
    rt = setTimeout(function(){
      if (!isPhone()) return;
      if (isLandscape()){
        if (fsEl() || document.pictureInPictureElement) return;
        if (players.some(function(Q){ return Q.host.classList.contains("kpx-full"); })) return;
        /* the film that is playing, else the one most of which is on screen */
        var P = (current && !current.v.paused) ? current : mostVisible();
        if (!P) return;
        P.auto = true; P.openOwn(false);
      } else {
        players.forEach(function(Q){ if (Q.auto) Q.closeOwn(); });
      }
    }, 200);
  }
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener("change", onTurn);
  else window.addEventListener("orientationchange", onTurn);
  window.addEventListener("resize", onTurn);

  function scan(root){
    var list = (root && root.querySelectorAll) ? root.querySelectorAll("video[controls]") : [];
    Array.prototype.forEach.call(list, enhance);
    if (root && root.tagName === "VIDEO") enhance(root);
  }
  window.KPlayer = {enhance: enhance, scan: scan};
  function boot(){
    scan(document);
    if (window.MutationObserver) new MutationObserver(function(ms){
      for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++){
        var n = ms[i].addedNodes[j]; if (n.nodeType === 1 && (n.tagName === "VIDEO" || n.querySelector)) scan(n);
      }
    }).observe(document.body, {childList: true, subtree: true});
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
