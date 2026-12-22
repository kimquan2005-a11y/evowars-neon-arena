---
description: Chạy dev server, mở game bằng Playwright MCP, chụp màn hình, đọc console và test tạo/vào phòng
---

Hãy tự chạy một vòng **playtest** cho EvoWars Arena theo đúng các bước dưới đây. Trọng tâm cần kiểm thêm (nếu có): $ARGUMENTS

## Quy trình bắt buộc

1. **Chuẩn bị**
   - Đọc `AGENTS.md` (mục 7 và 9) và skill liên quan nếu đang kiểm tính năng cụ thể (`game-art-2d`, `game-networking`, `game-balance`, `mobile-ux`).
   - Kiểm tra dev server đã chạy chưa (thử mở `http://localhost:5173`); nếu chưa, chạy `npm run dev` ở chế độ nền (PowerShell bị chặn `npm.ps1` thì dùng `npm.cmd run dev`). Chờ server báo `Local: http://localhost:5173/`.

2. **Kiểm tra console trước khi chơi**
   - Dùng **Playwright MCP** (server `playwright`) mở `http://localhost:5173` ở viewport desktop 1280×720.
   - Đọc toàn bộ **console messages** và **network failures**; ghi lại lỗi/warning (nếu có) kèm nội dung.

3. **Chụp ảnh màn hình**
   - Chụp màn hình trang chính (lưu vào thư mục tạm hoặc `.playwright-mcp/` — không commit).
   - Xác nhận bằng ảnh: canvas hiển thị đúng phong cách Dark Neon Fantasy (nền tối, neon cyan/magenta/violet, có glow), chữ tiếng Việt đủ dấu, không vỡ layout.

4. **Test gameplay cơ bản** (theo những gì đã có trong code)
   - PC: thử `WASD` di chuyển, chuột ngắm + chém, `Space` dash; quan sát nhân vật/HP/XP/Kill/Combo/Leaderboard (nếu đã có).
   - Nếu game đã có lobby: thử chơi solo với bot (tạo phòng / chế độ solo) và ghi lại thời gian vào trận, lỗi nếu có.

5. **Test tạo phòng / vào phòng bằng mã 5 ký tự** (khi tính năng đã tồn tại)
   - Tab/context A: nhập tên → **Tạo phòng** → đọc **mã phòng 5 ký tự** hiển thị trên màn hình.
   - Tab/context B: nhập tên + **mã phòng** → **Vào phòng** → chụp ảnh lobby để xác nhận cả hai thấy nhau trong danh sách.
   - Thử nhập mã sai (VD `ZZZZZ`) → phải có thông báo lỗi rõ ràng, không treo UI.
   - Nếu cả hai vào được trận: kiểm tra đồng bộ (di chuyển, chém, HP/kill), chụp ảnh cả hai tab; đóng tab B để xem tab A có thông báo peer rời phòng.
   - Nếu tính năng chưa được code: ghi rõ "chưa có trong bước hiện tại" và bỏ qua, không tự bịa kết quả.

6. **Test mobile** (nếu đã có touch controls)
   - Giả lập viewport 390×844 với `hasTouch: true` (và 844×390 landscape): kiểm tra joystick, nút chém/dash, HUD không tràn, không cắt chữ, không cuộn trang.

7. **Báo cáo kết quả** (ngắn gọn, có bằng chứng)
   - Đã kiểm gì, kết quả pass/fail từng mục.
   - Danh sách **console error/warning** kèm nội dung; nếu sạch thì ghi rõ "console sạch".
   - Đường dẫn ảnh chụp màn hình đã lấy.
   - Lỗi phát hiện được (ưu tiên P0/P1/P2) + file nghi ngờ liên quan.
   - Nếu có lỗi: **không tự nhận hoàn thành**; sửa lỗi (nếu người dùng yêu cầu) rồi chạy lại typecheck/build/playtest trước khi báo xong.
   - Kết thúc: dừng dev server nếu bạn đã tự khởi động nó (trừ khi cần giữ để người dùng xem).
