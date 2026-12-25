# Hướng dẫn deploy

Bạn tự làm trên trình duyệt. Cần tài khoản GitHub, Neon, Vercel và Google. Tên nút trên các trang đó có thể đổi theo thời
gian. Không dán giá trị bí mật vào repo hay vào chat.

## Năm biến môi trường

| Biến | Là gì | Lấy ở đâu |
| --- | --- | --- |
| `DATABASE_URL` | địa chỉ database Postgres | Neon, bước 2 |
| `BETTER_AUTH_SECRET` | chuỗi ngẫu nhiên để ký phiên đăng nhập | tự tạo, bước 3 |
| `BETTER_AUTH_URL` | địa chỉ app, `https://<domain>`, không có `/` ở cuối | domain của Vercel, bước 5 |
| `GOOGLE_CLIENT_ID` | mã của Google OAuth client | Google Cloud, bước 6 |
| `GOOGLE_CLIENT_SECRET` | khóa bí mật của client đó | Google Cloud, bước 6 |

`<domain>` là domain **production** của app, ví dụ `ten-app.vercel.app`. Không thêm `FLAGT_TEST_AUTH` hay
`FLAGT_PGLITE` lên Vercel, hai biến này chỉ để test trên máy.

## 1. Đưa code lên GitHub

1. Trên GitHub, tạo repo mới, chọn **Private**, để trống (không thêm README).
2. Mở **Terminal** (bấm `Cmd + Space`, gõ `Terminal`, Enter).
3. Đăng nhập GitHub. Mật khẩu tài khoản không dùng để push được. Chạy `gh auth login`, chọn **GitHub.com**, **HTTPS**,
   đồng ý dùng cho Git, rồi **Login with a web browser** và làm theo trên trình duyệt. Nếu báo không có lệnh `gh`, cài từ
   cli.github.com trước.
4. Chạy lần lượt (nhánh `main` chưa có code app nên phải gộp `feat/mvp` vào). Ở bước sau dùng địa chỉ repo dạng
   `https://github.com/...`:

```bash
cd /Users/ducnguyen/code/flag-tournament
git checkout main
git merge feat/mvp
git remote add origin <địa chỉ repo vừa tạo>
git push -u origin main
```

## 2. Tạo database Neon

1. Vào neon.com, tạo **project mới** (không dùng database của Flagbook). Region chọn **Singapore**
   (AWS `ap-southeast-1`): `vercel.json` cho API chạy ở Singapore (`sin1`), database ở gần thì app phản hồi nhanh.
2. Bấm **Connect**, bật **Connection pooling**, chép connection string. Đó là `DATABASE_URL`.

## 3. Tạo `BETTER_AUTH_SECRET`

1. Chạy `openssl rand -base64 32`.
2. Chép kết quả, dán thẳng vào Vercel ở bước 4.

## 4. Tạo project Vercel

1. Vercel, **Add New → Project**, chọn repo ở bước 1. Để nguyên cài đặt build (repo đã có `vercel.json`).
2. Ở **Environment Variables**, thêm `DATABASE_URL` và `BETTER_AUTH_SECRET`. Phải có `DATABASE_URL` ngay lần này,
   vì build production tạo bảng trong database và sẽ lỗi nếu thiếu. Nếu ô này cho chọn môi trường, chỉ chọn
   **Production**.
3. Bấm **Deploy**, đợi xong. Log build có dòng `migrations applied`.

## 5. Lấy domain

1. **Settings → Domains**, chép domain production.
2. **Settings → Build and Deployment → Node.js Version**: 22.x trở lên.

## 6. Tạo Google OAuth client

1. Vào console.cloud.google.com, tạo project mới.
2. **APIs & Services → OAuth consent screen** (hoặc **Google Auth Platform**): chọn **External**, điền tên app và email.
3. **Credentials** (hoặc **Clients**) → tạo **OAuth client ID**, loại **Web application**.
4. **Authorized JavaScript origins**: `https://<domain>`
5. **Authorized redirect URIs**, gõ đúng từng ký tự: `https://<domain>/api/auth/callback/google`
6. Chép **Client ID** và **Client secret**.
7. Chọn trạng thái publish (xem mục "Ai đăng nhập được").

## 7. Thêm ba biến còn lại, deploy lại

1. Vercel, **Settings → Environment Variables**: thêm `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
2. Đặt ba biến mới **chỉ cho Production** (bỏ chọn Preview và Development). Sau đó **Edit** cả `DATABASE_URL` và
   `BETTER_AUTH_SECRET` đã thêm ở bước 4, cũng chỉ để **Production**.
3. **Deployments** → deployment mới nhất → **⋯ → Redeploy**. Đổi biến xong phải deploy lại mới có tác dụng.

## 8. Kiểm tra sau deploy

Làm trên `https://<domain>`, không dùng địa chỉ riêng của từng deployment (link và mã QR lấy theo địa chỉ đang mở).

1. Mở trang chủ. Thấy nút **Đăng nhập bằng Google**, không có nút **Đăng nhập thử (test)**.
2. Mở `https://<domain>/api/me`. Thấy mã `401` và `{"error":"unauthorized"}`. Điều này cho biết API chạy, chưa chứng
   minh database, bước 3 và 4 mới chứng minh.
3. Đăng nhập Google.
4. Bấm **Tạo giải mới**, đặt tên "Thử ...". Nhập 4 đội, mỗi đội 5 người (dùng **Dán danh sách** cho nhanh). Ở bước
   **Xem lại**, bấm **Tạo lịch**.
5. Mở một trận, lấy **Link cho tài biên**, mở trên điện thoại, bấm **Bắt đầu**, ghi 2 play.
6. Đợi khoảng 10 giây. Bật chế độ máy bay, ghi 1 play, **tải lại trang**. Trận mở lại; **chạm vào tỉ số** để mở danh sách play, thấy đủ 3 play. Đóng danh sách, tắt chế độ máy bay,
   thấy **Đã gửi hết**.
7. Tab **Chia sẻ**, lấy **Trang chỉ xem**, mở trong cửa sổ ẩn danh. Thấy trận đang đá, không phải đăng nhập.
8. Kiểm tra header chặn máy tìm kiếm. Hai lệnh đều phải in ra `x-robots-tag: noindex`:

```bash
curl -sI https://<domain>/v/abc | grep -i x-robots-tag
curl -sI https://<domain>/g/abc | grep -i x-robots-tag
```

9. Kiểm tra xong hết thì mở **Cài đặt giải** ở cuối trang giải thử, bấm **Xóa giải**: giải chuyển vào mục **Đã xóa** và
   khôi phục lại được (app không xóa vĩnh viễn).

Sau đó chạy thử theo [rehearsal.md](rehearsal.md).

## Migration

- Deploy **production** chạy build rồi `pnpm db:migrate` (`scripts/vercel-build.mjs`, khi `VERCEL_ENV=production`).
  Migration lỗi thì deploy lỗi và bản cũ vẫn chạy.
- Deploy **preview** chỉ build, không đụng database.

## Preview deployment

Preview là bản Vercel tự tạo cho nhánh khác `main`.

- Được: xem build có lỗi không, xem giao diện các trang tĩnh.
- Không được (khi biến chỉ đặt cho Production): đăng nhập, tạo giải, ghi trận, xem giải. Mọi `/api/*` trả lỗi 500.
- Đừng thêm `DATABASE_URL` của production cho Preview: preview không chạy migration và sẽ ghi vào dữ liệu thật.
- Đăng nhập thử (test) tự tắt trên preview và production.

## Ai đăng nhập được

- **Ai có tài khoản Google** cũng đăng nhập và tạo giải được. Mỗi người chỉ thấy giải của mình.
- Tài biên và người xem không đăng nhập. **Ai có link là vào được**, nên chỉ gửi link tài biên cho tài biên.
- OAuth consent screen ở trạng thái **Testing**: chỉ email nằm trong **Test users** đăng nhập được (tối đa 100), người
  khác bị Google từ chối. Muốn mở cho mọi người, bấm **Publish app** (chuyển sang **In production**). App chỉ xin tên
  và email nên thường không cần Google xét duyệt.

## Log của Vercel có link tài biên

Mã bí mật nằm ngay trong địa chỉ (`/g/<mã>`, `/api/score/<mã>`), nên request log của Vercel chứa link tài biên, và
link trang chỉ xem cũng vậy. Ai vào được project Vercel đều đọc được.

- Không chụp màn hình log rồi gửi đi.
- Nghi lộ link tài biên: mở trận, bấm **Tạo link mới**. Link và mã QR tài biên cũ hết hiệu lực.
- Nút này **chỉ** đổi link tài biên. Link trang chỉ xem hiện chưa đổi được trong app.

## Quay lại bản cũ (rollback)

1. Vercel, **Deployments**, chọn bản production chạy tốt trước đó.
2. **⋯ → Instant Rollback** (hoặc **Promote to Production**). Gói miễn phí có thể chỉ cho quay về bản ngay trước.
3. Rollback **không** hoàn tác migration và dữ liệu trong database.
4. Sau rollback, push mới có thể không tự lên domain. Khi sửa xong, bấm **Promote** bản mới.
5. Điện thoại đang mở app sẽ thấy **Đã có bản mới của app**. Bấm **Cập nhật** khi không ở giữa trận.

## Lỗi thường gặp

| Thấy | Làm |
| --- | --- |
| Build lỗi `DATABASE_URL is not set` | thêm `DATABASE_URL` cho Production, Redeploy |
| `/api/me` trả 500 | xem **Logs** của project; kiểm tra năm biến, Redeploy |
| Log có `Cannot find module './_bundle/app.mjs'` | báo người làm code (cần thêm `includeFiles` trong `vercel.json`) |
| Google báo `redirect_uri_mismatch` | redirect URI ở bước 6 không khớp `BETTER_AUTH_URL` |
| Google báo `access_denied` | app đang **Testing** và email chưa nằm trong Test users |
