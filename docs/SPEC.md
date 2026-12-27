# VietCham Marketing: app quản lý bài đăng

Mục đích: luôn biết bài nào đã đăng, đăng ở đâu, khi nào, do ai phụ trách.

## Người dùng
- **Quản lý (`admin`)**: xem kho tư liệu Drive, chọn tư liệu, phân bài cho tuần, giao người, duyệt, chốt báo cáo tuần, quản lý kênh và thành viên.
- **Nhân viên (`editor`)**: thấy việc của mình, viết nội dung, gửi duyệt, đăng tay lên kênh rồi dán link bài đã đăng.

## Luồng chính
1. Ảnh, video được tải thẳng lên thư mục Google Drive công ty. App chỉ ĐỌC Drive (service account quyền Xem) và lưu danh mục.
2. Quản lý mở Kho tư liệu, lọc "chưa dùng", chọn một hoặc nhiều file, bấm tạo bài hoặc gắn vào bài đã có; chọn kênh (nhiều kênh thì mỗi kênh một bài, chung `groupId`; trong một nhóm mỗi kênh tối đa một bài chưa huỷ), ngày giờ, người làm.
3. Nhân viên làm bài: `planned → in_progress → in_review`.
4. Quản lý duyệt: `in_review → approved` hoặc `changes_requested` (bắt buộc có ghi chú).
5. Nhân viên đăng tay, dán link và giờ đăng: `approved → published`.
6. Bảng điều hành tuần: mỗi kênh cần bao nhiêu, đã đăng bao nhiêu, bài nào quá hạn, ai đang giữ. Cuối tuần quản lý chốt báo cáo (số liệu và danh sách bài đóng băng: bài nào, đăng ở đâu, khi nào), in hoặc xuất CSV.

## Luật nghiệp vụ
- Múi giờ mọi phép tính ngày/tuần: Asia/Ho_Chi_Minh (UTC+7, không đổi giờ). Tuần bắt đầu thứ Hai. Server có thể chạy ở UTC. Ngày giờ nhận vào (lịch đăng, giờ đăng, tham số tuần, file kế hoạch) phải là ngày có thật (2026-02-30 bị từ chối, không tự lăn) và năm trong khoảng 2020-2100.
- Chuyển trạng thái được phép:
  | Từ | Đến | Ai |
  | --- | --- | --- |
  | planned | in_progress | người được giao, admin |
  | in_progress, changes_requested | in_review | người được giao, admin |
  | changes_requested | in_progress | người được giao, admin |
  | in_review | approved, changes_requested | admin |
  | approved | published | người được giao, admin (cần bằng chứng và giờ đăng không ở tương lai) |
  | approved | changes_requested | admin |
  | mọi trạng thái trừ published, cancelled | cancelled | admin |
  | cancelled | planned | admin |
  Admin được bỏ qua bước trung gian để ghi nhận bài đã đăng (mọi trạng thái trừ cancelled, published → published), vì thực tế có bài đăng trước khi cập nhật app. `published` là trạng thái cuối; sửa link hoặc giờ đăng dùng thao tác riêng của admin, ghi event `publish_corrected`. Bài bị đánh dấu đã đăng NHẦM: admin dùng `revertPublished` (ghi chú bắt buộc) đưa về `approved`, xoá giờ đăng, link, người ghi nhận, cách đăng, externalId; event `status_changed` giữ link và giờ cũ trong ghi chú.
- Bằng chứng đã đăng: kênh thường cần link http/https. Kênh `email` và `zalo` (thường không có link công khai) được bỏ trống link, nhưng khi đó bắt buộc ghi chú mô tả bằng chứng; ghi chú vào event. Thiếu cả hai: `missing_url`. Hàm thuần `urlRequired(kind)` ở `src/domain/workflow.ts`.
- Rời `planned` thì phải có người được giao (`missing_assignee`), trừ khi huỷ hoặc admin ghi nhận đã đăng (lối tắt trên; `published_by_id` vẫn ghi ai ghi nhận, báo cáo tuần xếp bài vào dòng "chưa giao"). Editor chỉ ghi nhận bài được giao cho mình.
- Editor chỉ sửa bài được giao cho mình và chỉ `caption`, `media`; không sửa sau khi `approved`, `published`, `cancelled`. Editor sửa khi `in_review` cũng không được (đang chờ duyệt). Admin sửa mọi trường khi chưa `published`/`cancelled`. Admin sửa caption hoặc media của bài `approved` không làm mất duyệt.
- Mọi thành viên đăng nhập đều XEM được mọi bài.
- Khôi phục bài huỷ (`cancelled → planned`) xoá ghi chú yêu cầu sửa cũ.
- Khoá lạc quan: mọi lệnh ghi lên bài nhận `version`; lệch thì `conflict`. Form cài đặt kênh/thành viên gửi `patch` (chỉ trường đổi) và `expected` (giá trị đã thấy cho các trường đó); lệch dưới khoá thì `conflict`. Mở lại tuần đã chốt gửi `closedAt` đã thấy; lệch thì `conflict`. Mỗi lệnh ghi tăng `version` và thêm dòng `post_event` trong cùng transaction.
- `dueState`: xem `src/domain/types.ts`. Đúng hạn = đăng không muộn hơn hết NGÀY hẹn (giờ VN).
- Mọi đường ghi nhận đã đăng (tay bây giờ, tự động sau này) đi qua một hàm `recordPublished`.
- Tư liệu biến mất khỏi Drive: đánh dấu `missingAt`, không xoá dòng, bài đang dùng hiện cảnh báo.

## Chữ ký hàm (hợp đồng giữa các worker)
```ts
// src/server/session.ts            (worker B)
getActor(): Promise<Actor | null>;            // đọc phiên, tra bảng member theo email, active=false => null
requireActor(): Promise<Actor>;               // chưa đăng nhập => redirect("/login")
requireAdmin(): Promise<Actor>;               // không phải admin => redirect("/")
signOutAction(): Promise<void>;               // server action

// src/server/posts.ts              (worker A) - hàm thường, nhận actor, không đọc cookie
listPosts(f: { from?: Date; to?: Date; channelId?; assigneeId?; status?: PostStatus[]; q?; assetId? }): Promise<PostView[]>; // theo scheduledAt tăng dần
getPost(id): Promise<{ post: PostView; events: PostEventView[]; siblings: PostView[] } | null>;
createPosts(actor, input: { title; brief?; caption?; pillar; product; assigneeId?; assetIds: string[]; targets: { channelId; scheduledAt: string /* ISO */ }[] }): Promise<Result<{ ids: string[] }>>; // language lấy theo kênh
updatePost(actor, id, version, patch): Promise<Result<PostView>>; // title brief caption pillar product language channelId assigneeId scheduledAt assetIds
transitionPost(actor, id, version, to: PostStatus, note?): Promise<Result<PostView>>;
recordPublished(actor, id, version, { url?, publishedAt: string, note?, externalId?, via? }): Promise<Result<PostView>>;
correctPublished(actor, id, version, { url?, publishedAt, note? }): Promise<Result<PostView>>;
revertPublished(actor, id, version, note): Promise<Result<PostView>>; // admin, published → approved
urlRequired(kind): boolean;                        // thuần, src/domain/workflow.ts
allowedTransitions(actor, post): PostStatus[];     // thuần, đặt ở src/domain/workflow.ts
canEdit(actor, post): { any: boolean; fields: string[] };  // thuần, src/domain/workflow.ts

// src/domain/week.ts               (worker A) - thuần
weekStartOf(d: Date): string; addDays(ymd, n): string; weekRange(ymd): { from: Date; to: Date } /* to loại trừ */; vnDate(d): string; vnTime(d): string /* HH:mm */; fromVn(ymd, hhmm): Date; isWeekStart(ymd): boolean;

// src/server/reports.ts            (worker A)
getWeekReport(weekStart, now?): Promise<WeekReport>;
getWeekPostRows(weekStart, now?): Promise<ReportPostRow[]>; // tuần chưa chốt: bài hẹn trong tuần (trừ huỷ) + bài đăng thật trong tuần nhưng hẹn tuần khác (carriedOver), theo scheduledAt
getWeekSnapshot(weekStart, now?): Promise<{ report: WeekReport; posts: ReportPostRow[] }>; // cả hai, đọc nhất quán
getClosedReport(weekStart): Promise<{ weekStart; report: WeekReport; posts: ReportPostRow[]; highlights; issues; nextWeek; closedBy; closedAt } | null>; // bản đóng băng; bản chốt dạng cũ cho posts = []
listClosedReports(limit?); closeWeek(actor, weekStart, { highlights?, issues?, nextWeek? }) /* số liệu + danh sách bài đọc trong cùng một snapshot DB */; recloseWeek(actor, weekStart, closedAt: string /* ISO, lần chốt đang thấy */, notes) /* tính lại và ghi đè trong một lệnh; không có thao tác mở lại */;
weekReportCsv(r: WeekReport, rows: ReportPostRow[]): string; // dùng được cho cả tuần sống lẫn tuần đã chốt

// src/server/admin.ts              (worker A)
listChannels(opts?: { activeOnly? }); updateChannel(actor, id, patch, expected); listMembers(opts?); addMember(actor, { email, name, role }); updateMember(actor, id, patch, expected);  // không cho hạ/khoá admin cuối cùng: last_admin

// src/server/actions.ts            (worker A) - "use server", bọc các hàm trên: getActor() + revalidatePath, cùng tên hàm + hậu tố Action, bỏ tham số actor

// src/server/library.ts            (worker B)
listAssets(f: { q?; kind?; folder?; usage?: "unused" | "used"; missing?: boolean; page?; pageSize? }): Promise<{ items: AssetView[]; total: number; folders: string[] }>;
getAssetsByIds(ids): Promise<AssetView[]>;
lastSync(): Promise<{ startedAt; finishedAt; ok; added; updated; missing; error } | null>;
syncDrive(): Promise<Result<{ added; updated; missing }>>; syncDriveAction(): như trên, chỉ admin
driveFolderUrl(): string | null;
// Ảnh: <img src="/api/media/{assetId}?size=thumb|large">; tải file gốc: /api/media/{assetId}/download
```

## Trang
`/` bảng điều hành tuần (`?week=yyyy-MM-dd`) · `/plan` lịch tuần theo ngày và kênh · `/library` kho tư liệu · `/tasks` việc của tôi · `/posts/[id]` chi tiết bài · `/reports`, `/reports/[week]` báo cáo đã chốt, bản in · `/settings/channels`, `/settings/members` (admin) · `/login`.

## Quy ước
- Next.js 16.5: ĐỌC `node_modules/next/dist/docs/` trước khi viết code Next. Drizzle, better-auth: đọc type trong node_modules, đừng nhớ API.
- Câu chữ giao diện nằm trong `src/content/vi.ts`, không viết cứng trong component.
- Dev: `pnpm dev` cổng 3200 (chỉ người điều phối chạy; worker cần thì dùng cổng riêng ghi trong brief và tắt khi xong). DB dev: docker, cổng 5436.
- Không commit, không git reset/checkout/stash, không cài thêm thư viện nếu brief không cho phép. Chỉ sửa file thuộc phần mình. Cần đổi `src/db/schema.ts`, `src/domain/types.ts` thì hỏi người điều phối.
- Lệnh chậm: chạy các phần độc lập song song, mỗi script kiểm tra tối đa khoảng một phút.
