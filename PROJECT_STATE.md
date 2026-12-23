# PROJECT_STATE — EvoWars: Neon Arena

> Luôn đọc file này đầu tiên khi tiếp tục phiên làm việc. Cập nhật sau mỗi giai đoạn.

## Trạng thái tổng
- Giai đoạn hiện tại: **G7 — Tối ưu, QA & deploy** (mã nguồn + nâng cấp + tối ưu chuyển động + đợt nâng cấp brief mới: LAN URL, chân/tay nhân vật, combo chém 3 nhát, 2 bảng màu runtime, nút toàn màn hình, PWA, script deploy — đã commit, push `main` và deploy lại `gh-pages`; live: https://kimquan2005-a11y.github.io/evowars-neon-arena/).
- Typecheck: **PASS** (`npm run typecheck`).
- Build: **PASS** (`npm run build` → `dist/`, `base: './'`).
- Smoke tests (Playwright headless Chromium):
  - `node tests/smoke.mjs solo` → **12/12 PASS**.
  - `node tests/smoke.mjs mobile` → **22/22 PASS**.
  - `node tests/smoke.mjs p2p` → **12/12 PASS** (2 context, PeerJS cloud thật).
- Server tùy chọn (`server/`): mã nguồn hoàn chỉnh, **chưa cài dependency / chưa smoke-test** trong phiên này.
- Deploy: **đã deploy** — repo công khai `https://github.com/kimquan2005-a11y/evowars-neon-arena` (nhánh `main`), bản chạy tại `https://kimquan2005-a11y.github.io/evowars-neon-arena/` (nhánh `gh-pages`, kiểm tra live: menu + tạo phòng P2P `prod` + guest vào phòng qua link mời + đồng bộ vị trí, 0 console error).
- Workflow `.github/workflows/deploy.yml`: giữ local, chưa push (token thiếu scope `workflow`); muốn CI tự deploy thì thêm qua GitHub UI rồi đổi Pages Source sang GitHub Actions.

## Kiến trúc tóm tắt
- Frontend: Vite + TypeScript strict + Canvas 2D thuần (không PixiJS), PeerJS (WebRTC DataChannel), Socket.io client (tùy chọn).
- Mô hình mạng: Host-Authoritative. Logic mô phỏng thuần nằm ở `src/core/simulation.ts` + `src/core/RoomAuthority.ts`, dùng chung cho host P2P trong browser và server Node tùy chọn.
- Signaling P2P: PeerJS cloud (`0.peerjs.com`) + STUN Google/Cloudflare + TURN tùy chọn qua `VITE_TURN_*`. Peer id: host `evowars-v2-<env>-<CODE>`, client `evowars-v2-<env>-c-<clientId>`.
- Giao thức `PROTOCOL_VERSION = 2`: client chỉ gửi `ClientInput` (`seq, moveX, moveY, aim, attack, dashSeq`); host trả `Snapshot` 15 Hz kèm `ack` (input seq đã áp dụng của từng người chơi) và event.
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
- **G6–G7 (nâng cấp + chuyển động)**: hoàn tất phần mã, typecheck/build pass, 3 bộ smoke pass (solo 12, mobile 22, p2p 12).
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

## Việc tiếp theo
1. ~~Khởi tạo git repo, commit, tạo repo GitHub `kimquan2005-a11y/evowars-neon-arena`, push `main`.~~ (xong)
2. ~~Deploy GitHub Pages và kiểm tra URL công khai.~~ (xong — nhánh `gh-pages`)
3. (Tùy chọn) Thêm workflow `.github/workflows/deploy.yml` qua GitHub UI (cần scope `workflow`) để CI tự deploy khi push `main`.
4. (Tùy chọn) Cài dependency + typecheck + smoke-test server Socket.io.
5. (Tùy chọn) Bổ sung assertion smoke riêng cho nâng cấp (tiến hóa nhiều cấp, zoom camera, nhặt item đồng bộ giữa 2 peer) và đo độ mượt ở trình duyệt GPU thật 60 FPS (môi trường hiện tại chặn cửa sổ Chromium headed; headless dùng SwiftShader ~10 FPS).

## Hạn chế đã biết
- Headless Playwright dùng SwiftShader (7–11 FPS) nên không đo được cảm giác 60 FPS thật; logic dự đoán/nội suy đã được kiểm chứng bằng số liệu ở mức frame (dash ~180 px, không giật lùi khi đủ frame).
- P2P phụ thuộc PeerJS broker công khai + STUN; mạng NAT đối xứng cần cấu hình TURN (`VITE_TURN_*`).
- `tests/smoke.mjs` chưa có assertion riêng cho nâng cấp (items/buff/zoom).
