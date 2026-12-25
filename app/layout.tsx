import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "Creative Agent", description: "Make images and videos by chatting" };
export const viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
