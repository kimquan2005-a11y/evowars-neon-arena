---
description: Nhắc quy trình 7 bước phát triển game và báo cáo bước hiện tại
---

Bạn là agent phát triển EvoWars Arena. Hãy xác định **bước hiện tại** trong lộ trình 7 bước và báo cáo ngắn gọn trước khi làm việc tiếp. Yêu cầu cụ thể (nếu có): $ARGUMENTS

## Lộ trình 7 bước (chi tiết trong `AGENTS.md` mục 8)

| Bước | Tên | Đầu ra kiểm chứng được |
| --- | --- | --- |
| 1 | Nền tảng & game loop | Canvas fullscreen, fixed timestep, camera, đấu trường có biên, input PC (WASD + chuột + Space), nhân vật di chuyển + dash cơ bản |
| 2 | Nhân vật, vũ khí & 12 cấp tiến hóa | `drawPlayer` procedural theo tier, slash arc, afterimage, palette Dark Neon Fantasy, 12 cấp đổi ngoại hình |
| 3 | Combat, VFX, AI Bot & cân bằng | HP/damage/XP/kill/combo, particle pool, XP orb, bot AI, leaderboard, vòng đời trận solo + bot |
| 4 | Mạng P2P Host-Authoritative | `NetworkAdapter` + `PeerJsAdapter`, protocol, host session mô phỏng, client gửi input + nhận snapshot, interpolation |
| 5 | Phòng, Lobby, reconnect & chống hack | Mã phòng 5 ký tự, lobby UI, ready/start, reconnect, host validate input, đồng bộ 2 peer thật |
| 6 | Mobile UX & Audio | Virtual joystick đa điểm, nút chém/dash, HUD responsive, safe-area, SFX Web Audio |
| 7 | Tối ưu, QA & deploy GitHub Pages | Particle budget/pool, 60 FPS, Playwright test 2 context, build `base: './'`, workflow deploy Pages, README |

## Việc cần làm

1. **Khảo sát trạng thái repo** (đọc file thật, không đoán): cây `src/`, `server/`, `package.json`, `vite.config.ts`, ghi chú/commit gần đây nếu có. Đối chiếu với đầu ra kiểm chứng được của từng bước để xác định bước nào đã xong, bước nào đang dở.
2. **Báo cáo trạng thái** theo mẫu:
   - Bước hiện tại: `Bước X — <tên>` (hoặc "Chưa bắt đầu bước 1").
   - Đã có (bằng chứng: file/tính năng cụ thể).
   - Còn thiếu để hoàn thành bước hiện tại (danh sách gạch đầu dòng, ưu tiên việc nhỏ nhất chơi được trước).
   - Rủi ro/nợ kỹ thuật liên quan tới bước kế tiếp.
3. **Đề xuất 3 việc tiếp theo** cụ thể, mỗi việc gắn với file sẽ tạo/sửa, theo thứ tự thực hiện.
4. **Thực hiện** đúng phạm vi người dùng yêu cầu (nếu họ bảo làm tiếp bước kế tiếp thì triển khai theo skill chuyên môn tương ứng). Không nhảy cóc bước khi bước hiện tại chưa đạt DoD.
5. **Kiểm chứng trước khi báo xong** (DoD trong `AGENTS.md` mục 9):
   - Chạy `/check-build` (typecheck + build + bundle) và pass.
   - Dùng Playwright MCP kiểm tra trực quan (chụp màn hình, đọc console) theo `/playtest`.
   - Cập nhật bảng trạng thái bước hiện tại trong báo cáo cuối.
