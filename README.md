# EvoWars: Neon Arena — Dark Neon Fantasy 2D Online

Game web 2D top-down multiplayer (lấy cảm hứng EvoWars.io): bạn điều khiển một sinh linh chibi trong đấu trường Dark Neon Fantasy, chém bot/đối thủ để lấy XP, **tiến hóa qua 30 cấp** với ngoại hình và sức mạnh thay đổi rõ rệt, nhặt **20 loại vật phẩm/buff**, tiêu **EXP** cho Lướt/Tăng tốc và leo leaderboard. Có 3 chế độ: **Tử Chiến**, **Sinh Tồn** và **Đấu Trường Vô Tận 30 Phút** (map riêng, hồi sinh vô hạn, hết giờ tổng kết và phòng tự đóng). Chơi **online real-time qua WebRTC P2P** (không cần backend) hoặc qua server Node + Socket.io tùy chọn; build tĩnh deploy lên GitHub Pages, chơi được trên PC lẫn điện thoại.

**Chơi ngay:** https://kimquan2005-a11y.github.io/evowars-neon-arena/

> Hợp đồng kỹ thuật đầy đủ: [`AGENTS.md`](./AGENTS.md). Kiến trúc triển khai: [`ARCHITECTURE.md`](./ARCHITECTURE.md). Trạng thái hiện tại: [`PROJECT_STATE.md`](./PROJECT_STATE.md).

## Tính năng nổi bật

- **30 cấp tiến hóa chibi procedural** (**Neon Sprite → Neon Sovereign**): Neon Sprite, Kitsune Scout, Sakura Miko, Azure Squire, Verdant Ranger, Shadow Shinobi, Spark Pugilist, Crimson Ronin, Starlight Idol, Arcane Magus, Silver Blader, Cyber Gunblade, Frost Valkyrie, Blood Kensei, Holy Paladin, Phantom Reaper, Nine-Tail Empress, Abyssal Berserker, Chrono Alchemist, Eclipse Warlord, Emerald Dragonkin, Azure Shogun, Phoenix Seraph, Valkyrie Prime, Chaos Dragoon, Nebula Empress, Void Monarch, Solar Archon, Astral Messiah, Neon Sovereign — đầu to chibi mắt long lanh biết chớp/nhìn theo hướng ngắm, mỗi cấp đổi silhouette (25 shape: tai thú, miko, hiệp sĩ, shinobi, võ sư, samurai, thần tượng, pháp sư, cyber, valkyrie, tử thần, yêu hồ, cuồng ma, rồng, phượng hoàng, thần vũ trụ…), 20 loại vũ khí riêng (gậy phép, lửa hồ ly, kiếm, song đao, quạt phi tiêu, katana, trượng pha lê, sách phép, súng kiếm, thương valkyrie, đại đao, thánh kiếm, lưỡi hái, đại kiếm nhật thực, luân xa tinh tú, nanh rồng, kích phượng hoàng, tinh phá, vũ khí vũ trụ…) và màu chủ đạo riêng; kích thước 1.0× → 2.72×, tầm chém 78 → 300 px, cung quét 110° → 196°, HP 100 → 2980, damage 12 → 440, cooldown chém 0.44 → 0.328 s, dash CD 1.60 → 0.82 s, camera zoom 1.0 → 0.62, tổng XP lên cấp 30 là 15 880.
- **Đấu Trường Vô Tận 30 Phút (Endless Arena)**: chế độ thứ 3 trong lobby (cạnh Tử Chiến / Sinh Tồn), khóa thời lượng đúng **30:00** và hiển thị luật cho mọi người; **map riêng** vẽ procedural (`ArenaMap = 'endless'`: sàn gạch kim cương tím-violet, vòng phép trung tâm 8 cánh sao, 12 bệ pha lê, 6 monolith, tường obsidian viền vàng); mật độ orb/buff dày hơn; **hồi sinh vô hạn sau 2 giây** (hoặc bấm **Hồi sinh ngay** sau 0.25 s) tại điểm an toàn gần tâm, hồi đầy HP, **bất tử 1.5 s**, **giữ nguyên cấp tiến hóa và XP** (không mất 25% XP như chế độ khác); bot cũng hồi sinh 2 s; đồng hồ `MM:SS` lớn giữa HUD, đỏ nhấp nháy khi còn ≤ 60 s (nhắc mốc 5 phút / 1 phút); hết `00:00` khóa chiến đấu, hiện **bảng tổng kết** (thứ hạng, Kill, Cấp tiến hóa, Hồi sinh, Thời gian, Điểm) 6 s rồi host gửi `roomClosed`, ngắt P2P và đưa **tất cả** về menu với thông báo “Phòng đã đóng do hết 30 phút”.
- **Giao diện game 2D cartoon (Ink Arcade)**: thay bộ khung glassmorphism bằng phong cách hoạt hình 2D với lineart màu tối hài hòa + điểm sáng specular/twinkle — menu chính là **sân đấu sống** vẽ procedural (`MenuBackdrop`: nền arena, bàn thờ rune, trụ pha lê, 3 chibi biểu diễn vung vũ khí — Neon Sprite bên trái, Holy Paladin bên phải, **quán quân nổi bật giữa sân** mặc định **Neon Sovereign** cấp 30, bấm bất kỳ dạng nào ở dải tiến hóa để đổi quán quân; tinh thể XP bay), logo game, thẻ hồ sơ chiến binh có chibi vẽ thật + chọn màu thân/hào quang, nút arcade **CHƠI NGAY / TẠO PHÒNG / VÀO PHÒNG**, dải **30 dạng tiến hóa** vẽ chibi (`chibiIcon`). Panel nền đặc + viền mực + bóng đổ cứng, nút bevel nổi, HUD có chân dung chibi theo cấp; lobby có cùng backdrop + avatar chibi nhuộm màu người chơi; bục kết quả có orb chibi. Không `backdrop-filter`, không gradient tím-xanh kiểu SaaS.
- **Hoạt ảnh nhân vật**: thở nhẹ khi đứng, nhún/nghiêng khi chạy, chém theo nhịp windup → quét → recovery, dash squash & stretch + afterimage mờ dần, hit flash trắng/đỏ + rung nhẹ, tiến hóa co năng lượng → bung + sóng xung kích + flash; nhảy nhiều cấp cùng lúc gộp thành **một** lần tiến hóa (`merged`) với hiệu ứng lớn hơn và đi thẳng tới cấp cao nhất.
- **EXP tiêu hao cho Lướt/Tăng tốc**: thanh EXP vàng cam dưới HP (`EXP: x/y`, tối đa `100 + cấp*30`), khởi đầu 40 EXP. **Lướt tốn 25 EXP** (cần ≥ 10 EXP, thiếu thì từ chối + nhấp nháy đỏ "THIẾU EXP"); **giữ Tăng tốc** (+38% tốc chạy) tốn 18 EXP/giây và dừng ngay khi hết EXP. Hạ gục địch +40 EXP, mỗi đòn trúng +10 EXP, ăn buff +15 EXP; đầy EXP tự lên cấp (giữ phần dư, tăng max EXP +30, hồi thêm phần HP chênh + 15% max HP mới); chết reset EXP về 0 (không tụt cấp vì tiêu EXP).
- **Chuyển động & tư thế tách biệt**: thân nhân vật luôn quay theo hướng chạy (hoặc hướng ngắm khi đứng yên), vũ khí + vệt chém quay theo hướng ngắm/vung kiếm độc lập; có thể vừa chạy vừa chém liên tục không khựng, có gia tốc mượt và đẩy tách nhân vật khi va chạm.
- **20 vật phẩm/buff**: Ngọc XP, Ngọc Cầu Vồng, Bình Máu, Khiên Neon, Cuồng Nộ, Giày Gió, Lưỡi Kiếm Khổng Lồ, Lưỡi Hái Tử Thần, Băng Phong, Hỏa Ngục, Xích Lôi, Hố Đen Mini, Phân Thân Bóng Tối, Nam Châm Vũ Trụ, Đồng Hồ Cát, Bom Tân Tinh, Lông Phượng Hoàng, Áo Choàng Bóng Đêm, Cổng Dịch Chuyển, Kiếm Vệ Tinh — đồng bộ qua snapshot/event, hiển thị chip buff trên HUD.
- **Online P2P Host-Authoritative**: tạo phòng nhận mã 5 ký tự, chia sẻ mã hoặc link mời `#room=CODE` (vẫn nhận link cũ `?room=CODE`); host mô phỏng toàn bộ gameplay 30 Hz, client chỉ gửi input và nhận snapshot 15 Hz. Lobby hiển thị avatar Google + tên + màu + trạng thái sẵn sàng, chủ phòng bật/tắt **Phòng công khai**, mời người chơi khác ra khỏi phòng (Kick) và bấm bắt đầu.
- **Danh bạ phòng công khai (Public Room Browser)**: host bật **Phòng công khai** trong lobby → phòng được đăng lên kênh MQTT công khai (EMQX `wss://broker.emqx.io:8084/mqtt`, dự phòng HiveMQ `wss://broker.hivemq.com:8884/mqtt`, topic `evowars/v1/rooms/<env>`). Người khác bấm **Làm mới** để xem danh sách phòng đang mở (tên + avatar + huy hiệu Google của host, chế độ, số người/bot, thời lượng, ping ước tính) và **Vào phòng** chỉ bằng một cú bấm. Chỉ kết nối khi người dùng bấm quét hoặc bật công khai; tắt công khai/rời phòng sẽ gửi tín hiệu gỡ phòng; metadata phòng hiển thị công khai nên đừng bật nếu không muốn người lạ thấy tên/avatar.
- **Đăng nhập Google (tùy chọn) + hồ sơ chiến binh**: Google Identity Services (`https://accounts.google.com/gsi/client`) với `VITE_GOOGLE_CLIENT_ID` công khai — không cần backend, không chứa `client_secret`. Đăng nhập xong hiện avatar tròn, tên, huy hiệu **Đã xác thực Google**; hồ sơ (tên hiển thị, màu thân/hào quang, skin, cấp cao nhất, tổng kill, số trận) lưu theo `sub` Google trong `localStorage` (`evowars.warriorProfiles.v1`, phiên ở `evowars.google.session.v1`, khôi phục sau reload, có nút **Đăng xuất**); `ProfileAdapter` tách sẵn để sau này cắm cloud sync. Chưa cấu hình Client ID / bị chặn mạng / không muốn đăng nhập → vẫn chơi đầy đủ với tư cách **Khách (Guest)**.
- **Tài khoản thiết bị (đăng nhập không cần cấu hình)**: thẻ tài khoản có 2 tab **Tài khoản** (mặc định) | **Google**. Tab Tài khoản cho **tạo tài khoản** bằng tên đăng nhập (3–16 ký tự `a–z, 0–9, . _`) + mật khẩu (4–64 ký tự) và **đăng nhập / đăng xuất** ngay trên trình duyệt: mật khẩu được băm **PBKDF2-SHA256** (60 000 vòng, muối ngẫu nhiên 16 byte) qua WebCrypto, lưu `evowars.accounts.v1`; phiên `evowars.local.session.v1` khôi phục sau reload; hồ sơ chiến binh riêng theo `local:<username>` trong `evowars.warriorProfiles.v1` (huy hiệu **Tài khoản thiết bị**). Đây là tài khoản tiện ích lưu cục bộ trên thiết bị (không phải xác thực server, xoá dữ liệu trình duyệt là mất), dùng khi chưa cấu hình Google Client ID.
- **Chuyển động mượt**: dự đoán cục bộ + đối chiếu theo `ack` (replay input chưa được xác nhận), nội suy remote theo tick clock, offset hiệu chỉnh tắt dần không giật lùi, camera follow + look-ahead theo vận tốc.
- **Bot AI** (DODGE / FLEE / ATTACK / SEEK / FARM) đi qua cùng pipeline input với người chơi; solo mặc định 5 bot.
- **Vòng đời trận**: `LOBBY → COUNTDOWN → PLAYING → SUDDEN_DEATH → RESULTS → LOBBY`, respawn 3 s (mất 25% XP), thắng sớm khi đủ kill target.
- **Mobile UX**: virtual joystick động nửa trái, nút **Chém** (giữ để chém liên tục) + nút **Lướt** (chạm nhanh = lướt, giữ = tăng tốc, hiển thị `-25 EXP`, vòng cooldown, tự mờ khi thiếu EXP) — đa điểm độc lập; HUD responsive an toàn tai thỏ; **giữ hướng tự nhiên** (màn hình dọc cuộn được bằng cảm ứng, xoay ngang máy thì bố cục/canvas/HUD/nút cảm ứng tự đổi theo — không xoay cưỡng bức, không khoá hướng); `manifest` khai báo `orientation: any`; chống cuộn/zoom/chọn chữ khi đang chơi.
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
| Toàn màn hình | Nút toàn màn hình trên HUD/menu | Bật/tắt toàn màn hình; xoay ngang/dọc bằng cảm biến máy, bố cục tự đổi theo |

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

1. `npm run dev` rồi mở `http://localhost:5173` ở tab A → **Tạo phòng** → nhận mã 5 ký tự (hoặc bấm sao chép mã / **Link mời** dạng `#room=CODE`; link `?room=CODE` cũ vẫn tự điền mã).
2. Mở tab B (có thể dùng cửa sổ ẩn danh) → nhập mã hoặc mở link `/#room=CODE` → **Vào phòng**. Hoặc ở tab A bật **Phòng công khai** trong lobby, rồi ở tab B bấm **Làm mới** trong mục **Phòng công khai** để thấy phòng và bấm **Vào phòng** nhanh.
3. Trong lobby: chọn chế độ (**Tử Chiến / Sinh Tồn / Vô Tận 30 Phút** — endless khóa thời lượng 30:00 và dùng map riêng), số bot, độ khó, thời lượng; người chơi bấm **Sẵn sàng**; host bấm **Bắt đầu** (host cũng có thể **Kick** người chơi khác không phải chính mình/bot). Chế độ Vô Tận: chết sẽ tự hồi sinh sau 2 s (hoặc bấm **Hồi sinh ngay**), giữ nguyên cấp & XP; hết giờ hiện bảng tổng kết 6 s rồi phòng tự đóng và mọi người về menu.

### Đăng nhập Google (tùy chọn) & tài khoản thiết bị

**Không cần cấu hình gì:** ở thẻ tài khoản (tab **Tài khoản**), nhập tên đăng nhập + mật khẩu rồi bấm **Tạo tài khoản** để tạo hồ sơ chiến binh riêng trên máy này, hoặc **Đăng nhập** ở lần sau. Mỗi tài khoản có bucket hồ sơ `local:<username>` riêng (tên, màu, cấp cao nhất, tổng kill, số trận) và tự khôi phục sau reload; bấm **Đăng xuất** để quay về Khách. Tài khoản thiết bị chỉ nằm trong `localStorage` của trình duyệt này — xoá dữ liệu trang hoặc đổi máy là không còn (khi cần hồ sơ theo tài khoản xuyên thiết bị hãy cấu hình Google bên dưới).

**Bật Google Sign-In thật:**

1. Vào **Google Cloud Console** → tạo/chọn project → **APIs & Services → Credentials → Create credentials → OAuth client ID** → application type **Web application**.
2. Ở **Authorized JavaScript origins** thêm:
   - `http://localhost:5173` (dev)
   - `https://<user>.github.io` (GitHub Pages — chỉ origin, không kèm đường dẫn repo)
   - thêm origin của bản deploy khác nếu có (ví dụ `https://<project>.vercel.app`).
3. Tạo file `.env.local` (hoặc đặt biến môi trường khi build) chỉ với **client ID công khai**:
   ```bash
   VITE_GOOGLE_CLIENT_ID=1234567890-xxxxxxxxxxxxxxxx.apps.googleusercontent.com
   ```
   Không bao giờ đưa `client_secret` vào frontend. Khởi động lại `npm run dev` (hoặc `npm run build` lại) để nhận biến mới.
4. Khi chưa có `VITE_GOOGLE_CLIENT_ID` (hoặc script Google bị chặn / người dùng không muốn đăng nhập), tab **Google** hiện nút **Đăng nhập bằng Google** dạng dự phòng kèm ghi chú chưa cấu hình — người chơi vẫn dùng **Tài khoản thiết bị** hoặc chơi ngay với tư cách **Khách (Guest)**. Bản deploy công khai hiện tại chưa cấu hình Client ID nên Google ở trạng thái chờ cấu hình.
5. Lưu ý bảo mật: đây là app tĩnh P2P không có backend, nên JWT credential của Google chỉ được **giải mã và kiểm tra claim phía client** (issuer, audience nếu có cấu hình, hạn, `sub`, `email_verified`) để hiển thị hồ sơ/huy hiệu — không phải ranh giới xác thực phía server. Tài khoản thiết bị cũng chỉ là lớp tiện ích tách hồ sơ cục bộ (băm PBKDF2 trong `localStorage`, không phải xác thực server). Nếu sau này cần đồng bộ hồ sơ lên cloud hoặc tin tưởng tuyệt đối, phải xác minh token ở server; `ProfileAdapter` (`src/auth/ProfileAdapter.ts`) đã tách sẵn interface để thay `LocalProfileAdapter` bằng adapter cloud.

### Chơi trên điện thoại cùng Wi-Fi (LAN)

- `npm run dev` lắng nghe `0.0.0.0:5173` và tự in các URL LAN ra terminal (ví dụ `http://10.83.49.105:5173`).
- Mở đúng URL LAN đó trên điện thoại (cùng mạng Wi-Fi) → chơi solo/bot hoặc tạo phòng P2P. Trên Windows, lần đầu hãy cho phép Node qua Windows Firewall (Private network) nếu điện thoại không vào được.
- Bản build cũng LAN được bằng `npm run preview` (in URL `http://<IP>:4173`).
- Trên điện thoại: joystick nửa trái, nút **CHÉM**/**LƯỚT** bên phải; nút toàn màn hình ở góc trên-phải HUD (hoặc trong menu) để chơi fullscreen, có thể cài như app nhờ PWA (manifest + service worker cache asset ở bản production).
- **Mobile giữ hướng tự nhiên**: không xoay cưỡng bức và không khoá hướng màn hình. Cầm dọc → menu/lobby cuộn dọc bằng thao tác vuốt (`touch-action: pan-y` trên `.screen`, canvas và vùng điều khiển cảm ứng vẫn `touch-action: none` để không cuộn khi chơi); trong trận HUD xếp gọn ở góc trên, joystick trái + nút Chém/Lướt phải ở đáy. Xoay ngang máy → `resize`/`orientationchange` tự tính lại canvas/DPR và CSS `@media` đổi bố cục ngang (`max-height: 520px`), không cần tải lại. Nút toàn màn hình trên HUD/menu chỉ bật/tắt fullscreen (không gọi `screen.orientation.lock`).
- Chơi cùng bạn qua LAN: một máy chạy `npm run dev`, mở URL LAN (vd `http://10.83.49.105:5173`) trên cả hai thiết bị → tạo phòng → chia sẻ mã 5 ký tự/link mời. Lưu ý PeerJS cloud cần mạng ra Internet; trong LAN chỉ cần tải trang qua IP LAN.

> P2P dùng PeerJS broker công khai + STUN Google/Cloudflare. Một số mạng NAT đối xứng cần TURN: cấu hình `VITE_TURN_URL`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` khi build, hoặc dùng chế độ server bên dưới.

## Kiểm thử

```bash
node tests/smoke.mjs solo     # 12/12 PASS — lobby, vào trận, di chuyển, dash, pause, respawn, results, chơi lại, console sạch
node tests/smoke.mjs mobile   # 29/29 PASS — 390×844 dọc + 844×390 ngang, không xoay cưỡng bức, menu/lobby cuộn được bằng cảm ứng, giảm bot về 0 trong lobby, EXP khởi đầu 40/100 trên HUD, tự đổi bố cục khi xoay ngang/dọc, joystick đa điểm, nút chém/lướt (tap = lướt tốn 25 EXP, giữ = tăng tốc), HUD không chồng lấn
node tests/smoke.mjs evolve   # 19/19 PASS — menu đủ 30 dạng chibi (Neon Sprite → Neon Sovereign), solo sạch bot/pickup, scale/HP/range/arc/camera zoom tăng dần cấp 1→5, nhảy cấp 5→8 gộp 1 event evolve (merged 3) + banner/toast Crimson Ronin, cấp 30 scale 2.72/HP 2980/zoom rộng nhất/slash dài nhất, HUD đúng tên dạng + cấp + XP/EXP
node tests/smoke.mjs p2p      # 15/15 PASS — 2 context PeerJS thật: tạo phòng, link mời, lobby, đồng bộ input/snapshot, host tiến hóa → guest thấy Crimson Ronin (tier 8, scale 1.40, HP 298) + `weaponAngle` vung đúng, host rời phòng
node tests/smoke.mjs online   # 26/26 PASS — thẻ tài khoản 2 tab (Tài khoản thiết bị mặc định / Google), đăng ký thiết bị (băm PBKDF2 + muối, không lộ mật khẩu) → hồ sơ `local:<user>` → đổi tên → đăng xuất → sai mật khẩu bị từ chối → đăng nhập lại → reload khôi phục; Google chưa cấu hình không tải GIS, credential giả → thẻ xác thực + bucket `google:<sub>` + reload/đăng xuất/đăng nhập lại; lobby avatar + tag Google; phòng công khai MQTT, link `#room=CODE`, quét danh bạ → vào nhanh; host Kick → guest về menu; tắt công khai dừng presence
node tests/smoke.mjs endless  # 23/23 PASS — solo + P2P 2 context: lobby 3 chế độ, khóa 30:00 + luật, map endless riêng, đồng hồ 30:00 đồng bộ, chết → overlay + hồi sinh (tự động 2 s / nút Hồi sinh ngay) giữ cấp & XP + bất tử 1.5 s, ≤ 60 s đỏ nhấp nháy, hết giờ tổng kết (hạng, Kill, Cấp, Hồi sinh, Thời gian, Điểm) rồi tự đóng phòng về menu kèm thông báo
node tests/smoke.mjs all      # chạy lần lượt solo + mobile + evolve + p2p + online + endless
```

(Dev server cần chạy trước ở `http://localhost:5173`. Kết quả đo bằng Playwright headless Chromium — môi trường headless dùng SwiftShader nên FPS chỉ mang tính tham khảo (≈9–20 FPS, không phải FPS GPU thật); smoke mobile giảm lobby về 0 bot để đo điều khiển không bị bot ngắt, solo tự thêm tối thiểu 1 đối thủ nên trận vẫn có 2 người chơi. Smoke `evolve`/`endless` dùng các debug hook local host-only `clearBots()`/`clearPickups()`/`grantXp()`/`eventsSince()`/`kill()`/`setTimeLeft()` (không có trong protocol) để arena tất định và bắt đủ event `slash`/`evolve`, thử hết giờ 30 phút mà không phải chờ thật.)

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
├── network/       # NetworkAdapter, RoomSession, protocol, PeerJS/Socket.io adapters, roomCode, ice, roomDirectory (MQTT danh bạ phòng công khai)
├── auth/          # googleAuth (Google Identity Services + phiên localStorage), localAccounts (tài khoản thiết bị: tạo/đăng nhập/đăng xuất, PBKDF2), ProfileAdapter (hồ sơ chiến binh theo `google:<sub>` / `local:<user>` / `guest`, sẵn sàng cloud sync)
├── ui/            # MenuScreen, LobbyScreen, Hud, TouchControls, InputController, Overlays, settings
├── audio/         # AudioEngine (Web Audio synth SFX + BGM)
├── shared/        # evolution.ts (30 dạng chibi + hệ số scale/tầm/camera), balance.ts (ENDLESS, COMBAT, EXP_CONFIG), items.ts (20 vật phẩm), types, constants (GAME_MODES, formatTime), protocol, rng
├── styles/        # CSS Ink Arcade theo lớp: base, menu, lobby, hud, overlays, touch, responsive
server/            # (tùy chọn) Node + Socket.io authoritative server
public/            # favicon.svg, manifest.webmanifest, sw.js (PWA)
tests/             # smoke.mjs (Playwright: solo | mobile | evolve | p2p | online | endless | all)
.github/           # workflow mẫu deploy GitHub Pages (chưa push — xem mục Deploy)
docs/              # ghi chú cấu hình OpenCode
```

## Tài liệu thêm

- [`AGENTS.md`](./AGENTS.md) — hợp đồng kỹ thuật, lộ trình, tiêu chí hoàn thành.
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — kiến trúc module, giao thức, luồng dữ liệu & chuyển động.
- [`PROJECT_STATE.md`](./PROJECT_STATE.md) — trạng thái giai đoạn, kết quả kiểm thử, việc tiếp theo.
- [`docs/OPENCODE-SETUP.md`](./docs/OPENCODE-SETUP.md) — cấu hình OpenCode, skill, lệnh tái sử dụng.
