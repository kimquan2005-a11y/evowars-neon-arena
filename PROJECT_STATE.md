# PROJECT_STATE — EvoWars: Neon Arena

> Luôn đọc file này đầu tiên khi tiếp tục phiên làm việc. Cập nhật sau mỗi giai đoạn.

## Trạng thái tổng
- Giai đoạn hiện tại: **G7 — Tối ưu, QA & deploy** — đã hoàn tất đợt **makeover toàn bộ giao diện + nhân vật + đấu trường sang phong cách hoạt hình 2D / chibi anime (Ink Arcade)**: lineart màu tối hài hòa + điểm sáng specular/twinkle, menu là sân đấu sống (`MenuBackdrop`), 12 dạng chibi vẽ procedural, HUD/lobby/overlay arcade viền mực; đã commit/push `main` và deploy lại `gh-pages`; live: https://kimquan2005-a11y.github.io/evowars-neon-arena/. (Các đợt trước đã xong: LAN URL, chân/tay nhân vật, combo chém 3 nhát, 2 bảng màu runtime, nút toàn màn hình, PWA, script deploy, EXP tiêu hao / tách thân–vũ khí / mobile tự xoay ngang, chibi 12 dạng + hoạt ảnh.)
- Typecheck: **PASS** (`npm run typecheck`).
- Build: **PASS** (`npm run build` → `dist/`, `base: './'`).
- Smoke tests (Playwright headless Chromium):
  - `node tests/smoke.mjs solo` → **12/12 PASS** (lobby, vào trận, di chuyển, dash, pause, respawn chờ nút `.ready` lâu hơn do headless chậm, results, chơi lại, console sạch).
  - `node tests/smoke.mjs mobile` → **25/25 PASS** (giảm bot về 0 trong lobby — solo tự thêm 1 đối thủ tối thiểu; EXP khởi đầu 40/100 + HUD `EXP: 40/100`; tự xoay ngang, joystick đa điểm, chém/lướt, dash tốn 25 EXP bật cooldown, HUD không chồng lấn).
  - `node tests/smoke.mjs evolve` → **19/19 PASS** (menu đủ 12 dạng Imp → Neon God; `clearBots()`/`clearPickups()` cho arena tất định; tier 1 Imp scale 1.0/HP 100/zoom 0.80; tier 2–5 Cat Spirit → Shadow Assassin scale 1.08→1.40, HP 125→230, zoom 0.77→0.73, HUD tên dạng; slash event tier 1 range 78/arc 1.92 rad → tier 5 range 114/arc 2.269 → tier 12 range 222/arc π; jump 5→8 gộp đúng 1 event `evolve {fromTier:4, tier:7, merged:3}` + banner/toast "Holy Knight"; tier 12 Neon God scale 2.2/HP 860/zoom rộng nhất; console sạch).
  - `node tests/smoke.mjs p2p` → **15/15 PASS** (2 context PeerJS cloud thật: tạo phòng 5 ký tự, link mời, lobby 7 người, đồng bộ input/snapshot, host nhận XP lên Chibi Knight tier 4 scale 1.28/HP 190, guest thấy dạng tiến hóa + `weaponAngle` vung đúng, host rời phòng → overlay; console sạch).
- Gallery ảnh 12 dạng (`.playwright-mcp/gallery-final.mjs`, không commit): đủ 12 dạng settled + pop-frame tiến hóa (tier 2/4/12) + slash tier 1/8/12 + dash afterimage tier 12 + jump gộp (0→4)/settled + mobile 844×390 (tier 1→4, touch=2) + mobile-dọc 390×844 (auto `.force-landscape`); **0 console error/warning**.
- Server tùy chọn (`server/`): mã nguồn hoàn chỉnh, **chưa cài dependency / chưa smoke-test** trong phiên này.
- Deploy: **đã deploy** — repo công khai `https://github.com/kimquan2005-a11y/evowars-neon-arena` (nhánh `main`, commit `fe0694d`), bản chạy tại `https://kimquan2005-a11y.github.io/evowars-neon-arena/` (nhánh `gh-pages` `51f5006`, build `index-CkT0iqED.js`/`index-BghqiApB.css`; kiểm tra live sau deploy bằng HTTP + Playwright: serve đúng bundle mới, menu có 12 `.evo-item` + strip "Imp → Neon God", vào solo 6 người, tier 1 Imp `scale=1`, `HP 100/100`, zoom `0.8`, HUD "Cấp 1 · Imp — Tiểu Yêu Tinh", `EXP: 40/100`, `weaponAngle` là số, 0 console error).
- Workflow `.github/workflows/deploy.yml`: giữ local, chưa push (token thiếu scope `workflow`); muốn CI tự deploy thì thêm qua GitHub UI rồi đổi Pages Source sang GitHub Actions.

## Kiến trúc tóm tắt
- Frontend: Vite + TypeScript strict + Canvas 2D thuần (không PixiJS), PeerJS (WebRTC DataChannel), Socket.io client (tùy chọn).
- Mô hình mạng: Host-Authoritative. Logic mô phỏng thuần nằm ở `src/core/simulation.ts` + `src/core/RoomAuthority.ts`, dùng chung cho host P2P trong browser và server Node tùy chọn.
- Signaling P2P: PeerJS cloud (`0.peerjs.com`) + STUN Google/Cloudflare + TURN tùy chọn qua `VITE_TURN_*`. Peer id: host `evowars-v2-<env>-<CODE>`, client `evowars-v2-<env>-c-<clientId>`.
- Giao thức `PROTOCOL_VERSION = 2`: client chỉ gửi `ClientInput` (`seq, moveX, moveY, aim, attack, dashSeq, sprint?`); host trả `Snapshot` 15 Hz kèm `ack` (input seq đã áp dụng của từng người chơi) và event. Các trường mới (`sprint`, `exp`, `maxExp`, `totalExp`, `weaponAngle`, `atk`, `sprinting`) là additive, phía đọc luôn có mặc định.
- Server tùy chọn: `server/src/index.ts` (Socket.io, tái sử dụng `RoomAuthority`, có `transferHost` khi host rời).

## Chuyển động (tối ưu gần nhất)
- `src/core/prediction.ts` — bộ dự đoán cục bộ thuần:
  - `stepLocalPrediction`: mô phỏng di chuyển + dash (theo `dashSeq`, `dashSpeed`, `dashDuration`, hệ số buff haste/slow) + kẹp biên arena.
  - `reconcileLocalPrediction`:
    - **Local authority** (solo / host): anchor vị trí theo snapshot, giữ nguyên trạng thái dash đang dự đoán, `lastDashSeq = max(lastDashSeq, max dashSeq đã gửi)` để snapshot cũ không huỷ dash vừa bấm.
    - **Remote client**: `lastDashSeq = max dashSeq ≤ snap.ack`; khôi phục dash còn lại từ `snap.dashCd`; replay các input chưa được ack (`seq > snap.ack`, tối đa 16) ở bước `FIXED_DT`.
- `src/render/MatchRenderer.ts`:
  - Nội suy remote theo **tick clock** (`renderTick` bám `latestTick - INTERP_TICKS`, hiệu chỉnh tốc độ ±14%, snap khi lệch > 8 tick); ngoại suy tối đa 0.14 s khi thiếu snapshot; buffer tối đa 6 snapshot.
  - Vị trí local = dự đoán + **offset hiệu chỉnh** (`corrX/corrY`) tắt dần 14/s, giới hạn tốc độ hấp thụ 240 px/s (không đảo chiều chuyển động), snap khi lệch > 150 px.
  - Event liên quan nhân vật local (slash/dash/evolve/death/respawn/blink/phoenix/hit/pickup) phát ngay; event remote xếp hàng theo tick và phát đúng lúc `renderTick` đi qua.
  - Camera: follow 11/s, look-ahead làm mượt theo vận tốc local (tối đa 56 px) + aim nudge 10 px; cắt camera khi nhảy > 320 px (respawn/blink).
- `src/core/Camera.ts`: `follow` 11/s, `lookCurX/Y` mượt 4.5/s, `snapTo` reset look-ahead.
- `src/network/RoomSession.ts`: lưu 48 input gần nhất (`recentInputs`), cờ `hasLocalAuthority`; sửa rò rỉ timer `armWelcome` khi join thất bại.
- `src/network/peerjs/PeerJsAdapter.ts`: `dialHost` thử tối đa 3 lần (timeout từng lần ≥ 2.5 s), `openPeer` 9 s, `openClientPeer` retry khi trùng id hoặc broker timeout lần đầu.

## Nâng cấp đã triển khai (so với bản G1–G5)
- **Đồ họa/hiệu năng**: glow pre-render, particle pool theo ngân sách (600 desktop / 250 mobile), nền arena prerender, DPR ≤ 2.
- **Nhân vật chibi 12 cấp**: silhouette, giáp, cánh, sừng, hào quang, vòng nhật thực/tinh vân procedural theo `tier`; vũ khí nhiều dạng theo cấp.
- **Cấp độ / kích thước / tầm chém / camera**: bảng 12 cấp trong `balance.ts`, camera zoom theo cấp, slash sweep theo nhóm cấp.
- **20 vật phẩm / buff** (`src/shared/items.ts`, `src/render/itemIcons.ts`): xp, xpBig, heal, shield, fury, haste, giantBlade, lifesteal, frost, fireAura, chainLightning, blackHole, shadowClone, magnet, chrono, novaBomb, phoenix, stealth, blink, orbitingBlades — đồng bộ qua snapshot/event, hiển thị chip buff trên HUD.
- **Đồng bộ host**: input ack, snapshot đầy đủ pickups/holes/buffs/shocks/events; debug hook `window.__evowars` (`grantXp`, `spawnPickup`, `renderPos`, ...).

## Nhật ký giai đoạn
- **G0–G5**: hoàn tất (shared → core/simulation/RoomAuthority/bots → renderer/VFX/camera → network adapters + RoomSession → UI/HUD/lobby/touch/audio).
- **G6–G7 (nâng cấp + chuyển động)**: hoàn tất phần mã, typecheck/build pass; sau đợt EXP/FIX-4/FIX-5: smoke solo 12/12, mobile 25/25, p2p 12/12.
- **Sửa lỗi layer UI**: `main.ts` đặt id layer đúng `#hud-layer`/`#overlay-layer`/... để CSS xếp lớp đúng (overlay luôn trên HUD, kể cả khi nhân vật chết).

## Đợt nâng cấp brief mới (đã triển khai)
- **FIX-1 LAN + mobile viewport**: `vite.config.ts` plugin `evowars-lan-urls` in `http://<IPv4 LAN>:5173` (dev) / `:4173` (preview) bằng `os.networkInterfaces()`; `base: './'` giữ nguyên. `html, body` thêm `height: 100dvh; touch-action: none`.
- **FIX-3/B6 nhân vật sống động**: `drawPlayer.ts` thêm 2 chân nhấp nhô so le theo `sin(time*11 ± π)` khi `moving` (vẽ dưới thân), con ngươi/ánh mắt dịch theo hướng nhìn & trạng thái tấn công; giữ nguyên các lớp cũ.
- **A4 combo chém 3 nhát**: `balance.ts` (`SLASH_COMBO_WINDOW = 0.9s`, `SLASH_COMBO3_RANGE_MULT = 1.3`); `SimPlayer`/`PlayerSnapshot` thêm `slashCombo`; `GameEvent 'slash'` thêm `combo?`; nhát thứ 3 +30% tầm và vệt chém lớn hơn 45% (`VfxSystem`); HUD hiển thị chip `COMBO x2` / `COMBO x3 · +30% TẦM`.
- **B8 hai bảng màu runtime**: `palette.ts` chuyển sang live binding + `applyVisualStyle('cyber' | 'pastel')` (Cyber Neon mặc định / Anime Pastel hoàng hôn oải hương); `Arena.ts` & vignette `MatchRenderer` tra màu động; `settings.ts` lưu `visualStyle`; `MenuScreen` có nút chọn + `document.documentElement.dataset.style` đổi CSS variables.
- **Toàn màn hình**: `dom.ts` `toggleFullscreen()`; nút ở menu và HUD util.
- **D14 PWA**: `public/sw.js` (cache-first asset cùng origin, network-first trang, cache `neon-arena-v1`), đăng ký ở `import.meta.env.PROD`; `manifest.webmanifest` (`display: standalone`, `start_url: './'`), theme-color/apple-touch-icon trong `index.html`.
- **D15 Deploy/docs**: `package.json` thêm `deploy:vercel`, `deploy:netlify`, `deploy:gh-pages`; README bổ sung LAN Wi-Fi, PWA, deploy đa nền tảng.
- **Không áp dụng (do xung đột brief React/5 cấp với codebase TS/12 cấp)**: viết lại React/.jsx, thay 5 cấp + bảng 5 cấp, one-hit-kill mặc định, death level-down, mode Duel/Team, rank T6/T4/T2, timed buff spawner — giữ nguyên gameplay 12 cấp hiện có để không phá vỡ test/P2P.

## Đợt nâng cấp EXP tiêu hao + FIX-4 + FIX-5

### NEW-1 — Tài nguyên EXP tiêu hao (Lướt / Tăng tốc)
- Hằng số trong `src/shared/balance.ts`: `EXP_CONFIG = { expPerKill: 40, expPerHit: 10, expPerBuff: 15, maxExpBase: 100, maxExpPerLevel: 30, dashExpCost: 25, sprintExpPerSec: 18, minExpToBoost: 10, initialExp: 40 }`, `INITIAL_EXP = 40`, `SPRINT_SPEED_MULT = 1.38`, `maxExpForTier(tier) = 100 + tier * 30` (tier 0-based → cấp 1..12: 100..430).
- `PlayerSnapshot`/`SimPlayer` thêm `exp`, `maxExp`, `totalExp`, `sprinting` (additive; đọc mặc định `exp ?? 0`, `maxExp ?? 100`). `ClientInput` thêm `sprint?` (host chỉ đọc boolean).
- `src/core/Player.ts`: `applyExpGain` (cộng EXP, tràn `maxExp` → lên cấp qua `applyXpToPlayer`, giữ phần dư, tăng chỉ số + hồi phần HP chênh theo bảng cấp, `xp = max(xp, cumulativeXpForTier(tier))`), `spendExp` (trừ EXP, kẹp ≥ 0, **không bao giờ tụt cấp**), reset EXP = 0 khi chết/respawn.
- `src/core/simulation.ts`: EXP cộng khi trúng đòn (+10, mỗi mục tiêu 1 lần/đòn), khi hạ gục (+40, chỉ killer hợp lệ), khi nhặt buff (+15, mọi pickup không phải XP orb); dash yêu cầu `exp >= 10` và trừ 25; giữ sprint khi đang di chuyển tốn 18 EXP/s (×1.38 tốc độ), hết EXP dừng ngay; từ chối dash khi thiếu EXP (không cooldown, phát event `exp` deny). Chết: EXP = 0. Không tiêu EXP khi chết/không active.
- `src/core/Bot.ts`: bot chỉ dash khi đủ EXP (`>= dashExpCost`/ngưỡng), ưu tiên nhặt XP orb/buff để hồi EXP.
- HUD (`src/ui/Hud.ts`, `hud.css`): thanh EXP vàng cam dưới HP (`EXP: x/y`, fill theo tỉ lệ, trạng thái `.no-exp` đỏ khi < 10, `.sprinting` khi tăng tốc), flash `flash-spend` / `flash-deny` / `flash-levelup`, dòng `-25 EXP` / `THIẾU EXP` nổi lên; cập nhật DOM tiết chế (so sánh trước khi ghi, ≤ 10 lần/giây).
- Mobile (`TouchControls.ts`): nút LƯỚT ghi `-25 EXP`, chạm nhanh (< 0.32s) = Lướt, giữ (≥ 0.32s) = Tăng tốc; khi `exp < 10` nút mờ (`opacity 0.45`), đổi nhãn `THIẾU EXP`, `aria-disabled="true"`, bấm bị từ chối + flash đỏ. PC (`InputController.ts`): `Space` luôn Lướt; `Shift`/`K` chạm nhanh (< 0.28s, kích hoạt lúc nhả) = Lướt, giữ ≥ 0.28s = Tăng tốc.
- Âm thanh (`AudioEngine.ts`): tiếng tiêu EXP ngắn đi xuống, chuông lên cấp, tiếng từ chối khi thiếu EXP.
- Debug hook: `window.__evowars.grantExp(amount)` (host) để kiểm thử.
- Tài liệu: README nêu rõ **"Dùng nút LƯỚT/TĂNG TỐC sẽ tiêu hao EXP; hạ gục địch và ăn buff để hồi EXP"**.

### FIX-4 — Vừa chạy vừa chém mượt, tách thân/vũ khí, tối ưu vòng lặp render
- **Thân tách khỏi vũ khí**: `angle` (thân) quay theo hướng di chuyển khi đang chạy, theo hướng ngắm khi đứng yên; `weaponAngle` (vũ khí + slash arc) theo hướng ngắm/vung kiếm. Snapshot thêm `weaponAngle`, `atk` (`idle|windup|active|recovery`). `drawPlayer` dùng `angle`; `drawWeapon`/VFX dùng `weaponAngle`.
- **Không khựng khi chém**: `tickMovement` không nhân hệ số 0 khi bắt đầu chém; `vx/vy` phản hồi mượt `vx += (targetVx - vx) * min(1, dt * 18)`; vận tốc/dash/slash không bị reset khi chém; đẩy tách va chạm (impulse 0.25–0.4) thay vì dồn cứng.
- **Đa điểm mobile**: joystick + Chém + Lướt độc lập theo `pointerId`, không gọi `preventDefault()` cướp chạm, không reset `input.x/y` khi bấm nút; `touch-action: none`, `user-select: none`, `-webkit-user-select: none` trên canvas/controls.
- **Hiệu năng**: gradient cache (`cachedLinearGradient`/`cachedRadialGradient` trong `RenderUtils.ts`, key theo id + toạ độ + stops, giới hạn 512) — không tạo gradient mới trong vòng lặp từng entity; `shadowBlur` hạn chế (bỏ cho số đông bot/particle); sort leaderboard ≤ mỗi 150ms; `dt = min((now - last)/1000, 0.033)`, bỏ qua frame `dt > 0.05`; HUD throttle 100ms; `ResizeObserver` cho canvas; particle pool tái sử dụng ≤ 600 desktop / ≤ 250 mobile.

### FIX-5 — Mobile mặc định xoay ngang
- `manifest.webmanifest` thêm `"orientation": "landscape"`.
- `#game-root` bọc toàn bộ game; `html, body, #game-root { width: 100%; height: 100dvh; overflow: hidden; overscroll-behavior: none; touch-action: none; user-select: none; background: #050816 }`, `canvas { display:block; width:100%; height:100% }`.
- `main.ts`: `applyLayout()` khi thiết bị cảm ứng (`pointer: coarse` hoặc đã từng chạm) và màn hình dọc (`innerHeight > innerWidth`) → `.force-landscape` (CSS `transform: translate(vw,0) rotate(90deg)` origin top-left, JS đặt root rộng = `innerHeight`px, cao = `innerWidth`px); canvas/DPR/camera/joystick/nút tính lại theo kích thước logic; toạ độ chạm quy đổi hướng xoay (`TouchControls.toLocal`); kích hoạt lại bằng `resize`, `orientationchange`, `ResizeObserver`, `visualViewport`, `pointerdown` cảm ứng.
- Khi xoay ngang thật → gỡ `.force-landscape` và trở về layout thường.
- Nút **↻ Xoay ngang** nhỏ trên HUD (chỉ hiện trên thiết bị cảm ứng, `aria-label="Xoay ngang màn hình"`): gọi `requestFullscreen()` + `screen.orientation.lock('landscape')` (bỏ qua lỗi nếu trình duyệt chặn); nếu không lock được thì khung tự xoay vẫn chạy.
- README bổ sung hướng dẫn mobile LAN tự xoay / nút ↻.

### Kiểm chứng đợt này
- `npm run typecheck` PASS; `npm run build` PASS (104 modules, `base: './'`).
- Kiểm tra mô phỏng tất định (script tạm, đã xoá trước commit): **53/53 PASS** — EXP ban đầu 40/100, Lướt trừ 25 (kẹp ≥0), thiếu EXP < 10 từ chối không cooldown, Tăng tốc ×1.38 tốn 18 EXP/s và dừng khi hết EXP, không tiêu khi chết, +10 EXP/đòn trúng (1 lần/mục tiêu/đòn), +40 EXP/kill (chỉ killer hợp lệ), +15 EXP/buff (trừ orb XP), tràn EXP lên cấp giữ phần dư + tăng maxExp 30 + hồi HP + `xp` sàn theo cấp, tiêu EXP không tụt cấp, chết reset EXP = 0; `weaponAngle` tách khỏi `angle` (thân theo hướng chạy, vũ khí theo hướng ngắm/vung), `tickMovement` không dừng khi chém; Bot chỉ dash khi đủ EXP.
- Kiểm chứng live Playwright trên phòng P2P thật 2 người · 0 bot (script tạm, đã xoá trước commit): **40/40 PASS** — desktop 20 (EXP 40→15→0, từ chối ở 0, HUD `EXP: x/y` + màu cam/đỏ, `grantExp(115)` lên cấp overflow 15/maxExp 130/xp 60/HP 125, Tăng tốc Shift giữ tốc độ 334 so với 242 px/s và tiêu hao 18/s theo tick mô phỏng, nhả dừng tiêu, Shift tap = Lướt −25; FIX-4 vừa chạy vừa giữ chém tốc độ 242 px/s không giảm, body 13/13 theo hướng chạy, `weaponAngle` lệch tới 2.01 rad; manifest landscape; console sạch); mobile dọc 390×844 → `.force-landscape` 844×390 (CSS `matrix(0,1,-1,0,390,0)`, canvas 1688×780, DPR 2, không tràn), nút ↻ có nhãn/aria và bấm không crash, nút LƯỚT `-25 EXP` → `THIẾU EXP` (opacity 0.45, `aria-disabled=true`), đa điểm joystick + LƯỚT giữ ≥ 320ms → `sprinting=true`, tốc độ 331 px/s, tiêu hao 45 EXP / 2.53s mô phỏng (kỳ vọng 45.6), nhả dừng, console sạch (16/16); mobile ngang 844×390 không forced, nút Chém/Lướt + thanh EXP trong màn hình, tap LƯỚT −25, console sạch (4/4).
- Smoke tests Playwright: `node tests/smoke.mjs solo` **12/12 PASS**, `mobile` **25/25 PASS**, `p2p` **12/12 PASS** (console sạch; mobile giảm lobby về 0 bot để bot không ngắt phép đo joystick/dash — solo tự thêm tối thiểu 1 đối thủ khi 0 bot; chờ nút hồi sinh `.ready` tới 20s vì headless chậm hơn đồng hồ thật; thêm check EXP khởi đầu 40/100 + HUD `EXP: 40/100` và lobby giảm được về 0 bot).
- Giới hạn: headless dùng SwiftShader (~10–17 FPS) nên tốc độ/tiêu hao đo theo **tick mô phỏng** (không theo đồng hồ thực); cảm giác 60 FPS trên GPU thật chưa đo được trong môi trường này. Đoạn đóng guest → host dọn entity sau ~10s vẫn giữ `players.length = 2` trong lúc đo.

## Đợt nâng cấp chibi 12 dạng tiến hóa + hoạt ảnh (đang hoàn tất)

### Dữ liệu & cân bằng
- `src/shared/evolution.ts` là nguồn sự thật duy nhất: 12 dạng chibi (`shape` + `weapon` + `traits` + 4 màu primary/secondary/gem/trail + tên/title/mô tả) kèm `EvolutionProfile` (scale 1.00→2.20, attackReach 78→222px, arcDeg 110°→180°, moveSpeed 240→262, attackCooldown 0.44→0.35s, maxHp 100→860, damage 12→148, dashCooldown 1.60→1.05s, cameraZoom 1.000→0.820, xpToReach 0→4740).
- Danh sách 12 dạng: Imp (wand) → Cat Spirit (foxFlame) → Bunny Warrior (bunnySword) → Chibi Knight (knightSword) → Shadow Assassin (dualBlades) → Chibi Samurai (katana) → Cloud Sage (crystalStaff) → Holy Knight (holySword) → Chibi Reaper (scythe) → Baby Dragon (dragonFang) → Phoenix Angel (phoenixHalberd) → Neon God (cosmic).
- `balance.ts` suy ra `TierBalance`/`TIER_TABLE`/`getTierBalance` từ `EVOLUTIONS` (không nhân đôi số), radius = `BASE_RADIUS(22) * scale`.
- `types.ts`: `CharacterShape`, `WeaponKind`...; `PlayerSnapshot` thêm `scale`, `moving`, `evolveT?`, `evolvePower?` (additive); `evolve` event thêm `fromTier`, `merged?`; `slash` event mang `range`, `arc`, `tier`, `combo?`.

### Render & hoạt ảnh (`src/render/`)
- `chibiShared.ts`, `chibiHead.ts`, `chibiBody.ts`, `drawPlayer.ts`, `drawWeapon.ts` viết lại theo hướng chibi đầu to: layer ground aura → shadow → afterimage → thân → trang phục/phụ kiện sau lưng (tai/sừng/mũ, cánh, đuôi, áo choàng, khiên) → đầu to + mắt long lanh/chớp mắt/con ngươi nhìn theo hướng ngắm/má hồng/miệng biểu cảm → chi tiết trước → buff aura → vũ khí riêng (12 loại) theo `weaponAngle` → hit flash/evolve/bloom.
- Hoạt ảnh: thở idle, chớp mắt, nhún/nghiêng chạy, windup → active → recovery khi chém, squash & stretch + afterimage khi dash, hit flash trắng/đỏ + rung, evolve co → bung overshoot + flash + sóng xung kích + burst; nhảy nhiều cấp gộp một hiệu ứng lớn theo `merged`/`evolvePower`.
- `MatchRenderer.ts`/`VfxSystem.ts`/`Camera.ts`: nội suy `scale`/`weaponAngle`/`evolveT`; slash arc dùng `range`/`arc` thực của cấp (dài/rộng/dày hơn theo cấp); camera zoom theo `cameraZoom` (1.000→0.820) + `punchZoom` khi tiến hóa; sóng tiến hóa gộp tối đa 3 vòng; bỏ nhãn chữ world-space gây rối; gradient/path cache.

### Mạng & HUD
- `PROTOCOL_VERSION = 2`; snapshot thêm `scale`/`moving`/`evolveT`/`evolvePower`/`weaponAngle` (evolve* lược khi ≤ 0); event `evolve` kèm `fromTier`/`merged`; host phát 1 event `evolve` + 1 `shock(kind:'evolve')` cho mỗi lần tiến hóa (kể cả nhảy nhiều cấp).
- `Hud.ts` + CSS: tên dạng + cấp + title (`.hud-tier`), banner tiến hóa (`TIẾN HÓA ×N · Title · CẤP k`) + toast, strip 12 dạng ở menu; HUD đọc `getEvolution(tier)` động.
- Debug host-only cho test/gallery: `clearBots()`, `clearPickups()` (tắt spawn ambient), `eventCursor()`, `eventsSince(cursor)` (ring buffer event ghi tại `onSnapshot`); không có trong protocol.

### Kiểm chứng đợt chibi
- `npm run typecheck` PASS; `npm run build` PASS.
- Smoke: `evolve` **19/19 PASS**, `solo` **12/12 PASS**, `mobile` **25/25 PASS**, `p2p` **15/15 PASS** (tổng **71/71**).
- Gallery ảnh: 12/12 dạng settled đúng scale/HP/zoom/tên HUD; pop-frame tier 2/4/12; slash tier 1/8/12; dash tier 12; jump gộp + settle; mobile ngang + dọc tự xoay; 0 console error/warning.

## Đợt makeover 2D cartoon — Ink Arcade (đã hoàn tất)

Mục tiêu: thay giao diện glassmorphism / dashboard SaaS (gradient tím-xanh, `backdrop-filter`, panel 22px, nút gradient) bằng game 2D thật sự — hoạt hình chibi đầu to, viền mực, màu phẳng rực rỡ, panel arcade viền mực + bóng đổ cứng.

### UI & CSS (`src/ui/`, `src/styles/`)
- `base.css`: token mới `--ink`/`--ink-soft`/`--panel-bg`/`--panel-alt`/`--shadow-hard`/`--bevel`; panel nền đặc viền mực 3px + bóng đổ cứng; nút arcade bevel (vàng `#ffc83d` chính, xanh `#2a72c9` phụ, đỏ `#e2334f` nguy hiểm, cam `#ff8f3f` mời phòng); input rãnh chìm; **không** `backdrop-filter`/`filter: blur` trong `src/styles/`; vẫn hỗ trợ `:root[data-style='pastel']` qua token.
- `menu.css` + `MenuScreen.ts`: bố cục game-home 3 cột (hero + hồ sơ chiến binh có preview chibi vẽ thật 128px + chọn màu thân/hào quang; sân khấu giữa; bảng chơi phải) + dải tiến hóa 12 dạng dưới; vừa khít 1280×720 không cuộn; 1 cột ≤ 920px.
- `hud.css` + `Hud.ts`: HUD arcade viền mực, chân dung chibi (`hud-portrait-tier`), thanh HP/XP/EXP có khung, chip combo chém, `.hud-goal` pill nhỏ; `.toast-stack` trong trận `top: calc(176px + var(--safe-t))`, mobile dọc `190px`, landscape `112px` để không đè `.hud-center`.
- `lobby.css` + `LobbyScreen.ts`: lobby dùng `MenuBackdrop('lobby')` + avatar chibi nhuộm màu người chơi (`drawChibiIcon` `tint`), toast neo đáy-trái trên desktop; `overlays.css` + `Overlays.ts`: pause/death/results/hostLeft viền mực, bục kết quả có orb chibi; `touch.css`/`responsive.css`: nút cảm ứng arcade, joystick, cooldown dash.
- Chữ HUD dùng font hệ thống hỗ trợ tiếng Việt; mọi selector/smoke contract cũ giữ nguyên.

### Render (`src/render/`)
- `palette.ts`: bảng màu Dark Neon Fantasy + `INK`/`STONE`/`WHITE`/`lineColor` (mix `INK` + màu phụ tối 32%) cho lineart màu tối hài hòa.
- `chibiShared.ts`/`chibiHead.ts`/`chibiBody.ts`: helper chibi đầu to (mắt long lanh nhiều lớp, chớp mắt, con ngươi nhìn theo hướng ngắm, má hồng, miệng biểu cảm, lông mày), phụ kiện theo `shape`/`traits` (tai, sừng, mũ, cánh, đuôi, áo choàng, giáp), `tierVisualBoost`/`tierWeaponBoost`, `lineColor`/`refinedLineWidth`/`strokeRefined`/`strokeRim`, `drawSpecularArc`, `starPath`/`drawTwinkle`, cache path/gradient.
- `drawPlayer.ts`: `CHARACTER_RENDER_SCALE = 2` (chỉ nhân bán kính vẽ, giữ nguyên collision/cân bằng/camera); layer ground aura → shadow → afterimage → thân → phụ kiện → đầu/mặt → chi tiết trước → buff aura → vũ khí → hit flash cel (đỏ 0.88 + trắng 0.84, không additive) → evolve flash + twinkle.
- `drawWeapon.ts`: 12 loại vũ khí với lineart `lineColor`/`refinedLineWidth`, lõi neon, specular/twinkle; slash arc 3 lớp có viền tối; afterimage.
- `Arena.ts`: sàn gạch đá + rune khắc, bàn thờ trung tâm có vòng phép xoay, tường neon dày có gạch, trụ pha lê, đuốc; cache prerender theo theme.
- `VfxSystem.ts`/`itemIcons.ts`/`MatchRenderer.ts`: particle pool giữ ngân sách (600 desktop / 250 mobile), chữ bay viền mực, XP orb/tinh thể có viền + halo, icon 20 item/buff có khung, hit flash cel.
- `MenuBackdrop.ts` (mới): backdrop động dùng chung menu/lobby — arena + bàn thờ + trụ + tinh thể XP + 3 chibi biểu diễn vung vũ khí (Imp trái, Holy Knight phải, quán quân giữa sân mặc định Tier 12 Neon God, đổi qua `setFeaturedTier`), tôn trọng `prefers-reduced-motion`.
- `chibiIcon.ts` (mới): `drawChibiIcon(canvas, tier, sizeCss, { accent, aura, facing, portrait, tint })` cho dải 12 dạng, preview hồ sơ, portrait HUD, avatar lobby, orb kết quả.

### Kiểm chứng đợt makeover
- `npm run typecheck` PASS; `npm run build` PASS (109 modules; bundle `index-Ig4Pe7op.js` / `index-C9VXMXL3.css`).
- `node tests/smoke.mjs all` → **71/71 PASS, 0 failed** (solo 12/12, mobile 25/25, evolve 19/19, p2p 15/15; `tests/smoke.mjs` được gia cố retry join P2P + retry `grantXp` sau `clearBots`/`clearPickups`).
- Ảnh chụp Playwright (`test-results/`): menu 1280×720 + HiDPI 1920×1080, lobby (avatar chibi nhuộm màu), gameplay (sàn gạch/rune/chibi cyan + slash arc), pause, death, results, 12 dạng tiến hóa, mobile dọc/ngang; live-check trước deploy xác nhận bản cũ còn trên `gh-pages`.
- Lưu ý vận hành: Vite dev HMR reload trang khi có file trong `src/` đổi giữa lúc smoke chạy → không sửa `src/` khi đang test.

## Việc tiếp theo
1. ~~Khởi tạo git repo, commit, tạo repo GitHub `kimquan2005-a11y/evowars-neon-arena`, push `main`.~~ (xong)
2. ~~Deploy GitHub Pages và kiểm tra URL công khai.~~ (xong — nhánh `gh-pages`)
3. (Tùy chọn) Thêm workflow `.github/workflows/deploy.yml` qua GitHub UI (cần scope `workflow`) để CI tự deploy khi push `main`.
4. (Tùy chọn) Cài dependency + typecheck + smoke-test server Socket.io.
5. (Tùy chọn) Bổ sung assertion P2P nhiều hơn (item/buff đồng bộ, reconnect) và đo FPS thật 60 FPS trên trình duyệt GPU (môi trường hiện tại chặn headed Chromium; headless dùng SwiftShader ~9–20 FPS).

## Hạn chế đã biết
- Headless Playwright dùng SwiftShader (≈9–20 FPS, có lúc tụt do máy bận) nên không đo được cảm giác 60 FPS thật; đã kiểm chứng bằng số liệu logic (scale/HP/zoom/range/arc/event) và ảnh chụp từng khung.
- P2P phụ thuộc PeerJS broker công khai + STUN; mạng NAT đối xứng cần cấu hình TURN (`VITE_TURN_*`).
- Cửa sổ Chromium headed bị Windows Application Control chặn → chỉ chạy headless.
- `tests/smoke.mjs` dùng debug hook local host-only (`grantXp`, `clearBots`, `clearPickups`, `eventsSince`) để test tất định; không có hook nào được gửi qua mạng hay tồn tại trên server.
