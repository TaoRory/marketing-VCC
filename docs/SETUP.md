# Hướng dẫn cài đặt

Tài liệu này dành cho người không lập trình. Bạn làm lần lượt từ trên xuống, xong phần nào đánh dấu phần đó.

## App này làm gì với Google Drive

- Nhân viên tải ảnh, video **thẳng lên thư mục Google Drive của công ty** như bình thường, không tải qua app.
- App **chỉ đọc** thư mục đó để hiện danh sách tư liệu. App không bao giờ thêm, sửa, đổi tên hay xoá file trên Drive.
- File hoặc thư mục có tên bắt đầu bằng dấu `_` hoặc dấu `.` (ví dụ `_nháp`) sẽ không hiện trong app. Lối tắt (shortcut) cũng không hiện.
- File bị xoá khỏi Drive vẫn còn tên trong app kèm cảnh báo, để biết bài nào đang dùng file đó.

## Bạn cần chuẩn bị

- Một tài khoản Google có quyền quản lý thư mục Drive marketing.
- Địa chỉ web của app, ví dụ `https://marketing.congty.vn`. Tài liệu này viết là **ĐỊA_CHỈ_APP**.
- Một tài khoản Vercel nối với GitHub (phần 3).

Các giá trị bạn lấy được ở phần 1 và 2 sẽ điền vào Vercel ở phần 4. Đây là bí mật: đừng gửi qua nhóm chat, đừng chụp màn hình.

## 1. Tạo nút đăng nhập bằng Google

1. Mở <https://console.cloud.google.com>, tạo một dự án mới, ví dụ `VietCham Marketing`.
2. Mở menu, vào **Google Auth platform**. Lần đầu bấm **Get started** rồi điền:
   - **App Information**: tên app và email hỗ trợ.
   - **Audience**: chọn **Internal** nếu mọi người dùng email Google Workspace của công ty. Lựa chọn này chỉ có khi dự án thuộc tổ chức Google Workspace. Các trường hợp khác chọn **External**.
   - **Contact Information**: email liên hệ, rồi bấm **Create**.
3. Chọn **External** thì cứ để trạng thái **Testing**, không cần thêm người thử nghiệm và không cần bấm Publish. App chỉ xin tên, email và ảnh đại diện nên Google cho mọi người đăng nhập.
4. Vào **Google Auth platform > Clients > Create client**, chọn loại **Web application**.
5. Ở **Authorized redirect URIs**, thêm đúng dòng này (thay ĐỊA_CHỈ_APP):

   ```
   ĐỊA_CHỈ_APP/api/auth/callback/google
   ```

6. Bấm **Create**, chép lại **Client ID** và **Client secret** ngay.

Đăng nhập được bằng Google chưa có nghĩa là vào được app. Chỉ email có trong danh sách thành viên, hoặc trong `ADMIN_EMAILS`, mới vào được.

Nên dùng địa chỉ Gmail hoặc Google Workspace khi có thể, và khoá thành viên ngay khi họ nghỉ việc.

## 2. Cho app xem thư mục Drive

App đọc Drive bằng một "tài khoản máy" (service account), không dùng tài khoản của ai trong công ty.

**Cách dùng tạm:** nếu chưa tạo được tài khoản máy, bạn chia sẻ thư mục cho "Bất kỳ ai có đường liên kết" với quyền **Người xem**, rồi chỉ điền `DRIVE_ROOT_FOLDER_ID`. Ai có link cũng xem được thư mục, nên chỉ để tư liệu sẽ đăng công khai. Khi có tài khoản máy, bạn điền thêm `GOOGLE_SERVICE_ACCOUNT_B64` rồi tắt chia sẻ bằng link; tư liệu đã gắn vào bài vẫn giữ nguyên.

1. Trong dự án vừa tạo, vào **APIs & Services > Library**, tìm **Google Drive API**, bấm **Enable**.
2. Vào **IAM & Admin > Service Accounts > Create service account**, đặt tên ví dụ `doc-drive`, bấm **Done**. Không cần cấp thêm quyền nào.
3. Bấm vào tài khoản vừa tạo, mở tab **Keys > Add key > Create new key > JSON**. Máy tải về một file `.json`.
4. Chép email của tài khoản này, có dạng `doc-drive@....iam.gserviceaccount.com`.
5. Mở thư mục marketing trên Google Drive, bấm **Chia sẻ**, dán email đó, chọn quyền **Người xem (Viewer)**, bỏ chọn gửi thông báo rồi bấm chia sẻ. Không cho quyền cao hơn. Chỉ chia sẻ đúng thư mục này. Nếu bên trong có thư mục giới hạn người xem (**Limited access**), chia sẻ thêm thư mục đó cho email này, hoặc đặt tên bắt đầu bằng `_` để app bỏ qua.
6. Chép **mã thư mục**: phần cuối của địa chỉ khi mở thư mục, sau chữ `folders/`.

   `https://drive.google.com/drive/folders/`**`1AbCxyz...`**

7. Đổi file `.json` thành một dòng chữ để dán vào Vercel:
   - Windows, mở PowerShell (kết quả nằm sẵn trong bộ nhớ tạm, chỉ cần dán):

     ```powershell
     [Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\đường\dẫn\file.json")) | Set-Clipboard
     ```

   - Máy chủ Linux:

     ```bash
     base64 -w0 file.json
     ```

8. Dán xong thì xoá file `.json` khỏi máy.

Nếu Google báo không cho tạo khoá (`iam.disableServiceAccountKeyCreation`), hoặc Drive không cho chia sẻ ra ngoài công ty, bạn nhờ người quản trị Google Workspace mở giúp.

## 3. Đưa app lên Vercel

App là công cụ nội bộ của công ty. Gói Hobby của Vercel chỉ dành cho mục đích cá nhân, phi thương mại, nên bạn chọn gói **Pro**.

1. Mở <https://vercel.com/new>, chọn repo GitHub của app rồi bấm **Import**. Cứ để nguyên các ô cài đặt build, vì file `vercel.json` đã có sẵn. Chưa bấm **Deploy** vội.
2. Điền các biến ở phần 4 vào **Environment Variables**, chỉ chọn môi trường **Production**.
3. Bấm **Deploy**. Lần đầu sẽ báo lỗi thiếu `DATABASE_URL`. Đó là bình thường, vì chưa có cơ sở dữ liệu.
4. Vào dự án vừa tạo, mở tab **Storage > Create Database > Neon**, chọn vùng **Singapore** và nối vào dự án, chỉ chọn môi trường **Production**. Vercel tự thêm `DATABASE_URL` và `DATABASE_URL_UNPOOLED`.
5. Vào **Settings > Domains** để xem địa chỉ app hoặc thêm tên miền riêng. Địa chỉ này phải khớp với `APP_URL` và với đường dẫn chuyển hướng ở phần 1, bước 5.
6. Vào **Deployments**, mở bản mới nhất, bấm **Redeploy**.

Mỗi lần có mã nguồn mới trên nhánh `main`, Vercel tự cập nhật app. Trước khi build, app tự tạo hoặc nâng cấp bảng dữ liệu và thêm kênh còn thiếu. Kênh bạn đã sửa được giữ nguyên.

Bản xem thử (preview) không đụng vào cơ sở dữ liệu và không đăng nhập được. Đừng nối cơ sở dữ liệu thật vào môi trường Preview.

App tự đồng bộ Drive mỗi giờ (Vercel Schedules, khai báo trong `vercel.json`). Mỗi lượt có tối đa 4 phút để đọc Drive. Nếu thư mục quá lớn và báo lỗi, bạn chia sẻ một thư mục nhỏ hơn.

## 4. Các biến môi trường

| Tên | Điền gì |
| --- | --- |
| `APP_URL` | ĐỊA_CHỈ_APP, bắt đầu bằng `https://`, không có dấu `/` ở cuối |
| `BETTER_AUTH_SECRET` | Tạo bằng `openssl rand -base64 32` |
| `CRON_SECRET` | Tạo bằng `openssl rand -hex 32`. Vercel tự gửi khóa này khi đồng bộ Drive |
| `ADMIN_EMAILS` | Email của quản lý, nhiều người thì cách nhau bằng dấu phẩy |
| `GOOGLE_CLIENT_ID` | Client ID ở phần 1 |
| `GOOGLE_CLIENT_SECRET` | Client secret ở phần 1 |
| `GOOGLE_SERVICE_ACCOUNT_B64` | Dòng chữ dài ở phần 2, bước 7 |
| `DRIVE_ROOT_FOLDER_ID` | Mã thư mục ở phần 2, bước 6 |

Lưu ý:

- Mỗi giá trị bí mật tạo riêng, không dùng chung một chuỗi.
- Đổi biến xong phải **Redeploy** thì app mới nhận giá trị mới.
- Email trong `ADMIN_EMAILS` luôn vào được với quyền quản lý, kể cả khi đã bị khoá trong trang thành viên. Muốn bỏ một quản lý, làm đúng thứ tự ở phần 5.
- Không điền `DEV_LOGIN`, `DRIVE_FAKE_DIR`. Hai biến này chỉ dùng khi lập trình và không có tác dụng ở bản chạy thật.

## 5. Bỏ quyền một quản lý

Làm đúng thứ tự, vì còn tên trong `ADMIN_EMAILS` thì người đó đăng nhập lại là được mở khoá:

1. Đảm bảo còn ít nhất một quản lý khác. `ADMIN_EMAILS` không được để trống.
2. Xoá email khỏi `ADMIN_EMAILS` trong **Settings > Environment Variables** trên Vercel.
3. **Redeploy** để app nhận giá trị mới.
4. Vào trang thành viên, khoá người đó.
5. Nhờ người đó đăng nhập thử: app phải từ chối.

## 6. Kiểm tra sau khi chạy

1. Mở `ĐỊA_CHỈ_APP/api/health`, thấy `{"ok":true}` là app và cơ sở dữ liệu đang chạy.
2. Đăng nhập bằng một email trong `ADMIN_EMAILS`.
3. Vào **Kho tư liệu**, bấm đồng bộ. Ảnh trong thư mục Drive phải hiện ra.
4. Thêm nhân viên ở trang thành viên. Họ đăng nhập bằng đúng email Google đó.
5. Thử một email không có trong danh sách: app phải từ chối.

## Khi gặp lỗi

| Hiện tượng | Cách xử lý |
| --- | --- |
| Google báo `redirect_uri_mismatch` | Địa chỉ ở phần 1, bước 5 phải khớp từng ký tự với `APP_URL` cộng `/api/auth/callback/google` |
| Báo tài khoản chưa có quyền | Email chưa có trong danh sách thành viên, đã bị khoá, hoặc khác email đang đăng nhập Google |
| Địa chỉ email được cấp lại cho người mới, và người mới không đăng nhập được | Vào trang thành viên, khoá rồi mở lại địa chỉ đó. Tài khoản cũ bị xoá và người mới đăng nhập được |
| Báo chưa kết nối Google Drive | Thiếu `GOOGLE_SERVICE_ACCOUNT_B64` hoặc `DRIVE_ROOT_FOLDER_ID`, hoặc dòng base64 chép chưa đủ. Sửa biến môi trường trên Vercel rồi **Redeploy** |
| Không đọc được tư liệu từ Drive | Kiểm tra đã bật Google Drive API, thư mục đã chia sẻ cho email service account, và mã thư mục đúng. Nếu có thư mục con giới hạn người xem, xem phần 2, bước 5 |
| File mới chưa hiện | Đợi tới lượt đồng bộ mỗi giờ, hoặc quản lý bấm đồng bộ |
| Hiện hình xám thay cho ảnh | Google chưa tạo xong ảnh xem trước, hoặc loại file đó không có ảnh xem trước. File gốc vẫn tải được, trừ khi chủ file đã tắt quyền tải xuống |
| Báo chủ sở hữu đã tắt quyền tải xuống | Nhờ chủ file mở **Chia sẻ > Cài đặt** trên Drive và cho người xem tải xuống |

## Cách khác: tự chạy trên máy chủ có Docker

Tạo file `.env` nằm cạnh `docker-compose.prod.yml` với các biến ở phần 4, thêm `POSTGRES_PASSWORD` (tạo bằng `openssl rand -hex 24`), rồi chạy:

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

App mở ở `127.0.0.1:3200` trên máy chủ, cần reverse proxy có HTTPS trỏ vào. Sao lưu bằng `docker compose -f docker-compose.prod.yml exec -T db pg_dump -U vcc -Fc vcc_mkt`. Đừng chạy `down -v`: lệnh đó xoá luôn cơ sở dữ liệu.

## Chạy trên máy lập trình

```bash
docker compose up -d
cp .env.example .env
```

Trong `.env`, điền `BETTER_AUTH_SECRET` và `ADMIN_EMAILS` (một email bất kỳ, ví dụ `sep@example.com`), đặt `DEV_LOGIN=1` và `DRIVE_FAKE_DIR=./dev-drive`. Sau đó:

```bash
pnpm install
pnpm db:migrate
pnpm db:seed            # 12 kênh, quản lý trong ADMIN_EMAILS, và kế hoạch nếu có file content/plan-q1-2027.json, content/year-plan-2027.json
pnpm dev                # http://localhost:3200
```

`DEV_LOGIN=1` cho đăng nhập không cần Google, bằng một thành viên đã có trong cơ sở dữ liệu. `DRIVE_FAKE_DIR` đọc một thư mục trên máy thay cho Drive; để trống nếu muốn thử với Drive thật.
