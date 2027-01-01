(() => {
  'use strict';

  const STORAGE_KEY = 'flip_clock_prefs_v1';
  const THEMES = ['obsidian', 'paper', 'alpine', 'amber'];
  const THEME_META_COLOR = {
    obsidian: '#08080a',
    paper: '#e8e4dc',
    alpine: '#0b1310',
    amber: '#000000',
  };
  const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  const DEFAULT_PREFS = {
    format24: true,
    showSeconds: false,
    showDate: true,
    sound: false,
    wakeLock: true,
    burnInProtect: true,
    theme: 'obsidian',
    brightness: 100,
  };

  function clampBrightness(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return DEFAULT_PREFS.brightness;
    return Math.min(100, Math.max(30, Math.round(num)));
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ...DEFAULT_PREFS };
      }
      return {
        format24: typeof parsed.format24 === 'boolean' ? parsed.format24 : DEFAULT_PREFS.format24,
        showSeconds:
          typeof parsed.showSeconds === 'boolean' ? parsed.showSeconds : DEFAULT_PREFS.showSeconds,
        showDate: typeof parsed.showDate === 'boolean' ? parsed.showDate : DEFAULT_PREFS.showDate,
        sound: typeof parsed.sound === 'boolean' ? parsed.sound : DEFAULT_PREFS.sound,
        wakeLock: typeof parsed.wakeLock === 'boolean' ? parsed.wakeLock : DEFAULT_PREFS.wakeLock,
        burnInProtect:
          typeof parsed.burnInProtect === 'boolean'
            ? parsed.burnInProtect
            : DEFAULT_PREFS.burnInProtect,
        theme: THEMES.includes(parsed.theme) ? parsed.theme : DEFAULT_PREFS.theme,
        brightness: clampBrightness(parsed.brightness),
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota or private mode restrictions
    }
  }

  /* ========================================================================
     Web Audio API Mechanical Split-Flap Sound Synthesizer
     ======================================================================== */
  class FlapAudio {
    constructor() {
      this.ctx = null;
      this.noiseBuffer = null;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.noiseBuffer && this.ctx) {
        const length = Math.floor(this.ctx.sampleRate * 0.045);
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.24));
        }
        this.noiseBuffer = buffer;
      }
      return this.ctx;
    }

    playFlip() {
      const ctx = this.ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;

      // 1. Subtle release click as the top flap detaches
      this.triggerClick(ctx, now, 0.075, 1100 + Math.random() * 180, 175);

      // 2. Crisp mechanical flap landing clack ~250ms later
      this.triggerClick(ctx, now + 0.25, 0.14, 1550 + Math.random() * 220, 140);
    }

    triggerClick(ctx, time, gainLevel, filterFreq, bodyFreq) {
      // Filtered noise transient
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(filterFreq, time);
        filter.Q.setValueAtTime(1.8, time);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(gainLevel, time);
        gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.04);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start(time);
      }

      // Soft physical housing thud
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(bodyFreq, time);
      osc.frequency.exponentialRampToValueAtTime(58, time + 0.036);

      oscGain.gain.setValueAtTime(gainLevel * 0.65, time);
      oscGain.gain.exponentialRampToValueAtTime(0.0008, time + 0.038);

      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(time);
      osc.stop(time + 0.042);
    }
  }

  /* ========================================================================
     Individual Flip Card Controller (Silky Single-Leaf Double-Sided 3D)
     ======================================================================== */
  const REDUCED_MOTION = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  const FLIP_DURATION_MS = 580;

  class FlipUnit {
    constructor(el) {
      this.el = el;
      this.topStatic = el.querySelector('[data-role="top-static"]');
      this.bottomStatic = el.querySelector('[data-role="bottom-static"]');
      this.topShade = el.querySelector('[data-role="top-shade"]');
      this.bottomShade = el.querySelector('[data-role="bottom-shade"]');
      this.leaf = el.querySelector('[data-role="leaf"]');
      this.leafFront = el.querySelector('[data-role="leaf-front"]');
      this.leafBack = el.querySelector('[data-role="leaf-back"]');
      this.frontShade = el.querySelector('[data-role="front-shade"]');
      this.backShade = el.querySelector('[data-role="back-shade"]');
      this.currentValue = null;
      this.animations = [];
    }

    cancelAnimations() {
      for (const anim of this.animations) {
        anim.onfinish = null;
        anim.cancel();
      }
      this.animations = [];
    }

    setImmediate(val) {
      this.cancelAnimations();
      this.currentValue = val;
      this.topStatic.textContent = val;
      this.bottomStatic.textContent = val;
      this.leafFront.textContent = val;
      this.leafBack.textContent = val;
      this.leaf.style.visibility = 'hidden';
      this.leaf.style.transform = 'rotateX(0deg)';
      this.topShade.style.opacity = '0';
      this.bottomShade.style.opacity = '0';
      this.frontShade.style.opacity = '0';
      this.backShade.style.opacity = '0';
    }

    flipTo(nextVal) {
      if (this.currentValue === null) {
        this.setImmediate(nextVal);
        return false;
      }
      if (this.currentValue === nextVal) {
        return false;
      }

      if (REDUCED_MOTION && REDUCED_MOTION.matches) {
        this.setImmediate(nextVal);
        return true;
      }

      const prevVal = this.currentValue;
      this.currentValue = nextVal;

      // Cancel any in-flight animation cleanly
      this.cancelAnimations();

      // Set up physical layers before revealing leaf:
      // - Static top shows the upcoming value (revealed as leaf falls)
      // - Static bottom holds the previous value (covered as leaf lands)
      // - Leaf front (0° → -90°) carries previous top half
      // - Leaf back (-90° → -180°) carries next bottom half
      this.topStatic.textContent = nextVal;
      this.bottomStatic.textContent = prevVal;
      this.leafFront.textContent = prevVal;
      this.leafBack.textContent = nextVal;
      this.leaf.style.visibility = 'visible';

      // Continuous single-motion 3D flip: gravity acceleration into air-cushioned landing
      const leafAnim = this.leaf.animate(
        [
          { transform: 'rotateX(0deg)', offset: 0, easing: 'cubic-bezier(0.42, 0.04, 0.84, 0.56)' },
          { transform: 'rotateX(-90deg)', offset: 0.46, easing: 'cubic-bezier(0.18, 0.72, 0.22, 1)' },
          { transform: 'rotateX(-180deg)', offset: 1 },
        ],
        { duration: FLIP_DURATION_MS, fill: 'forwards' }
      );

      // Dynamic lighting synchronized to exact leaf angle
      const topShadeAnim = this.topShade.animate(
        [
          { opacity: 0.42, offset: 0 },
          { opacity: 0.16, offset: 0.46 },
          { opacity: 0, offset: 0.85 },
          { opacity: 0, offset: 1 },
        ],
        { duration: FLIP_DURATION_MS, fill: 'forwards' }
      );

      const frontShadeAnim = this.frontShade.animate(
        [
          { opacity: 0, offset: 0 },
          { opacity: 0.78, offset: 0.46 },
          { opacity: 0.78, offset: 1 },
        ],
        { duration: FLIP_DURATION_MS, fill: 'forwards' }
      );

      const backShadeAnim = this.backShade.animate(
        [
          { opacity: 0.75, offset: 0 },
          { opacity: 0.75, offset: 0.46 },
          { opacity: 0, offset: 1 },
        ],
        { duration: FLIP_DURATION_MS, fill: 'forwards' }
      );

      const bottomShadeAnim = this.bottomShade.animate(
        [
          { opacity: 0, offset: 0 },
          { opacity: 0.18, offset: 0.46 },
          { opacity: 0.65, offset: 0.96 },
          { opacity: 0, offset: 1 },
        ],
        { duration: FLIP_DURATION_MS, fill: 'forwards' }
      );

      this.animations = [leafAnim, topShadeAnim, frontShadeAnim, backShadeAnim, bottomShadeAnim];

      // Atomic, zero-flicker commit once leaf rests completely at -180deg
      leafAnim.onfinish = () => {
        this.bottomStatic.textContent = nextVal;
        this.leafFront.textContent = nextVal;
        this.leaf.style.visibility = 'hidden';
        this.cancelAnimations();
      };

      return true;
    }
  }

  /* ========================================================================
     Main Application Controller
     ======================================================================== */
  const prefs = loadPrefs();
  const audio = new FlapAudio();

  const dom = {
    html: document.documentElement,
    body: document.body,
    themeMeta: document.querySelector('meta[name="theme-color"]'),
    stage: document.getElementById('clock-stage'),
    drift: document.getElementById('clock-drift'),
    dimmerVeil: document.getElementById('dimmer-veil'),
    clockEl: document.getElementById('flip-clock'),
    dateBar: document.getElementById('date-bar'),
    dateText: document.getElementById('date-text'),
    weekdayText: document.getElementById('weekday-text'),
    meridiemBadge: document.getElementById('meridiem-badge'),
    unitSeconds: document.getElementById('unit-seconds'),
    hudDock: document.getElementById('hud-dock'),
    settingsPanel: document.getElementById('settings-panel'),
    toast: document.getElementById('toast'),

    btnFullscreen: document.getElementById('btn-fullscreen'),
    iconFsEnter: document.getElementById('icon-fs-enter'),
    iconFsExit: document.getElementById('icon-fs-exit'),
    labelFullscreen: document.getElementById('label-fullscreen'),

    btnFormat: document.getElementById('btn-format'),
    labelFormat: document.getElementById('label-format'),
    btnSeconds: document.getElementById('btn-seconds'),
    btnSound: document.getElementById('btn-sound'),
    iconSoundOff: document.getElementById('icon-sound-off'),
    iconSoundOn: document.getElementById('icon-sound-on'),
    btnSettings: document.getElementById('btn-settings'),
    btnCloseSettings: document.getElementById('btn-close-settings'),

    themeSwatches: document.querySelectorAll('[data-theme-choice]'),
    brightnessSlider: document.getElementById('brightness-slider'),
    brightnessValue: document.getElementById('brightness-value'),
    toggleDate: document.getElementById('toggle-date'),
    toggleWakelock: document.getElementById('toggle-wakelock'),
    toggleBurnin: document.getElementById('toggle-burnin'),
  };

  const units = {
    hours: new FlipUnit(document.getElementById('unit-hours')),
    minutes: new FlipUnit(document.getElementById('unit-minutes')),
    seconds: new FlipUnit(document.getElementById('unit-seconds')),
  };

  let wakeLockSentinel = null;
  let idleTimer = null;
  let toastTimer = null;
  let tickTimer = null;
  let burnInTimer = null;
  let pseudoFullscreen = false;
  let isHoveringHud = false;
  let lastDateKey = '';

  /* ---------- Toast Notification ---------- */
  function showToast(message, durationMs = 2400) {
    clearTimeout(toastTimer);
    dom.toast.textContent = message;
    dom.toast.classList.add('is-visible');
    toastTimer = setTimeout(() => {
      dom.toast.classList.remove('is-visible');
    }, durationMs);
  }

  /* ---------- Screen Wake Lock ---------- */
  async function syncWakeLock() {
    if (!('wakeLock' in navigator)) return;

    const shouldLock = prefs.wakeLock && (isFullscreenActive() || document.visibilityState === 'visible');
    if (shouldLock && document.visibilityState === 'visible') {
      if (!wakeLockSentinel) {
        try {
          wakeLockSentinel = await navigator.wakeLock.request('screen');
          wakeLockSentinel.addEventListener('release', () => {
            wakeLockSentinel = null;
          });
        } catch {
          // May fail before user gesture or when battery saver blocks Wake Lock
        }
      }
    } else if (!prefs.wakeLock && wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch {
        // Ignore release errors
      }
      wakeLockSentinel = null;
    }
  }

  /* ---------- Fullscreen API (Desktop + Tablet + Safari Fallback) ---------- */
  function getNativeFullscreenElement() {
    return (
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement ||
      null
    );
  }

  function isFullscreenActive() {
    return Boolean(getNativeFullscreenElement()) || pseudoFullscreen;
  }

  function updateFullscreenUI() {
    const active = isFullscreenActive();
    dom.body.classList.toggle('is-fullscreen', active);
    dom.iconFsEnter.hidden = active;
    dom.iconFsExit.hidden = !active;
    dom.labelFullscreen.textContent = active ? '退出全螢幕' : '全螢幕';
    dom.btnFullscreen.setAttribute('aria-pressed', String(active));
    syncWakeLock();
  }

  async function toggleFullscreen() {
    const root = document.documentElement;

    if (getNativeFullscreenElement()) {
      try {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          await document.webkitExitFullscreen();
        }
      } catch {
        pseudoFullscreen = false;
      }
      updateFullscreenUI();
      return;
    }

    if (pseudoFullscreen) {
      pseudoFullscreen = false;
      updateFullscreenUI();
      showToast('已退出沉浸模式');
      return;
    }

    const requestFn =
      root.requestFullscreen ||
      root.webkitRequestFullscreen ||
      root.mozRequestFullScreen ||
      root.msRequestFullscreen;

    if (typeof requestFn === 'function') {
      try {
        await requestFn.call(root, { navigationUI: 'hide' });
        updateFullscreenUI();
        scheduleIdleHide(1800);
        return;
      } catch {
        // Fall through to immersive mode when browser/iframe blocks native Fullscreen API
      }
    }

    // Fallback for iPad Safari / embedded preview
    pseudoFullscreen = true;
    updateFullscreenUI();
    closeSettings();
    scheduleIdleHide(1600);
    showToast('已進入沉浸全螢幕模式（在平板上可透過「加入主畫面」獲得無邊框全螢幕）', 3600);
  }

  /* ---------- OLED Burn-in Subtle Drift ---------- */
  function applyBurnInShift() {
    if (!prefs.burnInProtect) {
      dom.drift.style.transform = 'translate3d(0, 0, 0)';
      return;
    }
    const dx = Math.round((Math.random() * 2 - 1) * 6);
    const dy = Math.round((Math.random() * 2 - 1) * 6);
    dom.drift.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  }

  function startBurnInLoop() {
    clearInterval(burnInTimer);
    if (!prefs.burnInProtect) {
      dom.drift.style.transform = 'translate3d(0, 0, 0)';
      return;
    }
    burnInTimer = setInterval(applyBurnInShift, 180000); // every 3 minutes
  }

  /* ---------- Auto-Hiding HUD ---------- */
  function isSettingsOpen() {
    return !dom.settingsPanel.hidden;
  }

  function scheduleIdleHide(delayMs = 3000) {
    clearTimeout(idleTimer);
    if (isSettingsOpen() || isHoveringHud) return;
    idleTimer = setTimeout(() => {
      if (!isSettingsOpen() && !isHoveringHud) {
        dom.body.classList.add('hud-idle');
      }
    }, delayMs);
  }

  function wakeHUD() {
    dom.body.classList.remove('hud-idle');
    scheduleIdleHide(3000);
  }

  dom.hudDock.addEventListener('mouseenter', () => {
    isHoveringHud = true;
    dom.body.classList.remove('hud-idle');
    clearTimeout(idleTimer);
  });

  dom.hudDock.addEventListener('mouseleave', () => {
    isHoveringHud = false;
    scheduleIdleHide(2200);
  });

  function openSettings() {
    dom.settingsPanel.hidden = false;
    dom.btnSettings.setAttribute('aria-expanded', 'true');
    dom.body.classList.remove('hud-idle');
    clearTimeout(idleTimer);
  }

  function closeSettings() {
    if (dom.settingsPanel.hidden) return;
    dom.settingsPanel.hidden = true;
    dom.btnSettings.setAttribute('aria-expanded', 'false');
    scheduleIdleHide(2600);
  }

  /* ---------- Apply Preferences to UI ---------- */
  function applyPrefs(immediateTimeSync = false) {
    // Theme
    dom.html.setAttribute('data-theme', prefs.theme);
    if (dom.themeMeta) {
      dom.themeMeta.setAttribute('content', THEME_META_COLOR[prefs.theme] || '#08080a');
    }
    dom.themeSwatches.forEach((btn) => {
      btn.setAttribute('aria-checked', String(btn.dataset.themeChoice === prefs.theme));
    });

    // 12H / 24H
    dom.labelFormat.textContent = prefs.format24 ? '24H' : '12H';
    dom.meridiemBadge.classList.toggle('is-visible', !prefs.format24);

    // Seconds visibility
    dom.clockEl.dataset.showSeconds = String(prefs.showSeconds);
    dom.unitSeconds.hidden = !prefs.showSeconds;
    dom.btnSeconds.setAttribute('aria-pressed', String(prefs.showSeconds));

    // Sound state
    dom.btnSound.setAttribute('aria-pressed', String(prefs.sound));
    dom.iconSoundOff.hidden = prefs.sound;
    dom.iconSoundOn.hidden = !prefs.sound;

    // Date bar
    dom.dateBar.classList.toggle('is-hidden', !prefs.showDate);
    dom.toggleDate.checked = prefs.showDate;

    // Brightness dimmer (30%..100% maps to veil opacity 0.70..0.00)
    dom.brightnessSlider.value = String(prefs.brightness);
    dom.brightnessValue.textContent = `${prefs.brightness}%`;
    dom.dimmerVeil.style.opacity = ((100 - prefs.brightness) / 100).toFixed(2);

    // Wake lock & Burn-in protection
    dom.toggleWakelock.checked = prefs.wakeLock;
    dom.toggleBurnin.checked = prefs.burnInProtect;
    syncWakeLock();
    startBurnInLoop();

    if (immediateTimeSync) {
      renderClock(true);
    }
  }

  /* ---------- Clock Tick Engine ---------- */
  function pad2(num) {
    return String(num).padStart(2, '0');
  }

  function renderClock(immediate = false) {
    const now = new Date();
    const rawHours = now.getHours();
    const displayHours = prefs.format24 ? rawHours : rawHours % 12 || 12;
    const meridiem = rawHours >= 12 ? 'PM' : 'AM';

    const hh = pad2(displayHours);
    const mm = pad2(now.getMinutes());
    const ss = pad2(now.getSeconds());

    dom.meridiemBadge.textContent = meridiem;

    // Date header
    const dateKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    if (dateKey !== lastDateKey) {
      lastDateKey = dateKey;
      dom.dateText.textContent = `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日`;
      dom.weekdayText.textContent = WEEKDAYS[now.getDay()];
    }

    if (immediate) {
      units.hours.setImmediate(hh);
      units.minutes.setImmediate(mm);
      units.seconds.setImmediate(ss);
      return;
    }

    const hourFlipped = units.hours.flipTo(hh);
    const minFlipped = units.minutes.flipTo(mm);
    let secFlipped = false;
    if (prefs.showSeconds) {
      secFlipped = units.seconds.flipTo(ss);
    } else {
      units.seconds.setImmediate(ss);
    }

    if (prefs.sound && (hourFlipped || minFlipped || secFlipped)) {
      audio.playFlip();
    }
  }

  function scheduleNextTick() {
    clearTimeout(tickTimer);
    const now = Date.now();
    // Align precisely to the start of the next second
    const delay = 1000 - (now % 1000) + 12;
    tickTimer = setTimeout(() => {
      renderClock(false);
      scheduleNextTick();
    }, delay);
  }

  /* ---------- Event Listeners ---------- */
  dom.btnFullscreen.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFullscreen();
  });

  dom.btnFormat.addEventListener('click', (e) => {
    e.stopPropagation();
    prefs.format24 = !prefs.format24;
    savePrefs(prefs);
    applyPrefs(false);
    renderClock(false);
    showToast(prefs.format24 ? '已切換為 24 小時制' : '已切換為 12 小時制');
    wakeHUD();
  });

  dom.btnSeconds.addEventListener('click', (e) => {
    e.stopPropagation();
    prefs.showSeconds = !prefs.showSeconds;
    savePrefs(prefs);
    applyPrefs(true);
    showToast(prefs.showSeconds ? '已顯示秒數' : '已隱藏秒數');
    wakeHUD();
  });

  dom.btnSound.addEventListener('click', (e) => {
    e.stopPropagation();
    prefs.sound = !prefs.sound;
    if (prefs.sound) {
      audio.ensureContext();
      audio.playFlip();
    }
    savePrefs(prefs);
    applyPrefs(false);
    showToast(prefs.sound ? '已開啟翻頁音效' : '已靜音');
    wakeHUD();
  });

  dom.btnSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isSettingsOpen()) {
      closeSettings();
    } else {
      openSettings();
    }
  });

  dom.btnCloseSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    closeSettings();
  });

  dom.themeSwatches.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTheme = btn.dataset.themeChoice;
      if (!THEMES.includes(nextTheme)) return;
      prefs.theme = nextTheme;
      savePrefs(prefs);
      applyPrefs(false);
    });
  });

  dom.brightnessSlider.addEventListener('input', (e) => {
    prefs.brightness = clampBrightness(e.target.value);
    savePrefs(prefs);
    applyPrefs(false);
  });

  dom.toggleDate.addEventListener('change', (e) => {
    prefs.showDate = e.target.checked;
    savePrefs(prefs);
    applyPrefs(false);
  });

  dom.toggleWakelock.addEventListener('change', (e) => {
    prefs.wakeLock = e.target.checked;
    savePrefs(prefs);
    applyPrefs(false);
  });

  dom.toggleBurnin.addEventListener('change', (e) => {
    prefs.burnInProtect = e.target.checked;
    savePrefs(prefs);
    applyPrefs(false);
  });

  // Clicking outside settings closes popover; tapping stage wakes/toggles HUD
  document.addEventListener('click', (e) => {
    const insideSettings = dom.settingsPanel.contains(e.target);
    const insideDock = dom.hudDock.contains(e.target);
    if (!insideSettings && !insideDock && isSettingsOpen()) {
      closeSettings();
    }
  });

  // Double-click or double-tap on the stage toggles fullscreen
  let lastTapTime = 0;
  dom.stage.addEventListener('dblclick', (e) => {
    if (dom.hudDock.contains(e.target) || dom.settingsPanel.contains(e.target)) return;
    toggleFullscreen();
  });

  dom.stage.addEventListener('touchend', (e) => {
    if (dom.hudDock.contains(e.target) || dom.settingsPanel.contains(e.target)) return;
    const now = Date.now();
    if (now - lastTapTime < 300) {
      e.preventDefault();
      toggleFullscreen();
      lastTapTime = 0;
    } else {
      lastTapTime = now;
      if (dom.body.classList.contains('hud-idle')) {
        wakeHUD();
      } else if (!isSettingsOpen()) {
        dom.body.classList.add('hud-idle');
        clearTimeout(idleTimer);
      }
    }
  });

  // Mouse movement gently reveals the floating HUD
  let lastMoveTime = 0;
  document.addEventListener(
    'mousemove',
    () => {
      const now = Date.now();
      if (now - lastMoveTime > 120) {
        lastMoveTime = now;
        wakeHUD();
      }
    },
    { passive: true }
  );

  // Fullscreen state events
  document.addEventListener('fullscreenchange', updateFullscreenUI);
  document.addEventListener('webkitfullscreenchange', updateFullscreenUI);

  // Keep time & wake lock perfectly synced when returning from sleep or background tab
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      renderClock(true);
      scheduleNextTick();
      syncWakeLock();
    }
  });

  // Keyboard shortcuts for desktop control
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();

    if (key === 'f') {
      e.preventDefault();
      toggleFullscreen();
    } else if (key === 's') {
      e.preventDefault();
      prefs.showSeconds = !prefs.showSeconds;
      savePrefs(prefs);
      applyPrefs(true);
      showToast(prefs.showSeconds ? '已顯示秒數' : '已隱藏秒數');
    } else if (key === 'h') {
      e.preventDefault();
      prefs.format24 = !prefs.format24;
      savePrefs(prefs);
      applyPrefs(false);
      renderClock(false);
      showToast(prefs.format24 ? '已切換為 24 小時制' : '已切換為 12 小時制');
    } else if (key === 't') {
      e.preventDefault();
      const idx = (THEMES.indexOf(prefs.theme) + 1) % THEMES.length;
      prefs.theme = THEMES[idx];
      savePrefs(prefs);
      applyPrefs(false);
    } else if (key === 'm') {
      e.preventDefault();
      prefs.sound = !prefs.sound;
      if (prefs.sound) {
        audio.ensureContext();
        audio.playFlip();
      }
      savePrefs(prefs);
      applyPrefs(false);
      showToast(prefs.sound ? '已開啟翻頁音效' : '已靜音');
    } else if (key === 'd') {
      e.preventDefault();
      prefs.showDate = !prefs.showDate;
      savePrefs(prefs);
      applyPrefs(false);
    } else if (key === 'escape') {
      if (isSettingsOpen()) {
        closeSettings();
      } else if (pseudoFullscreen) {
        pseudoFullscreen = false;
        updateFullscreenUI();
      }
    }
  });

  /* ---------- Bootstrap ---------- */
  applyPrefs(true);
  updateFullscreenUI();
  scheduleNextTick();
  scheduleIdleHide(3500);
})();
