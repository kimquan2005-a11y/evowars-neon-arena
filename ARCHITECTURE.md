# ARCHITECTURE — EvoWars: Neon Arena

## 1. Tổng quan
Game web 2D top-down đấu trường tiến hóa 12 cấp (phong cách Dark Neon Fantasy, nhân vật chibi procedural). Chạy tĩnh trên GitHub Pages (mặc định P2P WebRTC qua PeerJS, room code 5 ký tự, có link mời `?room=CODE`) hoặc dùng dedicated server Node.js + Socket.io (tùy chọn).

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
- **Chống hack cơ bản**: kẹp biên arena, chuẩn hoá/clamp input, giới hạn tần suất input, cooldown chém/dash do host quyết định, validate settings/name/color, `hello.clientId` phải khớp peer id của transport, rate limit gói tin.

## 3. Module chính
### src/shared/ (thuần TypeScript, không DOM)
- `types.ts` — profile, settings, lobby, `Snapshot`, `PlayerSnapshot` (có `ack`, `dashActive`, `dashCd`, `slow`, `buffs`, `exp`, `maxExp`, `totalExp`, `weaponAngle`, `atk`, `atkProg`, `atkAngle`, `atkDir`, `sprinting`, `slashCombo`, **`scale`**, **`moving`**, **`evolveT?`**, **`evolvePower?`**), `PickupSnapshot`, `HoleSnapshot`, `GameEvent` (`slash` kèm `range`/`arc`/`combo?`; `evolve` kèm `fromTier`/`merged?`), `ClientInput` (kèm `sprint?`). Mọi trường mới đều additive, phía đọc dùng mặc định.
- `constants.ts` — tick rate, snapshot cadence, `INTERP_DELAY_MS`, `ARENA_RADIUS = 1600`, giới hạn phòng, `PARTICLE_BUDGET`, `DURATION_OPTIONS`, sanitize helpers.
- `evolution.ts` — **nguồn sự thật 12 dạng chibi**: `EvolutionDef` (index, name, title, shape, weapon, primary/secondary/gem/trail, traits) và `EvolutionProfile` (scale 1.00 → 2.20, `attackReach` 78 → 222 px, `arcDeg` 110° → 180°, `moveSpeed`, `attackCooldown`, `maxHp`, `damage`, `dashCooldown`, `cameraZoom` 1.000 → 0.820, `xpToReach`); `EVOLUTIONS`, `getEvolution(tier)`, `evolutionLabel(tier)`.
- `balance.ts` — suy ra `TIER_TABLE`/`getTierBalance(tier)` từ `evolution.ts` (không nhân đôi số): HP, damage, speed, range, dash CD, radius = `BASE_RADIUS * scale`, slash sweep/arc, XP; combat constants, bot difficulty, XP/combo/respawn, và `EXP_CONFIG` (EXP tiêu hao cho Lướt/Tăng tốc, `maxExpForTier`, `SPRINT_SPEED_MULT`).
- `items.ts` — 20 loại vật phẩm/buff (`PickupKind`, `BuffKind`, thời lượng, mô tả).
- `protocol.ts` — `PROTOCOL_VERSION = 2`, union `C2HMessage` / `H2CMessage`.
- `rng.ts` — PRNG có seed cho trang trí procedural.

### src/core/ (logic thuần, không DOM/render/ui/audio)
- `simulation.ts` — `GameSim`: vòng lặp mô phỏng, chiến đấu (windup/active/recovery sector hitbox, knockback, hitstop), XP/combo, **EXP resource** (grant khi hit/kill/buff, tiêu cho dash/sprint, từ chối khi thiếu, lên cấp khi đầy, reset khi chết, không tụt cấp), **tách góc thân `angle` / vũ khí `weaponAngle`**, đẩy tách va chạm, respawn 3s, sudden death, pickups/buffs/items, orb, bot AI, sự kiện VFX; `triggerEvolve` gộp mọi cấp nhảy trong một lần (`fromTier`, `merged = newTier - oldTier`) và đặt `evolveT = 0.55 + merged * 0.12`, `evolvePower = clamp(merged / 3, 0.35, 1)` cho renderer; slash event mang `range`/`arc` thực của cấp; `buildSnapshot` ghi `ack = input.seq` đã áp dụng, `scale`, `moving`, `evolveT`/`evolvePower` (chỉ gửi khi `evolveT > 0`). Debug host-only: `debugGrantExp`, `debugClearBots`, `debugClearPickups`.
- `RoomAuthority.ts` — quản lý phòng/lobby/phase/settings/start/tick/hello/reconnect, dùng chung cho host P2P và server; outbox `flush()`; debug helper `debugGrantXp`/`debugGrantExp`/`debugClearBots`/`debugClearPickups`/`debugSpawnPickup` (không bao giờ gửi qua mạng).
- `Bot.ts` — AI bot theo máy trạng thái (DODGE/FLEE/ATTACK/SEEK/FARM/IDLE), xuất `ClientInput` như người.
- `prediction.ts` — dự đoán cục bộ thuần: `stepLocalPrediction`, `reconcileLocalPrediction` (nhánh local-authority và remote-client replay pending inputs).
- `Camera.ts` — follow lerp 11/s, look-ahead mượt, zoom theo `getTierBalance(tier).cameraZoom` (1.0 → 0.82), screen shake, `snapTo`.
- `collision.ts`, `Player.ts`, `Match.ts`, `GameLoop.ts`, `InputState.ts`, `simTypes.ts` — va chạm, thực thể, vòng đời trận, fixed timestep, kiểu nội bộ.

### src/render/ (Canvas 2D procedural, chỉ đọc state)
- `MatchRenderer.ts` — nhận snapshot, nội suy remote theo tick clock, dự đoán + hiệu chỉnh vị trí local, xếp hàng event remote, camera look-ahead theo vận tốc local, gọi render modules.
- `drawPlayer.ts` — nhân vật chibi procedural 12 dạng (layer: ground aura → shadow → afterimage → thân → trang phục/phụ kiện → đầu to chibi/face → chi tiết trước → buff aura → vũ khí → outline/hit flash → VFX); hoạt ảnh thở, nhún chạy, windup/quét/recovery, squash & stretch khi dash, co/charge → bung khi tiến hóa, chớp mắt + con ngươi nhìn theo hướng ngắm, biểu cảm (vui khi ăn orb/lên cấp, giận khi chém, đau khi trúng đòn). Hàm thuần `PlayerVisual`, `drawPlayer`, `drawPlayerSilhouette`. **2D cartoon:** `CHARACTER_RENDER_SCALE = 2` + `tierVisualBoost(tier)` (1 + tier×0.018, chỉ phóng to phần vẽ, không đổi collision radius/cân bằng) — Imp hiển thị ≈ 88 px đường kính, lớn dần theo cấp tới Neon God; lineart màu tối hài hòa `lineColor(secondary, primary)` + `refinedLineWidth(R)` (~0.028–0.036R, kẹp 1.15–3.2px) thay vì viền đen dày thô; hit flash là lớp phủ trắng-đỏ không additive (không thành đốm trắng), evolve flash vẽ kiểu cel + `drawTwinkle`.
- `chibiShared.ts`, `chibiHead.ts`, `chibiBody.ts` — helper vẽ đầu/thân/phụ kiện chibi (tai, sừng, cánh, đuôi, giáp, rune) theo phong cách cartoon: `Look`, `tierVisualBoost`/`tierWeaponBoost`, `lineColor`/`refinedLineWidth`/`strokeRefined`/`strokeRim`, `drawSpecularArc` (vệt bóng loáng), `starPath`/`drawTwinkle` (lấp lánh 4 cánh), `heartPath`/`circlePath`/`diamondPath`, cache path/gradient.
- `drawWeapon.ts` — 12 loại vũ khí theo cấp (gậy phép, lửa hồ ly, kiếm, kiếm hiệp sĩ, song đao, katana, trượng pha lê, thánh kiếm, lưỡi hái, nanh rồng, kích phượng hoàng, vũ khí vũ trụ) với lineart `lineColor`/`refinedLineWidth` + lõi neon + specular/twinkle, slash arc 3 lớp kèm viền tối bên dưới, afterimage dash.
- `itemIcons.ts` — icon 20 vật phẩm/buff có khung viền + halo xoay + lõi sáng; sprite XP orb viền mực.
- `VfxSystem.ts` — pool hạt, chữ bay có viền mực (damage number, nhãn buff gọn), sóng xung kích (gộp theo `merged`, tối đa 3 vòng), sét, hố đen, phân thân, blink, phoenix, kiếm vệ tinh.
- `Arena.ts` — nền arena prerender (sàn gạch đá + rune khắc, bàn thờ trung tâm + vòng phép xoay, tường neon dày có gạch, trụ pha lê, đuốc), ember/ambient; cache theo theme (`invalidateCache` khi đổi bảng màu).
- `MenuBackdrop.ts` — backdrop động dùng chung cho menu/lobby (`new MenuBackdrop('menu' | 'lobby')`, chỉ chạy khi màn hình hiển thị): vẽ lại arena + bàn thờ rune + trụ + tinh thể XP + 3 chibi biểu diễn vung vũ khí (Imp trái, Holy Knight phải, quán quân giữa sân mặc định Tier 12 Neon God, đổi được qua `setFeaturedTier(tier)` khi bấm dải tiến hóa) + ember màn hình; tôn trọng `prefers-reduced-motion`.
- `chibiIcon.ts` — `drawChibiIcon(canvas, tier, sizeCss, opts)` vẽ 1 chibi tĩnh (dải 12 dạng, preview hồ sơ 128px, portrait HUD, avatar lobby, orb bục kết quả); twinkle lấp lánh, tự fit chibi cấp cao (cánh/vương miện) trong khung; `opts.portrait` thêm halo + vòng chân theo màu người chơi, `opts.tint` nhuộm hue theo màu người chơi (avatar lobby).
- `palette.ts`, `RenderUtils.ts` — bảng màu Dark Neon Fantasy + token `INK`/`STONE*`, glow sprite cache, gradient cache.

### src/network/
- `NetworkAdapter.ts` — interface transport + adapter message envelope (`AdapterMessage`).
- `peerjs/PeerJsAdapter.ts` — PeerJS host/client, retry tạo peer, `dialHost` nhiều lần, reconnect, `hostLeft`.
- `socketio/SocketIoAdapter.ts` — kết nối server tùy chọn qua Socket.io.
- `RoomSession.ts` — orchestration mức cao (`local`, `p2p-host`, `p2p-client`, `server-host`, `server-client`): tạo/join phòng, vòng lặp gửi input 30 Hz, nhận snapshot, lưu 48 input gần nhất (`recentInputs`), `armWelcome` có timeout, `hasLocalAuthority`.
- `roomCode.ts` — sinh/kiểm tra mã phòng 5 ký tự + peer id + clientId (sessionStorage).
- `ice.ts` — cấu hình STUN/TURN.

### src/ui/
- `MenuScreen.ts`, `LobbyScreen.ts`, `Hud.ts`, `TouchControls.ts`, `InputController.ts`, `Overlays.ts` (Pause, Results, HostLeft, Reconnect, Toasts), `settings.ts` (persist localStorage), `dom.ts`.
  - `Hud.ts`: thanh HP + thanh EXP (`EXP: x/y`), chip buff/combo, leaderboard, nút ↻ xoay ngang / toàn màn hình / âm thanh / menu; cập nhật DOM tiết chế (≤ 10 lần/giây).
  - `InputController.ts`: PC `WASD`/mũi tên + chuột + `Space`; `Shift`/`K` **tap** (< 0.28s) = Lướt, **hold** (≥ 0.28s) = Tăng tốc; mobile kiểm tra tap/hold tương tự trên nút LƯỚT.
  - `TouchControls.ts`: joystick động nửa trái + Chém + LƯỚT (tap = dash, hold = sprint, `-25 EXP`, mờ khi thiếu EXP), đa điểm theo `pointerId`, toạ độ quy đổi theo `.force-landscape`.
- **Hệ thị giác Ink Arcade (`src/styles/base.css` + `menu.css`/`lobby.css`/`hud.css`/`overlays.css`/`touch.css`/`responsive.css`)**: token `--ink`/`--ink-soft`/`--panel-bg`/`--panel-alt`/`--shadow-hard`/`--bevel`, panel nền đặc viền mực + bóng đổ cứng (không `backdrop-filter`/blur), nút arcade bevel (vàng `#ffc83d` chính, xanh `#2a72c9` phụ, đỏ `#e2334f` nguy hiểm, cam `#ff8f3f` mời phòng), input dạng rãnh chìm, thẻ tag viền mực. `menu.css` dựng bố cục game-home 3 cột (hero + hồ sơ trái, sân khấu chibi giữa, bảng chơi phải, dải tiến hóa dưới) vừa khít 1280×720 không cuộn, 1 cột ≤ 920px; lobby/overlay/HUD dùng canvas chibi do `chibiIcon.ts` vẽ; lobby có backdrop `MenuBackdrop('lobby')` và footer điều khiển PC/Mobile. Bảng màu `:root[data-style='pastel']` vẫn được hỗ trợ qua cùng token.

### src/audio/
- `AudioEngine.ts` — Web Audio synth SFX + ambient BGM, mute, unlock theo user gesture.

### server/ (tùy chọn)
- `src/index.ts` — Socket.io authoritative server (Node http + socket.io, `/health`, `room:create`/`room:join`/`msg`/`relay`, `transferHost`), tái sử dụng `RoomAuthority`.
- `package.json` — dependencies riêng (`socket.io`, `tsx`, TypeScript).

## 4. Giao thức tóm tắt
- Mọi message có `{ v: PROTOCOL_VERSION, t, seq }`; khi đi qua adapter, message được bọc trong `WireEnvelope { t: 'relay', v, seq, payload }` (adapter tự mở envelope trước khi giao cho `RoomSession`).
- `C2H`: `hello`, `ready`, `settings`, `start`, `toLobby`, `input`, `respawn`, `ping`, `leave`.
- `H2C`: `welcome`, `lobby`, `snapshot`, `pong`, `error`, `notice`, `hostLeft`.
- `Snapshot`: tick, stage, mode, timeLeft, duration, elapsed, countdown, safeRadius, suddenLeft, players[] (kèm `ack`, `dashActive`, `dashCd`, `slow`, `buffs`, `exp`, `maxExp`, `totalExp`, `weaponAngle`, `atk`, `atkProg`, `atkAngle`, `atkDir`, `sprinting`, `slashCombo`, `scale`, `moving`, `evolveT?`, `evolvePower?`), pickups[], holes[], events[], results[].
  - Mọi trường mới của các đợt EXP/FIX-4/chibi đều **additive**: phía đọc luôn dùng giá trị mặc định (`exp ?? 0`, `maxExp ?? 100`, `weaponAngle ?? angle`, `atk ?? 'idle'`, `scale ?? 1`, `moving ?? false`, `evolveT ?? 0`) để snapshot cũ vẫn đọc được; `evolveT`/`evolvePower` bị lược khỏi snapshot khi `evolveT <= 0` để tiết kiệm byte.
- `GameEvent`: `slash` (`range`, `arc`, `combo?`), `hit`, `dash`, `evolve` (`fromTier`, `merged?`), `death`, `respawn`, `pickup`, `shock` (kind `evolve`/`frost`/...), `lightning`, `blink`, `phoenix`, `exp` (`kind: 'levelup'|'spend'|'deny'`).

## 5. Luồng dữ liệu trận đấu & chuyển động
1. Host `RoomAuthority.startGame()` tạo `GameSim` từ settings + danh sách người chơi + bot.
2. Mỗi 1/30 s: `RoomSession.pumpAuthority()` → gom input mới nhất → `authority.tick(dt)` → `GameSim.tick` → outbox (`lobby`/`snapshot`/`event`).
3. Host phát snapshot cho client qua DataChannel; đồng thời giao trực tiếp cho `MatchRenderer` của host. Local host cũng chạy dự đoán nhưng ở chế độ local-authority (giữ dash vừa bấm, không replay input).
4. Client nhận snapshot → lưu buffer nội suy (tối đa 6) → `reconcileLocalPrediction` (remote-client) replay các input chưa được ack → renderer vẽ vị trí local = dự đoán + offset hiệu chỉnh tắt dần.
5. Remote players: nội suy giữa 2 snapshot quanh `renderTick = latestTick - INTERP_TICKS`, ngoại suy ngắn ≤ 0.14 s khi thiếu snapshot; góc nội suy theo đường ngắn nhất.
6. 60 FPS: `MatchRenderer.frame(dt)` lấy trạng thái đã nội suy/dự đoán → vẽ arena, nhân vật, VFX, HUD (HUD cập nhật từ snapshot, tối đa tiết chế DOM mỗi frame).

## 6. Chống hack & giới hạn
- Input được clamp: `move` chuẩn hoá ≤ 1, `aim` hữu hạn; `dashSeq` chỉ kích hoạt dash khi hết cooldown.
- Vị trí luôn do host tính từ input; kẹp trong bán kính arena; va chạm trụ giải quyết phía host.
- Tên ≤ 16 ký tự (lọc ký tự điều khiển); màu thuộc palette; settings sanitize (bot 0–7, thời gian theo `DURATION_OPTIONS`, tổng người + bot ≤ 8).
- Giới hạn tần suất gói tin phía host/server, bỏ qua gói sai/trùng; input queue tối đa 4, mỗi tick áp dụng tối đa 1 input.
- Snapshot làm tròn số, không gửi dữ liệu nội bộ như hitIds/AI.
- `window.__evowars` (chỉ tồn tại phía trình duyệt local, host-only, không có trong protocol): `screen`, `mode`, `phase`, `localId`, `roomCode`, `latestSnapshot`, `fps`, `cameraZoom`, `renderPos`, `grantXp`, `grantExp`, `spawnPickup`, `clearBots`, `clearPickups`, `eventCursor`, `eventsSince(cursor)` — phục vụ smoke test/gallery (event log ghi tại `onSnapshot`, dedupe theo object snapshot, ring 600 event), không mở bề mặt cheat qua mạng (client từ xa không gọi được; server Socket.io không expose các hàm này).

## 7. Deploy
- `npm run build` → `dist/` với `base: './'`.
- GitHub Actions `.github/workflows/deploy.yml` build & deploy GitHub Pages khi push `main` (cần bật **Settings → Pages → Source: GitHub Actions**).
- Fallback deploy tay: build rồi push `dist/` lên nhánh `gh-pages`, bật Pages từ nhánh đó.
- Dedicated server: `cd server && npm install && npm start` (hoặc `npm run server:dev` từ root), sau đó nhập URL server vào Cài đặt → Server URL (hoặc `VITE_SERVER_URL`).
