---
description: Chạy typecheck + build, kiểm tra kích thước bundle và báo cáo lỗi
---

Hãy chạy kiểm tra chất lượng build cho dự án theo đúng thứ tự sau và báo cáo kết quả thật (không suy đoán). Phạm vi bổ sung (nếu có): $ARGUMENTS

1. **Typecheck**
   - Chạy `npm run typecheck` (`tsc --noEmit`).
   - Nếu PowerShell chặn `npm.ps1` (execution policy), dùng `npm.cmd run typecheck`.
   - Ghi lại toàn bộ lỗi TypeScript (file:dòng + mã lỗi + thông điệp). Không bỏ qua lỗi bằng `@ts-ignore`, `any` hoặc nới lỏng `tsconfig.json`.

2. **Build production**
   - Chạy `npm run build` (`tsc && vite build`).
   - Kiểm tra `dist/index.html` dùng đường dẫn **tương đối** (`./assets/...`) để chắc chắn `base: './'` hoạt động cho GitHub Pages; cảnh báo ngay nếu thấy đường dẫn bắt đầu bằng `/`.

3. **Kiểm tra kích thước bundle**
   - Liệt kê các file trong `dist/assets/` kèm kích thước thật (raw + gzip từ output của Vite).
   - So với lần build trước (nếu biết) hoặc ngưỡng tham chiếu: entry JS gzip < 350 KB (mục tiêu ban đầu < 150 KB khi chưa có PixiJS), CSS gzip < 30 KB.
   - Cảnh báo nếu: có chunk > 500 KB raw, bundle tăng đột biến, hoặc lọt file không cần thiết (source map, ảnh lớn, artifact test).

4. **Kiểm tra nhanh sau build (nếu có thể)**
   - Chạy `npm run preview` ở nền (cổng 4173) và dùng Playwright MCP mở `http://localhost:4173` để xác nhận bản build chạy được, không có console error; sau đó dừng preview.
   - Nếu không có Playwright MCP khả dụng, ghi rõ là chưa kiểm runtime.

5. **Báo cáo**
   - Bảng: hạng mục | lệnh | kết quả (PASS/FAIL) | ghi chú.
   - Nếu FAIL: tóm tắt nguyên nhân gốc, file liên quan, đề xuất sửa tối thiểu; **không báo hoàn thành** cho tới khi typecheck + build xanh.
   - Nếu PASS: xác nhận rõ "typecheck PASS, build PASS", kèm bảng kích thước bundle và cảnh báo (nếu có).
