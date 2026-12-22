# OpenCode setup notes — EvoWars Arena

Cấu hình thực tế nằm ở [`../opencode.json`](../opencode.json), dùng **schema OpenCode V2** (`https://opencode.ai/config.json`) vì máy đang chạy OpenCode **v2.4.4**.

## Vì sao khác tên field so với hướng dẫn V1?

| Ý định | V1 | V2 (đang dùng) |
| --- | --- | --- |
| Danh sách plugin | `plugin: [...]` | `plugins: [...]` |
| Danh sách MCP server | `mcp.<name>: {...}` | `mcp.servers.<name>: {...}` |

V2 không còn đặt tên server trực tiếp dưới `mcp`. Các field `instructions`, `$schema` giữ nguyên.

## Instructions & skills

- `instructions`: `AGENTS.md` + 4 file `.opencode/skills/*/SKILL.md` (luôn nạp vào system prompt).
- Ngoài ra OpenCode tự phát hiện 4 skill trong `.opencode/skills/<id>/SKILL.md` và công bố cho model (lazy-load qua tool `skill`).
- Commands: `.opencode/commands/playtest.md`, `check-build.md`, `next-step.md` → `/playtest`, `/check-build`, `/next-step`.

## MCP servers (đã kiểm chứng `opencode mcp list`)

| Tên | Lệnh | Trạng thái | Ghi chú |
| --- | --- | --- | --- |
| `playwright` | `npx -y @playwright/mcp@latest` | ✅ connected (25 tools) | Mở trình duyệt, chụp ảnh, đọc console. Ảnh chụp mặc định lưu vào `.playwright-mcp/` (đã gitignore). |
| `filesystem` | `npx -y @modelcontextprotocol/server-filesystem .` | ✅ connected (18 tools) | `cwd: "."` → chỉ truy cập trong thư mục dự án. |
| `git` | `npx -y @cyanheads/git-mcp-server` | ✅ connected (30 tools) | Package npm thay cho reference server Python (`uvx mcp-server-git` không chạy được vì máy không có `uv`). `GIT_BASE_DIR="."`, `MCP_TRANSPORT_TYPE=stdio`. |

Ghi chú:

- `"protocol": "legacy"` được đặt cho cả 3 server để bỏ qua bước dò protocol `2026-07-28` (các server này dùng handshake `initialize` cổ điển) → khởi động nhanh hơn, log sạch hơn.
- Playwright MCP chạy bằng Chrome channel mặc định (máy đã có Google Chrome) và Chromium của Playwright cũng đã được cài: `npx playwright install chromium`.
- MCP `canva` (needs authentication) trong `opencode mcp list` là cấu hình **global sẵn có của người dùng**, không thuộc dự án này.
- Ghi chú Windows: trong `opencode.json` lệnh ghi `npx` (OpenCode tự spawn được trên máy này). Khi chạy tay trong PowerShell, dùng `npx.cmd` nếu bị chặn `npx.ps1`.

## Plugins: đã thử và KHÔNG tương thích OpenCode V2

Đã thêm tạm vào `plugins` và quan sát log OpenCode v2.4.4:

| Package | Registry | Kết quả trên OpenCode v2.4.4 |
| --- | --- | --- |
| `@zenobius/opencode-skillful` | có (1.2.5) | ❌ `Plugin must export a default definition with an id and an effect or setup function` — viết cho V1 plugin API (`@opencode-ai/plugin@1.0.85`). |
| `@zcy2nn/agent-forge` | có (1.7.2) | ❌ cùng lỗi trên — phụ thuộc `@opencode-ai/plugin@^1.3.17` (V1 API). |

→ Đã **bỏ cả hai khỏi `opencode.json`** để cấu hình tối thiểu ổn định, không có cảnh báo lỗi khi nạp.

**Phương án thay thế (có sẵn trong V2, không cần plugin):**

- Lazy-load skill: V2 tự làm — model chỉ thấy `id + name + description` của skill, nội dung `SKILL.md` được nạp khi gọi tool `skill` (tương đương mục tiêu của `opencode-skillful`).
- Agent orchestration kiểu `agent-forge`: dùng `agents` + `commands` (tuỳ chọn `agent`, `subagent: true`) trong `opencode.json` hoặc subagent `general`/`explore` dựng sẵn của OpenCode.
- Nếu vẫn muốn dùng 2 plugin trên: cần bản phát hành tương thích OpenCode V2 (chưa có trên npm tại thời điểm cài) hoặc hạ OpenCode về V1.

## Kiểm chứng nhanh

```powershell
opencode mcp list        # kỳ vọng: filesystem, git, playwright đều "connected"
opencode plugin list     # chỉ còn plugin global sẵn có (auto-verify); không có lỗi plugin dự án
npm.cmd run typecheck
npm.cmd run build
```
