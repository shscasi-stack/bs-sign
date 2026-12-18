import type { Metadata } from "next";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { FloatingCTA } from "@/components/layout/FloatingCTA";
import { MotionRoot } from "@/components/motion/MotionRoot";
import { PhotoZoomProvider } from "@/components/photo/PhotoZoom";
import "./globals.css";

/**
 * Noto Sans KR is loaded by the visitor's browser from Google Fonts, not with next/font.
 * next/font/google downloads the font while building, and on Vercel's build machines
 * (outside Korea) that download broke the build in Dec 2026 ("next/font/google queries
 * have exactly one entry"), so the font must not be a build-time dependency.
 */
const NOTO_SANS_KR_CSS =
  "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&display=swap";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.bs-sign.com"),
  title: "백송사인 | 고무스카시·아크릴·포맥스·LED 네온 제작",
  description:
    "광고사와 간판업체를 위한 사인물 제작·가공 전문업체 백송사인. 고무스카시, 아크릴 가공, 포맥스 가공, 포맥스 돔보, LED 네온 제작과 전국 출고를 지원합니다.",
  verification: {
    other: {
      "naver-site-verification": "61e23bc9e7db05b1ff1d694a7e1ec42809c72082",
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      className="h-full antialiased"
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={NOTO_SANS_KR_CSS} />
      </head>
      <body className="min-h-full flex flex-col">
        <MotionRoot>
          <PhotoZoomProvider>
            <Header />
            {children}
            <Footer />
            <FloatingCTA />
          </PhotoZoomProvider>
        </MotionRoot>
      </body>
    </html>
  );
}
