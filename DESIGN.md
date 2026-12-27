# VietCham Marketing: giao diện cùng nhà với VietCham CRM

Người dùng mở CRM và ứng dụng này cạnh nhau, nên hai bên phải trông như một. Ảnh chuẩn là `.orca-specs/crm-reference.png` (2478 px, chụp ở tỷ lệ 1,5 nên 1 px CSS bằng 1,5 px ảnh). Khung nâu đậm, nội dung nền kem, tiêu đề và nút màu đỏ rượu, thẻ bo góc viền mảnh. Chỉ có một giao diện sáng, không đổi theo máy. Câu ngắn, gọi đúng động tác: “Gửi duyệt”, “Ghi nhận đã đăng”.

## Màu

Biến Tailwind 4 trong `src/app/globals.css`, dùng như `bg-surface text-ink border-line`.

| Token | Mã | Dùng cho |
|---|---|---|
| canvas | #f1efe8 | nền vùng nội dung |
| surface | #fefdfa | thẻ, bảng, ô nhập |
| subtle | #ece7de | nền phụ, nhãn xám, rãnh của thanh tiến độ |
| ink | #37302c | chữ chính |
| muted | #6b6256 | mô tả, nhãn phụ |
| line | #e2dcce | viền thẻ, đường kẻ |
| control | #8c8173 | viền ô nhập trong form |
| brand | #792930 | tiêu đề trang, nút chính, viền nút phụ, mục đang chọn |
| brand-hover | #611f26 | nút chính khi rê chuột |
| on-brand | #fffdfa | chữ trên nền brand |
| brand-soft | #f6eae7 | nền khi rê chuột nút phụ, hôm nay |
| bar | #99a3b6 | thanh tiến độ |
| side | #322a28 | cột trái, trình đơn trượt |
| side-hover | #463c39 | mục trình đơn khi rê chuột |
| side-line | #4b413e | đường kẻ trong cột trái |
| side-ink | #e7dfd4 | chữ trên nền nâu |
| side-muted | #ab9f91 | nhãn nhóm, vai trò |
| topbar | #3d3330 | thanh đầu |
| topbar-chip | #594d49 | vòng tròn chữ cái trên thanh đầu |
| focus | #135eac | vòng tiêu điểm (trong `.ui-dark` là #ffd98a) |
| info | #3b5680 | nhãn thông tin |
| info-soft | #e9eef6 | nền nhãn |
| warning | #7d5108 | nhãn cần chú ý |
| warning-soft | #fbf0d8 | nền nhãn |
| success | #33694f | nhãn đã xong |
| success-soft | #e8f8f0 | nền nhãn |
| danger | #ab2a1c | quá hạn, lỗi, khóa |
| danger-soft | #fdeae5 | nền nhãn |
| review | #64468c | nhãn chờ duyệt |
| review-soft | #f1ebf8 | nền nhãn |

- Không thêm chế độ tối, dải màu, hay thẻ trong thẻ.
- Màu không đứng một mình: nhãn luôn có chữ, thanh tiến độ luôn có số và câu đầy đủ bên dưới.

### Độ tương phản

Tính theo WCAG. Chữ cần 4,5:1, viền điều khiển và vòng tiêu điểm cần 3:1.

| Chữ hoặc nét / nền | Tỷ số |
|---|---:|
| ink / surface | 12.73:1 |
| ink / canvas | 11.26:1 |
| muted / surface | 5.89:1 |
| muted / canvas | 5.21:1 |
| muted / subtle | 4.86:1 |
| control / surface | 3.75:1 |
| control / canvas | 3.32:1 |
| brand / surface | 9.50:1 |
| brand / canvas | 8.40:1 |
| brand / brand-soft | 8.21:1 |
| on-brand / brand | 9.52:1 |
| on-brand / brand-hover | 11.94:1 |
| side-ink / side | 10.62:1 |
| side-ink / side-hover | 8.09:1 |
| side-muted / side | 5.41:1 |
| side-ink / topbar | 9.28:1 |
| side-ink / topbar-chip | 6.16:1 |
| ink / bar | 5.10:1 |
| focus / surface | 6.40:1 |
| focus / canvas | 5.66:1 |
| #ffd98a / side | 10.38:1 |
| #ffd98a / brand | 7.15:1 |
| #ffd98a / topbar | 9.07:1 |
| info / info-soft | 6.37:1 |
| warning / warning-soft | 6.08:1 |
| success / success-soft | 5.84:1 |
| danger / danger-soft | 5.87:1 |
| review / review-soft | 6.43:1 |
| danger / surface | 6.70:1 |
| danger / canvas | 5.93:1 |
| warning / surface | 6.76:1 |
| bar / subtle | 2.06:1 |

`bar / subtle` dưới 3:1 giống CRM. Chấp nhận vì con số và câu mục tiêu đã nói đủ, thanh chỉ để nhìn nhanh.

### Khác CRM có chủ ý

- Chữ xám đậm hơn (CRM #867d70, ở đây #6b6256) và nhãn nhóm sáng hơn để đạt AA.
- Số trên thanh tiến độ màu nâu đậm, CRM dùng chữ trắng (khoảng 2,5:1).
- Không có chuông, đổi ngôn ngữ, quét thẻ, mục AI vì ứng dụng không có các chức năng đó.
- Vòng tròn số thứ tự màu đỏ là bài đã tới hoặc quá giờ hẹn, CRM tô đỏ ba dòng đầu.

## Chữ và kích thước

- Lexend qua `next/font/google`, bộ ký tự latin và vietnamese, số thẳng cột.
- Tiêu đề trang 21/28 đậm 700, tiêu đề thẻ 16/24 đậm 600, chữ thường 14/22, mô tả trang 13, chữ phụ 12/18, số lớn trong thẻ 30/36 đậm 700. Nhãn nhóm trình đơn 11, chữ hoa, giãn 0,09em.
- Góc bo: nút và ô nhập 8 px (`rounded-ui`), thẻ 12 px (`rounded-panel`), nhãn 4 px.
- Lề nội dung 16 px trên điện thoại, 24 px từ 768 px. Khoảng cách giữa các thẻ 16 px. Đệm trong thẻ 16 px, từ 768 px là 24 px.
- Nút và ô chọn cao 36 px. Màn hình cảm ứng hoặc dưới 768 px: ít nhất 44 px (`ui-target`, `ui-input`).

## Khung ứng dụng

`src/components/shell/app-shell.tsx`, dùng qua `src/app/(app)/app-frame.tsx`.

- **Từ 1280 px**: cột trái 272 px màu `side`, có logo tròn và tên, các nhóm Tổng quan, Nội dung, Báo cáo, Quản trị (chỉ quản lý), chân cột là chữ cái đầu trong vòng tròn đỏ, tên, vai trò và nút đăng xuất. Nút trên thanh đầu thu cột còn 68 px chỉ có biểu tượng, nhớ trong tab trình duyệt.
- **Dưới 1280 px**: cột trái thành trình đơn trượt từ trái (`Drawer`). Đóng bằng nút, phím Escape, bấm ra ngoài hoặc chọn một mục.
- Mục hiện tại nền `brand`, chữ sáng, có `aria-current`. Trang bài thuộc về Lịch đăng bài.
- **Thanh đầu** cao 56 px màu `topbar`, dính khi cuộn: nút trình đơn, ô tìm kiếm trắng, nút Tạo bài (quản lý), tên người dùng từ 1024 px. Góc trên trái của vùng nội dung bo 16 px, vẽ bằng `::after` của thanh đầu nên vẫn còn khi cuộn.
- **Tìm kiếm**: Enter mở `/search?q=`, Ctrl+K đưa con trỏ vào ô. Kết quả là bài khớp tiêu đề ở mọi tuần, lịch mới nhất trước, có trạng thái, kênh, người, ngày kèm năm.
- **Tạo bài** mở Sheet ngay trên trang đang xem, lưu xong chuyển tới lịch của tuần có bài.
- Vùng nền nâu gắn lớp `ui-dark` để vòng tiêu điểm chuyển sang màu sáng.

## Thành phần

Nhập từ `@/components/ui`. Mọi câu chữ nằm ở `src/content/vi.ts`.

- `PageHeader title description`: mỗi trang một `h1` màu brand, một dòng mô tả, thao tác bên phải. Trên điện thoại thao tác xuống dòng.
- `Card id title icon description aside`: thẻ có tiêu đề. Khối không cần tiêu đề dùng lớp `ui-card`. Bảng, danh sách và `EmptyState` trong thẻ tự bỏ viền, đứng riêng thì là một thẻ.
- `StatCard label value hint icon href`: nhãn, biểu tượng, số lớn, một dòng giải thích. Có `href` thì cả thẻ là liên kết tới đúng danh sách đã đếm ra số đó.
- `Button`: `primary` nền đỏ, `secondary` viền và chữ đỏ, `ghost` chỉ có chữ, `danger` cho hủy và khóa. `LinkButton` cùng dáng khi thao tác là chuyển trang. `busy` khóa bấm lặp.
- `Select filter`: ô chọn trên thanh lọc, chữ và viền đỏ. Trong form bỏ `filter` để dùng viền xám như ô nhập.
- `SegmentedControl`: mục chọn nền đỏ, dùng radio gốc.
- `ProgressToTarget`: thanh cao 24 px, số thực đăng nằm trong thanh, vạch đứng là mức tối thiểu khi khác mức tối đa, câu đầy đủ ở dưới.
- `Rank n strong`: số thứ tự trong vòng tròn.
- `Field` nối nhãn, gợi ý và lỗi với ô nhập (`<id>-hint`, `<id>-error`). `TableShell` cho bảng từ 768 px, danh sách điện thoại dùng lớp `ui-list`.
- `Dialog`, `Sheet` (phải, 560 px, điện thoại toàn màn hình), `Drawer`: giữ tiêu điểm bên trong, Escape để đóng, trả tiêu điểm về nút mở. Đang sửa dở thì hỏi trước khi bỏ.
- `Toast` ở góc trên phải, dưới thanh đầu. `Skeleton` khi tải. Lỗi hiện tại chỗ, có Thử lại, dữ liệu đang nhập được giữ.

### Trạng thái

Biểu tượng Lucide 14 px đứng trước chữ. Bài hủy chỉ có một nhãn. Hạn lấy nguyên `dueState` từ máy chủ: qua giờ trong cùng ngày vẫn là “Đến giờ đăng”, hết ngày Việt Nam mới là “Quá hạn”.

| PostStatus | Nhãn | Tông | Biểu tượng |
|---|---|---|---|
| planned | Đã lên kế hoạch | neutral | CalendarDays |
| in_progress | Đang làm | info | FilePenLine |
| in_review | Chờ duyệt | review | MessageSquareText |
| changes_requested | Cần sửa | warning | RotateCcw |
| approved | Đã duyệt | success | Stamp |
| published | Đã đăng | success | CircleCheck |
| cancelled | Đã hủy | neutral | CircleSlash |

| DueState | Nhãn | Tông | Biểu tượng |
|---|---|---|---|
| upcoming | Chưa đến giờ | neutral | Clock3 |
| due | Đến giờ đăng | warning | ClockAlert |
| overdue | Quá hạn | danger | TriangleAlert |
| on_time | Đăng đúng hạn | success | CalendarCheck |
| late | Đăng muộn | warning | TimerOff |
| cancelled | Đã hủy | neutral | CircleSlash |

## Từng trang

- **`/`**: năm thẻ số (Hẹn đăng, Đã đăng, Quá hạn, Chờ duyệt, Tỷ lệ đúng hạn), rồi **Cần xử lý** và **Bài đã đăng** bên trái, **Theo kênh đăng** 352 px bên phải. Cuối trang là bảng theo người và theo trụ cột. Hẹn đăng và Đã đăng dẫn tới lịch đã lọc, Quá hạn và Chờ duyệt lọc ngay danh sách Cần xử lý, Tỷ lệ đúng hạn dẫn tới Bài đã đăng. Cần xử lý xếp quá hạn trước, rồi đến giờ, rồi sắp tới. Điện thoại: thẻ số hai cột, sau 5 bài có Xem tất cả.
- **`/plan`**: 7 cột ngày hoặc bảng kênh × ngày từ 1280 px, hẹp hơn thì mỗi ngày hoặc mỗi kênh một thẻ. Nút cộng ở từng ngày tạo sẵn ngày đó. Giao nhiều bài dùng thanh dính đáy.
- **`/year-plan`**: chỉ xem. Ba cách xem trên URL (`view`): theo quý, theo tháng, theo tuần. Chủ đề quý và tháng lấy từ bảng `year_plan`, bài theo tuần lấy từ lịch đăng nên luôn đúng trạng thái. Nhãn “Chưa chốt” cho mốc chưa xác nhận.
- **`/library`**: lọc một hàng, lưới 5, 4, 3, 2 cột theo bề rộng. Tệp đã chọn viền đỏ, thanh dính đáy giữ lựa chọn khi đổi lọc và trang.
- **`/tasks`**: chuyển Cần làm, Chờ duyệt, Đã đăng. Nhóm Quá hạn, Hôm nay, Sắp tới. Việc tiếp theo là nút ở cuối dòng.
- **`/posts/[id]`**: nội dung bên trái, Việc tiếp theo và thông tin bên phải, dưới 960 px thì Việc tiếp theo lên đầu. Mỗi phần một thẻ.
- **`/reports`, `/reports/[week]`**: danh sách bản đã chốt, thân báo cáo gồm thẻ số, bảng kênh, người, trụ cột, danh sách bài và ba ghi chú. Bản chốt chỉ dùng số đã lưu.
- **`/settings/channels`, `/settings/members`**: bảng và Sheet sửa. Người chưa có email hiện “Chưa có email” kèm nhãn “Chưa đăng nhập được”, không bao giờ hiện địa chỉ tạm. Ô email của họ để trống nghĩa là chưa đổi.
- **`/login`**: không có khung ứng dụng, logo và tên ở trên, một thẻ ở giữa.

## Bản in A4

Khổ dọc, lề 14 mm, chữ đen nền trắng, đường kẻ xám, không khung ứng dụng và nút. Thẻ bỏ viền và đệm. Luôn dùng bảng đầy đủ kể cả in từ điện thoại, tiêu đề cột lặp lại ở mỗi trang, liên kết hiện nguyên địa chỉ.

## Logo

`public/vietcham-logo.png` (180 px, nền trong suốt) lấy từ biểu tượng của https://www.vietcham.vn/. `src/app/favicon.ico` dùng cùng ảnh.
