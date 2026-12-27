// Chạy trong container trước khi mở app (Dockerfile gói thành một file): migration, rồi thêm kênh còn thiếu.
// Quản lý không tạo ở đây: ADMIN_EMAILS được tạo lúc đăng nhập.

import { prepareDatabase } from "./prepare-database";

export { prepareDatabase };

// Đặt trong Dockerfile lúc gói file; nhờ vậy test import được mà không tự chạy.
declare const RUN_ON_START: boolean | undefined;
if (typeof RUN_ON_START !== "undefined" && RUN_ON_START) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Thiếu DATABASE_URL");
  const { channelsAdded } = await prepareDatabase(url);
  console.log(`Cơ sở dữ liệu sẵn sàng: thêm ${channelsAdded} kênh.`);
}
