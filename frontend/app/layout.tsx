import type { Metadata } from "next";
import Script from "next/script";
import { SiteShell } from "@/components/site-shell";
import { readerBootstrap, themeBootstrap } from "@/lib/theme";
import "./theme.css";
import "./globals.css";
import "./public.css";
import "./member.css";
import "./name-fonts.css";
export const metadata: Metadata = {
    title: { default: "NovelVerse", template: "%s · NovelVerse" },
    description: "Discover and read novels, manga, manhwa and manhua on NovelVerse.",
    applicationName: "NovelVerse",
    icons: { icon: "/assets/novelverse.svg" },
};
export default function RootLayout({ children }: {
    children: React.ReactNode;
}) {
    return (
        <html lang="en" data-theme="light" data-scroll-behavior="smooth" suppressHydrationWarning>
            <body>
                <Script id="appearance-bootstrap" strategy="beforeInteractive">
                    {themeBootstrap + readerBootstrap}
                </Script>
                <SiteShell>{children}</SiteShell>
            </body>
        </html>
    );
}
