import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import SiteNav from "@/components/SiteNav";
const geistSans = localFont({ src: "./fonts/GeistVF.woff", variable: "--font-geist-sans", weight: "100 900" });
const geistMono = localFont({ src: "./fonts/GeistMonoVF.woff", variable: "--font-geist-mono", weight: "100 900" });
export const metadata: Metadata = {
  title: "Morimens Team Builder",
  description:
    "Build Morimens teams from the characters you own, with wheel, covenant and posse recommendations. Unofficial fan tool.",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (<html lang="ko"><body className={`${geistSans.variable} ${geistMono.variable} antialiased`}><SiteNav />{children}</body></html>);
}