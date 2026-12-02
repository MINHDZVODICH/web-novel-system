import Link from "next/link";
export default function NotFound() { return <main className="main" id="main-content"><div className="empty-panel"><p>404</p><h1>Not Found</h1><p>This page is not part of the captured catalog.</p><Link href="/" className="button primary">Go home</Link></div></main>; }
