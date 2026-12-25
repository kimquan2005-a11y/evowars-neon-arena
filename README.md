# EvoWars: Neon Arena — Dark Neon Fantasy 2D Online

Game web 2D top-down multiplayer (lấy cảm hứng EvoWars.io): bạn điều khiển một sinh linh chibi trong đấu trường Dark Neon Fantasy, chém bot/đối thủ để lấy XP, **tiến hóa qua 12 cấp** với ngoại hình và sức mạnh thay đổi rõ rệt, nhặt **20 loại vật phẩm/buff**, tiêu **EXP** cho Lướt/Tăng tốc và leo leaderboard. Chơi **online real-time qua WebRTC P2P** (không cần backend) hoặc qua server Node + Socket.io tùy chọn; build tĩnh deploy lên GitHub Pages, chơi được trên PC lẫn điện thoại.

**Chơi ngay:** https://kimquan2005-a11y.github.io/evowars-neon-arena/

> Hợp đồng kỹ thuật đầy đủ: [`AGENTS.md`](./AGENTS.md). Kiến trúc triển khai: [`ARCHITECTURE.md`](./ARCHITECTURE.md). Trạng thái hiện tại: [`PROJECT_STATE.md`](./PROJECT_STATE.md).

## Tính năng nổi bật

- **12 cấp tiến hóa chibi procedural** (Imp → Neon God): Imp, Cat Spirit, Bunny Warrior, Chibi Knight, Shadow Assassin, Chibi Samurai, Cloud Sage, Holy Knight, Chibi Reaper, Baby Dragon, Phoenix Angel, Neon God — đầu to chibi mắt long lanh biết chớp/nhìn theo hướng ngắm, mỗi cấp đổi silhouette (tai mèo, tai thỏ, giáp hiệp sĩ, mũ samurai, mũ phù thủy, hào quang, lưỡi hái, sừng + cánh rồng, cánh lửa phượng hoàng, tinh vân + hố đen mini), vũ khí riêng (gậy phép, lửa hồ ly, kiếm, kiếm hiệp sĩ, song đao, katana, trượng pha lê, thánh kiếm, lưỡi hái, nanh rồng, kích phượng hoàng, vũ khí vũ trụ) và màu chủ đạo riêng; kích thước 1.0× → 2.2×, tầm chém 78 → 222 px, cung quét 110° → 180°, HP 100 → 860, damage 12 → 148, cooldown chém 0.44 → 0.35 s, dash CD 1.60 → 1.05 s, camera zoom mượt 1.0 → 0.82 (hệ số).
- **Giao diện game 2D cartoon (Ink Arcade)**: thay bộ khung glassmorphism bằng phong cách hoạt hình 2D với lineart màu tối hài hòa + điểm sáng specular/twinkle — menu chính là **sân đấu sống** vẽ procedural (`MenuBackdrop`: nền arena, bàn thờ rune, trụ pha lê, 3 chibi biểu diễn vung vũ khí — Imp bên trái, Holy Knight bên phải, **quán quân nổi bật giữa sân** mặc định **Neon God** cấp 12, bấm bất kỳ dạng nào ở dải tiến hóa để đổi quán quân; tinh thể XP bay), logo game, thẻ hồ sơ chiến binh có chibi vẽ thật + chọn màu thân/hào quang, nút arcade **CHƠI NGAY / TẠO PHÒNG / VÀO PHÒNG**, dải **12 dạng tiến hóa** vẽ chibi (`chibiIcon`). Panel nền đặc + viền mực + bóng đổ cứng, nút bevel nổi, HUD có chân dung chibi theo cấp; lobby có cùng backdrop + avatar chibi nhuộm màu người chơi; bục kết quả có orb chibi. Không `backdrop-filter`, không gradient tím-xanh kiểu SaaS.
- **Hoạt ảnh nhân vật**: thở nhẹ khi đứng, nhún/nghiêng khi chạy, chém theo nhịp windup → quét → recovery, dash squash & stretch + afterimage mờ dần, hit flash trắng/đỏ + rung nhẹ, tiến hóa co năng lượng → bung + sóng xung kích + flash; nhảy nhiều cấp cùng lúc gộp thành **một** lần tiến hóa (`merged`) với hiệu ứng lớn hơn và đi thẳng tới cấp cao nhất.
- **EXP tiêu hao cho Lướt/Tăng tốc**: thanh EXP vàng cam dưới HP (`EXP: x/y`, tối đa `100 + cấp*30`), khởi đầu 40 EXP. **Lướt tốn 25 EXP** (cần ≥ 10 EXP, thiếu thì từ chối + nhấp nháy đỏ "THIẾU EXP"); **giữ Tăng tốc** (+38% tốc chạy) tốn 18 EXP/giây và dừng ngay khi hết EXP. Hạ gục địch +40 EXP, mỗi đòn trúng +10 EXP, ăn buff +15 EXP; đầy EXP tự lên cấp (giữ phần dư, tăng max EXP +30, hồi thêm phần HP chênh + 15% max HP mới); chết reset EXP về 0 (không tụt cấp vì tiêu EXP).
- **Chuyển động & tư thế tách biệt**: thân nhân vật luôn quay theo hướng chạy (hoặc hướng ngắm khi đứng yên), vũ khí + vệt chém quay theo hướng ngắm/vung kiếm độc lập; có thể vừa chạy vừa chém liên tục không khựng, có gia tốc mượt và đẩy tách nhân vật khi va chạm.
- **20 vật phẩm/buff**: Ngọc XP, Ngọc Cầu Vồng, Bình Máu, Khiên Neon, Cuồng Nộ, Giày Gió, Lưỡi Kiếm Khổng Lồ, Lưỡi Hái Tử Thần, Băng Phong, Hỏa Ngục, Xích Lôi, Hố Đen Mini, Phân Thân Bóng Tối, Nam Châm Vũ Trụ, Đồng Hồ Cát, Bom Tân Tinh, Lông Phượng Hoàng, Áo Choàng Bóng Đêm, Cổng Dịch Chuyển, Kiếm Vệ Tinh — đồng bộ qua snapshot/event, hiển thị chip buff trên HUD.
- **Online P2P Host-Authoritative**: tạo phòng nhận mã 5 ký tự, chia sẻ mã hoặc link mời `?room=CODE`; host mô phỏng toàn bộ gameplay 30 Hz, client chỉ gửi input và nhận snapshot 15 Hz.
- **Chuyển động mượt**: dự đoán cục bộ + đối chiếu theo `ack` (replay input chưa được xác nhận), nội suy remote theo tick clock, offset hiệu chỉnh tắt dần không giật lùi, camera follow + look-ahead theo vận tốc.
- **Bot AI** (DODGE / FLEE / ATTACK / SEEK / FARM) đi qua cùng pipeline input với người chơi; solo mặc định 5 bot.
- **Vòng đời trận**: `LOBBY → COUNTDOWN → PLAYING → SUDDEN_DEATH → RESULTS → LOBBY`, respawn 3 s (mất 25% XP), thắng sớm khi đủ kill target.
- **Mobile UX**: virtual joystick động nửa trái, nút **Chém** (giữ để chém liên tục) + nút **Lướt** (chạm nhanh = lướt, giữ = tăng tốc, hiển thị `-25 EXP`, vòng cooldown, tự mờ khi thiếu EXP) — đa điểm độc lập; HUD responsive an toàn tai thỏ; **tự xoay ngang** khi cầm dọc (CSS xoay 90° + tính lại kích thước canvas/joystick) kèm nút **↻ Xoay ngang** (toàn màn hình + khoá hướng ngang nếu trình duyệt hỗ trợ); `manifest` khai báo `orientation: landscape`; chống cuộn/zoom/chọn chữ.
- **Âm thanh Web Audio** procedural (SFX + nhạc nền nhẹ), mute, cài đặt lưu `localStorage`.
- **Hiệu năng**: Canvas 2D thuần, object pool cho particle/slash/afterimage/damage number, glow sprite pre-render, gradient cache (không tạo gradient mới trong vòng lặp entity), ngân sách hạt ≤ 600 desktop / ≤ 250 mobile, DPR ≤ 2, `dt` chặn trần 0.033 s, HUD cập nhật DOM tối đa 10 lần/giây, `ResizeObserver` cho canvas, tạm dừng khi ẩn tab.

## Điều khiển

> **Dùng nút LƯỚT/TĂNG TỐC sẽ tiêu hao EXP; hạ gục địch và ăn buff để hồi EXP**

| Hành động | PC | Mobile |
| --- | --- | --- |
| Di chuyển | `WASD` hoặc phím mũi tên (thân quay theo hướng chạy) | Giữ & kéo joystick nửa trái (thân quay theo hướng joystick) |
| Ngắm / chém | Chuột hướng + click/giữ chuột trái — chạy và chém độc lập, không khựng | Nút **Chém** (giữ để chém liên tục, tự ngắm theo joystick/đối thủ gần nhất) — bấm cùng lúc với joystick |
| Lướt (dash, −25 EXP) | `Space`, hoặc **chạm nhanh** `Shift`/`K` (nhả trong < 0.28 s) | **Chạm nhanh** nút **LƯỚT** (nhả trong < 0.32 s) |
| Tăng tốc (sprint, −18 EXP/giây) | **Giữ** `Shift` hoặc `K` (≥ 0.28 s), giữ `WASD` để chạy nhanh hơn 38% | **Giữ** nút **LƯỚT** (≥ 0.32 s) + giữ joystick |
| Tạm dừng / menu | `Esc` | Nút menu góc trên-phải |
| Xoay ngang / toàn màn hình | Nút toàn màn hình trên HUD/menu | Tự xoay khi cầm dọc, hoặc bấm **↻** trên HUD (toàn màn hình + khoá hướng ngang nếu máy hỗ trợ) |

- Lướt cần tối thiểu **10 EXP**; dưới ngưỡng nút LƯỚT mờ đi, bấm bị từ chối kèm nhấp nháy đỏ và dòng "THIẾU EXP" — không tốn EXP, không vào cooldown. Tiêu EXP chỉ trừ EXP, **không bao giờ làm tụt cấp**.
- Hạ gục địch **+40 EXP**, mỗi đòn trúng **+10 EXP**, ăn buff **+15 EXP**; đầy EXP tự lên cấp (phần dư được giữ lại, max EXP +30 mỗi cấp, hồi thêm phần HP chênh + 15% max HP mới). Chết reset EXP về 0.

## Chạy local

Yêu cầu **Node.js ≥ 20.19** và npm.

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # tsc && vite build → dist/
npm run preview   # http://localhost:4173
npm run typecheck # tsc --noEmit
```

Windows/PowerShell: nếu `npm` bị chặn bởi execution policy, dùng `npm.cmd` / `npx.cmd`.

### Chơi online thử trên máy

1. `npm run dev` rồi mở `http://localhost:5173` ở tab A → **Tạo phòng** → nhận mã 5 ký tự (hoặc bấm sao chép link mời).
2. Mở tab B (có thể dùng cửa sổ ẩn danh) → nhập mã hoặc mở link `/?room=CODE` → **Vào phòng**.
3. Trong lobby: chọn chế độ, số bot, thời lượng; người chơi bấm **Sẵn sàng**; host bấm **Bắt đầu**.

### Chơi trên điện thoại cùng Wi-Fi (LAN)

- `npm run dev` lắng nghe `0.0.0.0:5173` và tự in các URL LAN ra terminal (ví dụ `http://10.83.49.105:5173`).
- Mở đúng URL LAN đó trên điện thoại (cùng mạng Wi-Fi) → chơi solo/bot hoặc tạo phòng P2P. Trên Windows, lần đầu hãy cho phép Node qua Windows Firewall (Private network) nếu điện thoại không vào được.
- Bản build cũng LAN được bằng `npm run preview` (in URL `http://<IP>:4173`).
- Trên điện thoại: joystick nửa trái, nút **CHÉM**/**LƯỚT** bên phải; nút toàn màn hình ở góc trên-phải HUD (hoặc trong menu) để chơi fullscreen, có thể cài như app nhờ PWA (manifest + service worker cache asset ở bản production).
- **Mobile tự xoay ngang**: khi phát hiện thiết bị cảm ứng và màn hình đang dọc (cao > rộng), game tự áp `.force-landscape` — xoay khung chơi 90° vừa khít viewport, tính lại kích thước canvas/DPR, camera, joystick và nút cảm ứng (toạ độ chạm được quy đổi theo hướng xoay), nên vẫn chơi ngang được ngay cả khi trình duyệt không hỗ trợ khoá hướng. Nút **↻** trên HUD gọi toàn màn hình + `screen.orientation.lock('landscape')` nếu được phép; nếu không, khung tự xoay vẫn hoạt động. Khi xoay ngang thật, `.force-landscape` tự gỡ và layout trở về bình thường.
- Chơi cùng bạn qua LAN: một máy chạy `npm run dev`, mở URL LAN (vd `http://10.83.49.105:5173`) trên cả hai thiết bị → tạo phòng → chia sẻ mã 5 ký tự/link mời. Lưu ý PeerJS cloud cần mạng ra Internet; trong LAN chỉ cần tải trang qua IP LAN.

> P2P dùng PeerJS broker công khai + STUN Google/Cloudflare. Một số mạng NAT đối xứng cần TURN: cấu hình `VITE_TURN_URL`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` khi build, hoặc dùng chế độ server bên dưới.

## Kiểm thử

```bash
node tests/smoke.mjs solo     # 12/12 PASS — lobby, vào trận, di chuyển, dash, pause, respawn, results, chơi lại, console sạch
node tests/smoke.mjs mobile   # 25/25 PASS — 390×844 + 844×390, giảm bot về 0 trong lobby, EXP khởi đầu 40/100 trên HUD, tự xoay ngang, joystick đa điểm, nút chém/lướt (tap = lướt tốn 25 EXP, giữ = tăng tốc), HUD không chồng lấn
node tests/smoke.mjs evolve   # 19/19 PASS — menu đủ 12 dạng chibi (Imp → Neon God), solo sạch bot/pickup, scale/HP/range/arc/camera zoom tăng dần cấp 1→5, nhảy cấp 5→8 gộp 1 event evolve (merged 3) + banner/toast, cấp 12 scale 2.2/HP 860/zoom rộng nhất/slash dài nhất, HUD đúng tên dạng + cấp
node tests/smoke.mjs p2p      # 15/15 PASS — 2 context PeerJS thật: tạo phòng, link mời, lobby, đồng bộ input/snapshot, host tiến hóa → guest thấy dạng mới (Chibi Knight scale 1.28/HP 190) + `weaponAngle` vung đúng, host rời phòng
node tests/smoke.mjs all      # chạy lần lượt solo + mobile + evolve + p2p
```

(Dev server cần chạy trước ở `http://localhost:5173`. Kết quả đo bằng Playwright headless Chromium — môi trường headless dùng SwiftShader nên FPS chỉ mang tính tham khảo (≈9–20 FPS, không phải FPS GPU thật); smoke mobile giảm lobby về 0 bot để đo điều khiển không bị bot ngắt, solo tự thêm tối thiểu 1 đối thủ nên trận vẫn có 2 người chơi. Smoke `evolve` dùng `clearBots()`/`clearPickups()` và `eventsSince()` (debug hook local host-only, không có trong protocol) để arena tất định và bắt đủ event `slash`/`evolve`.)

## Server Socket.io tùy chọn

```bash
npm run server:install
npm run server:dev      # hoặc npm run server:start — mặc định cổng 8080, có /health
```

Sau đó trong game mở **Cài đặt → Server URL** nhập URL server (hoặc đặt `VITE_SERVER_URL` khi build). Server tái sử dụng đúng `RoomAuthority` của chế độ P2P và có `transferHost` khi host rời phòng.

## Deploy GitHub Pages

- **Đang chạy:** https://kimquan2005-a11y.github.io/evowars-neon-arena/ — deploy từ nhánh `gh-pages` (chứa nội dung `dist/` + `.nojekyll`), Pages đặt **Source: Deploy from a branch → `gh-pages` / (root)**.
- `vite.config.ts` đặt `base: './'` nên `dist/` chạy được ở `https://<user>.github.io/<repo>/`, Netlify, Vercel hay bất kỳ static host nào.
- **Cập nhật bản deploy thủ công:** `npm run build` → copy `dist/*` vào nhánh `gh-pages` → push.
- **Tự động hóa bằng GitHub Actions (tùy chọn):** file workflow mẫu nằm ở `.github/workflows/deploy.yml` (build + deploy khi push `main`). File này chưa được đẩy lên repo vì token hiện tại thiếu scope `workflow`; khi cần CI tự deploy, thêm file đó qua giao diện GitHub (hoặc token có scope `workflow`) rồi bật **Settings → Pages → Source: GitHub Actions**.

### Các nền tảng static khác

```bash
npm run deploy:vercel    # build + vercel --prod (cần đăng nhập Vercel CLI)
npm run deploy:netlify   # build + netlify deploy --prod --dir=dist (cần Netlify CLI)
npm run deploy:gh-pages  # build + đẩy dist/ lên nhánh gh-pages bằng gh-pages (cần cài devDependency gh-pages)
```

- Mọi nền tảng đều chạy được với `base: './'`; không cần biến môi trường bắt buộc.
- PWA: ở bản build production, `public/sw.js` được đăng ký (cache-first asset cùng origin, network-first cho trang) và `manifest.webmanifest` cho phép "Thêm vào màn hình chính"; nhớ hard-refresh hoặc tăng `CACHE_NAME` trong `public/sw.js` khi deploy bản mới nếu muốn xoá cache cũ ngay.

## Cấu trúc thư mục

```text
src/
├── main.ts        # composition root: khởi tạo game, nối UI/session/renderer/audio
├── core/          # logic thuần: simulation, RoomAuthority, Bot, prediction, Camera, collision, GameLoop
├── render/        # Canvas 2D procedural: chibiShared/chibiHead/chibiBody, drawPlayer, drawWeapon, itemIcons, VfxSystem, Arena, MatchRenderer, MenuBackdrop, chibiIcon
├── network/       # NetworkAdapter, RoomSession, protocol, PeerJS/Socket.io adapters, roomCode, ice
├── ui/            # MenuScreen, LobbyScreen, Hud, TouchControls, InputController, Overlays, settings
├── audio/         # AudioEngine (Web Audio synth SFX + BGM)
├── shared/        # evolution.ts (12 dạng chibi + hệ số scale/tầm/camera), balance.ts, items.ts (20 vật phẩm), types, constants, protocol, rng
├── styles/        # CSS Ink Arcade theo lớp: base, menu, lobby, hud, overlays, touch, responsive
server/            # (tùy chọn) Node + Socket.io authoritative server
public/            # favicon.svg, manifest.webmanifest, sw.js (PWA)
tests/             # smoke.mjs (Playwright: solo | mobile | evolve | p2p)
.github/           # workflow mẫu deploy GitHub Pages (chưa push — xem mục Deploy)
docs/              # ghi chú cấu hình OpenCode
```

## Tài liệu thêm

- [`AGENTS.md`](./AGENTS.md) — hợp đồng kỹ thuật, lộ trình, tiêu chí hoàn thành.
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — kiến trúc module, giao thức, luồng dữ liệu & chuyển động.
- [`PROJECT_STATE.md`](./PROJECT_STATE.md) — trạng thái giai đoạn, kết quả kiểm thử, việc tiếp theo.
- [`docs/OPENCODE-SETUP.md`](./docs/OPENCODE-SETUP.md) — cấu hình OpenCode, skill, lệnh tái sử dụng.
