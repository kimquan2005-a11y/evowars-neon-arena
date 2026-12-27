---
name: Game Networking — WebRTC P2P Host-Authoritative
description: Kỹ năng thiết kế mạng multiplayer real-time cho EvoWars Arena bằng WebRTC P2P (PeerJS/Trystero) mô hình Host-Authoritative — room code 5 ký tự, lobby, protocol, interpolation, reconnect, chống hack cơ bản và kiến trúc NetworkAdapter trừu tượng để chuyển sang Node Socket.io server khi cần. Dùng khi làm/sửa src/network/, server/ hoặc bất kỳ tính năng online nào.
---

# Game Networking — WebRTC P2P Host-Authoritative

Mục tiêu: 2–8 người chơi đấu real-time trên **GitHub Pages tĩnh** mà không cần backend, với độ trễ chấp nhận được, state nhất quán và bề mặt chống hack tối thiểu.

## 1. Ràng buộc nền tảng

- GitHub Pages chỉ phục vụ file tĩnh (HTTPS). Không có WebSocket server, không có signaling server riêng.
- Signaling đi qua broker công khai:
  - **PeerJS** (mặc định đề xuất): dùng PeerServer cloud công khai (`0.peerjs.com`) để đăng ký peer id + trao đổi SDP/ICE; kết nối dữ liệu đi trực tiếp P2P (`DataConnection`, mặc định reliable/ordered — có thể dùng `serialization: 'json'` hoặc `'binary'`).
  - **Trystero** (thay thế): signaling qua tracker/nostr/MQTT công khai, `joinRoom({appId}, roomId)`; API room-based.
- Cả hai đều cần **STUN** công khai (`stun:stun.l.google.com:19302`); một số mạng NAT đối xứng cần TURN — chấp nhận giới hạn "không kết nối được" và báo lỗi rõ cho người chơi. Không cam kết 100% NAT traversal.
- Import phải hoạt động với `base: './'` khi build production (PeerJS/Trystero là JS bundle bình thường, không cần worker URL tuyệt đối — nếu dùng worker thì dùng `new URL('./x.ts', import.meta.url)`).

## 2. Vai trò & mô hình Host-Authoritative

- **Host** = người tạo phòng. Host chạy toàn bộ mô phỏng gameplay (di chuyển, va chạm, hit, HP, damage, kill, XP, tiến hóa, bot, vòng đời trận, leaderboard) trong `src/core/` và phát **snapshot** cho client.
- **Client** chỉ gửi **ý định** (`InputFrame`: hướng di chuyển, hướng ngắm, có chém không, có dash không, sequence). Client **không** gửi vị trí/HP/damage/kill của mình.
- Client được phép **dự đoán cục bộ** (local prediction) chuyển động + dash của chính mình để cảm giác mượt, nhưng luôn bị kéo về theo snapshot của host (reconciliation).
- Host rời phòng → phòng kết thúc (thông báo rõ), không cần host migration ở phiên bản đầu. Có thể ghi chú hướng nâng cấp.

## 3. Kiến trúc `NetworkAdapter` trừu tượng (bắt buộc)

Tất cả code mạng đi qua interface trong `src/network/NetworkAdapter.ts`. UI/core **không** import trực tiếp PeerJS/Trystero/Socket.io.

```ts
export type PeerId = string
export type ConnectionStatus = 'idle' | 'creating' | 'joining' | 'connected' | 'reconnecting' | 'error' | 'closed'

export interface RoomOptions {
  code?: string                 // nếu có: host mở phòng với mã này (mặc định sinh mới)
  displayName: string
  maxPeers?: number             // mặc định 8 (gồm host)
}

export interface NetworkAdapter {
  readonly role: 'host' | 'client' | null
  readonly localId: PeerId
  readonly status: ConnectionStatus

  createRoom(opts: RoomOptions): Promise<string>        // resolve mã phòng 5 ký tự
  joinRoom(code: string, opts: RoomOptions): Promise<void>
  leaveRoom(): Promise<void>

  send(msg: NetMessage, to?: PeerId): void              // to = undefined => gửi tất cả (với host) / gửi host (với client)
  onMessage(handler: (from: PeerId, msg: NetMessage) => void): () => void
  onPeerJoin(handler: (peer: PeerId, meta: PeerMeta) => void): () => void
  onPeerLeave(handler: (peer: PeerId) => void): () => void
  onStatus(handler: (status: ConnectionStatus) => void): () => void
  destroy(): void
}
```

- `createNetworkAdapter(kind: 'peerjs' | 'trystero' | 'socketio', config)` chọn implementation. `PeerJsAdapter` là mặc định.
- Adapter chỉ lo **transport**: kết nối, gửi/nhận message thô đã parse/validate sơ bộ, sự kiện peer join/leave, trạng thái. Không chứa logic game.
- Adapter **không** tự quyết định tin cậy: mọi message đều qua `parseNetMessage()` (type guard) — sai schema thì drop + log (rate-limit log).

## 4. Mã phòng 5 ký tự (`roomCode.ts`)

- Bảng ký tự: `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (bỏ `I, O, 0, 1` dễ nhầm) → 32 ký tự, 32^5 ≈ 33.5 triệu mã.
- Sinh bằng `crypto.getRandomValues` (không `Math.random`).
- Chuẩn hoá input người dùng: trim, uppercase, map `0→O?` không — vì O/0 không có trong bảng, nên **từ chối** ký tự ngoài bảng kèm thông báo; hiển thị nhập theo từng ô hoặc 1 ô uppercase.
- Quy ước peer id trên PeerJS (để vào phòng chỉ cần mã):
  - Host: `evo-<APP_ENV>-<CODE>` (VD `evo-dev-7KQ2M`).
  - Client: `evo-<APP_ENV>-<CODE>-<random6>` (random từ `crypto.getRandomValues`).
  - `APP_ENV` = `import.meta.env.MODE` hoặc `'prod'` để tránh đụng phòng giữa dev/prod. Kiểm tra `!code` khi host tạo id: nếu id đã tồn tại (unavailable-id) → sinh mã khác (retry ≤ 3 lần).
- Client join = kết nối PeerJS tới peer id của host. Nếu lỗi `peer-unavailable` → báo "Không tìm thấy phòng <CODE>".
- Phòng đầy → host gửi `S2C_Rejected { reason: 'full' }` rồi đóng kết nối.

## 5. Protocol (`protocol.ts`)

- Mọi message: `{ v: PROTOCOL_VERSION, t: string, seq? }`. `PROTOCOL_VERSION = 2` (bản 1 cũ bị từ chối kèm lý do `version`). Khác version → từ chối kèm lý do.
- Phân loại trong `src/shared/protocol.ts`: client→host (`hello`, `input`, `respawn`, `ping`, ...) và host→client (`welcome`, `lobby`, `snapshot`, `notice`, `error`, `pong`, `hostLeft`).
- **Discriminated union** + type guard `isAdapterMessage` / `isC2H` / `isH2C` trong `protocol.ts`; giới hạn kích thước message (≤ 8KB), từ chối mảng/object lạ.

```ts
// Khái niệm (xem src/shared/protocol.ts + types.ts cho định nghĩa chính xác)
type C2H_Hello = { v: 2; t: 'hello'; seq: number; clientId: PeerId; profile: PlayerProfile }
type C2H_Input = { v: 2; t: 'input'; seq: number; input: ClientInput } // seq là input seq; ClientInput có thể có sprint?
type H2C_Welcome = { v: 2; t: 'welcome'; lobby: LobbyState }
type H2C_Lobby   = { v: 2; t: 'lobby'; lobby: LobbyState }
type H2C_Snapshot = { v: 2; t: 'snapshot'; seq: number; snap: Snapshot }
type H2C_Notice  = { v: 2; t: 'notice'; message: string; kind?: 'info' | 'success' | 'warn' }
type H2C_Error   = { v: 2; t: 'error'; code: string; message: string }
type H2C_Pong    = { v: 2; t: 'pong'; seq: number; ts: number }
type H2C_HostLeft= { v: 2; t: 'hostLeft'; reason?: string }
type H2C_RoomClosed = { v: 2; t: 'roomClosed'; seq: number; reason?: string } // host đóng phòng (vd 'endless-time-up')
```

- **Endless 30 phút**: host gửi `timeLeft`/`mode`/`map`/`respawnDelay` trong snapshot (client không tự đếm); chết gửi `C2H respawn` (tùy chọn, hoặc chờ host tự hồi sinh sau 2 s), host quyết định điểm hồi sinh an toàn + `invuln` 1.5 s và giữ nguyên tier/XP. Hết giờ host `finish()` → `RESULTS` 6 s → `closeRoom('endless-time-up')` phát `H2C roomClosed` rồi ngắt P2P; client về menu với thông báo “Phòng đã đóng do hết 30 phút”.

Trường mới trong `Snapshot`/`PlayerSnapshot` (tất cả **additive**, phía đọc dùng mặc định):

- `PlayerSnapshot`: `tier` (0-based), `xp`, `scale`, `maxHp`, `hp`, `atk` (`'idle' | 'windup' | 'active' | 'recovery'`), `atkProg`, `atkAngle`, `atkDir`, `weaponAngle` (tách khỏi `angle` của thân), `slashCombo`, `moving`, `dashActive`, `dashCd`, `hit`, `alive`, `color`, `aura`, `exp`, `maxExp`, `totalExp`, `sprinting`, `buffs`, **`evolveT?`**, **`evolvePower?`** (hai trường `evolve*` bị lược khỏi snapshot khi `evolveT <= 0` để tiết kiệm byte).
- `GameEvent`: `slash` (kèm `range`, `arc`, `tier`, `dir`, `combo?`), `evolve` (kèm `fromTier`, `merged?` — gộp mọi cấp nhảy trong một lần), `shock` (kèm `kind: 'evolve' | ...`, `radius`), `hit`, `dash`, `death`, `respawn`, `pickup`, `exp` (`kind: 'levelup' | 'spend' | 'deny'`), ...
- Client **không bao giờ** gửi vị trí/HP/damage/kill/tier/XP; mọi thay đổi từ snapshot/event của host. Client nội suy `scale`/`weaponAngle`/`evolveT` để hiển thị mượt; hiệu ứng tiến hóa phát theo event `evolve` (kèm `shock`).

Nguyên tắc dữ liệu:

- `ClientInput`: `moveX/moveY` chuẩn hoá [-1, 1] (độ dài ≤ 1), `aim` là góc (radian), `attack` boolean, `dashSeq` (đếm lần dash), `sprint?` boolean. Host **clamp** mọi giá trị, bỏ qua input sai/trùng `seq`, giới hạn tốc độ input.
- `Snapshot`: gửi **15 Hz** (mỗi 2 tick mô phỏng 30 Hz, ~66.7ms). Chỉ gửi trường cần cho render; làm tròn/quantize toạ độ và HP để giảm byte.
- `events` gửi kèm snapshot; mỗi snapshot chỉ chứa event mới của các tick vừa qua (client/test dedupe theo `snap.tick`, không theo `snap.seq`). Client chỉ **hiển thị** theo event của host, không tự tính.
- Input client→host: **30 Hz**; kèm `seq` tăng dần. Host trả `ack` (input seq đã áp dụng) trong snapshot để client reconciliation.
- Heartbeat `ping/pong` định kỳ để đo RTT và phát hiện dead peer.

## 6. Luồng phòng & Lobby

1. **Host**: nhập tên → bấm "Tạo phòng" → adapter `createRoom()` → nhận mã 5 ký tự → hiện lobby (mã to, nút copy). Host có thể thêm bot (tối đa `MAX_PLAYERS - humans`), chọn thời lượng trận, bấm "Bắt đầu".
2. **Client**: nhập tên + mã phòng → `joinRoom(code)` → gửi `P2P_Hello` → host kiểm tra (version, phòng chưa bắt đầu, chưa đầy, tên hợp lệ ≤ 16 ký tự, lọc ký tự điều khiển) → thêm vào lobby → broadcast `S2C_Lobby` cho tất cả.
3. Lobby state (host sở hữu): `{ code, hostId, players: [{ id, name, isHost, isBot, ready, tier? }], maxPlayers, mode }`.
4. **Ready**: client bấm sẵn sàng → gửi `P2P_Ready` → host cập nhật lobby. Host bấm bắt đầu khi mọi client ready (hoặc host quyền bỏ qua ready).
5. **Bắt đầu**: host chuyển `phase = 'countdown'`, gửi `S2C_Start { matchId, seed, startsAt }` (đồng hồ theo `hostTime`), chạy mô phỏng; client dùng `seed` cho hiệu ứng trang trí không ảnh hưởng gameplay.
6. **Kết thúc**: host gửi `S2C_MatchEnd { results }` → tất cả về lobby, reset ready.

Lobby UI không được tự bịa trạng thái: chỉ render từ `lobby` state nhận qua message/adapter. Khi mất kết nối với host, client hiện overlay "Mất kết nối — đang thử lại...".

## 7. Đồng bộ, nội suy & reconciliation

- **Client**: giữ buffer snapshot gần nhất (2 snapshot gần nhất là đủ cho extrapolation ngắn). Render **nội suy** giữa `prev` và `curr` theo thời gian `renderTime = now - INTERP_DELAY` với `INTERP_DELAY ≈ 100ms` (2× khoảng snapshot). Nếu thiếu snapshot kế tiếp → ngoại suy theo vận tốc tối đa 100ms rồi đứng yên (không giật lùi).
- **Local prediction** cho nhân vật của mình: áp dụng input ngay lên vị trí local (cùng hàm mô phỏng chuyển động trong `src/core/movement.ts`); khi snapshot đến, so sánh vị trí dự đoán với vị trí host tại `ackInputSeq` → nếu lệch > 2px thì lerp mượt về vị trí host (không teleport), nếu lệch lớn > 96px (bị knockback/chết) thì snap.
- **HP/XP/Kill/Combo/Leaderboard**: luôn hiển thị theo snapshot host, không dự đoán (tránh sai lệch).
- **Góc xoay**: nội suy góc ngắn nhất (xử lý wrap -π/π).
- **Hiệu ứng**: slash/hit/level-up phát theo `events` từ host (có `id` để không phát trùng khi snapshot bị gửi lại); hiệu ứng trang trí cục bộ (ambient ember) chạy độc lập.
- **Tick**: host mô phỏng fixed timestep 30 Hz (`FIXED_DT = 1/30`); snapshot ở 15 Hz (`SNAPSHOT_EVERY_TICKS = 2`); client render 60fps bằng nội suy (`INTERP_DELAY_MS = 110`).
- **Tiến hóa / chibi**: `evolveT` (thời lượng hiệu ứng) và `evolvePower` (cường độ theo `merged`) đi kèm snapshot để client vẽ co → bung; event `evolve` + `shock(kind:'evolve')` kích hoạt flash/sóng xung kích/burst và `punchZoom`; `weaponAngle` cho phép client thấy hướng vũ khí đúng dù thân quay hướng chạy.

## 8. Reconnect & lỗi

- Client phát hiện mất kết nối (PeerJS `close`/`error`, hoặc quá 3s không có snapshot/pong) → status `reconnecting`, thử join lại phòng cũ tối đa 3 lần với backoff 0.5s/1s/2s (giữ mã phòng trong session).
- Host giữ slot của peer mất kết nối trong **10s** (entity chuyển trạng thái `disconnected`, có thể bị bot điều khiển tạm hoặc đứng yên). Nếu peer quay lại với `P2P_Hello { rejoin: true, playerId }` (client lưu `playerId` trong `sessionStorage`) → host khôi phục đúng người chơi (cấp, XP, vị trí an toàn). Quá 10s → xoá khỏi trận.
- Host đóng tab/rời phòng → client nhận `peer-unavailable`/`close` → báo "Host đã rời phòng" và về màn hình chính (không treo vô hạn).
- Mọi lỗi kết nối phải có thông báo tiếng Việt rõ ràng trên UI + log console; không nuốt lỗi im lặng.

## 9. Chống hack cơ bản (bắt buộc ở host)

- **Không tin client**: host bỏ qua mọi trường vị trí/HP/damage/kill/XP do client gửi (protocol không có các trường này từ client).
- **Validate input**: `moveX/moveY` hữu hạn, clamp về [-1, 1] và chuẩn hoá nếu độ dài > 1; `aim` chuẩn hoá; chỉ nhận tối đa 60 input/giây/peer (token bucket), input cũ hơn hoặc trùng `seq` bị bỏ; áp dụng tối đa 1 input frame mỗi tick mô phỏng (input đến trễ xếp hàng, không cộng dồn vô hạn — queue tối đa 4, cũ hơn thì gộp).
- **Tốc độ/cooldown do host tính**: client chỉ nói "muốn dash/chém"; host kiểm tra cooldown, thời lượng, khoảng cách, thời điểm chết.
- **Tầm đánh & hit** do host tính từ vị trí host mô phỏng; không có "hit report" từ client.
- **Rate limit & kích thước**: tối đa 8KB/message; > 120 message/giây/peer → drop + đánh dấu; quá nhiều vi phạm → kick.
- **Spoofing**: host luôn dùng `from` của transport để gán người gửi; bỏ qua mọi `playerId` trong payload không khớp; client không được gửi message `S2C_*`.
- **Tên hiển thị**: cắt ≤ 16 ký tự, loại ký tự điều khiển/HTML; UI dùng `textContent`, không `innerHTML` với dữ liệu mạng.
- **Room code**: không đoán được mã dễ dàng (33M khả năng) nhưng không coi mã phòng là bí mật tuyệt đối; phòng không hoạt động thì đóng.
- **Bot & kết quả**: chỉ host tạo/di chuyển bot; client chỉ hiển thị.

## 10. Chuyển sang Socket.io server (tùy chọn, cùng interface)

- `server/` là package Node riêng (`server/package.json`) chạy `socket.io` + mô phỏng host-authoritative (tái sử dụng `src/core` qua build hoặc copy chọn lọc — giữ `src/core` không phụ thuộc DOM).
- `SocketIoAdapter` cài `NetworkAdapter`: `createRoom()` gọi sự kiện `room:create` → server trả mã; `joinRoom()` gọi `room:join`; `send()` → `msg`; server relay/authoritative. URL server cấu hình qua `VITE_SERVER_URL` (mặc định `''` → tắt; UI ẩn tùy chọn server khi không cấu hình).
- Protocol message giữ nguyên; khi chuyển server mode, **server** đóng vai host (role `'host'` logic) — client không đổi code gameplay.
- Không bắt buộc hoàn thành trong 7 bước đầu; chỉ thêm khi P2P không đáp ứng (NAT xấu, cần chống hack mạnh, > 8 người).

## 11. Debug hooks phía host (chỉ local, không qua mạng)

- `window.__evowars` (khai báo trong `main.ts`) là bề mặt test/gallery local host-only: `screen`, `mode`, `phase`, `localId`, `roomCode`, `latestSnapshot`, `fps`, `cameraZoom`, `renderPos`, `grantXp`, `grantExp`, `spawnPickup`, `clearBots`, `clearPickups`, `eventCursor`, `eventsSince(cursor)`.
- `eventsSince(cursor)` là ring buffer 600 event gần nhất ghi tại `onSnapshot` (dedupe theo object snapshot) — dùng cho test cần bắt event ngắn hạn (slash/evolve) mà không bị lỡ tick do main thread bận.
- `clearBots()` xoá bot để gallery/smoke tất định (solo tự thêm 1 bot khi < 2 người); `clearPickups()` xoá orb/item đang có, đặt `itemAlive = 0`, tắt spawn ambient (`debugPickupsOff = true`) — chỉ dùng trong test. Không expose các hàm này qua giao thức mạng; client từ xa không gọi được.

## 12. Kiểm thử mạng bằng Playwright MCP (bắt buộc)

1. Chạy `npm run dev` (nền), mở **2 tab/context** (hoặc 2 phiên Playwright) tới `http://localhost:5173`.
2. Tab A: tạo phòng → đọc mã 5 ký tự trên màn hình.
3. Tab B: nhập mã → vào lobby → thấy tên nhau trong danh sách.
4. Tab A bấm bắt đầu → cả hai vào trận, di chuyển/chém/dash; kiểm tra vị trí đồng bộ (so sánh toạ độ logic hoặc ảnh chụp), HP/kill/leaderboard khớp nhau.
5. Đóng tab B → tab A thấy peer rời phòng; mở lại tab B join lại (nếu đã làm reconnect) → trạng thái đúng.
6. Đọc **console** cả hai tab: không có lỗi đỏ; cảnh báo mạng (nếu có) phải được giải thích.
7. Ghi lại bằng chứng: ảnh chụp lobby, ảnh chụp trận, log console, và ghi rõ giới hạn đã gặp (VD: NAT không kết nối được trong môi trường sandbox).

Checklist trước khi báo hoàn thành:

- [ ] Không có lời gọi PeerJS/Trystero trực tiếp ngoài `src/network/`.
- [ ] Mã phòng đúng 5 ký tự, sinh bằng `crypto.getRandomValues`, join sai mã báo lỗi rõ.
- [ ] Client không gửi vị trí/HP/damage; host validate & clamp input, rate-limit.
- [ ] Snapshot 15–20 Hz, input 30 Hz, có `seq`/`ackInputSeq`, nội suy phía client.
- [ ] Lobby hiển thị đúng, ready/start hoạt động, kết thúc trận về lobby được.
- [ ] Reconnect hoặc thông báo mất kết nối rõ ràng; không treo UI.
- [ ] Test 2 tab bằng Playwright MCP thành công, console sạch lỗi.
