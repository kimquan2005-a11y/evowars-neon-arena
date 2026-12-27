# ARCHITECTURE — EvoWars: Neon Arena

## 1. Tổng quan
Game web 2D top-down đấu trường tiến hóa **30 cấp** (phong cách Dark Neon Fantasy, nhân vật chibi procedural; `EVOLUTIONS` trong `src/shared/evolution.ts` là nguồn sự thật). 3 chế độ: **Tử Chiến** (`deathmatch`), **Sinh Tồn** (`survival`) và **Đấu Trường Vô Tận 30 Phút** (`endless`, map riêng `ArenaMap = 'endless'`). Chạy tĩnh trên GitHub Pages (mặc định P2P WebRTC qua PeerJS, room code 5 ký tự, có link mời `?room=CODE`) hoặc dùng dedicated server Node.js + Socket.io (tùy chọn).

```
Browser (Host)                                  Browser (Client) / Mobile
┌─────────────────────────────┐   DataChannel  ┌──────────────────────────────┐
│ main.ts + UI (Menu/Lobby/   │◄──────────────►│ main.ts + UI                 │
│ HUD/Touch/Overlays)         │  lobby/snap/   │  ├─ RoomSession (client)     │
│ RoomSession (p2p-host)      │  input         │  │   ├─ PeerJsAdapter        │
│  ├─ PeerJsAdapter (host)    │                │  │   ├─ local prediction    │
│  └─ RoomAuthority           │                │  │   └─ snapshot interp     │
│      └─ GameSim (30Hz)      │                │  └─ MatchRenderer (Canvas)   │
│ MatchRenderer (Canvas)      │                │                              │
└─────────────────────────────┘                └──────────────────────────────┘
          │ PeerJS signaling (0.peerjs.com) + STUN/TURN (chỉ để thiết lập kết nối)
          ▼
   Chế độ server: SocketIoAdapter ◄── Socket.io ──► server/src/index.ts ── RoomAuthority ── GameSim (30Hz)
```

## 2. Nguyên tắc mạng
- **Signaling ≠ Game server**: PeerJS cloud chỉ trao đổi SDP/ICE; dữ liệu đi trực tiếp qua WebRTC DataChannel. Server Node tùy chọn đóng vai trò host logic (reuse `RoomAuthority`), hỗ trợ TURN khi cấu hình `VITE_TURN_*`.
- **Host-Authoritative**: Client chỉ gửi `ClientInput` (`{seq, moveX, moveY, aim, attack, dashSeq, sprint?}`). Host clamp input, tự tính vị trí/tốc độ/cooldown/sát thương/XP/EXP (tiêu EXP cho dash/sprint, từ chối khi thiếu), không tin vị trí/HP/damage client; mọi thay đổi state đến từ snapshot/event của host.
- **Tick 30 Hz** (`FIXED_DT = 1/30`), snapshot **15 Hz** (`SNAPSHOT_EVERY_TICKS = 2`) + gửi ngay khi đổi stage. Client render 60 FPS bằng nội suy theo tick clock + dự đoán cục bộ + hiệu chỉnh mượt.
- **Phòng**: mã 5 ký tự (bảng `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, sinh bằng `crypto.getRandomValues`). Peer id: host `evowars-v2-<env>-<CODE>`, client `evowars-v2-<env>-c-<clientId>`. Tối đa `MAX_HUMANS = 8` người, `MAX_BOTS = 7`, tổng `MAX_PARTICIPANTS = 8` chiến binh/phòng.
- **Mất kết nối**: client giữ slot 10 s (`PEER_RECONNECT_GRACE_MS`) và tự reconnect (3 lần, backoff 0.7/1.5/3 s). Host P2P rời phòng → gửi `hostLeft` → client hiện overlay "Chủ phòng đã rời phòng" (Tạo phòng mới / Về menu). Chế độ server dùng `transferHost`.
- **Endless 30 phút & tự đóng phòng**: host mô phỏng đồng hồ 1800 s, gửi `timeLeft`/`mode`/`map`/`respawnIn`/`invuln` trong snapshot 15 Hz (client không tự đếm). Hết giờ → `finish()` → `RESULTS` (6 s, `.results-endless` + đếm ngược tự đóng) → `RoomAuthority.closeRoom('endless-time-up')` phát `H2C roomClosed` tới mọi client rồi ngắt P2P sau 220 ms; client nhận `roomClosed` (hoặc mất host) → về menu, toast “Phòng đã đóng do hết 30 phút”.
- **Chống hack cơ bản**: kẹp biên arena, chuẩn hoá/clamp input, giới hạn tần suất input, cooldown chém/dash do host quyết định, validate settings/name/color, `hello.clientId` phải khớp peer id của transport, rate limit gói tin.

## 3. Module chính
### src/shared/ (thuần TypeScript, không DOM)
- `types.ts` — profile, settings, lobby, `GameMode = 'deathmatch' | 'survival' | 'endless'`, `ArenaMap = 'neon' | 'endless'`, `Snapshot` (có `map`, `mode`, `duration`, `timeLeft`, `respawnDelay`), `PlayerSnapshot` (có `ack`, `dashActive`, `dashCd`, `slow`, `buffs`, `exp`, `maxExp`, `totalExp`, `weaponAngle`, `atk`, `atkProg`, `atkAngle`, `atkDir`, `sprinting`, `slashCombo`, `scale`, `moving`, `evolveT?`, `evolvePower?`, `deaths`, `deadFor`, `respawnIn`, `invuln`, `eliminated`, `topTier`), `PickupSnapshot`, `HoleSnapshot`, `GameEvent` (`slash` kèm `range`/`arc`/`combo?`; `evolve` kèm `fromTier`/`merged?`), `ClientInput` (kèm `sprint?`), `MatchResult` (kèm `respawns`). Mọi trường mới đều additive, phía đọc dùng mặc định.
- `constants.ts` — tick rate, snapshot cadence, `INTERP_DELAY_MS`, `ARENA_RADIUS = 2500`, giới hạn phòng, `PARTICLE_BUDGET`, `DURATION_OPTIONS`, `ENDLESS_DURATION = 1800`, `GAME_MODES`, `MODE_LABELS` (endless: “Vô Tận 30 Phút”, tag `MAP MỚI`), `sanitizeSettings` (mode endless luôn ép `durationSec = 1800`), `formatTime` (`MM:SS`), sanitize helpers.
- `evolution.ts` — **nguồn sự thật 30 dạng chibi** (Neon Sprite → Neon Sovereign): `EvolutionDef` (index, name, title, shape, weapon, primary/secondary/gem/trail, traits) và `EvolutionProfile` (scale 1.00 → 2.72, `attackReach` 78 → 300 px, `arcDeg` 110° → 196°, `moveSpeed`, `attackCooldown`, `maxHp` 100 → 2980, `damage` 12 → 440, `dashCooldown` 1.60 → 0.82, `cameraZoom` 1.000 → 0.620, `xpToReach` 0 → 15 880); `EVOLUTIONS`, `getEvolution(tier)`, `evolutionLabel(tier)`.
- `balance.ts` — suy ra `TIER_TABLE`/`getTierBalance(tier)` từ `evolution.ts` (không nhân đôi số): HP, damage, speed, range, dash CD, radius = `BASE_RADIUS * scale`, slash sweep/arc, XP; combat constants, bot difficulty, XP/combo/respawn, `EXP_CONFIG` (EXP tiêu hao cho Lướt/Tăng tốc, `maxExpForTier`, `SPRINT_SPEED_MULT`) và `ENDLESS` (durationSec 1800, respawnDelay 2.0, respawnEarly 0.25, spawnInvuln 1.5, warn5Min 300, warn1Min 60, dangerSec 60, resultsCloseDelay 6.0, orbTarget 112, orbInterval 0.045, itemTarget 38, itemInterval 0.5, itemInitial 26, safeRadius 420, safeEnemyDistance 520).
- `items.ts` — 20 loại vật phẩm/buff (`PickupKind`, `BuffKind`, thời lượng, mô tả).
- `protocol.ts` — `PROTOCOL_VERSION = 2`, union `C2HMessage` / `H2CMessage` (có `roomClosed`).
- `rng.ts` — PRNG có seed cho trang trí procedural.

### src/core/ (logic thuần, không DOM/render/ui/audio)
- `simulation.ts` — `GameSim`: vòng lặp mô phỏng, chiến đấu (windup/active/recovery sector hitbox, knockback, hitstop), XP/combo, **EXP resource** (grant khi hit/kill/buff, tiêu cho dash/sprint, từ chối khi thiếu, lên cấp khi đầy, reset khi chết, không tụt cấp), **tách góc thân `angle` / vũ khí `weaponAngle`**, đẩy tách va chạm, respawn (thường 3 s mất 25% XP; endless 2 s tại điểm an toàn cách địch xa nhất trong `ENDLESS.safeRadius`, đầy HP, `invuln` 1.5 s, giữ nguyên cấp & XP, `respawns++`; bot cũng vậy), sudden death, pickups/buffs/items (endless: orb target 112 / item target 38, spawn dày hơn), orb, bot AI, sự kiện VFX; `triggerEvolve` gộp mọi cấp nhảy trong một lần (`fromTier`, `merged = newTier - oldTier`) và đặt `evolveT = 0.55 + merged * 0.12`, `evolvePower = clamp(merged / 3, 0.35, 1)` cho renderer; slash event mang `range`/`arc` thực của cấp; `buildSnapshot` ghi `map`, `mode`, `timeLeft`, `respawnDelay`, `ack = input.seq` đã áp dụng, `scale`, `moving`, `evolveT`/`evolvePower` (chỉ gửi khi `evolveT > 0`), `deaths`, `deadFor`, `respawnIn`, `invuln`; hết giờ endless → `finish()` ngay (không sudden death), `requestRespawn(playerId)` cho nút “Hồi sinh ngay”. Debug host-only: `debugGrantExp`, `debugGrantXp`, `debugClearBots`, `debugClearPickups`, `debugKill(id)` (không tính killer), `debugSetTimeLeft(sec)`.
- `RoomAuthority.ts` — quản lý phòng/lobby/phase/settings/start/tick/hello/reconnect/endless, dùng chung cho host P2P và server; outbox `flush()`; phát notice mốc 5 phút / 1 phút; `closeRoom(reason)` + `closed`/`closeReason` + hẹn giờ tự đóng sau `ENDLESS.resultsCloseDelay`; debug helper `debugGrantXp`/`debugGrantExp`/`debugClearBots`/`debugClearPickups`/`debugSpawnPickup`/`debugKill`/`debugSetTimeLeft` (không bao giờ gửi qua mạng).
- `Bot.ts` — AI bot theo máy trạng thái (DODGE/FLEE/ATTACK/SEEK/FARM/IDLE), xuất `ClientInput` như người.
- `prediction.ts` — dự đoán cục bộ thuần: `stepLocalPrediction`, `reconcileLocalPrediction` (nhánh local-authority và remote-client replay pending inputs).
- `Camera.ts` — follow lerp 11/s, look-ahead mượt, zoom theo `getTierBalance(tier).cameraZoom` (1.0 → 0.82), screen shake, `snapTo`.
- `collision.ts`, `Player.ts`, `Match.ts`, `GameLoop.ts`, `InputState.ts`, `simTypes.ts` — va chạm, thực thể, vòng đời trận, fixed timestep, kiểu nội bộ.

### src/render/ (Canvas 2D procedural, chỉ đọc state)
- `MatchRenderer.ts` — nhận snapshot, nội suy remote theo tick clock, dự đoán + hiệu chỉnh vị trí local, xếp hàng event remote, camera look-ahead theo vận tốc local, gọi render modules.
- `drawPlayer.ts` — nhân vật chibi procedural 30 dạng (layer: ground aura → shadow → afterimage → thân → trang phục/phụ kiện → đầu to chibi/face → chi tiết trước → buff aura → vũ khí → outline/hit flash → VFX); hoạt ảnh thở, nhún chạy, windup/quét/recovery, squash & stretch khi dash, co/charge → bung khi tiến hóa, chớp mắt + con ngươi nhìn theo hướng ngắm, biểu cảm (vui khi ăn orb/lên cấp, giận khi chém, đau khi trúng đòn). Hàm thuần `PlayerVisual`, `drawPlayer`, `drawPlayerSilhouette`. **2D cartoon:** `CHARACTER_RENDER_SCALE = 2` + `tierVisualBoost(tier)` (1 + tier×0.018, chỉ phóng to phần vẽ, không đổi collision radius/cân bằng) — Neon Sprite hiển thị ≈ 88 px đường kính, lớn dần theo cấp tới Neon Sovereign; lineart màu tối hài hòa `lineColor(secondary, primary)` + `refinedLineWidth(R)` (~0.028–0.036R, kẹp 1.15–3.2px) thay vì viền đen dày thô; hit flash là lớp phủ trắng-đỏ không additive (không thành đốm trắng), evolve flash vẽ kiểu cel + `drawTwinkle`.
- `chibiShared.ts`, `chibiHead.ts`, `chibiBody.ts` — helper vẽ đầu/thân/phụ kiện chibi (tai, sừng, cánh, đuôi, giáp, rune) theo phong cách cartoon: `Look`, `tierVisualBoost`/`tierWeaponBoost`, `lineColor`/`refinedLineWidth`/`strokeRefined`/`strokeRim`, `drawSpecularArc` (vệt bóng loáng), `starPath`/`drawTwinkle` (lấp lánh 4 cánh), `heartPath`/`circlePath`/`diamondPath`, cache path/gradient.
- `drawWeapon.ts` — 20 loại vũ khí theo cấp (gậy phép, lửa hồ ly, kiếm, kiếm hiệp sĩ, song đao, quạt phi tiêu, katana, trượng pha lê, sách phép, súng kiếm, thương valkyrie, đại đao, thánh kiếm, lưỡi hái, đại kiếm nhật thực, luân xa tinh tú, nanh rồng, kích phượng hoàng, tinh phá, vũ khí vũ trụ) với lineart `lineColor`/`refinedLineWidth` + lõi neon + specular/twinkle, slash arc 3 lớp kèm viền tối bên dưới, afterimage dash.
- `itemIcons.ts` — icon 20 vật phẩm/buff có khung viền + halo xoay + lõi sáng; sprite XP orb viền mực.
- `VfxSystem.ts` — pool hạt, chữ bay có viền mực (damage number, nhãn buff gọn), sóng xung kích (gộp theo `merged`, tối đa 3 vòng), sét, hố đen, phân thân, blink, phoenix, kiếm vệ tinh.
- `Arena.ts` — nền arena prerender **theo từng map** (cache key `${style}:${map}`): map thường (`neon`) sàn gạch đá + rune khắc, bàn thờ trung tâm + vòng phép xoay, tường neon dày có gạch, trụ pha lê, đuốc; map **endless** (`paintEndlessFloor`): sàn gạch kim cương 45° tím-violet, vòng phép trung tâm lớn `ENDLESS_RING = 760` (octagram + sao 8 cánh + lõi 16 tia), 12 bệ pha lê, 6 monolith, tường obsidian viền vàng, đèn hiệu pha lê; ember/ambient; cache theo theme (`invalidateCache` khi đổi bảng màu).
- `MatchRenderer.ts` — theo dõi `currentMap: ArenaMap` từ `snap.map` (reset khi rời trận) và truyền map vào `Arena.drawBackdrop`/`drawFloor`.
- `MenuBackdrop.ts` — backdrop động dùng chung cho menu/lobby (`new MenuBackdrop('menu' | 'lobby')`, chỉ chạy khi màn hình hiển thị): vẽ lại arena + bàn thờ rune + trụ + tinh thể XP + 3 chibi biểu diễn vung vũ khí (Neon Sprite trái, Holy Paladin phải, quán quân giữa sân mặc định Tier 30 Neon Sovereign, đổi được qua `setFeaturedTier(tier)` khi bấm dải tiến hóa) + ember màn hình; tôn trọng `prefers-reduced-motion`.
- `chibiIcon.ts` — `drawChibiIcon(canvas, tier, sizeCss, opts)` vẽ 1 chibi tĩnh (dải 30 dạng, preview hồ sơ 128px, portrait HUD, avatar lobby, orb bục kết quả); twinkle lấp lánh, tự fit chibi cấp cao (cánh/vương miện) trong khung; `opts.portrait` thêm halo + vòng chân theo màu người chơi, `opts.tint` nhuộm hue theo màu người chơi (avatar lobby).
- `palette.ts`, `RenderUtils.ts` — bảng màu Dark Neon Fantasy + token `INK`/`STONE*`, glow sprite cache, gradient cache.

### src/network/
- `NetworkAdapter.ts` — interface transport + adapter message envelope (`AdapterMessage`).
- `peerjs/PeerJsAdapter.ts` — PeerJS host/client, retry tạo peer, `dialHost` nhiều lần, reconnect, `hostLeft`.
- `socketio/SocketIoAdapter.ts` — kết nối server tùy chọn qua Socket.io.
- `RoomSession.ts` — orchestration mức cao (`local`, `p2p-host`, `p2p-client`, `server-host`, `server-client`): tạo/join phòng, vòng lặp gửi input 30 Hz, nhận snapshot, lưu 48 input gần nhất (`recentInputs`), `armWelcome` có timeout, `hasLocalAuthority`. Endless: `onRoomClosed` callback, `closedByHost`, nhận `H2C roomClosed` → `handleRoomClosed()` (một lần) → dọn session, hẹn ngắt P2P sau 220 ms để client nhận `roomClosed`; `respawn()` gửi `C2H respawn`; debug local `debugKill(id?)`, `debugSetTimeLeft(sec)`.
- `roomCode.ts` — sinh/kiểm tra mã phòng 5 ký tự + peer id + clientId (sessionStorage).
- `ice.ts` — cấu hình STUN/TURN.

### src/ui/
- `MenuScreen.ts`, `LobbyScreen.ts`, `Hud.ts`, `TouchControls.ts`, `InputController.ts`, `Overlays.ts` (Pause, Results, HostLeft, Reconnect, Toasts), `settings.ts` (persist localStorage), `dom.ts`.
  - `Hud.ts`: thanh HP + thanh EXP (`EXP: x/y`), thanh XP tiến hóa, chân dung cấp hiện tại, chip buff/combo, leaderboard, nút ↻ xoay ngang / toàn màn hình / âm thanh / menu; cập nhật DOM tiết chế (≤ 10 lần/giây). Endless: chuỗi cấp + tên dạng, `.hud-stage-pill` = nhãn chế độ (`VÔ TẬN 30 PHÚT`), `.hud-timer` `MM:SS` từ `snap.timeLeft` (đỏ nhấp nháy `.danger` khi còn ≤ 60 s hoặc sudden death), `.hud-goal` = `Hồi sinh vô hạn · Giữ cấp & XP` (khi kết thúc: `Hết giờ · Đang tổng kết`), overlay chết `.death-overlay` endless (`TRỞ LẠI ĐẤU TRƯỜNG` / `ĐÃ GỤC NGÃ` / note giữ cấp & XP / `.death-count` “Hồi sinh sau X.Xs” / nút `.death-respawn` “Hồi sinh ngay”, bật sau 0.25 s, gọi `cb.onRespawn`).
  - `LobbyScreen.ts`: chọn chế độ `.seg-modes` 3 nút (`deathmatch`, `survival`, `endless` + tag `MAP MỚI`); chọn endless hiện `.duration-lock` “30:00 · Cố định · Đấu Trường Vô Tận luôn kéo dài đúng 30 phút”, ẩn `.chip-grid`, đổi hint luật; guest thấy lựa chọn của host qua `lobby` message (nút chế độ bị disable, khóa thời lượng).
  - `InputController.ts`: PC `WASD`/mũi tên + chuột + `Space`; `Shift`/`K` **tap** (< 0.28s) = Lướt, **hold** (≥ 0.28s) = Tăng tốc; mobile kiểm tra tap/hold tương tự trên nút LƯỚT.
  - `TouchControls.ts`: joystick động nửa trái + Chém + LƯỚT (tap = dash, hold = sprint, `-25 EXP`, mờ khi thiếu EXP), đa điểm theo `pointerId`, toạ độ quy đổi theo `.force-landscape`.
- **Hệ thị giác Ink Arcade (`src/styles/base.css` + `menu.css`/`lobby.css`/`hud.css`/`overlays.css`/`touch.css`/`responsive.css`)**: token `--ink`/`--ink-soft`/`--panel-bg`/`--panel-alt`/`--shadow-hard`/`--bevel`, panel nền đặc viền mực + bóng đổ cứng (không `backdrop-filter`/blur), nút arcade bevel (vàng `#ffc83d` chính, xanh `#2a72c9` phụ, đỏ `#e2334f` nguy hiểm, cam `#ff8f3f` mời phòng), input dạng rãnh chìm, thẻ tag viền mực. `menu.css` dựng bố cục game-home 3 cột (hero + hồ sơ trái, sân khấu chibi giữa, bảng chơi phải, dải tiến hóa dưới) vừa khít 1280×720 không cuộn, 1 cột ≤ 920px; lobby/overlay/HUD dùng canvas chibi do `chibiIcon.ts` vẽ; lobby có backdrop `MenuBackdrop('lobby')` và footer điều khiển PC/Mobile. Bảng màu `:root[data-style='pastel']` vẫn được hỗ trợ qua cùng token.

- `Overlays.ts` — Pause, Results, HostLeft, Reconnect, Toasts. `ResultsView`/`ResultsOverlay` hỗ trợ chế độ endless (`.results-endless`): kicker “VÔ TẬN 30 PHÚT · TỔNG KẾT”, tiêu đề “NHÀ VÔ ĐỊCH VÔ TẬN!” (hạng #1) hoặc “HẠNG #N”, bảng `# | Chiến binh | Cấp tiến hóa | Kill | Hồi sinh | Thời gian | Điểm`, dòng tổng kết `.results-sub`, ghi chú `.results-endless-note`, đếm ngược `.results-count-text` “Phòng sẽ tự đóng sau Ns” + thanh `.results-count-bar`; ẩn `.results-actions`/`.results-guest-note` (không có nút chơi lại).

### src/audio/
- `AudioEngine.ts` — Web Audio synth SFX + ambient BGM, mute, unlock theo user gesture.

### server/ (tùy chọn)
- `src/index.ts` — Socket.io authoritative server (Node http + socket.io, `/health`, `room:create`/`room:join`/`msg`/`relay`, `transferHost`), tái sử dụng `RoomAuthority`; relay `H2C` (kể cả `roomClosed` của chế độ endless) tới các peer trong phòng.
- `package.json` — dependencies riêng (`socket.io`, `tsx`, TypeScript).

## 4. Giao thức tóm tắt
- Mọi message có `{ v: PROTOCOL_VERSION, t, seq }`; khi đi qua adapter, message được bọc trong `WireEnvelope { t: 'relay', v, seq, payload }` (adapter tự mở envelope trước khi giao cho `RoomSession`).
- `C2H`: `hello`, `ready`, `settings`, `start`, `toLobby`, `input`, `respawn`, `ping`, `leave`.
- `H2C`: `welcome`, `lobby`, `snapshot`, `pong`, `error`, `notice`, `hostLeft`, `roomClosed` (`{ t: 'roomClosed', v, seq, reason? }` — host đóng phòng, vd `'endless-time-up'`).
- `Snapshot`: tick, stage, mode, **map** (`'neon' | 'endless'`), timeLeft, duration, **respawnDelay**, elapsed, countdown, safeRadius, suddenLeft, players[] (kèm `ack`, `dashActive`, `dashCd`, `slow`, `buffs`, `exp`, `maxExp`, `totalExp`, `weaponAngle`, `atk`, `atkProg`, `atkAngle`, `atkDir`, `sprinting`, `slashCombo`, `scale`, `moving`, `evolveT?`, `evolvePower?`, `deaths`, `deadFor`, `respawnIn`, `invuln`, `eliminated`, `topTier`), pickups[], holes[], events[], results[] (kèm `respawns`).
  - Mọi trường mới của các đợt EXP/FIX-4/chibi đều **additive**: phía đọc luôn dùng giá trị mặc định (`exp ?? 0`, `maxExp ?? 100`, `weaponAngle ?? angle`, `atk ?? 'idle'`, `scale ?? 1`, `moving ?? false`, `evolveT ?? 0`) để snapshot cũ vẫn đọc được; `evolveT`/`evolvePower` bị lược khỏi snapshot khi `evolveT <= 0` để tiết kiệm byte.
- `GameEvent`: `slash` (`range`, `arc`, `combo?`), `hit`, `dash`, `evolve` (`fromTier`, `merged?`), `death`, `respawn`, `pickup`, `shock` (kind `evolve`/`frost`/...), `lightning`, `blink`, `phoenix`, `exp` (`kind: 'levelup'|'spend'|'deny'`).

## 5. Luồng dữ liệu trận đấu & chuyển động
1. Host `RoomAuthority.startGame()` tạo `GameSim` từ settings + danh sách người chơi + bot.
2. Mỗi 1/30 s: `RoomSession.pumpAuthority()` → gom input mới nhất → `authority.tick(dt)` → `GameSim.tick` → outbox (`lobby`/`snapshot`/`event`).
3. Host phát snapshot cho client qua DataChannel; đồng thời giao trực tiếp cho `MatchRenderer` của host. Local host cũng chạy dự đoán nhưng ở chế độ local-authority (giữ dash vừa bấm, không replay input).
4. Client nhận snapshot → lưu buffer nội suy (tối đa 6) → `reconcileLocalPrediction` (remote-client) replay các input chưa được ack → renderer vẽ vị trí local = dự đoán + offset hiệu chỉnh tắt dần.
5. Remote players: nội suy giữa 2 snapshot quanh `renderTick = latestTick - INTERP_TICKS`, ngoại suy ngắn ≤ 0.14 s khi thiếu snapshot; góc nội suy theo đường ngắn nhất.
6. 60 FPS: `MatchRenderer.frame(dt)` lấy trạng thái đã nội suy/dự đoán → vẽ arena, nhân vật, VFX, HUD (HUD cập nhật từ snapshot, tối đa tiết chế DOM mỗi frame).
7. Endless: `GameSim.step` đếm `timeLeft` (từ 1800 s) → snapshot gửi kèm `map: 'endless'`; hết giờ `finish()` → `stage = 'ended'` + `results` (kèm `respawns`) → `main.ts` hiện `ResultsOverlay` endless (`closeInSec = ENDLESS.resultsCloseDelay`); sau 6 s host `RoomAuthority.closeRoom('endless-time-up')` phát `H2C roomClosed` → `RoomSession.handleRoomClosed` → `main.ts` `handleRoomClosed` reset HUD/input/renderer/overlay, đưa về menu + toast “Phòng đã đóng do hết 30 phút”. Client nhận `roomClosed` (hoặc phát hiện host mất) đi cùng luồng đó nên không bao giờ treo ở bảng kết quả.

## 6. Chống hack & giới hạn
- Input được clamp: `move` chuẩn hoá ≤ 1, `aim` hữu hạn; `dashSeq` chỉ kích hoạt dash khi hết cooldown.
- Vị trí luôn do host tính từ input; kẹp trong bán kính arena; va chạm trụ giải quyết phía host.
- Tên ≤ 16 ký tự (lọc ký tự điều khiển); màu thuộc palette; settings sanitize (bot 0–7, thời gian theo `DURATION_OPTIONS`, tổng người + bot ≤ 8).
- Giới hạn tần suất gói tin phía host/server, bỏ qua gói sai/trùng; input queue tối đa 4, mỗi tick áp dụng tối đa 1 input.
- Snapshot làm tròn số, không gửi dữ liệu nội bộ như hitIds/AI.
- `window.__evowars` (chỉ tồn tại phía trình duyệt local, host-only, không có trong protocol): `screen`, `mode`, `phase`, `localId`, `roomCode`, `latestSnapshot`, `fps`, `cameraZoom`, `renderPos`, `grantXp`, `grantExp`, `spawnPickup`, `clearBots`, `clearPickups`, `eventCursor`, `eventsSince(cursor)`, `kill(id?)`, `setTimeLeft(sec)` — phục vụ smoke test/gallery (event log ghi tại `onSnapshot`, dedupe theo object snapshot, ring 600 event), không mở bề mặt cheat qua mạng (client từ xa không gọi được; server Socket.io không expose các hàm này).

## 7. Deploy
- `npm run build` → `dist/` với `base: './'`.
- GitHub Actions `.github/workflows/deploy.yml` build & deploy GitHub Pages khi push `main` (cần bật **Settings → Pages → Source: GitHub Actions**).
- Fallback deploy tay: build rồi push `dist/` lên nhánh `gh-pages`, bật Pages từ nhánh đó.
- Dedicated server: `cd server && npm install && npm start` (hoặc `npm run server:dev` từ root), sau đó nhập URL server vào Cài đặt → Server URL (hoặc `VITE_SERVER_URL`).
