---
name: Game Balance — 30 cấp tiến hóa, AI Bot & vòng đời trận
description: Bảng cân bằng chỉ số cho 30 cấp tiến hóa của EvoWars Arena (HP, damage, speed, range, cooldown dash, XP yêu cầu), công thức chiến đấu/combo, logic AI Bot và vòng đời trận đấu (lobby → countdown → playing → sudden death/endless → results). Dùng khi chỉnh số trong src/shared/balance.ts, viết src/core/Combat.ts, Bot.ts, Evolution.ts, Match.ts hoặc thiết kế luật chơi.
---

# Game Balance — 30 cấp tiến hóa, AI Bot & vòng đời trận

> **Cập nhật (Đấu Trường Vô Tận 30 Phút + 30 cấp):** nguồn sự thật hiện tại là `src/shared/evolution.ts` (`EVOLUTIONS`: 30 dạng, Neon Sprite → Neon Sovereign, scale 1.00 → 2.72, HP 100 → 2980, damage 12 → 440, reach 78 → 300, arc 110° → 196°, cameraZoom 1.000 → 0.620, tổng XP 15 880) và `src/shared/balance.ts` (`TIER_TABLE` suy ra từ đó; `ENDLESS = { durationSec: 1800, respawnDelay: 2.0, respawnEarly: 0.25, spawnInvuln: 1.5, warn5Min: 300, warn1Min: 60, dangerSec: 60, resultsCloseDelay: 6.0, orbTarget: 112, orbInterval: 0.045, itemTarget: 38, itemInterval: 0.5, itemInitial: 26, safeRadius: 420, safeEnemyDistance: 520 }`). Chế độ `endless` (map riêng `ArenaMap = 'endless'`): host mô phỏng 30:00, hồi sinh vô hạn sau 2 s tại điểm an toàn gần tâm, đầy HP, bất tử 1.5 s, **giữ nguyên cấp & XP** (không mất 25%), bot cũng hồi sinh 2 s; hết giờ `finish()` ngay (không sudden death) → bảng tổng kết (hạng, Kill, Cấp tiến hóa, Hồi sinh, Thời gian, Điểm) 6 s → `roomClosed` → về menu. Bảng 12 cấp bên dưới chỉ còn là ghi chú lịch sử.

Mọi con số dưới đây là **nguồn sự thật duy nhất**; khi code phải đặt trong `src/shared/balance.ts` (và hằng số thời gian trong `src/shared/constants.ts`). Không hardcode số trong `core/`/`render/`. Cân bằng lại thì sửa bảng này + `balance.ts` cùng lúc.

## 1. Bảng 12 cấp tiến hóa (lịch sử — hiện tại 30 cấp trong `evolution.ts`)

Cột `xpToReach` là **tổng XP tích luỹ** cần để đạt cấp đó (cấp 1 bắt đầu với 0 XP). `xpToNext = xpToReach[tier+1] - xpToReach[tier]`.

| Cấp | Tên | HP tối đa | Damage / hit | Speed (px/s) | Range (px) | Dash CD (s) | XP để đạt cấp | Bán kính (px) | XP lên cấp kế | Scale | Cung quét | Cooldown chém (s) | Camera zoom |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Imp | 100 | 12 | 240 | 78 | 1.60 | 0 | 22 | 60 | 1.00 | 110° | 0.440 | 1.000 |
| 2 | Cat Spirit | 125 | 16 | 242 | 86 | 1.55 | 60 | 24 | 90 | 1.08 | 114° | 0.432 | 0.986 |
| 3 | Bunny Warrior | 155 | 21 | 244 | 95 | 1.50 | 150 | 26 | 130 | 1.17 | 118° | 0.424 | 0.972 |
| 4 | Chibi Knight | 190 | 27 | 246 | 104 | 1.45 | 280 | 28 | 180 | 1.28 | 124° | 0.416 | 0.957 |
| 5 | Shadow Assassin | 230 | 34 | 248 | 114 | 1.40 | 460 | 31 | 240 | 1.40 | 130° | 0.408 | 0.942 |
| 6 | Chibi Samurai | 280 | 43 | 250 | 125 | 1.35 | 700 | 33 | 320 | 1.52 | 136° | 0.400 | 0.927 |
| 7 | Cloud Sage | 340 | 54 | 252 | 137 | 1.30 | 1020 | 36 | 420 | 1.64 | 142° | 0.392 | 0.911 |
| 8 | Holy Knight | 410 | 67 | 254 | 150 | 1.25 | 1440 | 39 | 550 | 1.75 | 148° | 0.384 | 0.894 |
| 9 | Chibi Reaper | 495 | 82 | 256 | 165 | 1.20 | 1990 | 41 | 700 | 1.86 | 155° | 0.376 | 0.877 |
| 10 | Baby Dragon | 595 | 100 | 258 | 182 | 1.15 | 2690 | 43 | 900 | 1.96 | 162° | 0.368 | 0.860 |
| 11 | Phoenix Angel | 715 | 122 | 260 | 200 | 1.10 | 3590 | 46 | 1150 | 2.08 | 170° | 0.360 | 0.840 |
| 12 | Neon God | 860 | 148 | 262 | 222 | 1.05 | 4740 | 48 | — (tối đa) | 2.20 | 180° | 0.350 | 0.820 |

Nguồn: `src/shared/evolution.ts` (`EVOLUTIONS` — profile chuẩn); `src/shared/balance.ts` suy ra `TIER_TABLE`/`TierBalance` từ profile (không nhân đôi số). Bán kính = `BASE_RADIUS * scale` (`BASE_RADIUS = 22`). Camera zoom là hệ số tương đối nhân với `baseZoom` của viewport (`zoom = baseZoom * cameraZoom`, có `punchZoom` khi tiến hóa).

Ghi chú thiết kế:

- HP tăng ~24–28%/cấp; damage tăng ~28–31%/cấp (nhân bản tăng tốc nhẹ để cấp cao "đáng sợ" hơn); speed chỉ tăng nhẹ (+2 px/s mỗi cấp, tổng +9%); range tăng 78 → 222 px (~5–9%/cấp); cung quét 110° → 180°; dash CD giảm dần 1.60 → 1.05s; cooldown chém giảm nhẹ 0.44 → 0.35s; scale 1.00 → 2.20; camera zoom 1.000 → 0.820 (nhìn rộng hơn khi cấp cao).
- Tổng XP lên cấp 12 là **4740**. Một kill thường ở cấp trung (~cấp 5–6) cho khoảng 120–150 XP → khoảng 30–40 kill để max cấp trong trận dài; sudden death nhân đôi XP để trận kết thúc có cao trào.
- Khi lên cấp: HP hiện tại tăng thêm đúng phần chênh `maxHp[tier] - maxHp[tier-1]` (không hồi đầy), giữ nguyên tỉ lệ % nếu muốn; hiệu ứng + âm thanh ở lớp khác. Nhảy nhiều cấp trong một lần nhận XP được **gộp thành một event `evolve`** (`fromTier`, `merged`) và đi thẳng tới cấp cao nhất.
- Khi chết: respawn sau **3.0s** với HP đầy ở cấp hiện tại nhưng **mất 25% XP tích luỹ** (không tụt cấp nếu XP còn ≥ xpToReach[cấp hiện tại]; nếu tụt xuống dưới ngưỡng thì cấp = cấp tương ứng mức XP mới).

## 2. Công thức chiến đấu & chỉ số phụ

| Thành phần | Giá trị | Ghi chú |
| --- | --- | --- |
| Tốc độ chém (attack cooldown) | `0.44s` → `0.35s` theo cấp (bảng §1) | Một chu kỳ windup → active → recovery |
| Góc quét slash | `110°` (cấp 1) → `180°` (cấp 12), tăng dần theo bảng §1 | Cung chém quanh hướng ngắm (`weaponAngle`) |
| Thời lượng hiệu ứng slash | `0.20–0.26s` (chỉ hình ảnh) | Hit check tại thời điểm bắt đầu chém; event `slash` mang `range`/`arc` thực |
| Dash | Quãng `180px`, thời gian `0.16s`, bất tử `0.08s` đầu | Không xuyên đấu trường; không dash khi đang chết/choáng |
| Knockback khi trúng đòn | `60px` theo hướng đòn đánh, giảm dần 0.15s | Không đẩy ra ngoài biên |
| Combo | Kill trong vòng `4.0s` kể từ kill trước | Mỗi kill: combo +1; hết 4s không kill → reset 0 |
| Thưởng combo XP | `+10%` mỗi bậc, tối đa `+50%` (combo 5) | Nhân vào XP kill |
| XP khi hạ 1 đối thủ/bot | `baseXp = 25 + 15 * tierVictim` | Nhân combo, nhân sudden-death (×2) |
| XP orb rơi khi chết | 50% XP kill tạo thành orb (tối đa 8 orb), nhặt tự động trong bán kính `60px` | Orb biến mất sau 12s |
| XP orb rải rác đấu trường | Mỗi orb `8–15 XP`, spawn duy trì ~12 orb cùng lúc | Hút về người chơi trong bán kính `140px` |
| Hồi máu ngoài trận | Không tự hồi máu khi đang chơi | Chỉ hồi khi respawn / ăn orb đặc biệt (nếu thêm sau) |
| Bán kính va chạm thân | `radius * 0.82` | Dùng cho hit người-vs-người, va chạm biên |
| Hit detection slash | Vòng cung: khoảng cách `dist(p, attacker) ≤ range + target.radius` và góc lệch `≤ sweep/2 + asin(target.radius / dist)` | Tính ở host |
| Sát thương lên đối thủ | `damage[tier] * (1 - 0.0)` — chưa có giáp; nếu thêm giáp thì <= 25% | Mỗi đòn chỉ trúng 1 lần/đối tượng |

Bảng nhanh `baseXp` theo cấp nạn nhân: cấp 1 = 40; 3 = 70; 5 = 100; 7 = 130; 9 = 160; 12 = 205. Combo 5 (×1.5) + sudden death (×2) → kill cấp 12 = 615 XP.

Hằng số thời gian khác: countdown `3.0s`; thời lượng trận mặc định `180s`; sudden death bắt đầu khi hết giờ, kéo dài tối đa `60s`; kết quả hiển thị `10s` rồi về lobby. Respawn `3.0s`, bất tử sau respawn `1.0s` (có hiệu ứng mờ).

## 3. Vòng đời trận đấu (`Match.ts`)

```text
LOBBY ──(host start)──▶ COUNTDOWN (3s) ──▶ PLAYING (180s) ──(hết giờ)──▶ SUDDEN_DEATH (≤60s) ──▶ RESULTS (10s) ──▶ LOBBY
                                             │                                  │
                                             └────(đủ điều kiện thắng)──────────┴──▶ RESULTS
```

- **LOBBY**: làm việc với `LobbyState` (xem skill networking). Host thêm bot (0–`MAX_PLAYERS - humans`), chọn độ dài trận (120/180/300s hoặc mặc định 180s), bấm bắt đầu khi client ready.
- **COUNTDOWN**: đóng băng input di chuyển/đòn; hiển thị 3-2-1; spawn tất cả ở vị trí ngẫu nhiên cách tâm một khoảng, **không** chồng lấn, cách nhau ≥ 120px, cách biên ≥ 150px.
- **PLAYING**:
  - Hạ đối thủ → nạn nhân chết (death burst), kẻ hạ gục nhận XP + combo (nếu còn trong cửa sổ 4s thì tăng combo, reset timer).
  - Người chơi chết respawn sau 3s tại vị trí ngẫu nhiên an toàn; trong lúc chết không va chạm, không bị đánh.
  - Thắng sớm: đạt `mục tiêu kill` (mặc định 15 kill) → trận kết thúc ngay khi người đó đạt mốc.
  - Hết giờ: chuyển **SUDDEN_DEATH**.
- **SUDDEN_DEATH**:
  - Bán kính đấu trường co dần từ `ARENA_RADIUS = 1600px` xuống còn `600px` trong 45s (tuyến tính); ai ra ngoài biên chịu `35 HP/s`.
  - XP nhận được ×2; spawn orb dày hơn (tối đa 24 orb); hết 60s sudden death (hoặc không còn ai sống ngoài 1 người) → kết thúc theo thứ hạng.
- **Điều kiện thắng / xếp hạng**: số kill giảm dần → XP tích luỹ giảm dần → số lần chết ít hơn → thời điểm đạt kill cuối sớm hơn. `RESULTS` hiển thị top 3 + bảng đầy đủ, thống kê của mỗi người (kill, death, combo cao nhất, cấp đạt được).
- **Solo + bot**: vẫn là một trận đầy đủ (mode `solo`), host mô phỏng cả người chơi lẫn bot; không cần mạng.

## 4. AI Bot (`Bot.ts`)

Bot là **người chơi ảo** đi qua cùng đường `InputFrame` (move, aim, attack, dash) như người — host chạy AI sinh input mỗi tick 60Hz. Bot không teleport, không dùng số liệu ẩn.

### 4.1. Tham số cơ bản

| Tham số | Giá trị mặc định | Ý nghĩa |
| --- | --- | --- |
| `perceptionRadius` | `340px` (dễ 280, khó 420) | Chỉ "thấy" đối thủ trong bán kính này |
| `reactionDelay` | `0.28s` (0.18–0.4 theo độ khó) | Trễ trước khi bot đổi mục tiêu/phản ứng |
| `aimErrorDeg` | `±10°` (dễ 16°, khó 5°) | Lệch hướng chém ngẫu nhiên |
| `attackRangeFactor` | `0.95` | Chỉ chém khi khoảng cách ≤ `range * 0.95 + target.radius` |
| `fleeHpRatio` | `0.30` | Dưới ngưỡng HP này → ưu tiên bỏ chạy/ăn orb |
| `dodgeChance` | `55%` (dễ 30%, khó 75%) | Xác suất bot dash né khi đối thủ vung đòn trong tầm |
| `orbitSpeed` | `1.0` | Hệ số giữ khoảng cách vòng quanh mục tiêu |
| `targetSwitchCooldown` | `1.2s` | Tránh đổi mục tiêu liên tục |
| `mistakeChance` | `15%` (dễ 25%, khó 5%) | Xác suất bỏ qua một cơ hội chém/dash |

### 4.2. Máy trạng thái ưu tiên (xét từ trên xuống)

1. **DEAD**: chờ respawn; không input.
2. **DODGE**: nếu phát hiện đòn chém của đối thủ sắp trúng (khoảng cách ≤ `range + 40px`, góc ≤ ±45° so với hướng bot) và còn dash → xúc xác `dodgeChance` → dash vuông góc/ngược hướng đòn; ưu tiên tuyệt đối.
3. **FLEE**: HP < `fleeHpRatio * maxHp` và có đối thủ gần hơn `perceptionRadius * 1.3` → di chuyển ra xa/vòng tránh, ưu tiên nhặt orb gần; tự quay lại chiến đấu khi HP ≥ 45% hoặc không còn nguy hiểm.
4. **ATTACK**: có mục tiêu trong `perceptionRadius`, biết mục tiêu (sau `reactionDelay`) → tiến tới giữ khoảng cách `range * 0.8`, aim vào mục tiêu (kèm `aimErrorDeg`), chém khi trong tầm và cooldown sẵn sàng, dash áp sát nếu mục tiêu yếu hơn nhiều hoặc đang bỏ chạy.
5. **SEEK**: không có mục tiêu rõ → chọn đối thủ gần nhất trong bán kính lớn hơn (ưu tiên cấp thấp hơn/cùng tầm) và di chuyển tới.
6. **FARM**: không có mục tiêu → đi nhặt XP orb gần nhất trong bán kính 500px, tuần tra quanh tâm đấu trường, tránh xa biên (≥ 160px).
7. **IDLE** (chỉ khi trận chưa bắt đầu): đứng yên.

### 4.3. Chống kẹt & độ tự nhiên

- Di chuyển có vector tránh chướng ngại/biên (nếu gần biên < 160px thì thêm lực hướng vào tâm); nếu vị trí gần như không đổi trong 1.2s → chọn hướng ngẫu nhiên khác trong 0.8s.
- Quyết định trạng thái theo nhịp `0.2s` (không đổi mỗi frame); bộ đếm `reactionDelay` trước khi tấn công mục tiêu mới. Vòng quét orb/đối thủ có thể cache.
- Không cấp phát object mới mỗi tick (dùng lại struct trạng thái bot).
- Màu bot lấy theo tier + chỉ số `skinSlot` để phân biệt với người chơi; tên bot kiểu "Imp Bot", "Bunny Bot"...

### 4.4. Số lượng & độ khó bot

- Mặc định solo: **5 bot** (tổng 6 người trong đấu trường); online: host có thể thêm bot cho tới `MAX_PLAYERS = 8` (gồm người + bot).
- Cấp độ bot ban đầu = cấp 1; bot farm orb và đánh nhau như người nên tự tiến hóa.
- Khi bot chết, respawn cùng luật người chơi (3s, mất 25% XP).
- Transmit: bot do host mô phỏng hoàn toàn; client chỉ nhận snapshot (không cần gửi input).

## 5. Cấu trúc dữ liệu gợi ý

```ts
// src/shared/evolution.ts — nguồn sự thật của 30 dạng chibi + profile theo cấp
export interface EvolutionProfile {
  scale: number; attackReach: number; arcDeg: number; moveSpeed: number;
  attackCooldown: number; maxHp: number; damage: number; dashCooldown: number;
  cameraZoom: number; xpToReach: number;
}
export const EVOLUTIONS: ReadonlyArray<EvolutionTier> // 12 dòng theo bảng §1 (kèm name/shape/weapon/màu/traits)

// src/shared/balance.ts — suy ra từ EVOLUTIONS (không nhân đôi số)
export interface TierBalance {
  tier: number; // 0-based: 0 = cấp 1 ... 11 = cấp 12
  name: string; maxHp: number; damage: number; speed: number; range: number;
  dashCooldown: number; xpToReach: number; radius: number;
  scale: number; slashSweepDeg: number; attackCooldown: number; cameraZoom: number;
}
export const TIER_TABLE: readonly TierBalance[]
export function getTierBalance(tier: number): TierBalance

export const COMBAT = {
  dashDistance: 180, dashDuration: 0.16, dashInvuln: 0.08,
  comboWindow: 4.0, comboBonusPerStep: 0.10, comboBonusCap: 0.50,
  killBaseXp: 25, killXpPerTier: 15, respawnDelay: 3.0, respawnXpPenalty: 0.25,
  orbXpMin: 8, orbXpMax: 15, orbMagnetRadius: 140, orbLifetime: 12,
  arenaRadius: 1600, suddenDeathDuration: 60, suddenDeathFinalRadius: 600, suddenDeathDps: 35,
  killTarget: 15, defaultMatchDuration: 180, countdownDuration: 3.0, resultsDuration: 10.0,
} as const
```

- `resolveTierFromXp(xp)` (hoặc `getTierBalance`) là hàm thuần trả về profile cấp tương ứng; `xpForKill(victimTier, combo, suddenDeath)`; `comboMultiplier(combo)`.
- Tất cả hàm cân bằng nằm trong `src/shared/` hoặc `src/core/`, thuần, không DOM → dễ test.

## 6. Quy tắc tinh chỉnh & kiểm thử

- **Chỉ sửa số ở một nơi**: `src/shared/balance.ts` + cập nhật bảng trong file này. Không nhân đôi magic number.
- Khi đổi cân bằng, kiểm tra nhanh: (a) cấp 1 vs cấp 1 mất bao nhiêu đòn để hạ (100/12 ≈ 9 đòn → ~4s nếu chém liên tục); (b) cấp 12 vs cấp 12 (860/148 ≈ 6 đòn → ~2.5s); (c) thời gian trung bình lên cấp 2–4 trong 30s đầu với bot.
- Mô phỏng thử không cần UI: có thể viết test/script Node chạy `World` + bot trong 180s mô phỏng để xem phân bố cấp/kill (không bắt buộc ở giai đoạn đầu, khuyến khích ở bước 3/7).
- Playwright MCP: chơi solo với bot, chụp HUD để xác nhận HP/XP/Kill/Combo/Leaderboard cập nhật đúng; thử chết → respawn sau 3s, XP giảm 25%; thử để hết giờ để thấy sudden death (có thể thêm tham số debug rút ngắn thời gian trận, chỉ trong dev).
- Checklist:
  - [ ] `balance.ts`/`TIER_TABLE` khớp bảng 30 cấp và `evolution.ts`; `typecheck` pass.
  - [ ] Lên cấp đúng ngưỡng XP, HP tăng đúng phần chênh, hiển thị HUD khớp; nhảy nhiều cấp → 1 event `evolve` (`fromTier`, `merged`) tới cấp cao nhất.
  - [ ] Scale/HP/range/arc/attack speed/dash CD/camera zoom đổi đúng theo bảng khi lên cấp (smoke `evolve`).
  - [ ] Kill XP + combo + sudden death ×2 tính đúng; respawn 3s + mất 25% XP đúng.
  - [ ] Bot không kẹt biên, không đứng yên vô hạn, không teleport; biết farm → săn → đánh → né → bỏ chạy.
  - [ ] Trận đi đủ vòng đời LOBBY → COUNTDOWN → PLAYING → SUDDEN_DEATH → RESULTS → LOBBY.
  - [ ] Không có magic number cân bằng ngoài `balance.ts`/`constants.ts`.
