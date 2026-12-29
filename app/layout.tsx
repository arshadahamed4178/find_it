import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Tamil } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const tamil = Noto_Sans_Tamil({
  variable: "--font-tamil",
  subsets: ["tamil"],
  preload: false,
});

export const metadata: Metadata = {
  title: "Find It",
  description:
    "Lost something? A voice agent asks the places along your route.",
};

export const viewport: Viewport = { themeColor: "#0f1428" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${tamil.variable} antialiased`}
    >
      <body>{children}</body>
    </html>
  );
}
