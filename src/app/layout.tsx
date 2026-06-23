import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Basic Video Call Room",
  description: "A small 4-person video room built with Next.js and WebRTC.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
