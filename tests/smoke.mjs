/**
 * End-to-end smoke test for EvoWars: Neon Arena.
 * Usage: node tests/smoke.mjs [solo|mobile|evolve|p2p|results|all]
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
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitState(page, () => window.__evowars?.screen() === 'menu', 15000, 'menu boot');
  await page.waitForTimeout(700);
  await shot(page, 'mobile-menu');
  const mOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('mobile menu no horizontal overflow', mOverflow <= 1, `overflow=${mOverflow}`);

  await page.click('.btn-play-solo');
  await waitState(page, () => window.__evowars?.screen() === 'lobby', 8000, 'lobby');
  await page.waitForTimeout(350);
  await shot(page, 'mobile-lobby');
  const lOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('mobile lobby no horizontal overflow', lOverflow <= 1, `overflow=${lOverflow}`);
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
  // Mobile portrait is rotated 90° (.force-landscape): lobby scrolls in local landscape space,
  // so bring the start button into view before checking that it's reachable & tappable.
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
    return {
      left, center, lb, atk, dash,
      touchHidden: document.querySelector('#touch-controls')?.classList.contains('hidden') ?? true,
      overlapLbAtk: overlap(lb, atk),
      overlapLbDash: overlap(lb, dash),
      overlapLeftCenter: overlap(left, center),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      vw: window.innerWidth, vh: window.innerHeight,
    };
  });
  check('touch controls visible in mobile game', layout.touchHidden === false);
  check('mobile portrait: leaderboard clear of action buttons', !layout.overlapLbAtk && !layout.overlapLbDash, `lb=${JSON.stringify(layout.lb)} atk=${JSON.stringify(layout.atk)} dash=${JSON.stringify(layout.dash)}`);
  check('mobile portrait: HUD panels do not overlap', !layout.overlapLeftCenter, `left=${JSON.stringify(layout.left)} center=${JSON.stringify(layout.center)}`);
  check('mobile portrait: no horizontal overflow', layout.overflow <= 1, `overflow=${layout.overflow}`);

  // Real multi-touch through CDP: thumb 1 on joystick (left), thumb 2 holds attack.
  const cdp = await ctx.newCDPSession(page);
  const s0 = await readState(page);
  const atk = layout.atk;
  const dash = layout.dash;
  const ax = atk.x + atk.w / 2;
  const ay = atk.y + atk.h / 2;
  const dx = dash.x + dash.w / 2;
  const dy = dash.y + dash.h / 2;
  // Mobile portrait bị xoay cưỡng bức 90° (.force-landscape): quy đổi toạ độ local → màn hình.
  // screenX = vw - localY, screenY = localX (local W = innerHeight = 844, H = innerWidth = 390).
  const land0 = await page.evaluate(() => document.querySelector('#game-root')?.classList.contains('force-landscape') ?? false);
  check('mobile portrait forces landscape rotation', land0 === true);
  const toScreen = (lx, ly) => page.evaluate(([x, y]) => {
    const forced = document.querySelector('#game-root')?.classList.contains('force-landscape');
    return forced ? { x: window.innerWidth - y, y: x } : { x, y };
  }, [lx, ly]);
  const joyStart = await toScreen(160, 300);
  const joyMoved = await toScreen(212, 296);
  const jx = joyStart.x;
  const jy = joyStart.y;
  const tp = (x, y, id) => ({ x, y, id, radiusX: 12, radiusY: 12, force: 1 });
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
    return { lb, atk, dash, left, center, overlapLbAtk: overlap(lb, atk), overlapLbDash: overlap(lb, dash), overlapLeftCenter: overlap(left, center), overflow: document.documentElement.scrollWidth - window.innerWidth, vh: innerHeight };
  });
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

  check('mobile console clean', errors.length === 0, errors.slice(0, 5).join(' | '));
  await ctx.close();
}

// ── Evolution (chibi 12-tier visuals + scaling) ─────────────────────────────
const EVO_NAMES = [
  'Imp', 'Cat Spirit', 'Bunny Warrior', 'Chibi Knight', 'Shadow Assassin', 'Chibi Samurai',
  'Cloud Sage', 'Holy Knight', 'Chibi Reaper', 'Baby Dragon', 'Phoenix Angel', 'Neon God',
];
const EVO_XP = [0, 60, 150, 280, 460, 700, 1020, 1440, 1990, 2690, 3590, 4740];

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
  console.log('\n== EVOLUTION (chibi 12-tier forms, desktop 1280x720) ==');
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  track(page, 'evolve', errors);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitState(page, () => window.__evowars?.screen() === 'menu', 15000, 'menu boot');
  await page.waitForTimeout(500);

  // Menu roster shows all 12 chibi forms.
  const itemTitles = await page.locator('.evo-item').evaluateAll((els) => els.map((e) => e.getAttribute('title') ?? ''));
  const stripText = await page.locator('.evo-strip').innerText().catch(() => '');
  check('menu evolution strip lists 12 forms', itemTitles.length === 12 && EVO_NAMES.every((n) => itemTitles.some((t) => t.includes(n))), `items=${itemTitles.length}`);
  check('menu evolution strip bookends Imp → Neon God', stripText.includes('Imp → Neon God') && itemTitles[0]?.includes('Imp') && itemTitles[11]?.includes('Neon God'));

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
  check('starts as tier 1 Imp (scale 1.0, HP 100)', base.tier === 0 && base.scale === 1 && base.maxHp === 100 && base.hudTier.includes('Imp'), JSON.stringify(base));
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
      granted && reached && settled && st.tier === i && st.hudTier.includes(EVO_NAMES[i]) && st.scale > before.scale && st.maxHp > before.maxHp && st.zoom < before.zoom - 0.003,
      JSON.stringify({ scale: st.scale, maxHp: st.maxHp, zoom: +st.zoom.toFixed(3), hud: st.hudTier, settled }),
    );
    journey.push(st);
  }
  const scalesMono = journey.every((s, i) => i === 0 || s.scale > journey[i - 1].scale);
  const hpMono = journey.every((s, i) => i === 0 || s.maxHp > journey[i - 1].maxHp);
  const zoomMono = journey.every((s, i) => i === 0 || s.zoom < journey[i - 1].zoom);
  check('scale & maxHp strictly rise tier 1→5', scalesMono && hpMono, journey.map((s) => `${s.scale}/${s.maxHp}`).join(' '));
  check('camera zooms out smoothly tier 1→5', zoomMono && zoom1 - journey[4].zoom > 0.05, `zoom ${zoom1.toFixed(3)} → ${journey[4].zoom.toFixed(3)}`);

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
  const jumpGrant = EVO_XP[7] - preJump.xp + 4;
  await page.evaluate((d) => window.__evowars.grantXp(d), jumpGrant);
  const jumpReached = await page.waitForFunction(() => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.tier >= 7 && (p.evolveT ?? 0) > 0;
  }, undefined, { timeout: 6000 }).then(() => true).catch(() => false);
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
  const settled8 = await waitEvoSettled(page, 7);
  const t8 = await readEvo(page);
  const jumpEvents = jumpEvs.filter((e) => e.e === 'evolve');
  const jumpShocks = jumpEvs.filter((e) => e.e === 'shock' && e.kind === 'evolve');
  check(
    'multi-level jump emits ONE merged evolve event (tier 5 → 8, merged 3)',
    jumpReached && jumpEvents.length === 1 && jumpEvents[0].fromTier === 4 && jumpEvents[0].tier === 7 && jumpEvents[0].merged === 3 && jumpShocks.length >= 1,
    JSON.stringify({ evolves: jumpEvents, shocks: jumpShocks.length }),
  );
  check('merged jump reaches Holy Knight with banner/toast at highest form', settled8 && t8.tier === 7 && t8.scale === 1.75 && t8.maxHp === 410 && t8.hudTier.includes('Holy Knight') && jumpNow.toasts.some((x) => x.includes('Holy Knight')) && jumpNow.bannerMain.includes('Holy Knight'), JSON.stringify({ t8, jumpNow }));
  await shot(page, 'evolve-tier8-full');

  // Final form: Neon God (tier 12) with larger scale / HP / widest slash and max zoom-out.
  const preMax = await readEvo(page);
  await page.evaluate((d) => window.__evowars.grantXp(d), EVO_XP[11] - preMax.xp + 4);
  const reached12 = await page.waitForFunction(() => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.tier >= 11;
  }, undefined, { timeout: 8000 }).then(() => true).catch(() => false);
  const settled12 = await waitEvoSettled(page, 11);
  const t12 = await readEvo(page);
  check('reaches final form Neon God (scale 2.2, HP 860, HUD Neon God)', reached12 && settled12 && t12.tier === 11 && t12.scale === 2.2 && t12.maxHp === 860 && t12.hudTier.includes('Neon God'), JSON.stringify(t12));
  check('final form zooms camera out further than tier 8', t12.zoom < t8.zoom - 0.02, `t8=${t8.zoom.toFixed(3)} t12=${t12.zoom.toFixed(3)}`);
  await page.mouse.move(640 + 220, 360 + 30, { steps: 3 });
  await page.waitForTimeout(150);
  const slashes12 = await collectLocalSlashes(page, 2400);
  await page.waitForTimeout(400);
  const slash12 = slashes12.find((s) => s.tier === 11) ?? slashes12[0] ?? null;
  check('tier-12 slash is wider/longer than tier-5', !!slash5 && !!slash12 && slash12.range > slash5.range && slash12.arc > slash5.arc, `t5=${JSON.stringify(slash5)} t12=${JSON.stringify(slash12)}`);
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
  check('HUD shows final form label + XP bar label', hudAfter.hudTier.includes('Neon God') && hudAfter.hudTier.includes('Cấp 12') && hudAfter.xpLabel.includes('XP'), JSON.stringify(hudAfter));
  await shot(page, 'evolve-tier12-full');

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

  // Host-Authoritative evolution sync: host evolves (merged 0 → tier 4) and aims;
  // the guest must see the same tier/scale/HP/form + weapon angle in its snapshots.
  const hostId = ga.localId;
  // Bots may have killed the host before we clear them, and XP only applies while alive:
  // clear bots first, wait for the auto-respawn if needed, then grant (retry until accepted).
  let xpGranted = false;
  for (let attempt = 0; attempt < 5 && !xpGranted; attempt++) {
    await a.evaluate(() => {
      window.__evowars.clearBots();
      window.__evowars.clearPickups();
    });
    const hostAlive = await a.waitForFunction(() => {
      const s = window.__evowars;
      const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
      return !!p && p.alive;
    }, undefined, { timeout: 7000 }).then(() => true).catch(() => false);
    if (hostAlive) xpGranted = await a.evaluate(() => window.__evowars.grantXp(300));
    if (!xpGranted) await a.waitForTimeout(900);
  }
  const hostEvolved = await a.waitForFunction(() => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === s.localId());
    return !!p && p.tier >= 3 && (p.scale ?? 1) > 1.2;
  }, undefined, { timeout: 8000 }).then(() => true).catch(() => false);
  const guestSeesEvo = await b.waitForFunction((id) => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === id);
    return !!p && p.tier >= 3 && (p.scale ?? 1) > 1.2 && p.maxHp >= 190 && (p.evolveT ?? 0) >= 0;
  }, hostId, { timeout: 8000 }).then(() => true).catch(() => false);
  const guestSeesEvoNow = await b.evaluate((id) => {
    const s = window.__evowars;
    const p = s?.latestSnapshot()?.players?.find((q) => q.id === id);
    return p ? { tier: p.tier, scale: p.scale, maxHp: p.maxHp, evolveT: p.evolveT ?? 0, weaponAngle: p.weaponAngle ?? null } : null;
  }, hostId);
  check('host evolves to Chibi Knight (tier 4, scale 1.28) via merged XP jump', hostEvolved, 'tier>=3');
  check(
    'guest snapshot renders host evolved form (tier 4 / scale 1.28 / HP 190)',
    guestSeesEvo && guestSeesEvoNow?.tier === 3 && guestSeesEvoNow?.scale === 1.28 && guestSeesEvoNow?.maxHp === 190,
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

const browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  if (mode === 'all' || mode === 'solo') await testSolo(browser);
  if (mode === 'all' || mode === 'mobile') await testMobile(browser);
  if (mode === 'all' || mode === 'evolve') await testEvolution(browser);
  if (mode === 'all' || mode === 'p2p') await testP2P(browser);
} catch (e) {
  failures++;
  console.error('TEST CRASH:', e.message);
} finally {
  await browser.close();
}
console.log(`\n== SUMMARY: ${results.filter((r) => r.startsWith('PASS')).length} passed, ${failures} failed ==`);
if (failures) console.log(results.filter((r) => r.startsWith('FAIL')).join('\n'));
process.exit(failures ? 1 : 0);
