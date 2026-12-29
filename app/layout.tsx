import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Noto_Sans_Tamil } from "next/font/google";
import "./globals.css";

const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});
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
      suppressHydrationWarning // browsers add their own tags to the page
      lang="en"
      className={`${plex.variable} ${tamil.variable} antialiased`}
    >
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
