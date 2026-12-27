# AGENTS.md — EvoWars Arena (Dark Neon Fantasy 2D Online)

> Hợp đồng kỹ thuật cố định cho toàn bộ dự án. Mọi agent/người đọc file này trước khi viết code.
> Không phá vỡ các quy ước dưới đây nếu chưa thống nhất với chủ dự án.

## 1. Tầm nhìn sản phẩm

Game web 2D top-down multiplayer lấy cảm hứng từ **EvoWars.io**:

- Người chơi điều khiển một sinh linh trong đấu trường, chém quái/đối thủ để lấy XP, **tiến hóa qua 30 cấp** (Neon Sprite → Neon Sovereign; nguồn sự thật `EVOLUTIONS` trong `src/shared/evolution.ts`) với ngoại hình và sức mạnh thay đổi rõ rệt.
- 3 chế độ trong lobby: **Tử Chiến** (`deathmatch`), **Sinh Tồn** (`survival`) và **Đấu Trường Vô Tận 30 Phút** (`endless`, map riêng `ArenaMap = 'endless'`, khóa 30:00, hồi sinh vô hạn 2 s giữ cấp/XP, hết giờ tổng kết rồi tự đóng phòng).
- Chơi **online real-time** qua WebRTC P2P (mặc định, không cần backend), hoặc qua Node Socket.io server tùy chọn.
- Deploy tĩnh lên **GitHub Pages** (bắt buộc `base: './'`, không dùng absolute asset path).
- Chơi tốt trên **PC** (WASD + chuột + Space) và **mobile** (virtual joystick + nút chém/dash).
- Phong cách hình ảnh: **Dark Neon Fantasy 2D** — tối, rực neon, huyền ảo, vẽ procedural bằng Canvas 2D.

## 2. Kiến trúc kỹ thuật (bắt buộc)

| Lớp | Công nghệ | Ghi chú |
| --- | --- | --- |
| Build | **Vite** + **TypeScript strict** | `base: './'` trong `vite.config.ts`; output `dist/` |
| Render | **Canvas 2D** (mặc định) hoặc **PixiJS** (chỉ khi thật cần) | Ưu tiên Canvas 2D thuần + procedural; mọi vẽ trong `src/render/` |
| Mạng mặc định | **WebRTC P2P** qua **PeerJS** hoặc **Trystero**, mô hình **Host-Authoritative** | Chạy trên GitHub Pages không cần server; host là peer khởi tạo phòng |
| Mạng tùy chọn | **Node + Socket.io** trong `server/` | Cùng interface `NetworkAdapter`; chỉ dùng khi cần server authoritative thật |
| Audio | Web Audio API (procedural synth, không cần file nặng) | `src/audio/` |
| Shared | Types, hằng số cân bằng, protocol, RNG | `src/shared/` — không import DOM |

**Nguyên tắc phụ thuộc một chiều:**

```text
src/shared  ←  src/core  ←  src/network
                    ↑
        src/render  |  src/ui  |  src/audio
                    ↓
               src/main.ts (composition root)
```

- `src/core/` **không** import `src/render/`, `src/ui/`, `src/audio/` (logic thuần, test được, dùng chung cho host/client/bot).
- `src/render/` chỉ đọc state và vẽ; **không** sửa state gameplay.
- `src/network/` chỉ trao đổi message qua `NetworkAdapter`; không gọi trực tiếp DOM ngoài kết nối.
- `src/shared/` không phụ thuộc lớp nào; mọi hằng số cân bằng nằm ở `src/shared/balance.ts`.
- **Tài liệu triển khai**: `ARCHITECTURE.md` (module, protocol, tick 30 Hz, host migration, đề xuất cấu trúc file cụ thể) và `PROJECT_STATE.md` (trạng thái giai đoạn, cập nhật sau mỗi giai đoạn). Khi có khác biệt tham số cụ thể giữa file này và `ARCHITECTURE.md`/`src/shared/constants.ts`, ưu tiên giá trị đang triển khai trong code + `ARCHITECTURE.md` và cập nhật lại tài liệu cho khớp.

### 2.1. NetworkAdapter (bắt buộc trừu tượng)

Mọi giao tiếp mạng đi qua interface thống nhất (chi tiết trong `.opencode/skills/game-networking/SKILL.md`):

```ts
export interface NetworkAdapter {
  readonly role: 'host' | 'client'
  readonly localId: string
  createRoom(): Promise<string>            // trả về mã phòng 5 ký tự
  joinRoom(code: string, profile: PlayerProfile): Promise<void>
  leaveRoom(): Promise<void>
  send(msg: NetMessage, to?: PeerId): void // to = undefined => broadcast
  onMessage(handler: (from: PeerId, msg: NetMessage) => void): () => void
  onPeerJoin(handler: (peer: PeerId) => void): () => void
  onPeerLeave(handler: (peer: PeerId) => void): () => void
  onStatus(handler: (status: ConnectionStatus) => void): () => void
}
```

- Adapter mặc định: `PeerJsAdapter` (hoặc `TrysteroAdapter`). Adapter thay thế: `SocketIoAdapter` (trong `server/` + `src/network/socketio/`).
- **Host-Authoritative**: host mô phỏng toàn bộ gameplay (vị trí, HP, damage, kill, XP, bot, vòng đời trận). Client chỉ gửi input ý định (`InputFrame`) và nhận snapshot.
- Client không bao giờ tự quyết định damage/kill/XP của mình; mọi thay đổi state đến từ snapshot của host.

### 2.2. Cấu trúc thư mục

```text
.
├── AGENTS.md
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts               # base: './'
├── opencode.json                # cấu hình OpenCode (instructions, mcp.servers, plugins)
├── public/                      # asset tĩnh (favicon, ...)
├── src/
│   ├── main.ts                  # composition root: khởi tạo game, nối các module
│   ├── style.css                # CSS toàn cục + biến theme
│   ├── core/                    # logic thuần, không DOM
│   │   ├── GameLoop.ts          # fixed timestep + render interpolation
│   │   ├── World.ts             # state trận đấu (entities, projectiles, pickups)
│   │   ├── Player.ts            # thực thể người chơi
│   │   ├── Bot.ts               # AI bot (cùng pipeline input với người)
│   │   ├── Combat.ts            # hit detection, damage, kill, combo
│   │   ├── Evolution.ts         # logic tiến hóa 30 cấp
│   │   ├── Match.ts             # vòng đời trận, leaderboard, respawn
│   │   └── Input.ts             # InputState chuẩn hóa (PC + mobile + bot)
│   ├── render/                  # Canvas 2D procedural
│   │   ├── Renderer.ts          # vòng vẽ chính, camera, layer
│   │   ├── Camera.ts
│   │   ├── drawPlayer.ts        # thân, giáp, vũ khí, aura theo cấp
│   │   ├── drawWeapon.ts
│   │   ├── particles.ts         # particle system có pool + ngân sách
│   │   ├── SlashArc.ts          # slash arc, afterimage dash
│   │   ├── Arena.ts             # nền, rune, hào quang đấu trường
│   │   └── palette.ts           # màu Dark Neon Fantasy dùng chung
│   ├── network/                 # transport + protocol
│   │   ├── NetworkAdapter.ts    # interface + factory
│   │   ├── protocol.ts          # NetMessage discriminated union
│   │   ├── peerjs/PeerJsAdapter.ts
│   │   ├── trystero/TrysteroAdapter.ts   (tùy chọn)
│   │   ├── socketio/SocketIoAdapter.ts   (tùy chọn)
│   │   ├── HostSession.ts       # host-authoritative loop, snapshot, validate input
│   │   ├── ClientSession.ts     # gửi input, nhận snapshot, interpolation
│   │   └── roomCode.ts          # sinh/kiểm tra mã phòng 5 ký tự
│   ├── ui/                      # HUD, menu, lobby (DOM overlay + CSS)
│   │   ├── Hud.ts               # HP, XP, Kill, Combo, Leaderboard, cooldown dash
│   │   ├── Lobby.ts             # tạo phòng / nhập mã 5 ký tự / danh sách peer
│   │   ├── TouchControls.ts     # virtual joystick + nút chém/dash
│   │   └── screens/             # TitleScreen, ResultScreen, ...
│   ├── audio/                   # Web Audio procedural SFX + nhạc nền nhẹ
│   └── shared/                  # dùng chung mọi lớp, không DOM
│       ├── balance.ts           # bảng 30 cấp (suy từ EVOLUTIONS), ENDLESS, hằng số combat, bot, trận
│       ├── types.ts             # PlayerState, Snapshot, InputFrame, ...
│       ├── constants.ts         # tick rate, tốc độ gửi, giới hạn particle
│       └── rng.ts               # seeded PRNG cho procedural art
├── server/                      # (tùy chọn) Node + Socket.io authoritative server
│   ├── package.json
│   └── src/index.ts
└── .opencode/
    ├── skills/
    │   ├── game-art-2d/SKILL.md
    │   ├── game-networking/SKILL.md
    │   ├── game-balance/SKILL.md
    │   └── mobile-ux/SKILL.md
    └── commands/
        ├── playtest.md
        ├── check-build.md
        └── next-step.md
```

### 2.3. Quy ước đặt tên module

- **File**: `kebab-case.ts` cho module tiện ích (`room-code.ts`), **PascalCase.ts** cho class/component chính (`GameLoop.ts`, `PeerJsAdapter.ts`), `drawX.ts` cho hàm vẽ nhân vật/vũ khí.
- **Class/Interface/Type**: `PascalCase`. Interface không tiền tố `I` (trừ `NetworkAdapter` là tên hợp đồng đã chốt). Type message: `C2S_*` (client→server/host), `S2C_*` (host→client), `P2P_*` (peer↔peer ngang hàng).
- **Hàm/biến**: `camelCase`; hằng số: `UPPER_SNAKE_CASE`; boolean bắt đầu `is/has/can/should`.
- **ID thực thể**: chuỗi ngắn (`p_` + 6 ký tự base36), không dùng số tuần tự toàn cục dễ đụng giữa các peer.
- **Không** dùng `any`; không `@ts-ignore`/`@ts-expect-error` trừ khi có comment giải thích lý do. Không `as unknown as` tùy tiện — validate dữ liệu mạng bằng type guard.
- Mọi message mạng phải có `t` (type), `v` (protocol version), `seq` khi cần chống trùng/replay.
- Comment viết ngắn gọn bằng tiếng Việt hoặc tiếng Anh, ưu tiên giải thích **vì sao**, không mô tả lại code.
- Không hardcode màu/hằng số cân bằng rải rác: màu ở `palette.ts`, số cân bằng ở `balance.ts`, giới hạn hiệu năng ở `constants.ts`.

## 3. Phong cách đồ họa bắt buộc — Dark Neon Fantasy 2D

- **Top-down 2D thuần**, vẽ procedural bằng Canvas 2D (path, gradient, composite `'lighter'`). **Không** dùng 3D, không render kiểu "nhựa rẻ tiền", không asset stock nhìn giả.
- Không khí: vực tối (`#05040d` → `#141033`), rune phát sáng, sương neon, tàn lửa bay lơ lửng.
- **Bảng màu chủ đạo** (chi tiết trong skill `game-art-2d`): cyan `#3ef2ff`, magenta `#ff3ea5`, violet `#9b5cff`, ember `#ffb347`, toxic `#7cff6b`, blood `#ff3b5c`.
- Bắt buộc có:
  - **Glow / bloom** cho lõi nhân vật, vũ khí, rune, XP orb (kết hợp `shadowBlur` tiết chế + radial gradient + `globalCompositeOperation = 'lighter'`).
  - **Particle** có pool và ngân sách (xem §6): lửa, tàn, máu neon, orb hút về người chơi.
  - **Slash arc**: vệt chém hình cung có lõi trắng → neon → mờ dần, kèm spark tại điểm trúng.
  - **Afterimage dash**: 3–5 bản sao mờ dần theo hướng dash, có viền neon.
  - **30 cấp tiến hóa procedural**: silhouette, kích thước, giáp, vũ khí, rune, hào quang, số lượng chi tiết đều tăng theo cấp (xem skill `game-art-2d`). Không dùng 30 ảnh PNG khác nhau — vẽ bằng hàm có tham số `tier`. Map endless có bộ màu/nền riêng (`paintEndlessFloor` trong `Arena.ts`).
- Mọi vẽ nhân vật phải có **hit flash** (trắng hóa ngắn khi trúng đòn) và **death burst** (tan thành hạt neon).
- Layer vẽ chuẩn: `ground aura → shadow → thân → giáp → vũ khí → rune/emissive → outline neon → VFX (slash/particle)`.
- Chữ trong game dùng font hệ thống có hỗ trợ tiếng Việt đầy đủ; HUD không dùng font thiếu dấu.

## 4. Gameplay bắt buộc

- **PC**: `WASD` (hoặc phím mũi tên) di chuyển, **chuột** hướng + click (hoặc giữ) để chém, **Space** dash. `Esc` mở/đóng menu (pause ở solo).
- **Mobile**: **virtual joystick** bên trái (Pointer Events, đa điểm), nút **Chém** lớn bên phải, nút **Dash** nhỏ hơn; tự hiện khi phát hiện cảm ứng hoặc màn hình nhỏ.
- **Chỉ số HUD**: HP (thanh máu), XP (thanh kinh nghiệm tới cấp kế), Kill, Combo (chuỗi hạ gục trong cửa sổ thời gian), Leaderboard (top người chơi + bot).
- **30 cấp tiến hóa**: mỗi cấp tăng HP, damage, speed, range, giảm cooldown dash, đổi ngoại hình procedural. Nguồn XP: hạ đối thủ/bot, ăn XP orb.
- **AI Bot**: lấp đầy phòng và chơi solo; bot đi qua **cùng pipeline `InputFrame`** như người chơi (host mô phỏng). Có trạng thái Farm / Săn / Tấn công / Bỏ chạy / Né.
- **Phòng & Lobby**: tạo phòng → nhận **mã phòng 5 ký tự** (A–Z trừ I, O; 2–9, bỏ ký tự dễ nhầm); người khác nhập mã để vào. Lobby hiển thị danh sách người chơi, trạng thái sẵn sàng, chọn chế độ (Tử Chiến / Sinh Tồn / Vô Tận 30 Phút) + số bot + độ khó + thời lượng (endless khóa 30:00), nút bắt đầu (host).
- **Vòng đời trận**: `LOBBY → COUNTDOWN → PLAYING → SUDDEN_DEATH (thu hẹp đấu trường) → RESULTS → LOBBY`. Chế độ endless: `LOBBY → COUNTDOWN → PLAYING (30:00, hồi sinh vô hạn 2 s) → RESULTS (6 s) → ROOM CLOSED` (`roomClosed` → mọi người về menu, thông báo “Phòng đã đóng do hết 30 phút”).
- Chế độ thường: thua thì respawn sau 3 giây (mất 25% XP tích luỹ theo bảng cân bằng), không kết thúc ngay trừ khi hết giờ/sudden death. Endless: hồi sinh an toàn gần tâm sau 2 s (hoặc bấm **Hồi sinh ngay**), đầy HP, bất tử 1.5 s, **giữ nguyên cấp & XP**; bot cũng hồi sinh 2 s; đồng hồ `MM:SS` host-authoritative, đỏ nhấp nháy ≤ 60 s; hết giờ khóa chiến đấu và hiện tổng kết (hạng, kill, cấp, hồi sinh, thời gian, điểm).

## 5. Lệnh bắt buộc

```bash
npm run dev       # Vite dev server (mặc định http://localhost:5173)
npm run build     # tsc && vite build → dist/
npm run preview   # xem thử bản build (http://localhost:4173)
npm run typecheck # tsc --noEmit
```

- **Windows/PowerShell**: nếu `npm` bị chặn bởi execution policy (`npm.ps1 cannot be loaded`), dùng `npm.cmd` / `npx.cmd` cho mọi lệnh trên. Không sửa policy hệ thống.
- Không đổi tên/xóa 3 script `dev`, `build`, `preview`. Script bổ sung phải giữ tương thích.

## 6. Tiêu chí chống lag (hiệu năng)

- Mục tiêu **60 FPS** trên desktop và ≥ 30 FPS ổn định trên mobile tầm trung.
- **Object pooling** bắt buộc cho: particle, damage number, XP orb, afterimage, slash arc, message buffer. Không `new` trong vòng lặp mỗi frame.
- **Giới hạn particle**: tổng ngân sách ≤ **600** desktop / **250** mobile (giảm theo `isMobile` và tự hạ khi FPS < 45). Mỗi hiệu ứng có trần riêng (VD: dash ≤ 24, death burst ≤ 40, hit spark ≤ 12).
- **`shadowBlur`** chỉ dùng cho số ít phần tử (nhân vật, vũ khí); particle/đại trà dùng radial gradient pre-render hoặc additive fill. Không đặt `shadowBlur` cho hàng trăm particle.
- **Offscreen canvas cache** cho chi tiết tĩnh (nền, rune, sprite glow) khi phù hợp; DPR tối đa 2.
- Game loop dùng **fixed timestep** (60 Hz logic) + render interpolation; tách sim khỏi render; khi tab ẩn thì tạm dừng.
- Mạng: gửi input ~30 Hz, snapshot ~15–20 Hz, nội suy phía client; không gửi object lớn/mảng thừa; dùng binary hoặc JSON gọn.
- Đo bằng Playwright/DevTools: không có frame rơi liên tục khi có ≥ 8 thực thể + particle tối đa.

## 7. Quy tắc làm việc với agent

1. **Đọc trước khi sửa**: đọc `AGENTS.md`, file liên quan, và skill chuyên môn tương ứng (`.opencode/skills/*/SKILL.md`).
2. **Sau mỗi thay đổi lớn** phải chạy `npm run typecheck` và `npm run build` (hoặc `/check-build`); build đỏ thì không báo hoàn thành.
3. **Kiểm thử trực quan bằng Playwright MCP** (server `playwright`): mở game (`npm run dev`), chụp ảnh màn hình, đọc console errors/warnings, thao tác thử (tạo phòng, vào phòng bằng mã, chơi thử) **trước khi** nói "xong". Dùng `/playtest` để chạy quy trình này.
4. **Không bịa kết quả**: chỉ báo pass khi đã chạy lệnh và thấy output thật; ghi rõ phần chưa kiểm được.
5. **Thay đổi nhỏ, có mục tiêu**: mỗi lần một tính năng chơi được; không refactor lan man ngoài phạm vi; không xóa code người khác khi chưa hiểu.
6. **Cân bằng chỉ số** chỉ sửa trong `src/shared/balance.ts` (theo skill `game-balance`); không rải số khắp nơi.
7. **Hình ảnh/UX** tuân theo `game-art-2d` và `mobile-ux`; mọi hiệu ứng mới phải nằm trong ngân sách particle.
8. **Mạng**: không gọi WebRTC trực tiếp trong UI/core; chỉ qua `NetworkAdapter`. Mọi message phải được validate ở host.
9. Cập nhật tài liệu/skill khi quyết định kiến trúc thay đổi; giữ `opencode.json` gọn, không thêm MCP/plugin không dùng được (xem ghi chú trong `opencode.json`).
10. Không commit `node_modules/`, `dist/`, file tạm, artifact Playwright (`test-results/`, `.playwright-mcp/`).

## 8. Lộ trình 7 bước phát triển (dùng cho `/next-step`)

| Bước | Tên | Đầu ra kiểm chứng được |
| --- | --- | --- |
| 1 | **Nền tảng & game loop** | Canvas fullscreen, fixed timestep, camera, đấu trường có biên, input PC (WASD + chuột + Space), nhân vật di chuyển + dash cơ bản |
| 2 | **Nhân vật, vũ khí & 30 cấp tiến hóa** | `drawPlayer` procedural theo tier, slash arc, afterimage, palette Dark Neon Fantasy, 30 cấp đổi ngoại hình |
| 3 | **Combat, VFX, AI Bot & cân bằng** | HP/damage/XP/kill/combo, particle pool, XP orb, bot AI, leaderboard, vòng đời trận solo + bot |
| 4 | **Mạng P2P Host-Authoritative** | `NetworkAdapter` + `PeerJsAdapter`, protocol, host session mô phỏng, client gửi input + nhận snapshot, interpolation |
| 5 | **Phòng, Lobby, reconnect & chống hack** | Mã phòng 5 ký tự, lobby UI, ready/start, reconnect, host validate input, đồng bộ 2 peer thật |
| 6 | **Mobile UX & Audio** | Virtual joystick đa điểm, nút chém/dash, HUD responsive, safe-area, SFX Web Audio |
| 7 | **Tối ưu, QA & deploy GitHub Pages** | Particle budget/pool, 60 FPS, Playwright test 2 context, build `base: './'`, workflow deploy Pages, README |

## 9. Định nghĩa "hoàn thành" (DoD) cho mỗi bước

- `npm run typecheck` và `npm run build` pass.
- Chơi thử được bằng Playwright MCP: không có console error, ảnh chụp màn hình cho thấy tính năng mới hoạt động.
- Không hồi quy bước trước; hiệu năng trong ngân sách §6; code đúng quy ước §2.
- Báo cáo ngắn: đã làm gì, file nào đổi, đã kiểm chứng thế nào, còn nợ gì.

## 10. Tài liệu chuyên môn (skills)

- `.opencode/skills/game-art-2d/SKILL.md` — vẽ procedural Dark Neon Fantasy, palette, layer, VFX.
- `.opencode/skills/game-networking/SKILL.md` — WebRTC P2P host-authoritative, room code, lobby, interpolation, chống hack.
- `.opencode/skills/game-balance/SKILL.md` — bảng 30 cấp tiến hóa (ghi chú lịch sử 12 cấp), AI bot, vòng đời trận, ENDLESS.
- `.opencode/skills/mobile-ux/SKILL.md` — virtual joystick, nút cảm ứng, HUD responsive, hiệu năng mobile.
