import './globals.css';

export const metadata = {
  title: 'Sales Assistant - AI Sales Call Intelligence Platform',
  description: 'AI sales call intelligence platform for recording, transcribing, analyzing, and syncing calls.'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="dark">{children}</body>
    </html>
  );
}