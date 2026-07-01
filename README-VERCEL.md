# Website nhiệm vụ Traffic68 — bản tối ưu cho Vercel

## Những gì đã được thay đổi

- Thay `traffic68-link.php` bằng Vercel Function Node.js tại `/api/traffic68-link`.
- API key không còn lưu trong HTML hoặc `localStorage`; key được đọc từ Environment Variables.
- Chỉ cho phép tạo link đến `/captcha.html?task=...` thuộc chính website để hạn chế lạm dụng API key.
- Chỉ chấp nhận endpoint chính thức `https://traffic68.com/api/quicklink/st`.
- Thêm timeout, kiểm tra JSON/redirect và thông báo lỗi rõ ràng.
- `index.html` là trang chủ; các file cũ `home.html`, `admin.html`, `captcha.html` vẫn hoạt động.

## Deploy bằng Vercel Dashboard

1. Giải nén thư mục này và đưa toàn bộ mã nguồn lên một GitHub repository.
2. Vào Vercel → Add New → Project → Import repository.
3. Framework Preset: **Other**. Build Command và Output Directory để trống.
4. Trong Project Settings → Environment Variables, thêm:
   - `TRAFFIC68_API_KEY`: API key Traffic68 mới.
   - `PUBLIC_SITE_URL`: URL production, ví dụ `https://ten-du-an.vercel.app`.
5. Chọn Production, Preview và Development nếu cần, sau đó Redeploy.
6. Mở `/api/traffic68-link`; kết quả phải có `"configured":true`.
7. Mở `/admin.html`, vào Nhiệm vụ và bấm **Tạo link** hoặc tạo lại các nhiệm vụ cũ.

## Deploy bằng CLI

```bash
npm i -g vercel
vercel login
vercel
vercel env add TRAFFIC68_API_KEY production
vercel env add PUBLIC_SITE_URL production
vercel --prod
```

Sau khi URL production có thật, đặt `PUBLIC_SITE_URL` đúng URL đó rồi deploy lại.

## Nhiều API key

Đặt biến `TRAFFIC68_API_KEYS_JSON`:

```json
{"default":"tf68_key_chinh","backup":"tf68_key_phu"}
```

Trong Admin, phần “Bí danh key trên Vercel” nhập `default` hoặc `backup`. Không nhập API key thật vào giao diện.

## Lưu ý dữ liệu

Website hiện vẫn lưu nhiệm vụ, người dùng và lượt chờ duyệt bằng `localStorage`. Vì vậy dữ liệu chỉ có trên đúng trình duyệt/thiết bị đã tạo nó. Để nhiều người dùng và Admin ở máy khác cùng thấy dữ liệu, cần nối cơ sở dữ liệu như Upstash Redis, Supabase hoặc Firebase.

## Bảo mật

API key từng xuất hiện trong ảnh/chụp màn hình trước đó. Hãy đổi key trên Traffic68 trước khi deploy production.
