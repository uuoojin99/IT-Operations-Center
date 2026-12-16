import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'IT 도움 요청',
  description: '사내 IT 요청 접수·처리 서비스',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
