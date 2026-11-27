import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "QuizMaker — 自己的學習節奏",
  description: "建立題庫、小考與每日間隔複習",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}
