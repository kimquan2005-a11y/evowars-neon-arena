---
name: Mobile UX — Virtual Joystick, Touch Controls & HUD responsive
description: Kỹ năng thiết kế điều khiển cảm ứng và trải nghiệm mobile cho EvoWars Arena — virtual joystick, nút chém/dash, Pointer Events đa điểm, responsive HUD, safe-area, xử lý xoay màn hình, phản hồi xúc giác và tối ưu hiệu năng mobile. Dùng khi làm src/ui/TouchControls.ts, Hud.ts, CSS responsive hoặc bất kỳ thay đổi nào ảnh hưởng điện thoại/tablet.
---

# Mobile UX — Virtual Joystick, Touch Controls & HUD responsive

Mục tiêu: chơi được thoải mái bằng **hai ngón cái** trên điện thoại 360×640 → tablet, không bị trình duyệt cướp cử chỉ, không tràn/cắt HUD, ≥ 30 FPS ổn định và 60 FPS trên máy khá.

## 1. Phát hiện thiết bị & chế độ điều khiển

- Hiện touch controls khi: `matchMedia('(pointer: coarse)').matches` **hoặc** đã từng nhận `pointerdown` với `pointerType === 'touch'` **hoặc** viewport hẹp hơn 900px. Có thể cho phép người chơi bật/tắt thủ công trong cài đặt (lưu `localStorage`).
- PC: bàn phím `WASD`/mũi tên + chuột (hướng ngắm + giữ/bấm chém) + `Space` dash. Trên touch, chém tự động hướng theo vector di chuyển/joystick nếu không có chuột (EvoWars-style: hướng ngắm = hướng joystick, hoặc hướng đối thủ gần nhất nếu joystick đứng yên).
- Không trộn lẫn: khi đang dùng touch thì ẩn gợi ý phím PC; khi dùng chuột/phím thì ẩn joystick (trừ khi màn hình nhỏ).

## 2. Virtual Joystick (nửa trái màn hình)

Thông số:

| Thuộc tính | Giá trị | Lý do |
| --- | --- | --- |
| Vùng kích hoạt | Nửa trái màn hình (từ mép trái đến 50% chiều rộng), toàn bộ chiều cao vùng chơi | Dễ chạm mà không cần nhìn |
| Bán kính tối đa (max radius) | `min(64px, 14vw)` tính từ tâm joystick | Đủ hành trình mà không mỏi ngón |
| Vùng chết (dead zone) | `12%` bán kính | Chống rung tay |
| Kiểu | **Dynamic origin**: tâm joystick xuất hiện tại điểm chạm lần đầu; sau đó cố định cho tới khi nhấc ngón | Không cần tìm đúng vị trí cố định |
| Hiển thị | Vòng ngoài mờ 64–88px (viền cyan alpha 0.35) + núm trong 28–34px phát sáng; fade in/out 120ms | Gợi ý trực quan, không rối |
| Xuất dữ liệu | `{ x, y }` chuẩn hoá `[-1, 1]`, độ dài ≤ 1, đã trừ dead zone và remap tuyến tính | Đưa thẳng vào `InputFrame` |

Hành vi:

- Dùng **Pointer Events** (`pointerdown/move/up/cancel`), gọi `setPointerCapture(e.pointerId)` trên vùng chạm; **theo dõi đúng `pointerId`** của ngón joystick — ngón khác chạm nút chém/dash không được làm nhiễu joystick.
- `pointerdown` trên nửa trái (và không trúng nút UI nào) → kích hoạt joystick, lưu `pointerId`, `originX/Y`. `pointermove` cùng `pointerId` → tính `dx, dy`; kẹp vector vào bán kính; cập nhật `x = dx / R`, `y = dy / R` (sau dead zone). `pointerup/pointercancel` cùng `pointerId` → reset về 0, ẩn joystick (ẩn hẳn nếu là dynamic).
- `touch-action: none` trên vùng chơi + `overscroll-behavior: none` + chặn `contextmenu`, `selectstart`, `gesturestart` (iOS Safari) trên canvas/controls.
- Không dùng `click`/`touchstart` riêng lẻ trộn lẫn; chỉ Pointer Events.
- Toạ độ joystick tính theo `getBoundingClientRect()` của vùng chơi, tự tính lại khi resize/orientation.

## 3. Nút hành động (nửa phải)

| Nút | Kích thước | Vị trí | Hành vi |
| --- | --- | --- | --- |
| **Chém** (Attack) | 88px (tối thiểu 72px), tròn, viền magenta neon | Góc phải-dưới, cách mép `max(20px, env(safe-area-inset-right/bottom))` | **Giữ để chém liên tục** theo nhịp cooldown; nhấn nhả vẫn chém ít nhất 1 lần; hiệu ứng nhún nhẹ khi nhấn |
| **Dash** | 64px (tối thiểu 56px), tròn, viền cyan, biểu tượng mũi tên | Chếch trên-trái nút chém (cách ~100px) hoặc phía trên nút chém | Nhấn 1 lần → dash theo hướng joystick (nếu joystick đứng yên thì theo hướng ngắm hiện tại) |
| (tùy chọn) Pause / Menu | 44px | Góc trên-phải | Mở menu; không đặt gần vùng ngón cái |

- Nút nhận diện bằng **vùng chạm**, không cần chạm đúng hình: nới hit area thêm 6–8px.
- Mỗi nút theo dõi tập `pointerId` đang giữ (hỗ trợ đa điểm: ngón cái trái giữ joystick, ngón cái phải giữ chém, ngón giữa bấm dash). Khi `pointerup/pointercancel/lostpointercapture` → xoá id khỏi tập; nút chỉ nhả khi tập rỗng.
- Dash hiển thị **cooldown radial** (vòng tròn mờ dần) + số giây nhỏ; khi hồi xong flash nhẹ.
- Haptic: `navigator.vibrate?.(8)` khi bắt đầu chém/dash (bỏ qua nếu không hỗ trợ; tôn trọng cài đặt giảm rung).
- Cung cấp API `consume(): { attackHeld, dashPressed }` / đọc trực tiếp state cho `InputState`; không bắn CustomEvent mỗi frame.

## 4. HUD responsive

Bố cục (tọa độ theo viewport, dùng CSS `position: fixed` + `env(safe-area-inset-*)`):

- **Góc trên-trái**: cụm nhân vật — thanh HP (đỏ → neon theo %), thanh XP (cyan → violet, có vạch mốc cấp kế), tên + cấp + tên gọi tiến hóa (VD "Cấp 5 · Shadow Assassin — Sát Thủ Bóng Đêm").
- **Góc trên-giữa**: Kill + Combo (combo hiện to, đổi màu/pulse khi ≥ 3, đếm ngược mờ dần trong 4s).
- **Góc trên-phải**: Leaderboard thu gọn (top 3 + highlight bản thân; bấm để mở rộng top 8), không che nút menu/pause.
- **Góc dưới-phải**: nút chém + dash (chỉ trên touch).
- **Góc dưới-trái**: joystick vùng (chỉ trên touch).
- **Giữa màn hình**: thông báo ngắn (level-up, kill streak, sudden death) — tự ẩn sau 1.5–2s, không chặn thao tác (pointer-events: none).

Quy tắc CSS:

- Font-size HUD dùng `clamp(11px, 2.6vw, 16px)`; số liệu quan trọng (HP, Kill, Combo) ≥ 14px trên mobile; đảm bảo chữ tiếng Việt đủ dấu (không cắt line-height quá sát).
- Vùng chạm tối thiểu **48×48px** (tốt nhất 56px+); khoảng cách giữa các nút ≥ 12px; tránh đặt nút sát mép trên (tai thỏ/notch) và mép dưới (gesture bar) — luôn cộng `env(safe-area-inset-*)`.
- Dùng container/`flex` + `min()`/`clamp()`; không cố định pixel cứng cho HUD. Thử ở 320×568, 360×640, 390×844 (portrait) và 844×390, 932×430 (landscape).
- **Portrait**: bố cục dọc tự nhiên (không xoay cưỡng bức, không khoá hướng): menu/lobby cuộn dọc bằng vuốt (`touch-action: pan-y` trên `.screen`), trong trận HUD xếp gọn ở góc trên, joystick trái/nút phải ở đáy.
- **Landscape**: khi người dùng xoay ngang máy, `resize`/`orientationchange` + CSS `@media` tự đổi bố cục ngang; joystick và nút nằm hai góc dưới, HUD trên cao.
- Không để HUD chặn vùng chơi: dùng `pointer-events: none` cho khối hiển thị, chỉ bật `pointer-events: auto` cho nút bấm được.
- Không gây layout shift khi HP/XP thay đổi: thanh cố định khung, chỉ đổi `transform: scaleX()` hoặc `width` trong khung cố định; leaderboard cố định chiều rộng tối đa.
- Màu HUD theo bảng palette Dark Neon Fantasy; nền bán trong suốt (`rgba(7,6,15,0.6)`) + viền neon mảnh để chữ luôn đọc được trên nền sáng/tối.

## 5. Chống các lỗi cảm ứng thường gặp

- **Cuộn/zoom ngoài ý muốn**: `touch-action: none` trên `#app`, canvas và controls; `meta viewport` có `maximum-scale=1.0, user-scalable=no, viewport-fit=cover`; chặn `touchmove` mặc định ở vùng chơi (non-passive listener) nếu cần; chặn double-tap zoom bằng `touch-action: manipulation` ở nút.
- **Kẹt nút khi mất focus/cuộc gọi đến**: lắng nghe `pointercancel`, `blur`, `visibilitychange` → reset toàn bộ trạng thái input về 0.
- **iOS Safari**: `pointerdown` trên phần tử không phải link cần `cursor: pointer` hoặc listener để nhận sự kiện ổn định; tránh `100vh` (dùng `100dvh`/`window.innerHeight` + `visualViewport` nếu cần).
- **Xoay màn hình**: lắng nghe `resize`/`orientationchange` → tính lại kích thước canvas, DPR, vị trí joystick, vị trí nút (chỉ tính lại khi cần, không mỗi frame).
- **Context menu / chọn chữ**: `-webkit-user-select: none; user-select: none; -webkit-touch-callout: none`.
- **Nhiều ngón**: không dùng biến toàn cục `isTouching`; mọi trạng thái gắn với `pointerId` cụ thể.

## 6. Hiệu năng mobile

- DPR tối đa **2** (máy yếu có thể 1.5 nếu đo thấy chậm); canvas full-screen nhưng hạn chế vẽ lại phần tĩnh: cache nền đấu trường vào offscreen canvas, chỉ vẽ lại khi resize.
- Ngân sách particle mobile ≤ **250**; tắt bớt hạt ambient khi FPS trung bình < 45 trong 2s (tự điều chỉnh `qualityScale` 1.0 → 0.6 → 0.35, có hysteresis để không rung qua lại).
- Không dùng `shadowBlur` cho số đông; glow pre-render sprite; gom lệnh vẽ theo màu/composite.
- Tránh ghi DOM mỗi frame cho HUD: chỉ cập nhật khi giá trị đổi (so sánh trước khi gán `textContent`/`style.transform`); leaderboard cập nhật tối đa 2–4 lần/giây.
- Không chạy vòng lặp game khi `document.hidden`; tạm dừng audio; khi quay lại thì reset `lastTime` để tránh nhảy vọt `dt`.
- Test hiệu năng: Playwright với `devices['Pixel 5']`/`iPhone 13` emulation, kiểm tra FPS trung bình trong 10s (đo bằng `requestAnimationFrame` counter trong trang hoặc Performance panel) và không có console error.
- Bàn phím ảo không được tự bật lên khi chơi (input tên chỉ xuất hiện ở màn hình nhập tên/lobby/mã phòng, đóng khi bắt đầu trận).

## 7. Accessibility & chi tiết nhỏ

- Vùng chạm ≥ 48px; tương phản chữ HUD trên nền ≥ 4.5:1 (chữ trắng-xanh trên nền tối đạt yêu cầu; không dùng chữ xám mờ cho thông tin quan trọng).
- Nút có `aria-label` tiếng Việt ("Chém", "Lướt", "Tạm dừng"); trạng thái cooldown dash phản ánh cả bằng màu lẫn số/ký hiệu.
- Tôn trọng `prefers-reduced-motion`: giảm rung camera, bớt particle, tắt pulse mạnh.
- Không phụ thuộc màu đơn thuần để phân biệt người chơi/đối thủ: thêm tên/ký hiệu hoặc vòng sáng quanh nhân vật cục bộ.

## 8. Checklist nghiệm thu mobile (bắt buộc kiểm bằng Playwright MCP)

- [ ] Ở 390×844 (portrait): không có transform xoay cưỡng bức; menu/lobby cuộn xuống được bằng vuốt cảm ứng; sau khi vào trận, thao tác trên canvas không cuộn trang.
- [ ] Giả lập 390×844 (touch) và 844×390 (landscape): joystick bên trái, nút chém/dash bên phải, không che nhau, không tràn; xoay qua lại tự đổi bố cục/canvas.
- [ ] Joystick: chạm nửa trái → xuất hiện tại điểm chạm; kéo → nhân vật di chuyển đúng hướng; nhả → dừng và ẩn.
- [ ] Đa điểm: giữ joystick + giữ nút chém cùng lúc → vừa di chuyển vừa chém liên tục; bấm dash khi đang giữ joystick → dash đúng hướng, joystick không bị reset.
- [ ] Trong trận không cuộn trang, không zoom, không bật context menu khi thao tác trên canvas; xoay ngang/dọc giữ nguyên trạng thái chơi và vẽ lại đúng.
- [ ] HUD hiển thị đủ: HP, XP (có mốc cấp kế), cấp + tên tiến hóa, Kill, Combo, Leaderboard; chữ tiếng Việt đủ dấu, không cắt.
- [ ] 320×568 không vỡ layout; nút và chữ vẫn đọc được, vùng chạm ≥ 48px.
- [ ] Safe-area: trên máy có notch (emulate) HUD/nút không bị che.
- [ ] `visibilitychange` → pause đúng; quay lại không nhảy vọt vị trí.
- [ ] Particle mobile ≤ 250; FPS trung bình ≥ 30 khi có ≥ 6 thực thể; không console error.
- [ ] `prefers-reduced-motion` bật → giảm hiệu ứng rung/particle nhưng gameplay vẫn rõ.

## 9. HUD Ink Arcade & tránh chồng toast (đang áp dụng)

- HUD dùng panel nền đặc viền mực 3px, thanh HP/XP/EXP có khung mực dày, chân dung chibi vẽ bằng `chibiIcon.ts` theo cấp hiện tại.
- `.toast-stack` là overlay thông báo giữa-trên (`pointer-events: none`): trong trận đặt `top: calc(176px + var(--safe-t))` để không đè cụm `.hud-center` (pill cấp + đồng hồ + điểm + mục tiêu + chip combo chém); mobile dọc `190px`, mobile landscape `(max-width:720px) and (max-height:520px)` dùng `112px`. Khi đổi kích thước `.hud-center` phải cộng lại chiều cao cụm này.
- `.hud-goal` là pill nhỏ viền mực, chữ vàng nhạt, không chặn thao tác.
- Lobby desktop: `.toast-stack` neo đáy-trái (`bottom`, `left`) để không che tiêu đề mã phòng.
