/**
 * End-to-end smoke test for EvoWars: Neon Arena.
 * Usage: node tests/smoke.mjs [solo|mobile|evolve|p2p|online|endless|all]
 * Requires the dev server (or preview) to be running; override with BASE_URL.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:5173/';
const OUT = process.env.SHOT_DIR || path.join(process.cwd(), 'test-results');
fs.mkdirSync(OUT, { recursive: true });
const mode = process.argv[2] || 'all';
const results = [];
let failures = 0;

function check(name, ok, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}

function track(page, label, errors) {
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${label}][${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[${label}][pageerror] ${e.message}`));
}

const readState = (page) =>
  page.evaluate(() => {
    const s = window.__evowars;
    if (!s) return null;
    const snap = s.latestSnapshot();
    const me = snap?.players?.find((p) => p.id === s.localId());
    return {
      screen: s.screen(),
      mode: s.mode(),
      phase: s.phase(),
      code: s.roomCode(),
      localId: s.localId(),
      fps: s.fps(),
      players: snap?.players?.length ?? 0,
      stage: snap?.stage ?? null,
      snapTick: snap?.tick ?? null,
      ids: snap?.players?.map((p) => p.id) ?? [],
      me: me
        ? {
            id: me.id,
            x: Math.round(me.x),
            y: Math.round(me.y),
            hp: Math.round(me.hp),
            maxHp: me.maxHp,
            tier: me.tier,
            xp: me.xp,
            kills: me.kills,
            alive: me.alive,
            dashCd: Number(me.dashCd.toFixed(2)),
          }
        : null,
    };
  });

async function shot(page, name) {
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file });
  return file;
}

/** True when WebGL is backed by SwiftShader/llvmpipe (headless CI has no real GPU). */
async function isSoftwareGpu(page) {
  return page.evaluate(() => {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      return /swiftshader|llvmpipe|software|basic render/i.test(r);
    } catch { return true; }
  });
}

async function waitState(page, predicate, timeout = 20000, label = 'state') {
  await page.waitForFunction(predicate, undefined, { timeout }).catch((e) => {
    throw new Error(`waitState timeout (${label}): ${e.message.split('\n')[0]}`);
  });
}

async function startSolo(page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitState(page, () => window.__evowars?.screen() === 'menu', 15000, 'menu boot');
  await page.click('.btn-play-solo');
  await waitState(page, () => window.__evowars?.screen() === 'lobby', 8000, 'solo lobby');
  await page.click('.btn-start');
  await waitState(
    page,
    () => window.__evowars?.screen() === 'game' && window.__evowars?.phase() === 'playing' && window.__evowars?.latestSnapshot()?.stage === 'playing',
    15000,
    'solo playing',
  );
}

// ── Solo desktop ─────────────────────────────────────────────────────────────
async function testSolo(browser) {
  console.log('\n== SOLO (desktop 1280x720) ==');
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  track(page, 'solo', errors);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitState(page, () => window.__evowars?.screen() === 'menu', 15000, 'menu boot');
  await page.waitForTimeout(700);
  await shot(page, 'desktop-menu');
  const menuOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('menu no horizontal overflow', menuOverflow <= 1, `overflow=${menuOverflow}`);

  await page.click('.btn-play-solo');
  await waitState(page, () => window.__evowars?.screen() === 'lobby', 8000, 'solo lobby');
  await page.waitForTimeout(350);
  await shot(page, 'desktop-lobby-solo');
  const lobbyRows = await page.locator('.player-row').count();
  check('solo lobby lists player + bots', lobbyRows >= 2, `rows=${lobbyRows}`);

  await page.click('.btn-start');
  await waitState(page, () => window.__evowars?.latestSnapshot()?.stage === 'playing', 15000, 'solo playing');
  const s0 = await readState(page);
  check('entered game screen', s0.screen === 'game' && s0.phase === 'playing', `players=${s0.players}`);

  // Move right + dash + attack.
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(350);
  await page.keyboard.press('Space');
  await page.waitForTimeout(260);
  const sDash = await readState(page);
  check('dash consumed cooldown', sDash.me && sDash.me.dashCd > 0, `dashCd=${sDash.me?.dashCd}`);
  await page.waitForTimeout(190);
  const canvasBox = await page.locator('#game-canvas').boundingBox();
  await page.mouse.move(canvasBox.x + canvasBox.width / 2 + 170, canvasBox.y + canvasBox.height / 2 - 30);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.up();
  await page.keyboard.up('KeyD');
  await page.waitForTimeout(250);
  const s1 = await readState(page);
  check('keyboard movement moves local player', s1.me && Math.abs(s1.me.x - s0.me.x) + Math.abs(s1.me.y - s0.me.y) > 40, `dx=${s1.me.x - s0.me.x} dy=${s1.me.y - s0.me.y}`);
  await shot(page, 'desktop-gameplay');

  // Pause / resume.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const pauseShown = await page.locator('#pause-overlay:not(.hidden)').count();
  check('Escape opens pause overlay', pauseShown === 1);
  await shot(page, 'desktop-pause');
  if (pauseShown) {
    await page.click('#pause-overlay .btn-primary');
    await page.waitForTimeout(250);
    check('pause resume closes overlay', (await page.locator('#pause-overlay:not(.hidden)').count()) === 0);
  }

  // FPS sample (headless Chromium without GPU uses SwiftShader → informational only).
  await page.waitForTimeout(2500);
  const sf = await readState(page);
  if (await isSoftwareGpu(page)) {
    console.log(`INFO desktop FPS in software renderer — fps=${sf.fps.toFixed(1)} (not counted as GPU FPS)`);
  } else {
    check('desktop FPS >= 50', sf.fps >= 50, `fps=${sf.fps.toFixed(1)}`);
  }

  // Death overlay (wait for bots to land a kill while idle; non-fatal if not seen).
  let sawDeath = false;
  for (let i = 0; i < 160; i++) {
    const dead = await page.evaluate(() => !!document.querySelector('.death-overlay') && !!window.__evowars?.latestSnapshot()?.players?.find((p) => p.id === window.__evowars.localId() && !p.alive));
    if (dead) { sawDeath = true; break; }
    await page.waitForTimeout(500);
  }
  if (sawDeath) {
    await shot(page, 'desktop-death');
    // Headless SwiftShader chạy chậm hơn đồng hồ thật → chờ nút .ready lâu hơn (0.85s mô phỏng) và chờ hồi sinh xong.
    await page.waitForFunction(() => document.querySelector('.death-respawn')?.classList.contains('ready'), undefined, { timeout: 20000 }).catch(() => {});
    await page.click('.death-respawn').catch(() => {});
    await page.waitForFunction(() => {
      const s = window.__evowars;
      const me = s?.latestSnapshot()?.players?.find((p) => p.id === s.localId());
      return !!me?.alive;
    }, undefined, { timeout: 8000 }).catch(() => {});
    const sr = await readState(page);
    check('respawn button revives player', !!sr.me?.alive, `hp=${sr.me?.hp}`);
  } else {
    console.log('SKIP death overlay (player stayed alive in 80s)');
  }

  // Sudden death or match end: results overlay arrives when someone reaches the kill target.
  let sawResults = false;
  for (let i = 0; i < 220; i++) {
    const vis = await page.locator('#results-overlay:not(.hidden)').count();
    if (vis) { sawResults = true; break; }
    await page.waitForTimeout(500);
  }
  if (sawResults) {
    await page.waitForTimeout(400);
    await shot(page, 'desktop-results');
    const rows = await page.locator('#results-overlay .results-row').count();
    check('results overlay shows ranking table', rows >= 2, `rows=${rows}`);
    const againVisible = await page.locator('#results-overlay .results-actions .btn-primary:visible').count();
    check('results overlay offers play again', againVisible >= 1);
    if (againVisible) {
      await page.click('#results-overlay .results-actions .btn-primary');
      await page.waitForTimeout(800);
      const sAgain = await readState(page);
      check('play again restarts match', sAgain.phase === 'playing' || sAgain.phase === 'countdown', `phase=${sAgain.phase}`);
    }
  } else {
    console.log('SKIP results overlay (match did not finish in 110s)');
  }

  check('solo console clean', errors.length === 0, errors.slice(0, 5).join(' | '));
  await ctx.close();
}

// ── Mobile touch ─────────────────────────────────────────────────────────────
async function testMobile(browser) {
  console.log('\n== MOBILE (390x844 portrait + 844x390 landscape) ==');
  const errors = [];
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  track(page, 'mobile', errors);
  const cdp = await ctx.newCDPSession(page);
  const tp = (x, y, id) => ({ x, y, id, radiusX: 12, radiusY: 12, force: 1 });
  const touchSwipe = async (x, fromY, toY) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(x, fromY, 1)] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [tp(x, fromY + ((toY - fromY) * i) / 8, 1)] });
      await page.waitForTimeout(20);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(350);
  };
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitState(page, () => window.__evowars?.screen() === 'menu', 15000, 'menu boot');
  await page.waitForTimeout(700);
  await shot(page, 'mobile-menu');
  const mOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('mobile menu no horizontal overflow', mOverflow <= 1, `overflow=${mOverflow}`);

  const portraitRoot = await page.evaluate(() => {
    const root = document.querySelector('#game-root');
    const cs = root ? getComputedStyle(root) : null;
    const r = root?.getBoundingClientRect();
    const screen = document.querySelector('.menu-screen');
    return {
      forced: root?.classList.contains('force-landscape') ?? null,
      transform: cs?.transform ?? '', width: Math.round(r?.width ?? 0), vw: window.innerWidth,
      touchAction: screen ? getComputedStyle(screen).touchAction : '',
    };
  });
  check('mobile portrait: natural upright layout (no forced rotation)', portraitRoot.forced === false && (portraitRoot.transform === 'none' || portraitRoot.transform === '') && Math.abs(portraitRoot.width - portraitRoot.vw) <= 1, JSON.stringify(portraitRoot));
  await page.evaluate(() => { const s = document.querySelector('.menu-screen'); if (s) s.scrollTop = 0; });
  await touchSwipe(30, 760, 300);
  const menuScrollTop = await page.evaluate(() => document.querySelector('.menu-screen')?.scrollTop ?? 0);
  check('mobile portrait: menu scrolls down by touch swipe', menuScrollTop > 40, `scrollTop=${menuScrollTop} touchAction=${portraitRoot.touchAction}`);
  await page.evaluate(() => { const s = document.querySelector('.menu-screen'); if (s) s.scrollTop = 0; });

  await page.click('.btn-play-solo');
  await waitState(page, () => window.__evowars?.screen() === 'lobby', 8000, 'lobby');
  await page.waitForTimeout(350);
  await shot(page, 'mobile-lobby');
  const lOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('mobile lobby no horizontal overflow', lOverflow <= 1, `overflow=${lOverflow}`);
  await page.evaluate(() => { const s = document.querySelector('.lobby-screen'); if (s) s.scrollTop = 0; });
  await touchSwipe(30, 760, 320);
  const lobbyScrollTop = await page.evaluate(() => document.querySelector('.lobby-screen')?.scrollTop ?? 0);
  check('mobile portrait: lobby scrolls down by touch swipe', lobbyScrollTop > 40, `scrollTop=${lobbyScrollTop}`);
  await page.evaluate(() => { const s = document.querySelector('.lobby-screen'); if (s) s.scrollTop = 0; });
  // Giảm bot về 0 để đo joystick/LƯỚT không bị bot đánh ngắt (knockback) hay hạ gục (reset EXP = 0).
  const botMinus = page.locator('button[aria-label="Giảm số bot"]');
  for (let i = 0; i < 14; i++) {
    const v = ((await page.locator('.step-value').first().textContent().catch(() => '')) ?? '').trim();
    if (v === '0') break;
    await botMinus.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(140);
    await botMinus.click({ timeout: 3000 }).catch(() => {});
    await page.waitForFunction((prev) => (document.querySelector('.step-value')?.textContent ?? '').trim() !== prev, v, { timeout: 1200 }).catch(() => {});
    await page.waitForTimeout(140);
  }
  const botsZero = await page.waitForFunction(() => (document.querySelector('.step-value')?.textContent ?? '').trim() === '0' && document.querySelectorAll('.player-row.is-bot').length === 0, undefined, { timeout: 5000 }).then(() => true).catch(() => false);
  check('mobile lobby giảm được về 0 bot', botsZero === true);
  // Portrait layout is upright: bring the start button into view by scrolling the lobby before checking reachability.
  await page.locator('.btn-start').scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  const startBox = await page.locator('.btn-start').boundingBox();
  const startOnScreen = !!startBox && startBox.x >= -1 && startBox.y >= -1 && startBox.x + startBox.width <= 391 && startBox.y + startBox.height <= 845 && Math.max(startBox.width, startBox.height) >= 40;
  check('mobile start button reachable & on-screen after scroll', startOnScreen, JSON.stringify(startBox));

  await page.click('.btn-start');
  await waitState(page, () => window.__evowars?.latestSnapshot()?.stage === 'playing', 15000, 'playing');
  await page.waitForTimeout(500);
  await shot(page, 'mobile-game-portrait');
  const expStart = await page.evaluate(() => {
    const s = window.__evowars; const snap = s.latestSnapshot(); const me = snap?.players?.find((p) => p.id === s.localId());
    return { players: snap?.players?.length ?? 0, exp: me?.exp ?? -1, maxExp: me?.maxExp ?? -1, hud: document.querySelector('.exp-num')?.textContent ?? '' };
  });
  // Solo luôn thêm tối thiểu 1 đối thủ khi botCount = 0 (players = 1 người + 1 bot), không phải 6 người.
  check('mobile: EXP khởi đầu 40/100, HUD "EXP: 40/100" (0 bot → tối đa 1 đối thủ)',
    expStart.exp === 40 && expStart.maxExp === 100 && expStart.hud === 'EXP: 40/100' && expStart.players <= 2, JSON.stringify(expStart));

  const layout = await page.evaluate(() => {
    const r = (sel) => {
      const e = document.querySelector(sel);
      if (!e) return null;
      const b = e.getBoundingClientRect();
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) };
    };
    const overlap = (a, b) => !!a && !!b && a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;
    const lb = r('.leaderboard');
    const atk = r('.touch-attack');
    const dash = r('.touch-dash');
    const left = r('.hud-left');
    const center = r('.hud-center');
    const util = r('.hud-util');
    return {
      left, center, lb, atk, dash, util,
      touchHidden: document.querySelector('#touch-controls')?.classList.contains('hidden') ?? true,
      overlapLbAtk: overlap(lb, atk),
      overlapLbDash: overlap(lb, dash),
      overlapLeftCenter: overlap(left, center),
      overlapLeftUtil: overlap(left, util),
      overlapCenterLb: overlap(center, lb),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      vw: window.innerWidth, vh: window.innerHeight,
    };
  });
  check('touch controls visible in mobile game', layout.touchHidden === false);
  check('mobile portrait: leaderboard clear of action buttons', !layout.overlapLbAtk && !layout.overlapLbDash, `lb=${JSON.stringify(layout.lb)} atk=${JSON.stringify(layout.atk)} dash=${JSON.stringify(layout.dash)}`);
  check('mobile portrait: HUD panels do not overlap', !layout.overlapLeftCenter && !layout.overlapLeftUtil && !layout.overlapCenterLb, `left=${JSON.stringify(layout.left)} center=${JSON.stringify(layout.center)} util=${JSON.stringify(layout.util)} lb=${JSON.stringify(layout.lb)}`);
  check('mobile portrait: no horizontal overflow', layout.overflow <= 1, `overflow=${layout.overflow}`);

  // Real multi-touch through CDP: thumb 1 on joystick (left), thumb 2 holds attack.
  const s0 = await readState(page);
  const atk = layout.atk;
  const dash = layout.dash;
  const ax = atk.x + atk.w / 2;
  const ay = atk.y + atk.h / 2;
  const dx = dash.x + dash.w / 2;
  const dy = dash.y + dash.h / 2;
  // Portrait layout is upright (no forced rotation) → local coordinates equal screen coordinates.
  const toScreen = (x, y) => Promise.resolve({ x, y });
  const joyStart = await toScreen(160, 300);
  const joyMoved = await toScreen(212, 296);
  const jx = joyStart.x;
  const jy = joyStart.y;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(jx, jy, 1)] });
  await page.waitForTimeout(80);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [tp(joyMoved.x, joyMoved.y, 1)] });
  // Theo dõi dx lớn nhất trong lúc kéo: nếu bot duy nhất có đánh trúng (knockback) thì vẫn thấy hướng di chuyển đúng.
  let maxDxJoy = -1e9;
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(110);
    const cur = await readState(page);
    if (cur?.me && s0?.me) maxDxJoy = Math.max(maxDxJoy, cur.me.x - s0.me.x);
  }
  const stick = await page.evaluate(() => {
    const root = document.querySelector('#touch-controls');
    const base = document.querySelector('.joy-base');
    const knob = document.querySelector('.joy-knob');
    const b = base.getBoundingClientRect();
    const k = knob.getBoundingClientRect();
    return { on: root.classList.contains('stick-on'), baseOpacity: getComputedStyle(base).opacity, base: { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }, knob: { x: Math.round(k.x + k.width / 2), y: Math.round(k.y + k.height / 2) } };
  });
  const s1 = await readState(page);
  check('joystick activates at touch origin and moves knob', stick.on && stick.baseOpacity === '1' && Math.hypot(stick.knob.x - stick.base.x, stick.knob.y - stick.base.y) > 15, JSON.stringify(stick));
  check('joystick moves local player', s1.me && maxDxJoy > 40, `dx=${s1.me.x - s0.me.x} maxDx=${maxDxJoy}`);

  // Second finger: hold attack while joystick stays active.
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(joyMoved.x, joyMoved.y, 1), tp(ax, ay, 2)] });
  await page.waitForTimeout(120);
  const held = await page.locator('.touch-attack.is-held').count();
  // Poll snapshot ticks instead of relying on a single sample: in the software
  // renderer a frame can advance several ticks and overwrite a slash snapshot.
  const slashTicks = new Set();
  let sawAttackPhase = false;
  for (let i = 0; i < 26; i++) {
    const ev = await page.evaluate(() => {
      const s = window.__evowars;
      const snap = s.latestSnapshot();
      const me = snap?.players?.find((p) => p.id === s.localId());
      return {
        tick: snap?.tick ?? -1,
        slash: (snap?.events ?? []).some((e) => e.e === 'slash' && e.id === s.localId()),
        atk: me?.atk ?? 'idle',
        x: Math.round(me?.x ?? 0),
      };
    });
    if (ev.slash) slashTicks.add(ev.tick);
    if (ev.atk !== 'idle') sawAttackPhase = true;
    await page.waitForTimeout(45);
  }
  const slashes = slashTicks.size;
  const s2 = await readState(page);
  const stickStill = await page.evaluate(() => document.querySelector('#touch-controls').classList.contains('stick-on'));
  await shot(page, 'mobile-game-touching');
  check('attack button enters held state', held === 1);
  check('attack fires slash events while held', slashes >= 1 || sawAttackPhase, `slashes=${slashes} atkPhase=${sawAttackPhase}`);
  check('joystick keeps steering during simultaneous attack', stickStill && s2.me.x > s1.me.x, `x ${s1.me.x} -> ${s2.me.x}`);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(250);
  check('releasing touches resets joystick & attack', (await page.locator('.touch-attack.is-held').count()) === 0 && !(await page.evaluate(() => document.querySelector('#touch-controls').classList.contains('stick-on'))));

  // Dash via second finger while joystick is held.
  const joyStart2 = await toScreen(160, 300);
  const joyMoved2 = await toScreen(210, 300);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(joyStart2.x, joyStart2.y, 11)] });
  await page.waitForTimeout(60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [tp(joyMoved2.x, joyMoved2.y, 11)] });
  await page.waitForTimeout(80);
  // Tap LƯỚT (< 320ms → dash, >= 320ms → sprint) with a second finger while the joystick is held.
  // Dash fires on pointerup now, so lift the fingers right after the short tap before waiting for cooldown.
  // Nếu bot duy nhất kịp hạ gục (reset EXP = 0) thì nạp lại EXP thử nghiệm để kiểm tra đúng cơ chế tap LƯỚT.
  const expBeforeDash = await page.evaluate(() => {
    const s = window.__evowars; const snap = s.latestSnapshot(); const me = snap?.players?.find((p) => p.id === s.localId());
    if (me && me.alive && me.exp < 10) { window.__evowars.grantExp(45); return me.exp; }
    return me?.exp ?? 0;
  });
  await page.waitForTimeout(120);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(joyMoved2.x, joyMoved2.y, 11), tp(dx, dy, 12)] });
  await page.waitForTimeout(70);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForFunction(() => {
    const s = window.__evowars;
    const snap = s?.latestSnapshot();
    const me = snap?.players?.find((p) => p.id === s.localId());
    return (me?.dashCd ?? 0) > 0.5;
  }, undefined, { timeout: 2500 }).catch(() => {});
  const s3 = await readState(page);
  const dashReadyClass = await page.locator('.touch-dash.is-ready').count();
  check('dash button triggers dash cooldown', s3.me && s3.me.dashCd > 0.5, `dashCd=${s3.me?.dashCd} alive=${s3.me?.alive} expBefore=${expBeforeDash}`);
  check('dash button shows cooldown state', dashReadyClass === 0);
  check('page did not scroll during touch play', (await page.evaluate(() => window.scrollY)) === 0);

  // Landscape phone.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(700);
  await shot(page, 'mobile-game-landscape');
  const land = await page.evaluate(() => {
    const r = (sel) => {
      const e = document.querySelector(sel);
      if (!e) return null;
      const b = e.getBoundingClientRect();
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) };
    };
    const overlap = (a, b) => !!a && !!b && a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;
    const lb = r('.leaderboard');
    const atk = r('.touch-attack');
    const dash = r('.touch-dash');
    const left = r('.hud-left');
    const center = r('.hud-center');
    const root = document.querySelector('#game-root');
    return { lb, atk, dash, left, center, overlapLbAtk: overlap(lb, atk), overlapLbDash: overlap(lb, dash), overlapLeftCenter: overlap(left, center), overflow: document.documentElement.scrollWidth - window.innerWidth, vh: innerHeight, vw: innerWidth, transform: root ? getComputedStyle(root).transform : '', canvasW: document.querySelector('.arena-canvas')?.clientWidth ?? 0 };
  });
  check('landscape: auto layout after rotating phone (no forced transform, canvas fills viewport)', (land.transform === 'none' || land.transform === '') && land.canvasW === 844 && land.vw === 844 && land.vh === 390, JSON.stringify({ t: land.transform, cw: land.canvasW, vw: land.vw, vh: land.vh }));
  check('landscape: no horizontal overflow', land.overflow <= 1, `overflow=${land.overflow}`);
  check('landscape: leaderboard clear of action buttons', !land.overlapLbAtk && !land.overlapLbDash, `lb=${JSON.stringify(land.lb)} atk=${JSON.stringify(land.atk)} dash=${JSON.stringify(land.dash)}`);
  check('landscape: HUD panels do not overlap', !land.overlapLeftCenter, `left=${JSON.stringify(land.left)} center=${JSON.stringify(land.center)}`);
  const lfps = await readState(page);
  if (await isSoftwareGpu(page)) {
    console.log(`INFO mobile FPS in software renderer — fps=${lfps.fps.toFixed(1)} (not counted as device FPS)`);
  } else {
    check('mobile FPS >= 30', lfps.fps >= 30, `fps=${lfps.fps.toFixed(1)}`);
  }

  // Pause overlay on mobile (HUD menu button).
  await page.locator('.hud-util-btn').last().click();
  await page.waitForTimeout(300);
  await shot(page, 'mobile-pause');
  check('mobile pause button opens overlay', (await page.locator('#pause-overlay:not(.hidden)').count()) === 1);
  const touchHiddenInPause = await page.evaluate(() => document.querySelector('#touch-controls')?.classList.contains('hidden') ?? true);
  check('touch controls hidden while paused', touchHiddenInPause === true);

  // Rotate back to portrait: layout must follow the phone automatically without reloading.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  const backPortrait = await page.evaluate(() => {
    const root = document.querySelector('#game-root');
    const c = document.querySelector('.arena-canvas');
    return { vw: innerWidth, vh: innerHeight, canvasW: c?.clientWidth ?? 0, canvasH: c?.clientHeight ?? 0, transform: root ? getComputedStyle(root).transform : '' };
  });
  check('portrait: rotates back automatically when phone turns upright', backPortrait.canvasW === 390 && backPortrait.canvasH === 844 && (backPortrait.transform === 'none' || backPortrait.transform === ''), JSON.stringify(backPortrait));

  check('mobile console clean', errors.length === 0, errors.slice(0, 5).join(' | '));
  await ctx.close();
}

// ── Evolution (chibi 30-tier visuals + scaling) ──────────────────────────────
const EVO_NAMES = [
  'Neon Sprite', 'Kitsune Scout', 'Sakura Miko', 'Azure Squire', 'Verdant Ranger', 'Shadow Shinobi',
  'Spark Pugilist', 'Crimson Ronin', 'Starlight Idol', 'Arcane Magus', 'Silver Blader', 'Cyber Gunblade',
  'Frost Valkyrie', 'Blood Kensei', 'Holy Paladin', 'Phantom Reaper', 'Nine-Tail Empress', 'Abyssal Berserker',
  'Chrono Alchemist', 'Eclipse Warlord', 'Emerald Dragonkin', 'Azure Shogun', 'Phoenix Seraph', 'Valkyrie Prime',
  'Chaos Dragoon', 'Nebula Empress', 'Void Monarch', 'Solar Archon', 'Astral Messiah', 'Neon Sovereign',
];
const EVO_XP = [
  0, 40, 95, 165, 255, 365, 500, 660, 850, 1070, 1320, 1605, 1930, 2295, 2700,
  3150, 3650, 4200, 4800, 5460, 6180, 6960, 7810, 8730, 9720, 10790, 11940, 13170, 14480, 15880,
];
const EVO_SCALE = [
  1.0, 1.05, 1.1, 1.16, 1.22, 1.28, 1.34, 1.4, 1.46, 1.52, 1.58, 1.64, 1.7, 1.76, 1.82,
  1.88, 1.94, 2.0, 2.06, 2.12, 2.18, 2.24, 2.3, 2.36, 2.42, 2.48, 2.54, 2.6, 2.66, 2.72,
];
const EVO_HP = [
  100, 118, 138, 162, 190, 222, 258, 298, 342, 390, 444, 504, 570, 642, 720,
  805, 896, 994, 1100, 1215, 1340, 1475, 1620, 1775, 1940, 2120, 2310, 2515, 2735, 2980,
];
const FINAL_TIER = EVO_NAMES.length - 1;

const readEvo = (page) =>
  page.evaluate(() => {
    const s = window.__evowars;
    const snap = s?.latestSnapshot();
    const p = snap?.players?.find((q) => q.id === s.localId());
    if (!p) return null;
    return {
      stage: snap.stage, players: snap.players.length, tier: p.tier, xp: Math.round(p.xp),
      scale: p.scale ?? 1, maxHp: p.maxHp, hp: Math.round(p.hp), alive: p.alive,
      evolveT: p.evolveT ?? 0, zoom: s.cameraZoom(),
      hudTier: document.querySelector('.hud-tier')?.textContent ?? '',
    };
  });

async function waitEvoSettled(page, tier, timeout = 16000) {
  return page.waitForFunction((t) => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    if (!p || !p.alive || p.tier !== t || (p.evolveT ?? 0) > 0) return false;
    const banner = document.querySelector('.hud-banner');
    if (banner && !banner.classList.contains('hidden')) return false;
    return document.querySelectorAll('.toast').length === 0;
  }, tier, { timeout }).then(() => true).catch(() => false);
}

/** Hold attack for `holdMs` and capture local slash events from the deterministic debug event log. */
async function collectLocalSlashes(page, holdMs) {
  const cursor = await page.evaluate(() => window.__evowars.eventCursor());
  await page.mouse.down();
  await page.waitForTimeout(holdMs);
  await page.mouse.up();
  await page.waitForTimeout(250);
  return page.evaluate((c) => {
    const s = window.__evowars;
    const id = s.localId();
    const out = [];
    for (const r of s.eventsSince(c)) {
      if (r.e.e === 'slash' && r.e.id === id) out.push({ tier: r.e.tier, range: r.e.range, arc: r.e.arc });
    }
    return out;
  }, cursor);
}

async function testEvolution(browser) {
  console.log('\n== EVOLUTION (chibi 30-tier forms, desktop 1280x720) ==');
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  track(page, 'evolve', errors);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitState(page, () => window.__evowars?.screen() === 'menu', 15000, 'menu boot');
  await page.waitForTimeout(500);

  // Menu roster shows all 30 chibi forms.
  const itemTitles = await page.locator('.evo-item').evaluateAll((els) => els.map((e) => e.getAttribute('title') ?? ''));
  const stripText = await page.locator('.evo-strip').innerText().catch(() => '');
  check('menu evolution strip lists 30 forms', itemTitles.length === 30 && EVO_NAMES.every((n) => itemTitles.some((t) => t.includes(n))), `items=${itemTitles.length}`);
  check('menu evolution strip bookends Neon Sprite → Neon Sovereign', stripText.includes('30 CẤP') && stripText.includes('Neon Sprite → Neon Sovereign') && itemTitles[0]?.includes('Neon Sprite') && itemTitles[FINAL_TIER]?.includes('Neon Sovereign'), `items=${itemTitles.length}`);

  // Enter solo and remove the filler bot for a deterministic arena.
  await page.click('.btn-play-solo');
  await waitState(page, () => window.__evowars?.screen() === 'lobby', 8000, 'solo lobby');
  await page.click('.btn-start');
  await waitState(page, () => window.__evowars?.phase() === 'countdown' || window.__evowars?.latestSnapshot() !== null, 8000, 'countdown');
  await page.waitForTimeout(200);
  const cleared = await page.evaluate(() => {
    const s = window.__evowars;
    return { bots: s.clearBots(), pickups: s.clearPickups() };
  });
  await waitState(page, () => window.__evowars?.latestSnapshot()?.stage === 'playing', 15000, 'solo playing');
  await page.waitForTimeout(500);
  const clearedNow = await page.evaluate(() => window.__evowars.latestSnapshot()?.players?.length ?? 0);
  check('debug clearBots/clearPickups leave only the local fighter in a clean arena', cleared.bots >= 1 && cleared.pickups > 0 && clearedNow === 1, `cleared=${JSON.stringify(cleared)} players=${clearedNow}`);

  const base = await readEvo(page);
  check('starts as tier 1 Neon Sprite (scale 1.0, HP 100)', base.tier === 0 && base.scale === 1 && base.maxHp === 100 && base.hudTier.includes('Neon Sprite'), JSON.stringify(base));
  const zoom1 = base.zoom;

  // Tier-1 slash arc (range / arc from real slash events).
  await page.mouse.move(640 + 200, 360 + 30, { steps: 3 });
  await page.waitForTimeout(150);
  const slashes1 = await collectLocalSlashes(page, 2200);
  await page.waitForTimeout(500);
  const slash1 = slashes1[0] ?? null;
  check('tier 1 emits slash events with range/arc', !!slash1 && slash1.tier === 0 && slash1.range > 0 && slash1.arc > 0, JSON.stringify(slashes1.slice(0, 3)));

  // Walk tier by tier through tier 5, confirming scale/HP grow and camera zooms out.
  const journey = [base];
  for (let i = 1; i <= 4; i++) {
    const before = await readEvo(page);
    const need = EVO_XP[i] - before.xp + 3;
    const granted = await page.evaluate((d) => window.__evowars.grantXp(d), need);
    const reached = await page.waitForFunction((t) => {
      const s = window.__evowars;
      const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
      return !!p && p.tier >= t;
    }, i, { timeout: 7000 }).then(() => true).catch(() => false);
    const settled = await waitEvoSettled(page, i);
    const st = await readEvo(page);
    check(
      `tier ${i + 1} ${EVO_NAMES[i]}: reached with ${st.scale}x scale, HP ${st.maxHp}, HUD form`,
      granted && reached && settled && st.tier === i && st.hudTier.includes(EVO_NAMES[i]) && st.scale === EVO_SCALE[i] && st.maxHp === EVO_HP[i] && st.scale > before.scale && st.maxHp > before.maxHp && st.zoom < before.zoom - 0.003,
      JSON.stringify({ scale: st.scale, maxHp: st.maxHp, zoom: +st.zoom.toFixed(3), hud: st.hudTier, settled }),
    );
    journey.push(st);
  }
  const scalesMono = journey.every((s, i) => i === 0 || s.scale > journey[i - 1].scale);
  const hpMono = journey.every((s, i) => i === 0 || s.maxHp > journey[i - 1].maxHp);
  const zoomMono = journey.every((s, i) => i === 0 || s.zoom < journey[i - 1].zoom);
  check('scale & maxHp strictly rise tier 1→5', scalesMono && hpMono, journey.map((s) => `${s.scale}/${s.maxHp}`).join(' '));
  check('camera zooms out smoothly tier 1→5', zoomMono && zoom1 - journey[4].zoom > 0.03, `zoom ${zoom1.toFixed(3)} → ${journey[4].zoom.toFixed(3)}`);

  // Tier-5 slash must be longer & wider than tier-1.
  await page.mouse.move(640 + 220, 360 + 30, { steps: 3 });
  await page.waitForTimeout(150);
  const slashes5 = await collectLocalSlashes(page, 2200);
  await page.waitForTimeout(450);
  const slash5 = slashes5.find((s) => s.tier === 4) ?? slashes5[0] ?? null;
  check('higher tier slash has longer reach & wider arc', !!slash1 && !!slash5 && slash5.range > slash1.range && slash5.arc > slash1.arc, `t1=${JSON.stringify(slash1)} t5=${JSON.stringify(slash5)}`);
  await shot(page, 'evolve-tier5');

  // Merged multi-level jump: tier 5 → tier 8 in one XP grant (three tiers at once).
  const jumpCursor = await page.evaluate(() => window.__evowars.eventCursor());
  const preJump = await readEvo(page);
  const JUMP_TO = 7;
  const jumpGrant = EVO_XP[JUMP_TO] - preJump.xp + 4;
  await page.evaluate((d) => window.__evowars.grantXp(d), jumpGrant);
  const jumpReached = await page.waitForFunction((t) => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.tier >= t && (p.evolveT ?? 0) > 0;
  }, JUMP_TO, { timeout: 8000 }).then(() => true).catch(() => false);
  const jumpNow = await page.evaluate(() => {
    const banner = document.querySelector('.hud-banner');
    return {
      bannerMain: banner?.querySelector('.hud-banner-main')?.textContent ?? '',
      bannerSub: banner?.querySelector('.hud-banner-sub')?.textContent ?? '',
      toasts: Array.from(document.querySelectorAll('.toast')).map((t) => t.textContent ?? ''),
    };
  });
  await page.waitForTimeout(350);
  const jumpEvs = await page.evaluate((c) => window.__evowars.eventsSince(c).map((r) => r.e), jumpCursor);
  await shot(page, 'evolve-jump-pop');
  const settled8 = await waitEvoSettled(page, JUMP_TO);
  const t8 = await readEvo(page);
  const jumpEv = EVO_NAMES[JUMP_TO];
  const jumpEvents = jumpEvs.filter((e) => e.e === 'evolve');
  const jumpShocks = jumpEvs.filter((e) => e.e === 'shock' && e.kind === 'evolve');
  check(
    `multi-level jump emits ONE merged evolve event (tier 5 → 8, merged ${JUMP_TO - 4})`,
    jumpReached && jumpEvents.length === 1 && jumpEvents[0].fromTier === 4 && jumpEvents[0].tier === JUMP_TO && jumpEvents[0].merged === JUMP_TO - 4 && jumpShocks.length >= 1,
    JSON.stringify({ evolves: jumpEvents, shocks: jumpShocks.length }),
  );
  check(
    `merged jump reaches ${jumpEv} with banner/toast at highest form`,
    settled8 && t8.tier === JUMP_TO && t8.scale === EVO_SCALE[JUMP_TO] && t8.maxHp === EVO_HP[JUMP_TO] && t8.hudTier.includes(jumpEv) && jumpNow.toasts.some((x) => x.includes(jumpEv)) && jumpNow.bannerMain.includes(jumpEv),
    JSON.stringify({ t8, jumpNow }),
  );
  await shot(page, 'evolve-tier8-full');

  // Final form: Neon Sovereign (tier 30) with larger scale / HP / widest slash and max zoom-out.
  const preMax = await readEvo(page);
  const finalEv = EVO_NAMES[FINAL_TIER];
  await page.evaluate((d) => window.__evowars.grantXp(d), EVO_XP[FINAL_TIER] - preMax.xp + 4);
  const reachedFinal = await page.waitForFunction((t) => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.tier >= t;
  }, FINAL_TIER, { timeout: 8000 }).then(() => true).catch(() => false);
  const settledFinal = await waitEvoSettled(page, FINAL_TIER, 24000);
  const tFinal = await readEvo(page);
  check(
    `reaches final form ${finalEv} (scale ${EVO_SCALE[FINAL_TIER]}, HP ${EVO_HP[FINAL_TIER]}, HUD ${finalEv})`,
    reachedFinal && settledFinal && tFinal.tier === FINAL_TIER && tFinal.scale === EVO_SCALE[FINAL_TIER] && tFinal.maxHp === EVO_HP[FINAL_TIER] && tFinal.hudTier.includes(finalEv),
    JSON.stringify(tFinal),
  );
  check('final form zooms camera out further than tier 8', tFinal.zoom < t8.zoom - 0.02, `t8=${t8.zoom.toFixed(3)} final=${tFinal.zoom.toFixed(3)}`);
  await page.mouse.move(640 + 220, 360 + 30, { steps: 3 });
  await page.waitForTimeout(150);
  const slashesFinal = await collectLocalSlashes(page, 2400);
  await page.waitForTimeout(400);
  const slashFinal = slashesFinal.find((s) => s.tier === FINAL_TIER) ?? slashesFinal[0] ?? null;
  check('tier-30 slash is wider/longer than tier-5', !!slash5 && !!slashFinal && slashFinal.range > slash5.range && slashFinal.arc > slash5.arc, `t5=${JSON.stringify(slash5)} final=${JSON.stringify(slashFinal)}`);
  const hudAfter = await page.evaluate(() => {
    const s = window.__evowars;
    const p = s.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return {
      hudTier: document.querySelector('.hud-tier')?.textContent ?? '',
      tier: p?.tier,
      scale: p?.scale,
      xpLabel: document.querySelector('.xp-bar')?.textContent ?? '',
      expLabel: document.querySelector('.exp-bar')?.textContent ?? '',
      portraitTier: document.querySelector('.hud-portrait-tier')?.textContent ?? '',
    };
  });
  check(
    'HUD shows final form label + XP/EXP bar labels',
    hudAfter.hudTier.includes(finalEv) && hudAfter.hudTier.includes(`Cấp ${FINAL_TIER + 1}`) && hudAfter.xpLabel.includes('XP') && hudAfter.expLabel.includes('EXP') && hudAfter.portraitTier === String(FINAL_TIER + 1),
    JSON.stringify(hudAfter),
  );
  await shot(page, 'evolve-tier30-full');

  check('evolution console clean', errors.length === 0, errors.slice(0, 5).join(' | '));
  await ctx.close();
}

// ── P2P two-browser ──────────────────────────────────────────────────────────
async function testP2P(browser) {
  console.log('\n== P2P (2 contexts, PeerJS cloud) ==');
  const errors = [];
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  track(a, 'host', errors);
  track(b, 'guest', errors);

  await a.goto(BASE, { waitUntil: 'domcontentloaded' });
  await b.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitState(a, () => window.__evowars?.screen() === 'menu', 15000, 'A menu');
  await waitState(b, () => window.__evowars?.screen() === 'menu', 15000, 'B menu');
  const NAME_SEL = 'input[aria-label="Tên hiển thị"]';
  await a.fill(NAME_SEL, 'HostNeon').catch(() => {});
  await b.fill(NAME_SEL, 'GuestNova').catch(() => {});

  await a.click('.btn-create');
  await waitState(a, () => window.__evowars?.screen() === 'lobby' && (window.__evowars?.roomCode()?.length === 5), 25000, 'A room created');
  const sa = await readState(a);
  check('host created 5-char room', /^[A-HJ-NP-Z2-9]{5}$/.test(sa.code || ''), `code=${sa.code}`);
  await a.waitForTimeout(400);
  await shot(a, 'p2p-host-lobby');

  // Guest joins via invite link (?room=CODE).
  await b.goto(`${BASE}?room=${sa.code}`, { waitUntil: 'domcontentloaded' });
  await waitState(b, () => window.__evowars?.screen() === 'menu', 15000, 'B menu (invite)');
  await b.waitForTimeout(300);
  const inviteBanner = await b.locator('.invite-banner:not(.hidden)').count().catch(() => 0);
  const codePrefill = await b.inputValue('.code-input').catch(() => '');
  check('invite link prefills room code', codePrefill === sa.code, `prefill=${codePrefill} banner=${inviteBanner}`);
  await b.fill(NAME_SEL, 'GuestNova').catch(() => {});
  // Public PeerJS signaling occasionally stalls a join; retry the same join (no assertion is relaxed).
  let guestJoined = false;
  for (let attempt = 0; attempt < 3 && !guestJoined; attempt++) {
    if (inviteBanner && attempt === 0) await b.click('.invite-banner .btn-invite').catch(() => {});
    else await b.click('.btn-join').catch(() => {});
    guestJoined = await b.waitForFunction(
      () => window.__evowars?.screen() === 'lobby' && window.__evowars?.mode() === 'p2p-client',
      undefined,
      { timeout: 16000 },
    ).then(() => true).catch(() => false);
    if (!guestJoined) {
      await b.waitForTimeout(1500);
      await b.fill(NAME_SEL, 'GuestNova').catch(() => {});
    }
  }
  if (!guestJoined) throw new Error('B joined lobby (3 attempts)');
  await waitState(b, () => document.querySelectorAll('.player-row').length >= 2, 10000, 'B sees host in lobby');
  await waitState(a, () => document.querySelectorAll('.player-row').length >= 2, 10000, 'A sees guest in lobby');
  const namesA = await a.locator('.player-row .player-name').allTextContents();
  const namesB = await b.locator('.player-row .player-name').allTextContents();
  check('both lobbies list both humans', namesA.includes('HostNeon') && namesA.includes('GuestNova') && namesB.includes('HostNeon') && namesB.includes('GuestNova'), `A=${namesA.join(',')} B=${namesB.join(',')}`);
  await b.waitForTimeout(300);
  await shot(b, 'p2p-guest-lobby');

  // Guest readies up, host sees ready.
  await b.click('.btn-ready');
  await waitState(a, () => document.querySelectorAll('.player-row .badge-ready').length >= 1, 8000, 'A sees ready badge');
  check('ready state syncs to host lobby', true);

  // Host starts.
  await a.click('.btn-start');
  await waitState(a, () => window.__evowars?.latestSnapshot()?.stage === 'playing', 15000, 'A playing');
  await waitState(b, () => window.__evowars?.latestSnapshot()?.stage === 'playing', 15000, 'B playing');
  await a.waitForTimeout(700);
  const ga = await readState(a);
  const gb = await readState(b);
  const sameSet = ga.players === gb.players && ga.ids.slice().sort().join(',') === gb.ids.slice().sort().join(',');
  check('both clients in match with identical roster', sameSet && ga.players >= 3, `A=${ga.players} B=${gb.players}`);
  check('local ids differ between peers', ga.localId !== gb.localId, `A=${ga.localId} B=${gb.localId}`);

  // Guest moves; host must observe the guest's authoritative position change.
  const gbBefore = await readState(b);
  const hostViewBefore = await a.evaluate((id) => {
    const p = window.__evowars.latestSnapshot()?.players?.find((x) => x.id === id);
    return p ? { x: Math.round(p.x), y: Math.round(p.y) } : null;
  }, gb.localId);
  await b.keyboard.down('KeyA');
  await b.waitForTimeout(350);
  await b.keyboard.press('Space');
  await b.keyboard.down('KeyS');
  await b.waitForTimeout(650);
  await b.keyboard.up('KeyA');
  await b.keyboard.up('KeyS');
  await b.waitForTimeout(500);
  const gbAfter = await readState(b);
  const hostViewAfter = await a.evaluate((id) => {
    const p = window.__evowars.latestSnapshot()?.players?.find((x) => x.id === id);
    return p ? { x: Math.round(p.x), y: Math.round(p.y) } : null;
  }, gb.localId);
  const guestMoved = gbBefore.me && gbAfter.me && Math.hypot(gbAfter.me.x - gbBefore.me.x, gbAfter.me.y - gbBefore.me.y) > 50;
  const hostSeesMove = hostViewBefore && hostViewAfter && Math.hypot(hostViewAfter.x - hostViewBefore.x, hostViewAfter.y - hostViewBefore.y) > 40;
  check('guest input moves guest locally', !!guestMoved, `${JSON.stringify(gbBefore.me)} -> ${JSON.stringify(gbAfter.me)}`);
  check('host observes guest movement via snapshots', !!hostSeesMove, `${JSON.stringify(hostViewBefore)} -> ${JSON.stringify(hostViewAfter)}`);
  check('guest received snapshot with host ack / ping', gb.snapTick !== null && ga.snapTick !== null, `tickA=${ga.snapTick} tickB=${gb.snapTick}`);
  await shot(b, 'p2p-guest-game');
  await shot(a, 'p2p-host-game');

  // Host-Authoritative evolution sync: host evolves (merged jump to tier 8) and aims;
  // the guest must see the same tier/scale/HP/form + weapon angle in its snapshots.
  const hostId = ga.localId;
  // Bots may have killed the host before we clear them, and XP only applies while alive:
  // clear bots first, wait for the auto-respawn if needed, then grant exact XP to reach tier 8.
  const P2P_TARGET_TIER = 7;
  let xpGranted = false;
  for (let attempt = 0; attempt < 6 && !xpGranted; attempt++) {
    await a.evaluate(() => {
      window.__evowars.clearBots();
      window.__evowars.clearPickups();
    });
    const hostAlive = await a.waitForFunction(() => {
      const s = window.__evowars;
      const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
      return !!p && p.alive;
    }, undefined, { timeout: 7000 }).then(() => true).catch(() => false);
    if (hostAlive) {
      xpGranted = await a.evaluate((targetXp) => {
        const s = window.__evowars;
        const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
        if (!p || !p.alive) return false;
        return s.grantXp(Math.max(1, targetXp - Math.round(p.xp) + 4));
      }, EVO_XP[P2P_TARGET_TIER]);
    }
    if (!xpGranted) await a.waitForTimeout(900);
  }
  const hostEvolved = await a.waitForFunction((t) => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.tier >= t;
  }, P2P_TARGET_TIER, { timeout: 8000 }).then(() => true).catch(() => false);
  const guestSeesEvo = await b.waitForFunction(({ id, t }) => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === id);
    return !!p && p.tier >= t && (p.scale ?? 1) > 1.3;
  }, { id: hostId, t: P2P_TARGET_TIER }, { timeout: 8000 }).then(() => true).catch(() => false);
  const guestSeesEvoNow = await b.evaluate((id) => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === id);
    return p ? { tier: p.tier, scale: p.scale, maxHp: p.maxHp, evolveT: p.evolveT ?? 0, weaponAngle: p.weaponAngle ?? null } : null;
  }, hostId);
  const p2pEv = EVO_NAMES[P2P_TARGET_TIER];
  check(`host evolves to ${p2pEv} (tier ${P2P_TARGET_TIER + 1}, scale ${EVO_SCALE[P2P_TARGET_TIER]}) via merged XP jump`, hostEvolved && xpGranted, `granted=${xpGranted} tier>=${P2P_TARGET_TIER}`);
  check(
    `guest snapshot renders host evolved form (tier ${P2P_TARGET_TIER + 1} / scale ${EVO_SCALE[P2P_TARGET_TIER]} / HP ${EVO_HP[P2P_TARGET_TIER]})`,
    guestSeesEvo && guestSeesEvoNow?.tier === P2P_TARGET_TIER && guestSeesEvoNow?.scale === EVO_SCALE[P2P_TARGET_TIER] && guestSeesEvoNow?.maxHp === EVO_HP[P2P_TARGET_TIER],
    JSON.stringify(guestSeesEvoNow),
  );

  const aimLeft = await (async () => {
    await a.mouse.move(40, 360, { steps: 3 });
    await a.waitForTimeout(900);
    const host = await a.evaluate(() => {
      const s = window.__evowars;
      const p = s.latestSnapshot()?.players?.find((q) => q.id === s.localId());
      return { wa: p?.weaponAngle ?? null };
    });
    const guest = await b.evaluate((id) => {
      const p = window.__evowars.latestSnapshot()?.players?.find((q) => q.id === id);
      return { wa: p?.weaponAngle ?? null };
    }, hostId);
    return { host, guest };
  })();
  const aimRight = await (async () => {
    await a.mouse.move(1240, 360, { steps: 3 });
    await a.waitForTimeout(900);
    const host = await a.evaluate(() => {
      const s = window.__evowars;
      const p = s.latestSnapshot()?.players?.find((q) => q.id === s.localId());
      return { wa: p?.weaponAngle ?? null, atk: p?.atk ?? null };
    });
    const guest = await b.evaluate((id) => {
      const p = window.__evowars.latestSnapshot()?.players?.find((q) => q.id === id);
      return { wa: p?.weaponAngle ?? null, atk: p?.atk ?? null, scale: p?.scale };
    }, hostId);
    return { host, guest };
  })();
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const diffLeft = aimLeft.host.wa !== null && aimLeft.guest.wa !== null ? Math.abs(wrap(aimLeft.host.wa - aimLeft.guest.wa)) : 9;
  const diffRight = aimRight.host.wa !== null && aimRight.guest.wa !== null ? Math.abs(wrap(aimRight.host.wa - aimRight.guest.wa)) : 9;
  const swing = aimLeft.guest.wa !== null && aimRight.guest.wa !== null ? Math.abs(wrap(aimRight.guest.wa - aimLeft.guest.wa)) : 0;
  check(
    'guest sees host weapon angle swing as host aims left → right',
    diffLeft < 0.3 && diffRight < 0.3 && swing > 1.2,
    `left host=${aimLeft.host.wa?.toFixed(2)} guest=${aimLeft.guest.wa?.toFixed(2)} right host=${aimRight.host.wa?.toFixed(2)} guest=${aimRight.guest.wa?.toFixed(2)} swing=${swing.toFixed(2)}`,
  );
  await b.waitForTimeout(400);
  await shot(b, 'p2p-guest-sees-evolved-host');
  await shot(a, 'p2p-host-evolved');

  // Host leaves mid-match → guest gets host-left overlay.
  await a.keyboard.press('Escape');
  await a.waitForTimeout(300);
  await a.click('#pause-overlay .btn-danger');
  await waitState(b, () => !document.querySelector('#hostleft-overlay')?.classList.contains('hidden'), 10000, 'B host-left overlay');
  check('guest sees host-left overlay when host leaves', true);
  await b.waitForTimeout(350);
  await shot(b, 'p2p-host-left');
  await b.click('#hostleft-overlay .btn-secondary');
  await waitState(b, () => window.__evowars?.screen() === 'menu', 8000, 'B back to menu');
  check('guest can return to menu after host left', true);

  const relevant = errors.filter((e) => !/peer-unavailable|Could not connect|WebSocket connection|ICE|ERR_|Failed to load resource/i.test(e));
  check('p2p console clean (excluding expected disconnect noise)', relevant.length === 0, `all=${errors.length} relevant=${relevant.slice(0, 4).join(' | ')}`);
  if (errors.length) console.log('P2P console log:\n' + errors.slice(0, 15).join('\n'));

  await ctxA.close();
  await ctxB.close();
}

// ── Online extras: Google identity + public room browser + hash invite + kick ─
async function testOnline(browser) {
  console.log('\n== ONLINE (Google identity, public room directory, #room invite, kick) ==');
  const errors = [];
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  track(a, 'host', errors);
  track(b, 'guest', errors);

  const b64url = (obj) =>
    Buffer.from(JSON.stringify(obj), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  const SUB = '109876543210987654321';
  const AVATAR = 'https://lh3.googleusercontent.com/a/default-user=s96-c';
  const jwt = `${b64url({ alg: 'RS256', typ: 'JWT' })}.${b64url({
    iss: 'https://accounts.google.com',
    aud: 'test-client-id.apps.googleusercontent.com',
    sub: SUB,
    email: 'host.demo@gmail.com',
    email_verified: true,
    name: 'HostGoogle',
    picture: AVATAR,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.sig`;
  const NAME_SEL = 'input[aria-label="Tên hiển thị"]';

  // 1. Guest fallback when VITE_GOOGLE_CLIENT_ID is unset (dev default) — no GIS script loaded.
  await a.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitState(a, () => window.__evowars?.screen() === 'menu', 15000, 'A menu');
  await a.waitForTimeout(450);
  const guestUi = await a.evaluate(() => ({
    configured: window.__evowars.authState().configured,
    signedIn: window.__evowars.authState().signedIn,
    googleArea: !document.querySelector('.account-google')?.classList.contains('hidden'),
    localFormVisible: !document.querySelector('#account-panel-local')?.classList.contains('hidden'),
    guestLabel: document.querySelector('.account-badge')?.textContent ?? '',
    fallbackBtn: !document.querySelector('.btn-google-fallback')?.classList.contains('hidden'),
    signOutHidden: document.querySelector('.btn-signout')?.classList.contains('hidden') ?? false,
    gisScripts: Array.from(document.scripts).filter((s) => /accounts\.google\.com\/gsi\/client/.test(s.src)).length,
    cardText: document.querySelector('.account-card')?.textContent ?? '',
  }));
  check(
    'guest state: device-account form + Google fallback available, no GIS script loaded',
    guestUi.configured === false && guestUi.signedIn === false && guestUi.googleArea && guestUi.localFormVisible &&
      guestUi.guestLabel.includes('Chơi với tư cách Khách') && guestUi.fallbackBtn && guestUi.signOutHidden &&
      guestUi.gisScripts === 0 && guestUi.cardText.includes('Khách (Guest)') && guestUi.cardText.includes('Chơi với tư cách Khách'),
    JSON.stringify(guestUi),
  );

  // 1b. Device-local account: auth tabs → register via UI → per-local profile bucket → sign out/login/reload.
  const guestNameBefore = await a.evaluate(() => window.__evowars.authState().name);
  const tabs0 = await a.evaluate(() => ({
    tabsVisible: !document.querySelector('.account-tabs')?.classList.contains('hidden'),
    localTabActive: document.querySelector('#account-tab-local')?.classList.contains('is-active') ?? false,
    localPanelVisible: !document.querySelector('#account-panel-local')?.classList.contains('hidden'),
    googlePanelHidden: document.querySelector('#account-panel-google')?.classList.contains('hidden') ?? false,
  }));
  await a.click('#account-tab-google');
  await a.waitForTimeout(150);
  const tabsGoogle = await a.evaluate(() => ({
    googlePanelVisible: !document.querySelector('#account-panel-google')?.classList.contains('hidden'),
    localPanelHidden: document.querySelector('#account-panel-local')?.classList.contains('hidden') ?? false,
    googleTabActive: document.querySelector('#account-tab-google')?.classList.contains('is-active') ?? false,
    fallbackVisible: !document.querySelector('.btn-google-fallback')?.classList.contains('hidden'),
  }));
  await a.click('#account-tab-local');
  await a.waitForTimeout(150);
  check(
    'auth tabs switch between device account (default) and Google sign-in',
    tabs0.tabsVisible && tabs0.localTabActive && tabs0.localPanelVisible && tabs0.googlePanelHidden &&
      tabsGoogle.googlePanelVisible && tabsGoogle.localPanelHidden && tabsGoogle.googleTabActive && tabsGoogle.fallbackVisible,
    JSON.stringify({ tabs0, tabsGoogle }),
  );

  const USER_SEL = 'input[aria-label="Tên đăng nhập"]';
  const PASS_SEL = 'input[aria-label="Mật khẩu"]';
  await a.fill(USER_SEL, 'arena_pro');
  await a.fill(PASS_SEL, 'secret12');
  await a.click('.btn-local-register');
  await waitState(a, () => window.__evowars?.authState()?.signedIn === true && window.__evowars.authState().provider === 'local', 8000, 'A local registered');
  await a.waitForTimeout(450);
  const localReg = await a.evaluate(() => {
    let profiles = {};
    let accounts = {};
    try { profiles = JSON.parse(localStorage.getItem('evowars.warriorProfiles.v1') || '{}'); } catch { /* ignore */ }
    try { accounts = JSON.parse(localStorage.getItem('evowars.accounts.v1') || '{}'); } catch { /* ignore */ }
    const st = window.__evowars.authState();
    const acc = accounts.arena_pro;
    let sessionUser = null;
    try { sessionUser = JSON.parse(localStorage.getItem('evowars.local.session.v1') || 'null')?.username ?? null; } catch { /* ignore */ }
    return {
      provider: st.provider,
      username: st.username,
      signedIn: st.signedIn,
      name: st.name,
      accountName: document.querySelector('.account-name')?.textContent ?? '',
      badge: document.querySelector('.account-badge')?.textContent ?? '',
      cardSignedIn: document.querySelector('.account-card')?.classList.contains('is-signed-in') ?? false,
      tabsHidden: document.querySelector('.account-tabs')?.classList.contains('hidden') ?? false,
      localPanelHidden: document.querySelector('#account-panel-local')?.classList.contains('hidden') ?? false,
      signOutVisible: !document.querySelector('.btn-signout')?.classList.contains('hidden'),
      googleAreaHidden: document.querySelector('.account-google')?.classList.contains('hidden') ?? false,
      sessionUser,
      scheme: acc?.scheme ?? '',
      salt: typeof acc?.salt === 'string' && acc.salt.length > 0,
      hashLeaksPassword: JSON.stringify(acc ?? {}).includes('secret12'),
      hasPasswordField: acc ? ('password' in acc) : true,
      bucketName: profiles['local:arena_pro']?.displayName ?? null,
      guestBucketName: profiles.guest?.displayName ?? null,
    };
  });
  check(
    'register creates device account (salted PBKDF2 hash, no plaintext), signs in, saves local:<user> bucket',
    localReg.provider === 'local' && localReg.username === 'arena_pro' && localReg.signedIn &&
      localReg.name === 'arena_pro' && localReg.accountName === 'arena_pro' &&
      localReg.badge.includes('Tài khoản thiết bị') && localReg.cardSignedIn && localReg.tabsHidden &&
      localReg.localPanelHidden && localReg.signOutVisible && localReg.googleAreaHidden &&
      localReg.sessionUser === 'arena_pro' && localReg.scheme === 'pbkdf2-sha256' && localReg.salt &&
      !localReg.hashLeaksPassword && !localReg.hasPasswordField && localReg.bucketName === 'arena_pro' &&
      localReg.guestBucketName !== 'arena_pro',
    JSON.stringify(localReg),
  );

  await a.fill(NAME_SEL, 'ProArena');
  await a.waitForTimeout(400);
  const localRenamed = await a.evaluate(() => {
    let profiles = {};
    let settings = {};
    try { profiles = JSON.parse(localStorage.getItem('evowars.warriorProfiles.v1') || '{}'); } catch { /* ignore */ }
    try { settings = JSON.parse(localStorage.getItem('evowars.settings.v1') || '{}'); } catch { /* ignore */ }
    return {
      bucketName: profiles['local:arena_pro']?.displayName ?? null,
      guestBucketName: profiles.guest?.displayName ?? null,
      profileName: settings.profile?.name ?? '',
      leakedGoogle: !!(settings.profile?.sub || settings.profile?.verified),
    };
  });
  check(
    'rename persists to local:<user> bucket; device profile has no Google identity fields',
    localRenamed.bucketName === 'ProArena' && localRenamed.guestBucketName !== 'ProArena' &&
      localRenamed.profileName === 'ProArena' && !localRenamed.leakedGoogle,
    JSON.stringify(localRenamed),
  );

  await a.click('.btn-signout');
  await waitState(a, () => window.__evowars?.authState()?.signedIn === false, 6000, 'A local signed out');
  await a.waitForTimeout(400);
  const localOut = await a.evaluate(() => {
    let keys = [];
    let accountKeys = [];
    try { keys = Object.keys(JSON.parse(localStorage.getItem('evowars.warriorProfiles.v1') || '{}')).sort(); } catch { /* ignore */ }
    try { accountKeys = Object.keys(JSON.parse(localStorage.getItem('evowars.accounts.v1') || '{}')); } catch { /* ignore */ }
    return {
      provider: window.__evowars.authState().provider,
      name: window.__evowars.authState().name,
      sessionKey: localStorage.getItem('evowars.local.session.v1'),
      tabsVisible: !document.querySelector('.account-tabs')?.classList.contains('hidden'),
      localPanelVisible: !document.querySelector('#account-panel-local')?.classList.contains('hidden'),
      accountsKept: accountKeys.includes('arena_pro'),
      keys,
    };
  });
  check(
    'sign out of device account clears session, restores guest identity, keeps account + local:<user> bucket',
    localOut.provider === 'guest' && localOut.sessionKey === null && localOut.name === guestNameBefore &&
      localOut.tabsVisible && localOut.localPanelVisible && localOut.accountsKept &&
      localOut.keys.includes('local:arena_pro') && localOut.keys.includes('guest'),
    JSON.stringify({ ...localOut, expectedGuestName: guestNameBefore }),
  );

  await a.fill(USER_SEL, 'arena_pro');
  await a.fill(PASS_SEL, 'wrongpass');
  await a.click('.btn-local-login');
  await a
    .waitForFunction(() => document.querySelector('.account-local-msg')?.classList.contains('kind-error'), undefined, { timeout: 6000 })
    .catch(() => undefined);
  const wrongPass = await a.evaluate(() => ({
    signedIn: window.__evowars.authState().signedIn,
    msg: document.querySelector('.account-local-msg')?.textContent ?? '',
  }));
  check(
    'wrong password is rejected with a Vietnamese error and stays signed out',
    wrongPass.signedIn === false && wrongPass.msg.includes('Sai tên đăng nhập hoặc mật khẩu'),
    JSON.stringify(wrongPass),
  );

  await a.fill(PASS_SEL, 'secret12');
  await a.click('.btn-local-login');
  await waitState(a, () => window.__evowars?.authState()?.signedIn === true && window.__evowars.authState().provider === 'local', 8000, 'A local logged in');
  await a.waitForTimeout(400);
  const localLogin = await a.evaluate(() => ({
    provider: window.__evowars.authState().provider,
    name: window.__evowars.authState().name,
    accountName: document.querySelector('.account-name')?.textContent ?? '',
    nameInput: document.querySelector('input[aria-label="Tên hiển thị"]')?.value ?? '',
  }));
  check(
    'device login restores the saved local profile (ProArena)',
    localLogin.provider === 'local' && localLogin.name === 'ProArena' && localLogin.accountName === 'ProArena' &&
      localLogin.nameInput === 'ProArena',
    JSON.stringify(localLogin),
  );

  await a.reload({ waitUntil: 'domcontentloaded' });
  await waitState(a, () => window.__evowars?.screen() === 'menu', 15000, 'A menu after local reload');
  const localRestoredOk = await a
    .waitForFunction(() => window.__evowars?.authState()?.signedIn === true && window.__evowars.authState().provider === 'local', undefined, { timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  await a.waitForTimeout(450);
  const localRestored = await a.evaluate(() => ({
    provider: window.__evowars.authState().provider,
    username: window.__evowars.authState().username,
    name: window.__evowars.authState().name,
    badge: document.querySelector('.account-badge')?.textContent ?? '',
    accountName: document.querySelector('.account-name')?.textContent ?? '',
  }));
  check(
    'reload restores device-account session + renamed profile',
    localRestoredOk && localRestored.provider === 'local' && localRestored.username === 'arena_pro' &&
      localRestored.name === 'ProArena' && localRestored.accountName === 'ProArena' &&
      localRestored.badge.includes('Tài khoản thiết bị'),
    JSON.stringify(localRestored),
  );
  await shot(a, 'online-local-account');

  await a.click('.btn-signout');
  await waitState(a, () => window.__evowars?.authState()?.signedIn === false, 6000, 'A local signed out again');
  await a.waitForTimeout(350);

  // 2. Fake Google credential → verified account card + persisted session + per-sub profile bucket.
  const accepted = await a.evaluate((cred) => window.__evowars.signInWithGoogleCredential(cred), jwt);
  check('fake Google credential accepted', accepted === true);
  await waitState(a, () => window.__evowars?.authState()?.signedIn === true, 6000, 'A signed in');
  await a.waitForTimeout(450);
  const signed = await a.evaluate(({ sub, avatar }) => {
    const st = window.__evowars.authState();
    let session = null;
    let profiles = {};
    try { session = JSON.parse(localStorage.getItem('evowars.google.session.v1') || 'null'); } catch { /* ignore */ }
    try { profiles = JSON.parse(localStorage.getItem('evowars.warriorProfiles.v1') || '{}'); } catch { /* ignore */ }
    return {
      signedIn: st.signedIn,
      sub: st.sub,
      name: st.name,
      verified: st.verified,
      avatar: st.avatar,
      accountName: document.querySelector('.account-name')?.textContent ?? '',
      badge: document.querySelector('.account-badge')?.textContent ?? '',
      badgeVerified: document.querySelector('.account-badge')?.classList.contains('is-verified') ?? false,
      cardSignedIn: document.querySelector('.account-card')?.classList.contains('is-signed-in') ?? false,
      googleAreaHidden: document.querySelector('.account-google')?.classList.contains('hidden') ?? false,
      signOutVisible: !document.querySelector('.btn-signout')?.classList.contains('hidden'),
      avatarSrc: document.querySelector('.account-avatar-img')?.getAttribute('src') ?? '',
      sessionSub: session?.user?.sub ?? null,
      bucketName: profiles[`google:${sub}`]?.displayName ?? null,
      bucketKeys: Object.keys(profiles).sort(),
      expectedAvatar: avatar,
    };
  }, { sub: SUB, avatar: AVATAR });
  check(
    'Google sign-in shows verified account card, persists session + google:<sub> profile bucket',
    signed.signedIn && signed.sub === SUB && signed.name === 'HostGoogle' && signed.verified === true && signed.avatar === AVATAR &&
      signed.accountName === 'HostGoogle' && signed.badge.includes('Đã xác thực Google') && signed.badgeVerified && signed.cardSignedIn &&
      signed.googleAreaHidden && signed.signOutVisible && signed.avatarSrc === AVATAR && signed.sessionSub === SUB &&
      signed.bucketName === 'HostGoogle' && signed.bucketKeys.includes(`google:${SUB}`),
    JSON.stringify(signed),
  );

  // Rename while signed in → saved into the Google bucket, keeping verified identity in settings.
  await a.fill(NAME_SEL, 'HostNeon');
  await a.waitForTimeout(400);
  const renamed = await a.evaluate(({ sub, avatar }) => {
    let profiles = {};
    let settings = {};
    try { profiles = JSON.parse(localStorage.getItem('evowars.warriorProfiles.v1') || '{}'); } catch { /* ignore */ }
    try { settings = JSON.parse(localStorage.getItem('evowars.settings.v1') || '{}'); } catch { /* ignore */ }
    return {
      bucketName: profiles[`google:${sub}`]?.displayName ?? null,
      guestName: profiles.guest?.displayName ?? null,
      profileSub: settings.profile?.sub ?? null,
      profileVerified: settings.profile?.verified === true,
      profileAvatar: settings.profile?.avatar ?? '',
      expectedAvatar: avatar,
    };
  }, { sub: SUB, avatar: AVATAR });
  check(
    'rename persists to google:<sub> bucket; settings keep verified Google identity',
    renamed.bucketName === 'HostNeon' && renamed.guestName !== 'HostNeon' && renamed.profileSub === SUB &&
      renamed.profileVerified && renamed.profileAvatar === AVATAR,
    JSON.stringify(renamed),
  );

  // Reload → session + renamed profile restored from localStorage.
  await a.reload({ waitUntil: 'domcontentloaded' });
  await waitState(a, () => window.__evowars?.screen() === 'menu', 15000, 'A menu after reload');
  const restoredOk = await a
    .waitForFunction(() => window.__evowars?.authState()?.signedIn === true, undefined, { timeout: 7000 })
    .then(() => true)
    .catch(() => false);
  await a.waitForTimeout(450);
  const restored = await a.evaluate(() => ({
    st: window.__evowars.authState(),
    accountName: document.querySelector('.account-name')?.textContent ?? '',
    nameInput: document.querySelector('input[aria-label="Tên hiển thị"]')?.value ?? '',
    badge: document.querySelector('.account-badge')?.textContent ?? '',
    signOutVisible: !document.querySelector('.btn-signout')?.classList.contains('hidden'),
  }));
  check(
    'reload restores Google session + renamed profile (verified badge kept)',
    restoredOk && restored.st.signedIn && restored.st.name === 'HostNeon' && restored.st.verified === true &&
      restored.accountName === 'HostNeon' && restored.nameInput === 'HostNeon' &&
      restored.badge.includes('Đã xác thực Google') && restored.signOutVisible,
    JSON.stringify(restored),
  );

  // Sign out → back to Guest, session cleared, per-sub bucket kept; sign back in restores HostNeon.
  await a.click('.btn-signout');
  await waitState(a, () => window.__evowars?.authState()?.signedIn === false, 6000, 'A signed out');
  await a.waitForTimeout(450);
  const signedOut = await a.evaluate((sub) => {
    let keys = [];
    try { keys = Object.keys(JSON.parse(localStorage.getItem('evowars.warriorProfiles.v1') || '{}')).sort(); } catch { /* ignore */ }
    return {
      signedIn: window.__evowars.authState().signedIn,
      sessionKey: localStorage.getItem('evowars.google.session.v1'),
      accountName: document.querySelector('.account-name')?.textContent ?? '',
      googleAreaVisible: !document.querySelector('.account-google')?.classList.contains('hidden'),
      tabsVisible: !document.querySelector('.account-tabs')?.classList.contains('hidden'),
      localPanelVisible: !document.querySelector('#account-panel-local')?.classList.contains('hidden'),
      signOutHidden: document.querySelector('.btn-signout')?.classList.contains('hidden') ?? false,
      bucketKeys: keys,
      sub,
    };
  }, SUB);
  check(
    'sign out clears session, returns to Guest, keeps per-sub profile bucket',
    signedOut.signedIn === false && signedOut.sessionKey === null && signedOut.accountName === 'Khách (Guest)' &&
      signedOut.googleAreaVisible && signedOut.tabsVisible && signedOut.localPanelVisible && signedOut.signOutHidden &&
      signedOut.bucketKeys.includes(`google:${SUB}`),
    JSON.stringify(signedOut),
  );

  const acceptedAgain = await a.evaluate((cred) => window.__evowars.signInWithGoogleCredential(cred), jwt);
  await waitState(a, () => window.__evowars?.authState()?.signedIn === true, 6000, 'A signed in again');
  await a.waitForTimeout(500);
  const reSigned = await a.evaluate(() => ({
    name: window.__evowars.authState().name,
    accountName: document.querySelector('.account-name')?.textContent ?? '',
    nameInput: document.querySelector('input[aria-label="Tên hiển thị"]')?.value ?? '',
  }));
  check(
    'signing back in restores the saved Google profile (HostNeon)',
    acceptedAgain === true && reSigned.name === 'HostNeon' && reSigned.accountName === 'HostNeon' && reSigned.nameInput === 'HostNeon',
    JSON.stringify(reSigned),
  );
  await shot(a, 'online-host-menu-signed-in');

  // 3. Host creates a P2P room; host row shows Google avatar + verified tag, public toggle default off.
  await a.click('.btn-create');
  await waitState(a, () => window.__evowars?.screen() === 'lobby' && window.__evowars?.roomCode()?.length === 5, 25000, 'A room created');
  const code = await a.evaluate(() => window.__evowars.roomCode());
  check('host created 5-char room', /^[A-HJ-NP-Z2-9]{5}$/.test(code || ''), `code=${code}`);
  await a.waitForTimeout(500);

  const lobbyInfo = (page) =>
    page.evaluate((avatar) => {
      const rows = Array.from(document.querySelectorAll('.player-row'));
      const googleRow = rows.find((r) => r.querySelector('.tag-google'));
      return {
        rows: rows.length,
        names: rows.map((r) => r.querySelector('.player-name')?.textContent ?? ''),
        googleTags: document.querySelectorAll('.tag-google').length,
        avatarImgs: document.querySelectorAll('.player-avatar-img').length,
        googleRowName: googleRow?.querySelector('.player-name')?.textContent ?? '',
        googleRowAvatar: googleRow?.querySelector('.player-avatar-img')?.getAttribute('src') ?? '',
        googleRowAvatarOk: googleRow?.querySelector('.player-avatar-img')?.getAttribute('src') === avatar,
        googleRowIsHost: !!googleRow?.querySelector('.tag-host'),
        kickCount: document.querySelectorAll('.btn-kick').length,
        publicBlockHidden: document.querySelector('.setting-public')?.classList.contains('hidden') ?? true,
        toggleChecked: document.querySelector('.btn-public-toggle')?.getAttribute('aria-checked') ?? '',
        toggleDisabled: document.querySelector('.btn-public-toggle')?.disabled ?? false,
        publicState: document.querySelector('.public-state')?.textContent ?? '',
      };
    }, AVATAR);

  const hostBefore = await lobbyInfo(a);
  check(
    'host lobby row shows Google avatar + verified tag; public toggle visible & off by default',
    hostBefore.rows === 6 && hostBefore.googleTags === 1 && hostBefore.avatarImgs === 1 && hostBefore.googleRowName === 'HostNeon' &&
      hostBefore.googleRowAvatarOk && hostBefore.googleRowIsHost && hostBefore.kickCount === 0 &&
      hostBefore.publicBlockHidden === false && hostBefore.toggleChecked === 'false' && hostBefore.toggleDisabled === false &&
      hostBefore.publicState.includes('Riêng tư'),
    JSON.stringify(hostBefore),
  );

  // 4. Toggle public → presence publisher connects to MQTT brokers.
  await a.click('.btn-public-toggle');
  const presenceOn = await a
    .waitForFunction(() => window.__evowars?.presenceWanted() === true && window.__evowars?.presenceStatus() === 'online', undefined, { timeout: 30000 })
    .then(() => true)
    .catch(() => false);
  const pubOnInfo = await a.evaluate(() => ({
    wanted: window.__evowars.presenceWanted(),
    status: window.__evowars.presenceStatus(),
    toggleChecked: document.querySelector('.btn-public-toggle')?.getAttribute('aria-checked'),
    publicState: document.querySelector('.public-state')?.textContent ?? '',
  }));
  check(
    'public toggle starts presence publisher (online) and updates lobby state',
    presenceOn && pubOnInfo.wanted === true && pubOnInfo.status === 'online' && pubOnInfo.toggleChecked === 'true' && pubOnInfo.publicState.includes('Đang mở'),
    JSON.stringify(pubOnInfo),
  );
  await shot(a, 'online-host-lobby-public');

  // 5. Guest opens #room=CODE invite → banner + prefilled code; then scans the public directory.
  await b.goto(`${BASE}#room=${code}`, { waitUntil: 'domcontentloaded' });
  await waitState(b, () => window.__evowars?.screen() === 'menu', 15000, 'B menu (#room invite)');
  await b.waitForTimeout(450);
  const invite = await b.evaluate(() => ({
    bannerVisible: !document.querySelector('.invite-banner')?.classList.contains('hidden'),
    bannerText: document.querySelector('.invite-banner')?.textContent ?? '',
    codeValue: document.querySelector('.code-input')?.value ?? '',
    hash: window.location.hash,
  }));
  check(
    '#room=CODE invite link prefills code + shows invite banner',
    invite.bannerVisible && invite.codeValue === code && invite.bannerText.includes(code) && invite.hash === `#room=${code}`,
    JSON.stringify(invite),
  );
  await b.fill(NAME_SEL, 'GuestLink');
  await b.waitForTimeout(200);

  let dirOnline = false;
  for (let attempt = 0; attempt < 2 && !dirOnline; attempt++) {
    await b.click('.btn-scan-rooms').catch(() => {});
    dirOnline = await b
      .waitForFunction(() => window.__evowars?.directoryStatus() === 'online', undefined, { timeout: 18000 })
      .then(() => true)
      .catch(() => false);
    if (!dirOnline) await b.waitForTimeout(1500);
  }
  check('guest scans MQTT room directory (online + ping measured)', dirOnline, JSON.stringify(await b.evaluate(() => ({ status: window.__evowars.directoryStatus(), ping: window.__evowars.directoryPing() })).catch(() => ({}))));

  const cardAppeared = await b
    .waitForFunction((c) => !!document.querySelector(`.room-card[data-code="${c}"]`), code, { timeout: 14000 })
    .then(() => true)
    .catch(() => false);
  const cardInfo = cardAppeared
    ? await b.evaluate((c) => {
        const li = document.querySelector(`.room-card[data-code="${c}"]`);
        return {
          host: li?.querySelector('.room-host')?.textContent ?? '',
          verified: !!li?.querySelector('.room-verified'),
          avatarOk: li?.querySelector('.room-avatar-img')?.getAttribute('src') === 'https://lh3.googleusercontent.com/a/default-user=s96-c',
          codeTag: li?.querySelector('.room-code-tag')?.textContent ?? '',
          meta: Array.from(li?.querySelectorAll('.room-chip') ?? []).map((x) => x.textContent ?? ''),
          ping: li?.querySelector('.room-ping')?.textContent ?? '',
          joinLabel: li?.querySelector('.btn-room-join')?.textContent ?? '',
          joinDisabled: li?.querySelector('.btn-room-join')?.disabled ?? true,
          rooms: window.__evowars.publicRooms().length,
        };
      }, code)
    : null;
  check(
    'public room browser lists the host room with Google name/verified/avatar, mode, count, ping',
    cardAppeared && cardInfo.host === 'HostNeon' && cardInfo.verified && cardInfo.avatarOk && cardInfo.codeTag === code &&
      cardInfo.meta.some((m) => m.includes('Tử Chiến')) && cardInfo.meta.some((m) => m.includes('6/8')) &&
      cardInfo.meta.some((m) => m.includes('1 người')) && /^\d+ ms$/.test(cardInfo.ping) && !cardInfo.joinDisabled && cardInfo.joinLabel === 'Vào phòng',
    JSON.stringify(cardInfo),
  );
  await shot(b, 'online-guest-menu-rooms');

  // 6. Quick-join from the public card (retry anyway to tolerate public PeerJS signaling hiccups).
  let guestJoined = false;
  for (let attempt = 0; attempt < 3 && !guestJoined; attempt++) {
    await b.click(`.room-card[data-code="${code}"] .btn-room-join`).catch(() => {});
    guestJoined = await b
      .waitForFunction(() => window.__evowars?.screen() === 'lobby' && window.__evowars?.mode() === 'p2p-client', undefined, { timeout: 16000 })
      .then(() => true)
      .catch(() => false);
    if (!guestJoined) {
      await b.waitForTimeout(1500);
      // If the card vanished after a failed attempt, refresh the directory scan.
      if (!(await b.locator(`.room-card[data-code="${code}"]`).count().catch(() => 0))) {
        await b.click('.btn-scan-rooms').catch(() => {});
        await b.waitForFunction((c) => !!document.querySelector(`.room-card[data-code="${c}"]`), code, { timeout: 14000 }).catch(() => {});
      }
    }
  }
  check('guest quick-joined public room card into lobby', guestJoined);
  if (!guestJoined) {
    await ctxA.close();
    await ctxB.close();
    return;
  }
  await waitState(a, () => document.querySelectorAll('.player-row').length >= 7, 10000, 'A sees guest');
  await waitState(b, () => document.querySelectorAll('.player-row').length >= 7, 10000, 'B sees 7 roster');
  await a.waitForTimeout(350);
  await b.waitForTimeout(350);
  const hostAfter = await lobbyInfo(a);
  const guestView = await lobbyInfo(b);
  const guestClientView = await b.evaluate(() => ({
    publicBlockHidden: document.querySelector('.setting-public')?.classList.contains('hidden') ?? true,
    toggleDisabled: document.querySelector('.btn-public-toggle')?.disabled ?? false,
    toggleChecked: document.querySelector('.btn-public-toggle')?.getAttribute('aria-checked') ?? '',
    publicState: document.querySelector('.public-state')?.textContent ?? '',
    code: window.__evowars.roomCode(),
  }));
  check(
    'host lobby lists guest + kicks available only for non-host human; Google row intact',
    hostAfter.rows === 7 && hostAfter.names.includes('HostNeon') && hostAfter.names.includes('GuestLink') &&
      hostAfter.googleTags === 1 && hostAfter.avatarImgs === 1 && hostAfter.googleRowAvatarOk && hostAfter.kickCount === 1,
    JSON.stringify(hostAfter),
  );
  check(
    'guest sees host Google avatar/verified tag, public toggle locked on, no kick buttons, same room code',
    guestView.rows === 7 && guestView.names.includes('HostNeon') && guestView.names.includes('GuestLink') &&
      guestView.googleTags === 1 && guestView.avatarImgs === 1 && guestView.googleRowAvatarOk && guestView.googleRowIsHost &&
      guestView.kickCount === 0 && guestView.publicBlockHidden === false && guestClientView.toggleDisabled === true &&
      guestClientView.toggleChecked === 'true' && guestClientView.publicState.includes('Đang mở') && guestClientView.code === code,
    JSON.stringify({ guestView, guestClientView }),
  );
  await shot(a, 'online-host-lobby-with-guest');
  await shot(b, 'online-guest-lobby');

  // 7. Host kicks the guest → guest returns to menu with clear notice; host list back to 6.
  await a.click('.btn-kick');
  const kickedBack = await b
    .waitForFunction(() => window.__evowars?.screen() === 'menu', undefined, { timeout: 10000 })
    .then(() => true)
    .catch(() => false);
  await b.waitForTimeout(500);
  const kickedInfo = await b.evaluate(() => ({
    screen: window.__evowars.screen(),
    status: document.querySelector('.menu-status')?.textContent ?? '',
    statusClass: document.querySelector('.menu-status')?.className ?? '',
    rooms: window.__evowars.publicRooms().length,
    dirStatus: window.__evowars.directoryStatus(),
  }));
  await waitState(a, () => document.querySelectorAll('.player-row').length === 6, 8000, 'A roster back to 6').catch(() => {});
  const hostAfterKick = await lobbyInfo(a);
  check(
    'kick removes guest from lobby and returns them to menu with notice',
    kickedBack && kickedInfo.status === 'Bạn đã bị chủ phòng mời ra khỏi phòng.' && kickedInfo.statusClass.includes('kind-error') &&
      hostAfterKick.rows === 6 && hostAfterKick.kickCount === 0 && !hostAfterKick.names.includes('GuestLink'),
    JSON.stringify({ kickedInfo, hostAfterKick }),
  );
  await shot(b, 'online-guest-kicked');

  // 8. Host turns public off → presence publisher stops.
  await a.click('.btn-public-toggle');
  const presenceOff = await a
    .waitForFunction(() => window.__evowars?.presenceWanted() === false && window.__evowars?.presenceStatus() === 'stopped', undefined, { timeout: 6000 })
    .then(() => true)
    .catch(() => false);
  const pubOffInfo = await a.evaluate(() => ({
    wanted: window.__evowars.presenceWanted(),
    status: window.__evowars.presenceStatus(),
    toggleChecked: document.querySelector('.btn-public-toggle')?.getAttribute('aria-checked'),
    publicState: document.querySelector('.public-state')?.textContent ?? '',
  }));
  check(
    'turning public off stops presence publisher and restores private state',
    presenceOff && pubOffInfo.wanted === false && pubOffInfo.status === 'stopped' && pubOffInfo.toggleChecked === 'false' && pubOffInfo.publicState.includes('Riêng tư'),
    JSON.stringify(pubOffInfo),
  );

  const relevant = errors.filter((e) => !/WebSocket connection|ICE|ERR_|Failed to load resource/i.test(e));
  check('online console clean (excluding browser WS/resource noise)', relevant.length === 0, `all=${errors.length} relevant=${relevant.slice(0, 4).join(' | ')}`);
  if (errors.length) console.log('Online console log:\n' + errors.slice(0, 15).join('\n'));

  await ctxA.close();
  await ctxB.close();
}

// ── Endless Arena 30m (solo + P2P sync + auto-close) ─────────────────────────
const clockToSec = (t) => {
  const m = /^(\d{2}):(\d{2})$/.exec(t ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

async function testEndless(browser) {
  console.log('\n== ENDLESS ARENA 30m (solo + P2P) ==');
  const soloErrors = [];
  const errors = [];

  // ── Part A: solo ──────────────────────────────────────────────────────────
  const ctxS = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctxS.newPage();
  track(page, 'endless-solo', soloErrors);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitState(page, () => window.__evowars?.screen() === 'menu', 15000, 'endless solo menu boot');
  await page.click('.btn-play-solo');
  await waitState(page, () => window.__evowars?.screen() === 'lobby', 8000, 'endless solo lobby');
  await page.waitForTimeout(350);

  const modeBtns = await page.locator('.seg-modes .seg-btn').evaluateAll((els) => els.map((e) => ({ mode: e.dataset.mode, text: e.textContent ?? '', pressed: e.getAttribute('aria-pressed') })));
  check(
    'lobby offers 3 modes incl. Endless Arena 30m (tag MAP MỚI)',
    modeBtns.map((b) => b.mode).join(',') === 'deathmatch,survival,endless' && modeBtns[2].text.includes('Vô Tận 30 Phút') && modeBtns[2].text.includes('MAP MỚI') && modeBtns[2].pressed === 'false',
    JSON.stringify(modeBtns),
  );

  await page.click('.seg-modes .seg-btn[data-mode="endless"]');
  await waitState(page, () => {
    const b = document.querySelector('.seg-modes .seg-btn[data-mode="endless"]');
    const lock = document.querySelector('.duration-lock');
    return !!b && b.classList.contains('active') && b.getAttribute('aria-pressed') === 'true' && !!lock && !lock.classList.contains('hidden');
  }, 8000, 'endless mode selected');
  await page.waitForTimeout(350);
  const lobby = await page.evaluate(() => {
    const block = document.querySelector('.seg-modes')?.parentElement;
    return {
      activeMode: document.querySelector('.seg-modes .seg-btn.active')?.dataset.mode ?? '',
      lockText: document.querySelector('.duration-lock')?.textContent ?? '',
      lockHidden: document.querySelector('.duration-lock')?.classList.contains('hidden') ?? true,
      durChipsHidden: document.querySelector('.chip-grid')?.classList.contains('hidden') ?? false,
      hint: block?.querySelector('.setting-hint')?.textContent ?? '',
    };
  });
  check(
    'selecting Endless locks duration to 30:00 and shows its rules',
    lobby.activeMode === 'endless' && !lobby.lockHidden && lobby.lockText.includes('30:00') && lobby.lockText.includes('30 phút') && lobby.durChipsHidden && lobby.hint.includes('hồi sinh vô hạn sau 2 giây') && lobby.hint.includes('tự đóng'),
    JSON.stringify(lobby),
  );
  await shot(page, 'endless-lobby');

  await page.click('.btn-start');
  await waitState(page, () => window.__evowars?.latestSnapshot()?.stage === 'playing', 18000, 'solo endless playing');
  await page.waitForTimeout(450);
  const startInfo = await page.evaluate(() => {
    const s = window.__evowars;
    const snap = s.latestSnapshot();
    const me = snap.players.find((p) => p.id === s.localId());
    return {
      mode: snap.mode, map: snap.map, duration: snap.duration, timeLeft: snap.timeLeft, stage: snap.stage,
      players: snap.players.length, pickups: snap.pickups.length,
      timer: document.querySelector('.hud-timer')?.textContent ?? '',
      goal: document.querySelector('.hud-goal')?.textContent ?? '',
      stagePill: document.querySelector('.hud-stage-pill')?.textContent ?? '',
      danger: document.querySelector('.hud-timer')?.classList.contains('danger') ?? false,
      me: me ? { tier: me.tier, hp: Math.round(me.hp), maxHp: me.maxHp, alive: me.alive } : null,
    };
  });
  check(
    'Endless starts on its own map: 30:00 timer, dense pickups, endless goal text',
    startInfo.mode === 'endless' && startInfo.map === 'endless' && startInfo.duration === 1800 && startInfo.timeLeft > 1770 && startInfo.timeLeft <= 1800 &&
      startInfo.pickups >= 40 && startInfo.pickups <= 220 && /^(30:00|29:5\d)$/.test(startInfo.timer) && !startInfo.danger &&
      startInfo.goal === 'Hồi sinh vô hạn · Giữ cấp & XP' && startInfo.stagePill.toUpperCase().includes('VÔ TẬN') && startInfo.me?.alive === true,
    JSON.stringify(startInfo),
  );
  await shot(page, 'endless-game');

  // Read the local fighter + death overlay state in one roundtrip.
  const meSnap = () => page.evaluate(() => {
    const s = window.__evowars;
    const snap = s?.latestSnapshot();
    const me = snap?.players?.find((q) => q.id === s.localId());
    const ov = document.querySelector('.death-overlay');
    return {
      alive: me?.alive ?? null, hp: me ? Math.round(me.hp) : null, maxHp: me?.maxHp ?? null,
      tier: me?.tier ?? null, xp: me ? Math.round(me.xp) : null, deaths: me?.deaths ?? null,
      respawnIn: me?.respawnIn ?? null, deadFor: me?.deadFor ?? null, invuln: me?.invuln ?? null,
      stage: snap?.stage ?? null,
      overlay: !!ov && !ov.classList.contains('hidden'),
      title: ov?.querySelector('.death-title')?.textContent ?? '',
      kicker: ov?.querySelector('.death-kicker')?.textContent ?? '',
      count: ov?.querySelector('.death-count')?.textContent ?? '',
      note: ov?.querySelector('.death-note')?.textContent ?? '',
      btn: ov?.querySelector('.death-respawn')?.textContent?.trim() ?? '',
      btnDisabled: ov?.querySelector('.death-respawn')?.disabled ?? null,
      hudTier: document.querySelector('.hud-tier')?.textContent ?? '',
    };
  });

  // Clear bots/pickups for a deterministic arena, then jump to tier 5.
  let xpGranted = false;
  for (let attempt = 0; attempt < 4 && !xpGranted; attempt++) {
    await page.evaluate(() => { window.__evowars.clearBots(); window.__evowars.clearPickups(); });
    await waitState(page, () => {
      const s = window.__evowars;
      const snap = s?.latestSnapshot();
      const p = snap?.players?.find((q) => q.id === s.localId());
      return !!p && p.alive && (snap?.players?.length ?? 0) === 1;
    }, 9000, 'endless solo alone & alive');
    xpGranted = await page.evaluate(() => window.__evowars.grantXp(320));
    if (!xpGranted) await page.waitForTimeout(900);
  }
  const evolved = await page.waitForFunction(() => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.tier >= 4;
  }, undefined, { timeout: 9000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(600);
  const before = await meSnap();
  check(
    'endless: grantXp evolves to tier 5+ and clearing leaves a deterministic 1-fighter arena',
    xpGranted && evolved && before.tier >= 4 && before.tier < FINAL_TIER && before.maxHp === EVO_HP[before.tier] && before.xp >= 320 && before.alive === true && before.hudTier.includes(EVO_NAMES[before.tier]),
    JSON.stringify({ xpGranted, evolved, before }),
  );

  // Death #1 — automatic respawn after 2s, keeping tier/XP/hp.
  const killed1 = await page.evaluate(() => window.__evowars.kill());
  await waitState(page, () => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.alive === false;
  }, 6000, 'endless death #1');
  await page.waitForTimeout(250);
  const dead1 = await meSnap();
  check(
    'endless death: kill() drops player, match stays playing, overlay shows auto-respawn (2.0s) + keep XP/tier',
    killed1 && dead1.alive === false && dead1.stage === 'playing' && dead1.overlay && dead1.title === 'ĐÃ GỤC NGÃ' && dead1.kicker === 'TRỞ LẠI ĐẤU TRƯỜNG' &&
      dead1.note.includes('Không mất XP hay cấp tiến hóa') && dead1.note.includes('2.0s') && dead1.note.includes('1.5s') && dead1.count.startsWith('Hồi sinh sau ') &&
      dead1.btn.length > 0 && dead1.respawnIn > 0 && dead1.respawnIn <= 2.05,
    JSON.stringify({ killed1, ...dead1 }),
  );
  await shot(page, 'endless-death');
  const alive1 = await page.waitForFunction(() => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.alive === true;
  }, undefined, { timeout: 15000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(200);
  const after1 = await meSnap();
  check(
    'endless respawn #1 (auto): full HP + spawn invulnerability, tier & XP preserved',
    alive1 && after1.alive && after1.hp === after1.maxHp && after1.invuln === true && after1.tier === before.tier && after1.xp === before.xp && after1.maxHp === before.maxHp && after1.deaths === 1 && !after1.overlay && after1.stage === 'playing',
    JSON.stringify(after1),
  );

  // Death #2 — "Hồi sinh ngay" button is enabled after 0.25s and respawns before the 2s timer.
  const killed2 = await page.evaluate(() => window.__evowars.kill());
  await waitState(page, () => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    const btn = document.querySelector('.death-overlay:not(.hidden) .death-respawn');
    return !!p && p.alive === false && p.deadFor >= 0.28 && p.respawnIn > 0.9 && !!btn && !btn.disabled;
  }, 6000, 'endless death #2 ready for early respawn');
  const dead2 = await meSnap();
  await page.click('.death-overlay:not(.hidden) .death-respawn');
  const alive2 = await page.waitForFunction(() => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.alive === true;
  }, undefined, { timeout: 6000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(150);
  const after2 = await meSnap();
  check(
    'endless respawn #2: early "Hồi sinh ngay" button returns player before the 2s timer, keeping tier/XP',
    killed2 && dead2.btn === 'Hồi sinh ngay' && dead2.btnDisabled === false && dead2.respawnIn > 0.5 && alive2 && after2.alive && after2.hp === after2.maxHp && after2.tier === before.tier && after2.xp === before.xp && after2.deaths === 2 && !after2.overlay,
    JSON.stringify({ killed2, dead2: { count: dead2.count, btn: dead2.btn, btnDisabled: dead2.btnDisabled, respawnIn: dead2.respawnIn }, alive2, after2 }),
  );

  // Death #3 — automatic respawn again (repeated respawns in the same endless match).
  const killed3 = await page.evaluate(() => window.__evowars.kill());
  await waitState(page, () => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.alive === false;
  }, 6000, 'endless death #3');
  const alive3 = await page.waitForFunction(() => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.alive === true && p.hp === p.maxHp;
  }, undefined, { timeout: 15000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(150);
  const after3 = await meSnap();
  check(
    `endless respawn #3 (auto again): repeated automatic respawns keep tier ${before.tier + 1} / XP`,
    killed3 && alive3 && after3.alive && after3.hp === after3.maxHp && after3.tier === before.tier && after3.xp === before.xp && after3.deaths === 3 && after3.invuln === true && !after3.overlay,
    JSON.stringify(after3),
  );

  // Short timer override (dev hook, host-local) → danger HUD → results → auto-close.
  const setOk = await page.evaluate(() => window.__evowars.setTimeLeft(6));
  await waitState(page, () => {
    const t = window.__evowars?.latestSnapshot()?.timeLeft;
    return typeof t === 'number' && t <= 6 && t > 0;
  }, 5000, 'endless short timer');
  await page.waitForTimeout(350);
  const near = await page.evaluate(() => ({
    timeLeft: window.__evowars.latestSnapshot()?.timeLeft ?? null,
    timer: document.querySelector('.hud-timer')?.textContent ?? '',
    danger: document.querySelector('.hud-timer')?.classList.contains('danger') ?? false,
    stage: window.__evowars.latestSnapshot()?.stage ?? null,
  }));
  check(
    'endless: timer override drives the HUD clock into the red danger zone (≤ 60s)',
    setOk && near.stage === 'playing' && near.timeLeft > 0 && near.timeLeft <= 6 && /^00:0[1-6]$/.test(near.timer) && near.danger === true,
    JSON.stringify(near),
  );
  await shot(page, 'endless-lastsecs');

  const resultsShown = await page.waitForFunction(() => !!document.querySelector('#results-overlay:not(.hidden)'), undefined, { timeout: 20000 }).then(() => true).catch(() => false);
  if (!resultsShown) throw new Error('endless results overlay did not appear at 00:00');
  await page.waitForTimeout(500);
  const res = await page.evaluate(() => {
    const r = document.querySelector('#results-overlay');
    const row = r?.querySelector('.results-row');
    const cells = Array.from(row?.querySelectorAll('td') ?? []).map((td) => td.textContent?.replace(/\s+/g, ' ').trim() ?? '');
    return {
      classes: r?.className ?? '',
      kicker: r?.querySelector('.modal-kicker')?.textContent ?? '',
      title: r?.querySelector('.results-title')?.textContent ?? '',
      sub: r?.querySelector('.results-sub')?.textContent ?? '',
      heads: Array.from(r?.querySelectorAll('.results-table th') ?? []).map((t) => t.textContent?.trim() ?? ''),
      rows: r?.querySelectorAll('.results-row').length ?? 0,
      cells,
      isLocal: !!row?.classList.contains('is-local'),
      note: r?.querySelector('.results-endless-note')?.textContent ?? '',
      noteVisible: !!r?.querySelector('.results-endless-note:not(.hidden)'),
      count: r?.querySelector('.results-count-text')?.textContent ?? '',
      hostActionsVisible: !!r?.querySelector('.results-actions:not(.hidden)'),
      guestNoteVisible: !!r?.querySelector('.results-guest-note:not(.hidden)'),
      podium: r?.querySelectorAll('.podium-col').length ?? 0,
      stage: window.__evowars.latestSnapshot()?.stage ?? null,
      snapTimeLeft: window.__evowars.latestSnapshot()?.timeLeft ?? null,
    };
  });
  const tierName = EVO_NAMES[before.tier];
  check(
    'endless results: final summary (rank, form, kills, respawns, playtime, score) auto-shown at 00:00',
    res.classes.includes('results-endless') && res.kicker.includes('VÔ TẬN 30 PHÚT') && res.kicker.includes('TỔNG KẾT') && res.title === 'NHÀ VÔ ĐỊCH VÔ TẬN!' &&
      res.rows === 1 && res.isLocal && res.heads.join('|') === '#|Chiến binh|Cấp tiến hóa|Kill|Hồi sinh|Thời gian|Điểm' &&
      res.cells[0] === '#1' && res.cells[1].includes('BẠN') && res.cells[2] === `Cấp ${before.tier + 1} · ${tierName}` && res.cells[3] === '0' && res.cells[4] === '3' && res.cells[5] === '30:00' &&
      res.podium >= 1 && res.stage === 'ended' && res.snapTimeLeft === 0,
    JSON.stringify(res),
  );
  check(
    'endless results: summary line + auto-close countdown/note shown, normal lobby buttons hidden',
    res.sub.includes('3 lần hồi sinh') && res.sub.includes('Thời gian 30:00') && res.sub.includes(tierName) && res.noteVisible && res.note.includes('tự đóng') &&
      /^Phòng sẽ tự đóng sau [1-6]s$/.test(res.count) && res.hostActionsVisible === false && res.guestNoteVisible === false,
    JSON.stringify({ sub: res.sub, note: res.note, count: res.count, hostActionsVisible: res.hostActionsVisible, guestNoteVisible: res.guestNoteVisible }),
  );
  await shot(page, 'endless-results');

  const closedMenu = await page.waitForFunction(() => window.__evowars?.screen() === 'menu', undefined, { timeout: 25000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(600);
  const end = await page.evaluate(() => ({
    screen: window.__evowars.screen(),
    mode: window.__evowars.mode(),
    toasts: Array.from(document.querySelectorAll('.toast')).map((t) => t.textContent ?? ''),
    resultsHidden: document.querySelector('#results-overlay')?.classList.contains('hidden') ?? false,
    menuVisible: !document.querySelector('#menu-screen')?.classList.contains('hidden'),
    stage: window.__evowars.latestSnapshot()?.stage ?? null,
  }));
  check(
    'endless auto-close: after the results countdown the room closes itself and returns to menu with a notice',
    closedMenu && end.screen === 'menu' && end.mode === null && end.toasts.some((t) => t.includes('Phòng đã đóng do hết 30 phút')) && end.resultsHidden && end.menuVisible && end.stage === null,
    JSON.stringify(end),
  );
  await shot(page, 'endless-closed');
  check('endless solo console clean', soloErrors.length === 0, soloErrors.slice(0, 5).join(' | '));
  await ctxS.close();

  // ── Part B: P2P 2 contexts (host-authoritative endless) ───────────────────
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  track(a, 'endless-host', errors);
  track(b, 'endless-guest', errors);
  await a.goto(BASE, { waitUntil: 'domcontentloaded' });
  await b.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitState(a, () => window.__evowars?.screen() === 'menu', 15000, 'endless host menu');
  await waitState(b, () => window.__evowars?.screen() === 'menu', 15000, 'endless guest menu');
  const NAME_SEL = 'input[aria-label="Tên hiển thị"]';
  await a.fill(NAME_SEL, 'HostEndless').catch(() => {});
  await b.fill(NAME_SEL, 'GuestEndless').catch(() => {});

  await a.click('.btn-create');
  await waitState(a, () => window.__evowars?.screen() === 'lobby' && window.__evowars?.roomCode()?.length === 5, 25000, 'endless host room created');
  const code = await a.evaluate(() => window.__evowars.roomCode());
  check('endless host created 5-char room code', /^[A-HJ-NP-Z2-9]{5}$/.test(code), `code=${code}`);

  // Host picks Endless before the guest joins; the choice must sync to the guest lobby.
  await a.click('.seg-modes .seg-btn[data-mode="endless"]');
  await waitState(a, () => document.querySelector('.seg-modes .seg-btn[data-mode="endless"]')?.classList.contains('active') && !document.querySelector('.duration-lock')?.classList.contains('hidden'), 8000, 'host endless selected');

  await b.fill(NAME_SEL, 'GuestEndless').catch(() => {});
  await b.fill('.code-input', code).catch(() => {});
  let joined = false;
  for (let attempt = 0; attempt < 3 && !joined; attempt++) {
    await b.click('.btn-join').catch(() => {});
    joined = await b.waitForFunction(() => window.__evowars?.screen() === 'lobby' && window.__evowars?.mode() === 'p2p-client', undefined, { timeout: 16000 }).then(() => true).catch(() => false);
    if (!joined) {
      await b.waitForTimeout(1500);
      await b.fill(NAME_SEL, 'GuestEndless').catch(() => {});
    }
  }
  if (!joined) throw new Error('endless guest joined lobby (3 attempts)');
  await waitState(a, () => document.querySelectorAll('.player-row').length >= 2, 10000, 'host sees endless guest');
  await waitState(b, () => document.querySelectorAll('.player-row').length >= 2, 10000, 'guest sees endless host');
  await b.waitForTimeout(400);
  const guestLobby = await b.evaluate(() => {
    const block = document.querySelector('.seg-modes')?.parentElement;
    const btns = Array.from(document.querySelectorAll('.seg-modes .seg-btn'));
    return {
      activeMode: document.querySelector('.seg-modes .seg-btn.active')?.dataset.mode ?? '',
      lockVisible: !document.querySelector('.duration-lock')?.classList.contains('hidden'),
      lockText: document.querySelector('.duration-lock')?.textContent ?? '',
      allModeBtnsDisabled: btns.length === 3 && btns.every((x) => x.disabled),
      durChipsHidden: document.querySelector('.chip-grid')?.classList.contains('hidden') ?? false,
      hint: block?.querySelector('.setting-hint')?.textContent ?? '',
    };
  });
  check(
    'guest lobby mirrors host Endless choice (locked 30:00, mode controls disabled, rules shown)',
    guestLobby.activeMode === 'endless' && guestLobby.lockVisible && guestLobby.lockText.includes('30:00') && guestLobby.allModeBtnsDisabled && guestLobby.durChipsHidden && guestLobby.hint.includes('tự đóng'),
    JSON.stringify(guestLobby),
  );
  await shot(b, 'p2p-endless-guest-lobby');

  await a.click('.btn-start');
  await waitState(a, () => window.__evowars?.latestSnapshot()?.stage === 'playing', 18000, 'endless host playing');
  await waitState(b, () => window.__evowars?.latestSnapshot()?.stage === 'playing', 18000, 'endless guest playing');
  await a.waitForTimeout(600);
  await a.evaluate(() => { window.__evowars.clearBots(); window.__evowars.clearPickups(); });
  await waitState(a, () => window.__evowars.latestSnapshot()?.players?.length === 2, 6000, 'endless host arena cleaned');
  await waitState(b, () => window.__evowars.latestSnapshot()?.players?.length === 2, 6000, 'endless guest sees 2 fighters');

  // Give host some XP deterministically so the final ranking (kills 0-0) is host #1 / guest #2.
  let hostGranted = false;
  for (let attempt = 0; attempt < 4 && !hostGranted; attempt++) {
    await a.evaluate(() => { window.__evowars.clearBots(); window.__evowars.clearPickups(); });
    await waitState(a, () => {
      const s = window.__evowars;
      const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
      return !!p && p.alive;
    }, 6000, 'endless host alive for xp');
    hostGranted = await a.evaluate(() => window.__evowars.grantXp(260));
    if (!hostGranted) await a.waitForTimeout(1000);
  }
  const hostEvolved = await a.waitForFunction(() => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.tier >= 4;
  }, undefined, { timeout: 9000 }).then(() => true).catch(() => false);
  check('P2P endless: host reaches tier 5+ after XP grant (ranking seed)', hostGranted && hostEvolved, `granted=${hostGranted}`);

  const syncFn = (p) => p.evaluate(() => {
    const s = window.__evowars;
    const snap = s.latestSnapshot();
    const me = snap?.players?.find((q) => q.id === s.localId());
    return {
      mode: snap?.mode ?? null, map: snap?.map ?? null, duration: snap?.duration ?? null,
      timeLeft: snap?.timeLeft ?? null, stage: snap?.stage ?? null,
      timer: document.querySelector('.hud-timer')?.textContent ?? '',
      goal: document.querySelector('.hud-goal')?.textContent ?? '',
      stagePill: document.querySelector('.hud-stage-pill')?.textContent ?? '',
      players: snap?.players?.length ?? 0,
      me: me ? { id: me.id, tier: me.tier, xp: Math.round(me.xp), maxHp: me.maxHp, hp: Math.round(me.hp), alive: me.alive, deaths: me.deaths, respawnIn: me.respawnIn } : null,
    };
  });
  const syncA = await syncFn(a);
  const syncB = await syncFn(b);
  const tA = clockToSec(syncA.timer);
  const tB = clockToSec(syncB.timer);
  check(
    'P2P endless: both peers on the endless map with 30-min duration, synced clock & goal (guest does not count independently)',
    syncA.mode === 'endless' && syncB.mode === 'endless' && syncA.map === 'endless' && syncB.map === 'endless' && syncA.duration === 1800 && syncB.duration === 1800 &&
      syncA.stage === 'playing' && syncB.stage === 'playing' && syncA.players === 2 && syncB.players === 2 && syncA.me?.tier >= 4 &&
      Math.abs(syncA.timeLeft - syncB.timeLeft) < 2.5 && Number.isFinite(tA) && Number.isFinite(tB) && Math.abs(tA - tB) <= 1 && tA >= 1700 && tA <= 1800 && tB >= 1700 && tB <= 1800 && Math.abs(tA - syncA.timeLeft) <= 2 && Math.abs(tB - syncB.timeLeft) <= 2 &&
      syncA.goal === 'Hồi sinh vô hạn · Giữ cấp & XP' && syncB.goal === syncA.goal && syncA.stagePill === syncB.stagePill && syncA.stagePill.includes('VÔ TẬN'),
    JSON.stringify({ A: { ...syncA, me: undefined }, B: { ...syncB, me: undefined }, tA, tB }),
  );
  await shot(b, 'p2p-endless-guest-game');

  // Host kills guest (no killer credit) → guest overlay → auto-respawn synced back to host.
  const guestId = await b.evaluate(() => window.__evowars.localId());
  const killedG = await a.evaluate((id) => window.__evowars.kill(id), guestId);
  await waitState(b, () => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.alive === false;
  }, 6000, 'guest killed in endless');
  const hostSeesDead = await a.waitForFunction((id) => {
    const p = window.__evowars.latestSnapshot()?.players?.find((q) => q.id === id);
    return !!p && p.alive === false;
  }, guestId, { timeout: 6000 }).then(() => true).catch(() => false);
  await b.waitForTimeout(250);
  const guestDead = await b.evaluate(() => {
    const s = window.__evowars;
    const snap = s.latestSnapshot();
    const me = snap?.players?.find((q) => q.id === s.localId());
    const ov = document.querySelector('.death-overlay');
    return {
      alive: me?.alive ?? null, respawnIn: me?.respawnIn ?? null, deaths: me?.deaths ?? null, stage: snap?.stage ?? null,
      overlay: !!ov && !ov.classList.contains('hidden'),
      title: ov?.querySelector('.death-title')?.textContent ?? '',
      note: ov?.querySelector('.death-note')?.textContent ?? '',
    };
  });
  check(
    'P2P endless: host-authoritative kill syncs to guest (death overlay + 2s respawn countdown, match keeps playing)',
    killedG && hostSeesDead && guestDead.alive === false && guestDead.overlay && guestDead.title === 'ĐÃ GỤC NGÃ' && guestDead.note.includes('Không mất XP hay cấp tiến hóa') && guestDead.respawnIn > 0 && guestDead.respawnIn <= 2.05 && guestDead.stage === 'playing' && guestDead.deaths === 1,
    JSON.stringify({ killedG, hostSeesDead, guestDead }),
  );
  await shot(b, 'p2p-endless-guest-dead');

  const guestRespawned = await b.waitForFunction(() => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.alive === true && p.hp === p.maxHp;
  }, undefined, { timeout: 15000 }).then(() => true).catch(() => false);
  const hostSeesAlive = await a.waitForFunction((id) => {
    const p = window.__evowars.latestSnapshot()?.players?.find((q) => q.id === id);
    return !!p && p.alive === true && p.hp === p.maxHp && p.deaths === 1;
  }, guestId, { timeout: 8000 }).then(() => true).catch(() => false);
  check('P2P endless: guest auto-respawns at full HP after 2s and host snapshot confirms it', guestRespawned && hostSeesAlive, JSON.stringify({ guestRespawned, hostSeesAlive }));

  // Host overrides timer to 9s; guest HUD must jump to 00:0x red danger from snapshots alone.
  const setT = await a.evaluate(() => window.__evowars.setTimeLeft(9));
  await waitState(a, () => {
    const t = window.__evowars.latestSnapshot()?.timeLeft;
    return typeof t === 'number' && t <= 9 && t > 0;
  }, 5000, 'host short timer');
  await waitState(b, () => {
    const s = window.__evowars;
    const t = s?.latestSnapshot()?.timeLeft;
    const timer = document.querySelector('.hud-timer')?.textContent ?? '';
    return typeof t === 'number' && t <= 9 && t > 0 && /^00:0\d$/.test(timer) && document.querySelector('.hud-timer')?.classList.contains('danger') === true;
  }, 5000, 'guest synced short timer + danger HUD');
  const nearFn = (p) => p.evaluate(() => ({
    timeLeft: window.__evowars.latestSnapshot()?.timeLeft ?? null,
    timer: document.querySelector('.hud-timer')?.textContent ?? '',
    danger: document.querySelector('.hud-timer')?.classList.contains('danger') ?? false,
    stage: window.__evowars.latestSnapshot()?.stage ?? null,
  }));
  const nearA = await nearFn(a);
  const nearB = await nearFn(b);
  check(
    'P2P endless: host timer override syncs to guest HUD (00:0x red danger, no independent client countdown)',
    setT && nearA.stage === 'playing' && nearB.stage === 'playing' && nearA.timeLeft > 0 && nearA.timeLeft <= 9 && nearB.timeLeft > 0 && nearB.timeLeft <= 9 &&
      Math.abs(nearA.timeLeft - nearB.timeLeft) < 2 && /^00:0\d$/.test(nearA.timer) && /^00:0\d$/.test(nearB.timer) && Math.abs(clockToSec(nearA.timer) - clockToSec(nearB.timer)) <= 1 && nearA.danger && nearB.danger,
    JSON.stringify({ nearA, nearB }),
  );
  await shot(b, 'p2p-endless-guest-lastsecs');

  const resShownB = await b.waitForFunction(() => !!document.querySelector('#results-overlay:not(.hidden)'), undefined, { timeout: 25000 }).then(() => true).catch(() => false);
  const resShownA = await a.waitForFunction(() => !!document.querySelector('#results-overlay:not(.hidden)'), undefined, { timeout: 10000 }).then(() => true).catch(() => false);
  if (!resShownA || !resShownB) throw new Error(`endless results overlay missing (host=${resShownA} guest=${resShownB})`);
  await b.waitForTimeout(500);
  const readRes = (p) => p.evaluate(() => {
    const r = document.querySelector('#results-overlay');
    const rows = Array.from(r?.querySelectorAll('.results-row') ?? []);
    const local = r?.querySelector('.results-row.is-local');
    const cells = (row) => Array.from(row?.querySelectorAll('td') ?? []).map((td) => td.textContent?.replace(/\s+/g, ' ').trim() ?? '');
    return {
      classes: r?.className ?? '',
      title: r?.querySelector('.results-title')?.textContent ?? '',
      sub: r?.querySelector('.results-sub')?.textContent ?? '',
      heads: Array.from(r?.querySelectorAll('.results-table th') ?? []).map((t) => t.textContent?.trim() ?? ''),
      rows: rows.length,
      rankOrder: rows.map((row) => row.querySelector('.res-name-text')?.textContent ?? ''),
      localCells: cells(local),
      hostActionsVisible: !!r?.querySelector('.results-actions:not(.hidden)'),
      guestNoteVisible: !!r?.querySelector('.results-guest-note:not(.hidden)'),
      noteVisible: !!r?.querySelector('.results-endless-note:not(.hidden)'),
      note: r?.querySelector('.results-endless-note')?.textContent ?? '',
      count: r?.querySelector('.results-count-text')?.textContent ?? '',
      stage: window.__evowars.latestSnapshot()?.stage ?? null,
    };
  });
  const resA = await readRes(a);
  const resB = await readRes(b);
  const guestRowOk = resB.localCells[0] === '#2' && resB.localCells[1].includes('GuestEndless') && resB.localCells[1].includes('BẠN') && resB.localCells[2] === 'Cấp 1 · Neon Sprite' && resB.localCells[3] === '0' && resB.localCells[4] === '1' && resB.localCells[5] === '30:00';
  const hostRowOk = resA.localCells[0] === '#1' && resA.localCells[1].includes('HostEndless') && resA.localCells[4] === '0' && resA.localCells[5] === '30:00';
  check(
    'P2P endless results: identical 2-player summary on host & guest (host #1 / guest #2, respawns, playtime 30:00)',
    resA.classes.includes('results-endless') && resB.classes.includes('results-endless') && resA.title === 'NHÀ VÔ ĐỊCH VÔ TẬN!' && resB.title === 'HẠNG #2' && resA.rows === 2 && resB.rows === 2 &&
      resA.rankOrder.join(',') === resB.rankOrder.join(',') && resA.heads.join('|') === '#|Chiến binh|Cấp tiến hóa|Kill|Hồi sinh|Thời gian|Điểm' && resB.heads.join('|') === resA.heads.join('|') && hostRowOk && guestRowOk &&
      resB.noteVisible && resB.note.includes('tự đóng') && /^Phòng sẽ tự đóng sau [1-6]s$/.test(resB.count) && /^Phòng sẽ tự đóng sau [1-6]s$/.test(resA.count) &&
      resA.hostActionsVisible === false && resB.hostActionsVisible === false && resB.guestNoteVisible === false && resA.stage === 'ended' && resB.stage === 'ended',
    JSON.stringify({ resA, resB }),
  );
  await shot(b, 'p2p-endless-guest-results');
  await shot(a, 'p2p-endless-host-results');

  const closeB = await b.waitForFunction(() => window.__evowars?.screen() === 'menu', undefined, { timeout: 30000 }).then(() => true).catch(() => false);
  const closeA = await a.waitForFunction(() => window.__evowars?.screen() === 'menu', undefined, { timeout: 10000 }).then(() => true).catch(() => false);
  await b.waitForTimeout(600);
  const endRead = (p) => p.evaluate(() => ({
    screen: window.__evowars.screen(), mode: window.__evowars.mode(),
    toasts: Array.from(document.querySelectorAll('.toast')).map((t) => t.textContent ?? ''),
    resultsHidden: document.querySelector('#results-overlay')?.classList.contains('hidden') ?? false,
    menuVisible: !document.querySelector('#menu-screen')?.classList.contains('hidden'),
    stage: window.__evowars.latestSnapshot()?.stage ?? null,
    code: window.__evowars.roomCode(),
  }));
  const endA = await endRead(a);
  const endB = await endRead(b);
  const closedOk = (e) => e.screen === 'menu' && e.mode === null && e.toasts.some((t) => t.includes('Phòng đã đóng do hết 30 phút')) && e.resultsHidden && e.menuVisible && e.stage === null && e.code === '';
  check('P2P endless auto-close: both host & guest cleanly disconnect to menu with the 30-minute room-closed notice', closeA && closeB && closedOk(endA) && closedOk(endB), JSON.stringify({ closeA, closeB, endA, endB }));
  await shot(b, 'p2p-endless-guest-closed');
  await shot(a, 'p2p-endless-host-closed');

  const relevant = errors.filter((e) => !/peer-unavailable|Could not connect|WebSocket connection|ICE|ERR_|Failed to load resource/i.test(e));
  check('endless P2P console clean (excluding expected disconnect noise)', relevant.length === 0, `all=${errors.length} relevant=${relevant.slice(0, 4).join(' | ')}`);
  if (errors.length) console.log('Endless P2P console log:\n' + errors.slice(0, 15).join('\n'));
  await ctxA.close();
  await ctxB.close();
}

const browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  if (mode === 'all' || mode === 'solo') await testSolo(browser);
  if (mode === 'all' || mode === 'mobile') await testMobile(browser);
  if (mode === 'all' || mode === 'evolve') await testEvolution(browser);
  if (mode === 'all' || mode === 'p2p') await testP2P(browser);
  if (mode === 'all' || mode === 'online') await testOnline(browser);
  if (mode === 'all' || mode === 'endless') await testEndless(browser);
} catch (e) {
  failures++;
  console.error('TEST CRASH:', e.message);
} finally {
  await browser.close();
}
console.log(`\n== SUMMARY: ${results.filter((r) => r.startsWith('PASS')).length} passed, ${failures} failed ==`);
if (failures) console.log(results.filter((r) => r.startsWith('FAIL')).join('\n'));
process.exit(failures ? 1 : 0);
