---
name: Game Art 2D — Dark Neon Fantasy
description: Kỹ năng vẽ đồ họa 2D procedural phong cách Dark Neon Fantasy cho EvoWars Arena — bảng màu, layer nhân vật, vũ khí, VFX glow/bloom/particle/slash/afterimage và checklist chất lượng hình ảnh bắt buộc. Dùng khi viết hoặc sửa bất kỳ code trong src/render/, khi thêm nhân vật, vũ khí, hiệu ứng, nền đấu trường hoặc khi giao diện game trông nhạt/nhựa.
---

# Game Art 2D — Dark Neon Fantasy

Mục tiêu: mọi khung hình của EvoWars Arena phải nhìn như một **đấu trường huyền ảo trong vực tối, nơi các sinh linh neon tiến hóa** — không phải game 2D nhựa dẻ, không phải flat vector vô hồn, không 3D.

Mọi thứ vẽ **procedural** bằng Canvas 2D (không cần sprite sheet). Code đặt trong `src/render/`, màu đặt trong `src/render/palette.ts`, không hardcode rải rác.

## 1. Bảng màu (palette.ts)

| Vai trò | Tên | Hex | Dùng cho |
| --- | --- | --- | --- |
| Nền sâu nhất | `VOID` | `#05040d` | Biên đấu trường, vignette |
| Nền tối | `NIGHT` | `#0b0820` | Sàn đấu trường |
| Nền tím | `ABYSS` | `#141033` | Vùng trung tâm, gradient nền |
| Neon chủ đạo | `CYAN` | `#3ef2ff` | Người chơi, rune, XP orb, outline chính |
| Neon đối lập | `MAGENTA` | `#ff3ea5` | Kẻ địch, slash arc, combo |
| Huyền ảo | `VIOLET` | `#9b5cff` | Aura tiến hóa, portal, hào quang |
| Lửa | `EMBER` | `#ffb347` | Tàn lửa, dash, cảnh báo |
| Độc | `TOXIC` | `#7cff6b` | Hồi máu, bot farm, orb độc |
| Máu | `BLOOD` | `#ff3b5c` | Damage, hit, nguy hiểm |
| Chữ chính | `TEXT` | `#e8f6ff` | HUD, damage number |
| Chữ mờ | `TEXT_DIM` | `#8b93b8` | Nhãn phụ |

Quy tắc màu:

- Nền luôn tối (L < 12%); neon chỉ dùng cho điểm nhấn phát sáng, **không** tô kín mảng lớn bằng màu neon thuần.
- Người chơi cục bộ: cyan làm màu định danh. Đối thủ/bot: magenta / violet / ember / toxic. Cấp tiến hóa cao dần chuyển sang **violet → magenta → trắng-xanh thiên hà**.
- Mỗi thực thể chỉ có **1 màu chính + 1 màu phụ**, tránh cầu vồng loè loẹt.
- Gradient dùng `createRadialGradient`/`createLinearGradient`; màu alpha viết dạng `rgba(...)` hoặc helper `withAlpha(hex, a)`.

## 2. Layer vẽ nhân vật (thứ tự bắt buộc)

Vẽ từ dưới lên, trong hệ toạ độ đã `translate(x, y)` và `rotate(angle + Math.PI / 2)` (hướng nhìn lên trên):

1. **Ground aura** — vòng sáng radial dưới chân (ellipse dẹt), màu theo cấp; cấp càng cao càng lớn + có rune xoay.
2. **Shadow** — ellipse đen alpha 0.35–0.5, lệch nhẹ, không blur.
3. **Afterimage** (nếu đang dash) — 3–5 bản sao silhouette mờ dần, composite `'lighter'`.
4. **Thân (body)** — silhouette chính: đa giác/đường cong đối xứng trục dọc, tô gradient tối (từ màu chủ đạo pha tối ở rìa → gần đen ở giữa tuỳ hướng sáng) + viền neon 1.5–2.5px.
5. **Giáp / gai / cánh** — các mảng tối hơn thân, viền mảnh, vẽ đối xứng; số lượng tăng theo cấp.
6. **Rune / lõi năng lượng** — lõi phát sáng ở ngực hoặc mắt, pulsate theo thời gian; các nét rune mảnh phát sáng.
7. **Vũ khí** — vẽ sau thân (như đang cầm trước người), xoay theo hướng chuột/joystick + offset khi vung.
8. **Outline neon / hit flash** — khi trúng đòn: phủ trắng toàn silhouette trong 60–90ms (`globalCompositeOperation = 'source-atop'` hoặc tô lại path bằng trắng alpha 0.85).
9. **VFX gắn thân** — ngọn lửa aura, tia điện, hạt bay lên (do particle system đảm nhiệm, không vẽ ở đây).

> Mẹo: gom toàn bộ hình thân vào một `Path2D` để dùng lại cho fill, stroke, hit flash và afterimage — tránh vẽ lại path nhiều lần.

## 3. Hình dáng theo 12 cấp tiến hóa (procedural)

Hàm `drawPlayer(ctx, player, time)` nhận `tier: 1..12` và nội suy hình dáng. Không dùng 12 ảnh khác nhau.

| Cấp | Tên gọi | Bán kính | Silhouette & chi tiết |
| --- | --- | --- | --- |
| 1 | Wisp | 22 | Giọt sáng nhỏ, 1 lõi, không giáp, đuôi lửa ngắn |
| 2 | Specter | 24 | Thêm 2 vệt đuôi, mắt neon |
| 3 | Blade Wraith | 26 | Vai nhọn, 1 lưỡi cơ bản, rune ngực |
| 4 | Dusk Stalker | 28 | Mũ trùm, 2 gai vai, đuôi dài |
| 5 | Rune Reaper | 31 | Vòng rune dưới chân, lưỡi cong có khía |
| 6 | Void Knight | 34 | Giáp vai rõ, khiên năng lượng mờ, lõi tím |
| 7 | Storm Herald | 37 | 2 cánh năng lượng, tia điện nhỏ quanh thân |
| 8 | Dragon Shade | 41 | Sừng, cánh dơi khép, vảy neon, đuôi gai |
| 9 | Abyss Lord | 45 | Hào quang 2 lớp, ấn ký nổi quanh người, giáp nặng |
| 10 | Astral Titan | 50 | Thân như thiên thạch, các mảnh đá neon bay quanh |
| 11 | Eclipse Sovereign | 55 | Vòng nhật thực sau lưng, mũ miện, lõi trắng-xanh |
| 12 | Cosmic Devourer | 61 | Thân thiên hà, nhiều vành tinh vân xoay, hố đen mini ở lõi, hạt sao |

Quy tắc tăng tiến (nội suy liên tục, không nhảy bậc):

- `bodyScale = 0.85 + tier * 0.03` so với bán kính gốc; số chi tiết `ornaments = floor(tier * 1.6)` (gai, cánh, vạch giáp, mảnh bay).
- Cường độ glow: `glow = 0.35 + tier / 12 * 0.65`; bán kính ground aura: `radius * (1.6 + tier * 0.12)`.
- Từ cấp 5 trở lên có rune xoay dưới chân; từ cấp 7 có chi tiết chuyển động (cánh vỗ nhẹ, tia điện, mảnh bay); cấp 11–12 có vòng nhật thực/tinh vân xoay.
- Màu chủ đạo chuyển dần: `CYAN` (1–4) → `VIOLET` pha `CYAN` (5–8) → `MAGENTA` pha `VIOLET` (9–10) → trắng-xanh `#cfe9ff` + `MAGENTA` (11–12).
- **Chuyển cấp phải có khoảnh khắc**: flash trắng, vòng sóng neon lan ra, particle bùng nổ ngắn, âm thanh (do lớp audio đảm nhiệm).

## 4. Vũ khí

- Vẽ bằng path: cán (line dày 3–5px, màu tối) + lưỡi (hình lưỡi liềm/kiếm/đại đao) tô gradient từ màu chủ đạo → trắng ở mép cắt.
- Mỗi cấp tăng độ dài + trang trí: rune khắc trên lưỡi, tua năng lượng, lưỡi kép (cấp 7+), lưỡi năng lượng (cấp 10+), lưỡi thiên hà (cấp 12).
- Khi vung: xoay quanh pivot ở tay (~0.35R lệch bên phải người chơi), sweep 140°–200° tuỳ cấp; lưỡi kéo theo vệt sáng.
- Luôn có **outline phát sáng** ở mép lưỡi (nét 1.5px màu trắng-cyan + shadowBlur nhỏ).

## 5. VFX bắt buộc

### 5.1. Glow / Bloom (chiến lược tiết chế)

- **Không lạm dụng `shadowBlur`**: chỉ dùng cho nhân vật, vũ khí, lõi, chữ tiêu đề (số lượng ít). `shadowBlur` rất đắt trên mobile.
- Với particle/orb/đại trà: dùng **sprite glow pre-render** — tạo 1 offscreen canvas 64×64 chứa radial gradient trắng→trong suốt, rồi `drawImage` với `globalCompositeOperation = 'lighter'` và `globalAlpha` + `filter`/tint bằng màu (hoặc tạo 3 sprite theo 3 màu chính: cyan, magenta, violet/ember).
- **Bloom giả**: vẽ hình chính, rồi vẽ lại bản sao to hơn 1.5–2× với alpha thấp (0.12–0.25) và composite `'lighter'`; hoặc phủ radial gradient 2–3 stop (lõi trắng → neon → trong suốt).
- Vignette tối phủ 4 góc màn hình để neon nổi bật; thêm scanline/grain rất nhẹ nếu không tốn kém (dùng pattern cache).

### 5.2. Particle system (`particles.ts`)

- **Bắt buộc object pool**: mảng cố định `Particle[MAX]`, mỗi phần tử `{active, x, y, vx, vy, life, maxLife, size, color, type, drag, gravity}`. Không tạo object mới trong frame.
- Ngân sách: **≤ 600 desktop / ≤ 250 mobile** (theo `PARTICLE_BUDGET` trong `constants.ts`); khi vượt ngân sách, tái sử dụng phần tử sống lâu nhất/ưu tiên thấp nhất thay vì bỏ hiệu ứng mới hoặc cấp phát thêm.
- Loại hạt: `spark` (vệt ngắn, tàn lửa), `ember` (tròn nhỏ bay lên, drift), `blood` (giọt neon bắn theo hướng đòn), `orb` (XP orb — có thể là entity riêng), `smoke` (vòng loang tối màu), `ring` (vòng sóng nở ra khi tiến hóa/né).
- Cập nhật với `dt` thực (hoặc fixed step), dùng `drag` mũ: `vx *= Math.pow(drag, dt * 60)`.
- Vẽ: gom theo màu/composite; dùng sprite glow pre-render cho hạt sáng; `globalAlpha` giảm dần theo `life / maxLife`; kích thước co lại.

Trần hạt mỗi hiệu ứng (khuyến nghị): dash trail ≤ 24, slash spark ≤ 12, hit spark ≤ 10, death burst ≤ 40, level-up ring ≤ 3 vòng + 30 hạt, ambient ember ≤ 40 (desktop) / 16 (mobile).

### 5.3. Slash arc

- Khi người chơi chém: lưu lại `{angle, startTime, duration, range, color, ownerId}` vào pool.
- Vẽ: cung tròn từ `angle - sweep/2` → `angle + sweep/2` với bán kính `range`, dùng 2–3 lớp:
  1. Lớp ngoài: cung dày 10–16px màu neon alpha 0.25, composite `'lighter'`.
  2. Lớp giữa: cung dày 4–6px màu chủ đạo alpha 0.8, có gradient theo tiến độ.
  3. Lớp lõi: cung dày 1.5–2px trắng alpha 0.95, bán kính lớn hơn 2–4px.
- Tiến độ `p = (now - startTime) / duration` (0.18–0.26s): góc quét mở dần `sweep * easeOutCubic(p)`, alpha mờ dần `(1 - p)^1.5`, đầu cung kéo theo 6–10 spark.
- Cấp càng cao: bán kính, độ dày, màu (thêm sắc magenta/violet), có thể thêm cung phụ lệch.

### 5.4. Afterimage dash

- Khi dash: ghi lại snapshot `{x, y, angle, tier, color, t0}` mỗi 30–40ms, tối đa 5 bản (dùng pool).
- Vẽ bản sao: cùng hàm vẽ thân nhưng **chỉ silhouette** (không giáp/chi tiết), tô màu chủ đạo alpha `0.35 * (1 - p)`, composite `'lighter'`, phóng to nhẹ `1 + p * 0.15`.
- Kèm vệt sáng thẳng theo hướng dash (gradient từ màu chủ đạo → trong suốt) và 12–24 spark nằm dọc đường đi.
- Khi dash bắt đầu: một vòng sóng nhỏ (`ring`) tại điểm xuất phát; khi kết thúc: burst nhẹ 4–6 spark.

### 5.5. Các hiệu ứng khác

- **Hit flash**: phủ trắng silhouette 60–90ms + 8–12 spark màu đối phương + rung camera rất nhẹ (≤ 3px, 80ms).
- **Damage number**: chữ số nổi lên, trôi 24–36px trong 0.6s, alpha mờ dần; dùng pool; màu trắng → đỏ khi chí mạng; font bold có bóng.
- **Death burst**: 30–40 hạt màu nhân vật bắn toả + 2 vòng sóng + 1 glow lớn tắt dần 0.4s; để lại xác mờ 1s hoặc không.
- **XP orb**: lõi tròn nhỏ màu cyan/toxic + halo glow; dao động nhẹ theo sin; khi bị hút thì tăng tốc về phía người chơi và thu nhỏ dần.
- **Level-up**: vòng sóng 2–3 lớp nở từ nhân vật, cột sáng mảnh, 25–30 hạt bay lên, flash toàn thân; màu chuyển theo cấp mới.
- **Đấu trường**: nền tối gradient, các rune/thạch anh phát sáng rải rác (vẽ 1 lần lên offscreen canvas lớn hoặc pattern cache), sương mờ trôi chậm, tàn lửa ambient; biên đấu trường là vòng tròn neon phát sáng (có thể co lại khi sudden death) với vạch cảnh báo khi người chơi tới gần.
- **Camera**: follow mượt (lerp ~8–10/s), zoom nhẹ theo cấp (1.0 → 0.9 khi cấp cao để thấy rộng hơn), rung nhẹ khi trúng đòn.

## 6. Hiệu năng & kỹ thuật

- DPR tối đa 2: `canvas.width = floor(cssW * dpr)` và `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`.
- Pre-render sprite glow và nền tĩnh (offscreen) một lần; không tạo gradient mới cho từng particle mỗi frame (tạo trong pool hoặc cache theo màu + bán kính).
- Tránh `ctx.filter = 'blur(...)'` (cực chậm trên nhiều máy) và tránh `save()/restore()` dư thừa trong vòng lặp particle.
- Không cấp phát mảng/object trong `render()`/`update()` mỗi frame (kiểm bằng cách đọc code, không cần profiler).
- Tận dụng biến `time` truyền vào để hiệu ứng đồng bộ; không dùng `Date.now()` rải rác.
- Khi `prefers-reduced-motion`: giảm biên độ rung/camera và tần suất particle, nhưng giữ độ rõ của gameplay (không tắt slash arc).

## 7. Checklist chất lượng hình ảnh (bắt buộc tick trước khi báo xong)

- [ ] Nền tối, có chiều sâu (gradient + vignette); neon nổi bật, không chói loè.
- [ ] Nhân vật đủ 9 layer (aura → shadow → afterimage → thân → giáp → rune → vũ khí → outline/hit flash → VFX), silhouette đọc được ngay cả khi chỉ nhìn bóng.
- [ ] Nhân vật cấp 1, 4, 7, 10, 12 nhìn khác nhau rõ rệt (kích thước, giáp, cánh, hào quang, màu) — kiểm tra bằng ảnh chụp Playwright.
- [ ] Vũ khí có lưỡi phát sáng, xoay theo hướng ngắm, khác nhau giữa các cấp.
- [ ] Slash arc có 3 lớp (neon ngoài, lõi trắng, spark) và tắt dần mượt trong ≤ 0.26s.
- [ ] Dash có afterimage + vệt sáng + spark, không để lại đối tượng rò rỉ sau khi hết.
- [ ] Hit flash, damage number, death burst, XP orb, level-up đều hoạt động và dùng pool.
- [ ] Particle không vượt ngân sách (600 desktop / 250 mobile); không có `new` trong frame loop.
- [ ] Không dùng `shadowBlur` cho hàng trăm particle; glow pre-render hoạt động ở additive.
- [ ] Màu lấy từ `palette.ts`; không hardcode hex lạ trong hàm vẽ.
- [ ] Chạy Playwright MCP: chụp ảnh ở 1280×720 (PC) và 390×844 (mobile), không có console error, FPS ổn định.
- [ ] Chữ tiếng Việt hiển thị đủ dấu, không bị cắt trên HUD.
