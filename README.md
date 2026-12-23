# Flag Tournament

Web app chạy giải flag football 5v5 nội bộ 4 đội: tạo giải, ghi trận ngoài sân (kể cả khi mất mạng), bảng xếp hạng,
ranking cầu thủ, trang chỉ xem. Giải đã xong lưu trữ được để xem lại; giải xóa rồi vẫn khôi phục được.

```bash
pnpm install   # Node 22+, pnpm 9
pnpm dev       # http://localhost:5173, có luôn API
pnpm typecheck && pnpm lint && pnpm test
pnpm build
pnpm test:e2e  # Playwright Chromium + WebKit, cổng 4273, tự build
```

Chạy trên máy không cần cài đặt gì: API dùng PGlite trong `.data/pg`. Lần đầu chạy e2e cần
`pnpm exec playwright install chromium webkit`. Đừng chạy `pnpm build` và `pnpm test:e2e` cùng lúc (cùng ghi `dist/`).

Đăng nhập thử trên máy: `FLAGT_TEST_AUTH=1 pnpm dev`. Biến môi trường khi deploy nằm trong `.env.example`.

- [Hướng dẫn deploy](docs/deploy.md)
- [Buổi chạy thử trước ngày giải](docs/rehearsal.md)
- Spec và plan: `docs/superpowers/`
- Luật kiến trúc cho người viết code: `CLAUDE.md`
