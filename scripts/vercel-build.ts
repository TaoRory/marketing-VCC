// Chạy trước `next build` trên Vercel. Chỉ bản production được đổi cơ sở dữ liệu; bản xem thử (preview) bỏ qua.
// Migration cần kết nối thẳng, không qua pooler, nên ưu tiên địa chỉ "unpooled" mà Neon tự thêm vào dự án.

import { prepareDatabase } from "./prepare-database";

async function main() {
  if (process.env.VERCEL_ENV !== "production") {
    console.log("Không phải bản production: bỏ qua bước cập nhật cơ sở dữ liệu.");
    return;
  }
  const missing = ["DATABASE_URL", "APP_URL", "BETTER_AUTH_SECRET", "ADMIN_EMAILS", "CRON_SECRET"].filter((k) => !process.env[k]?.trim());
  if (missing.length) {
    throw new Error(`Thiếu biến môi trường trên Vercel: ${missing.join(", ")}. Xem docs/SETUP.md, phần 3 và 4.`);
  }
  const url = process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL!;
  const { channelsAdded } = await prepareDatabase(url);
  console.log(`Cơ sở dữ liệu sẵn sàng: thêm ${channelsAdded} kênh.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
