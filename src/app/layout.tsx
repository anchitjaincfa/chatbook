import type { Metadata } from "next";
import { Geist, Geist_Mono, Fraunces } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const bookSerif = Fraunces({
  variable: "--font-book-serif",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: "ChatBook — turn a group chat into a book",
  description:
    "ChatBook reads years of a group chat and finds the ~100 pages worth keeping — chapters, quotes, and verified callbacks, built into a real hardcover.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${bookSerif.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <header className="border-b border-paper-border">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
            <Link href="/" className="font-serif-display text-xl font-medium tracking-tight">
              ChatBook
            </Link>
            <nav className="flex items-center gap-6 text-sm text-muted">
              <Link href="/sample" className="hover:text-foreground transition-colors">
                See a sample book
              </Link>
              <Link href="/create" className="hover:text-foreground transition-colors">
                Make your own
              </Link>
              <Link href="/data-flow" className="hover:text-foreground transition-colors">
                How your data is handled
              </Link>
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-paper-border mt-16">
          <div className="mx-auto max-w-5xl px-6 py-8 text-sm text-muted flex flex-wrap items-center justify-between gap-4">
            <p>ChatBook — a pilot. Not a company yet, just a genuinely working demo.</p>
            <div className="flex gap-5">
              <Link href="/terms" className="hover:text-foreground transition-colors">Terms</Link>
              <Link href="/privacy" className="hover:text-foreground transition-colors">Privacy</Link>
              <Link href="/data-flow" className="hover:text-foreground transition-colors">Data handling</Link>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
