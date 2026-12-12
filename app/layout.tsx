import type { Metadata } from "next";
import { BIZ_UDPGothic, Zen_Maru_Gothic } from "next/font/google";
import "./globals.css";

const zenMaru = Zen_Maru_Gothic({
  weight: ["500", "700", "900"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-display",
});

const bizUdp = BIZ_UDPGothic({
  weight: ["400", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-body",
});

export const metadata: Metadata = {
  icons: { icon: "/images/milife-favicon.png" },
  title: "ミライフ | ME LIFE",
  description:
    "何歳からでも、新しい未来へ挑戦できる人生アップデート空間。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className={`${zenMaru.variable} ${bizUdp.variable}`}>
      <body>{children}</body>
    </html>
  );
}
