---
name: Game Art 2D — Dark Neon Fantasy
description: Kỹ năng vẽ đồ họa 2D procedural phong cách Dark Neon Fantasy cho EvoWars Arena — bảng màu, layer nhân vật, vũ khí, VFX glow/bloom/particle/slash/afterimage và checklist chất lượng hình ảnh bắt buộc. Dùng khi viết hoặc sửa bất kỳ code trong src/render/, khi thêm nhân vật, vũ khí, hiệu ứng, nền đấu trường hoặc khi giao diện game trông nhạt/nhựa.
---

# Game Art 2D — Dark Neon Fantasy

> **Cập nhật (30 cấp + map endless):** nguồn sự thật hiện tại là `EVOLUTIONS` trong `src/shared/evolution.ts` — **30 dạng chibi** (Neon Sprite → Neon Sovereign; 25 `shape`, 20 loại `weapon`, 30 bộ màu/traits; bảng 12 dạng bên dưới chỉ là ghi chú lịch sử). `drawPlayer`/`drawWeapon`/`chibiIcon`/`MenuBackdrop` vẽ procedural theo `tier` (0–29, scale 1.00 → 2.72, cameraZoom 1.000 → 0.620). `Arena.ts` có cache nền theo `${style}:${map}` — map `endless` dùng `paintEndlessFloor`: sàn gạch kim cương tím-violet, vòng phép trung tâm `ENDLESS_RING = 760` (octagram + sao 8 cánh + lõi 16 tia), 12 bệ pha lê, 6 monolith, tường obsidian viền vàng. Các quy tắc layer/lineart/pool/ngân sách hạt bên dưới giữ nguyên.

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

## 2. Layer vẽ nhân vật chibi (thứ tự bắt buộc)

Hàm `drawPlayer(ctx, player, time)` vẽ trong hệ toạ độ `translate(x, y)` (body quay theo `angle`, vũ khí quay riêng theo `weaponAngle`). Thân là chibi đầu to (đầu ≈ 1.25–1.55× thân), mắt long lanh to, má hồng, miệng biểu cảm.

1. **Ground aura** — vòng sáng radial dưới chân (ellipse dẹt), màu theo `primary` của cấp; cấp càng cao càng lớn + rune xoay.
2. **Shadow** — ellipse đen alpha 0.35–0.5, lệch nhẹ, không blur.
3. **Afterimage** (nếu đang dash) — 3–5 bản sao silhouette mờ dần, composite `'lighter'`.
4. **Thân (body)** — thân chibi nhỏ với outfit theo `shape` (`chibiBody.ts`: áo choàng, giáp, váy, đuôi, chân nhún khi chạy, squash & stretch khi dash), gradient tối + viền neon.
5. **Trang phục / phụ kiện sau lưng** — cánh (`wings`), đuôi (`tail`), áo choàng (`cloak`), khiên (Bunny Warrior), vòng hào quang sau lưng (cấp cao).
6. **Đầu to chibi + khuôn mặt** (`chibiHead.ts`) — tai/sừng/mũ/giáp đầu (`ears`, `headgear`), tóc, mắt to có highlight, **chớp mắt** định kỳ, **con ngươi nhìn theo hướng ngắm**, má hồng, miệng biểu cảm (vui khi ăn orb/lên cấp, giận khi chém, đau khi trúng đòn).
7. **Chi tiết phía trước** — tay cầm vũ khí, phụ kiện trước ngực, rune/lõi năng lượng, tinh thể bay quanh (Cloud Sage).
8. **Buff aura** — hào quang buff (khiên, cuồng nộ, lửa, băng...) do layer buff vẽ.
9. **Vũ khí** — vẽ sau thân theo `weaponAngle`, 12 loại vũ khí riêng (`drawWeapon.ts`).
10. **Outline neon / hit flash / bloom** — hit flash trắng–đỏ 60–90ms; co/charge → bung overshoot khi tiến hóa (flash + sóng xung kích + burst hạt).

## 2.1. Hoạt ảnh bắt buộc

- **Idle**: thở nhẹ (nhấp nhô thân + đầu), mắt chớp ngẫu nhiên, tinh thể/hào quang xoay chậm.
- **Run**: nhún hop theo nhịp chạy, thân nghiêng theo hướng di chuyển, chân so le.
- **Attack**: `windup` (vũ khí thu về, thân lấy đà) → `active` (quét cung `weaponAngle`, slash arc to theo `range`/`arc`) → `recovery` (vũ khí trở lại); thân vẫn chạy bình thường (FIX-4).
- **Dash**: squash & stretch theo hướng lướt, afterimage mờ dần, vệt sáng + spark.
- **Hit**: flash trắng/đỏ + rung nhẹ + biểu cảm đau.
- **Evolve**: co lại tích năng lượng → bung overshoot + flash trắng + sóng xung kích neon + burst hạt; nhảy nhiều cấp gộp thành **một** hiệu ứng lớn hơn (`evolvePower`).

## 3. 12 dạng chibi tiến hóa (lịch sử — hiện tại 30 dạng, procedural — `src/shared/evolution.ts`)

Nguồn sự thật duy nhất là `EVOLUTIONS` trong `evolution.ts` (tên, shape, weapon, màu, traits, scale, chỉ số). Không dùng 30 ảnh PNG — vẽ procedural theo `shape` + `traits` + `scale`.

| Cấp | Tên | Shape | Vũ khí | Scale | Màu chính | Nét đặc trưng |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Imp | `imp` | `wand` (gậy phép) | 1.00 | cyan `#3ef2ff` | Sừng nhỏ, đuôi yêu tinh, mắt tròn long lanh |
| 2 | Cat Spirit | `cat` | `foxFlame` (lửa hồ ly) | 1.08 | ember `#ffb347` | Tai mèo, đuôi mèo, răng nanh nhỏ |
| 3 | Bunny Warrior | `bunny` | `bunnySword` (kiếm thỏ) | 1.17 | hồng `#ff6fae` | Tai thỏ dài, đuôi bông, khiên năng lượng |
| 4 | Chibi Knight | `knight` | `knightSword` | 1.28 | xanh `#6fb8ff` | Mũ giáp hiệp sĩ có lông, giáp vai, áo choàng ngắn |
| 5 | Shadow Assassin | `assassin` | `dualBlades` (song đao) | 1.40 | tím `#9b5cff` | Mũ trùm, khăn quàng, cánh bướm đêm nhỏ |
| 6 | Chibi Samurai | `samurai` | `katana` | 1.52 | đỏ `#ff5c6e` | Kabuto cong, giáp vai, khăn bay |
| 7 | Cloud Sage | `sage` | `crystalStaff` (trượng pha lê) | 1.64 | xanh-lavender `#8fb8ff` | Mũ phù thủy mây, râu, tinh thể bay quanh |
| 8 | Holy Knight | `holyKnight` | `holySword` (thánh kiếm) | 1.75 | vàng `#ffd166` | Mũ giáp thánh, hào quang, cánh lông vũ |
| 9 | Chibi Reaper | `reaper` | `scythe` (lưỡi hái) | 1.86 | tím `#9b5cff` | Mũ trùm tử thần, áo choàng rách, sương tím |
| 10 | Baby Dragon | `dragon` | `dragonFang` (nanh rồng) | 1.96 | toxic `#7cff6b` | Sừng rồng, cánh dơi, đuôi gai, vảy neon |
| 11 | Phoenix Angel | `phoenix` | `phoenixHalberd` (kích lửa) | 2.08 | ember `#ffb347` | Mào lửa, cánh lửa lớn, đuôi lửa, hào quang |
| 12 | Neon God | `god` | `cosmic` (vũ khí vũ trụ) | 2.20 | magenta `#ff62e6` | Vương miện sao, cánh năng lượng, tinh vân/hố đen mini, hạt sao |

Quy tắc tăng tiến:

- `scale` 1.00 → 2.20 (bán kính va chạm = `BASE_RADIUS(22) × scale` → 22 → 48.4px), đầu to chibi rõ hơn theo cấp.
- Slash trail dài/rộng/dày hơn theo `range` (78 → 222 px) và `arcDeg` (110° → 180°).
- Camera zoom giảm dần `cameraZoom` 1.000 → 0.820 (× baseZoom; thấy rộng hơn ở cấp cao).
- **Chuyển cấp phải có khoảnh khắc**: co → bung, flash trắng, sóng xung kích neon, burst hạt, âm thanh; nhảy nhiều cấp gộp 1 event `evolve` (`fromTier`, `merged`) và chỉ tới cấp cao nhất.

## 4. Vũ khí (12 loại — `drawWeapon.ts`)

- Vẽ bằng path: cán + lưỡi gradient từ `primary` → trắng ở mép cắt, kèm rune/trang trí riêng theo `weapon`.
- `wand`, `foxFlame`, `bunnySword`, `knightSword`, `dualBlades`, `katana`, `crystalStaff`, `holySword`, `scythe`, `dragonFang`, `phoenixHalberd`, `cosmic`.
- Vung theo `weaponAngle` (tách khỏi `angle` của thân); slash arc 3 lớp dùng `range`/`arc` thực của cấp từ event `slash`.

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
- **Camera**: follow mượt, look-ahead theo vận tốc, zoom theo `cameraZoom` của cấp (1.000 → 0.820, × baseZoom) và `punchZoom` nhẹ khi tiến hóa; rung nhẹ khi trúng đòn.

## 6. Hiệu năng & kỹ thuật

- DPR tối đa 2: `canvas.width = floor(cssW * dpr)` và `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`.
- Pre-render sprite glow và nền tĩnh (offscreen) một lần; không tạo gradient mới cho từng particle mỗi frame (tạo trong pool hoặc cache theo màu + bán kính).
- Tránh `ctx.filter = 'blur(...)'` (cực chậm trên nhiều máy) và tránh `save()/restore()` dư thừa trong vòng lặp particle.
- Không cấp phát mảng/object trong `render()`/`update()` mỗi frame (kiểm bằng cách đọc code, không cần profiler).
- Tận dụng biến `time` truyền vào để hiệu ứng đồng bộ; không dùng `Date.now()` rải rác.
- Khi `prefers-reduced-motion`: giảm biên độ rung/camera và tần suất particle, nhưng giữ độ rõ của gameplay (không tắt slash arc).

## 7. Checklist chất lượng hình ảnh (bắt buộc tick trước khi báo xong)

- [ ] Nền tối, có chiều sâu (gradient + vignette); neon nổi bật, không chói loè.
- [ ] Nhân vật đủ layer chibi (ground aura → shadow → afterimage → thân → trang phục/phụ kiện → đầu to + mặt → chi tiết trước → buff aura → vũ khí → outline/hit flash/VFX), silhouette đọc được ngay cả khi chỉ nhìn bóng.
- [ ] 30 dạng chibi khác nhau rõ rệt (shape, tai/sừng/mũ, cánh, đuôi, vũ khí, màu, kích thước scale 1.0 → 2.72) — kiểm tra bằng ảnh chụp Playwright (menu hiển thị đủ 30 dạng).
- [ ] Đầu to chibi có mắt long lanh, chớp mắt, con ngươi nhìn theo hướng ngắm, má hồng, miệng biểu cảm; có thở idle, nhún chạy, squash & stretch khi dash, co → bung khi tiến hóa.
- [ ] Vũ khí có lưỡi phát sáng, xoay theo `weaponAngle`, khác nhau giữa 30 cấp.
- [ ] Slash arc có 3 lớp (neon ngoài, lõi trắng, spark), dài/rộng/dày theo `range`/`arc` của cấp và tắt dần mượt trong ≤ 0.26s.
- [ ] Dash có afterimage + vệt sáng + spark, không để lại đối tượng rò rỉ sau khi hết.
- [ ] Hit flash, damage number, death burst, XP orb, level-up đều hoạt động và dùng pool.
- [ ] Particle không vượt ngân sách (600 desktop / 250 mobile); không có `new` trong frame loop.
- [ ] Không dùng `shadowBlur` cho hàng trăm particle; glow pre-render hoạt động ở additive.
- [ ] Màu lấy từ `palette.ts`; không hardcode hex lạ trong hàm vẽ.
- [ ] Chạy Playwright MCP: chụp ảnh ở 1280×720 (PC) và 390×844 (mobile), không có console error, FPS ổn định.
- [ ] Chữ tiếng Việt hiển thị đủ dấu, không bị cắt trên HUD.

## 8. Ink Arcade — 2D cartoon viền mực (đang áp dụng toàn game)

Đợt makeover chuyển toàn bộ UI + nhân vật + arena sang phong cách **hoạt hình 2D / chibi anime tô phẳng rực rỡ, lineart màu tối hài hòa + điểm sáng specular/twinkle** (không glassmorphism, không gradient tím-xanh kiểu SaaS, không `backdrop-filter`).

- **Lineart màu tối hài hòa (áp dụng từ bản tinh chỉnh cuối)**: silhouette nhân vật/vũ khí dùng `lineColor(secondary, primary)` (`chibiShared.ts`: mix `INK` + `secondary` tối 32%) qua `strokeRefined`/`refinedLineWidth(R)` (~0.028–0.036R, kẹp 1.15–3.2px) thay cho nét đen dày thô; viền ngoài/aura/inner vẫn tối để silhouette đọc rõ. Có `strokeRim` (rim sáng), `drawSpecularArc` (vệt bóng loáng trên giáp/đá), `drawTwinkle`/`starPath` (lấp lánh 4 cánh). Không dùng nét đen đơn sắc dày cho mọi chi tiết.
- **Kích thước hiển thị**: `CHARACTER_RENDER_SCALE = 2` trong `drawPlayer.ts` chỉ nhân bán kính vẽ (Neon Sprite ≈ 88 px đường kính → Neon Sovereign ≈ 240 px+); cộng thêm `tierVisualBoost(tier) = 1 + tier×0.018` (visual-only) và `tierWeaponBoost(tier) = 0.94 + tier×0.022` cho vũ khí. Bán kính va chạm/cân bằng/camera giữ nguyên theo `balance.ts`.
- **Hit flash cel**: lớp phủ đặc màu `BLOOD` alpha 0.88 + `WHITE` alpha 0.84 (không dùng `'lighter'`) để không thành đốm trắng cháy; evolve flash cũng vẽ kiểu cel + twinkle lớn.
- **Nhân vật**: đầu to chibi, mắt long lanh nhiều lớp, lông mày/miệng theo trạng thái, má hồng; 30 dạng khác silhouette (25 shape: tai/sừng/mũ/cánh/đuôi/giáp) + 20 loại vũ khí, mỗi cấp 1 màu chính + 1 màu phụ.
- **Arena**: sàn gạch đá + rune khắc, bàn thờ trung tâm có vòng phép xoay (hình sao/tam giác), tường neon dày có gạch, trụ pha lê, tinh thể XP lõi sáng viền tối.
- **Menu là sân đấu sống** (`MenuBackdrop.ts`, mode `'menu' | 'lobby'`): arena prerender + bàn thờ + trụ + 3 chibi biểu diễn (Neon Sprite trái, Holy Paladin phải, **quán quân giữa sân** mặc định Tier 30 Neon Sovereign, đổi bằng `setFeaturedTier` khi bấm dải tiến hóa) + tinh thể XP + ember, chạy chỉ khi màn hình hiển thị, tôn trọng `prefers-reduced-motion`.
- **Chibi tĩnh trong UI** (`chibiIcon.ts`): `drawChibiIcon(canvas, tier, sizeCss, { accent, aura, facing, portrait, tint })` dùng cho dải 30 dạng, preview hồ sơ (128px), chân dung HUD, avatar lobby (`tint` nhuộm hue theo màu người chơi), orb bục kết quả; tự fit chibi cấp cao trong khung.
- **UI**: panel nền đặc viền mực 3px + bóng đổ cứng; nút bevel vàng `#ffc83d` (chính), xanh `#2a72c9` (phụ), đỏ `#e2334f` (nguy hiểm), cam `#ff8f3f` (mời phòng); input rãnh chìm. Không dùng `backdrop-filter`/`filter: blur` ở bất kỳ đâu trong `src/styles/`.
- **Bảng màu pastel** (`:root[data-style='pastel']`): giữ nguyên bố cục, chỉ đổi token màu.
