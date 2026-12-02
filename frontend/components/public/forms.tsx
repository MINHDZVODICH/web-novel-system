"use client";
import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import { publicWorkToSeries, searchPublicWorks, type PublicWork } from "@/features/catalog/public-catalog-adapter";
import { SeriesCard } from "../shelves";
import { submitContact } from "@/lib/contact";
import { useLocalAccount } from "@/lib/local-account";
import { useMember } from "../member/member-provider";
export function ContactView() {
  const [feedback, setFeedback] = useState("");
  const [message, setMessage] = useState("");
  return <main id="main-content" className="form-page"><h1>Contact us</h1><p className="muted">For account issues, takedown requests, and anything else that doesn&apos;t belong in public.</p>
    <p className="muted">Local demo: messages are saved in this browser for the admin Contact inbox. No email is sent.</p>
    <form className="public-form" onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const fields = new FormData(form);
      try {
        submitContact({ name: String(fields.get("name") || ""), email: String(fields.get("email") || ""), subject: String(fields.get("subject") || ""), message });
        form.reset(); setMessage("");
        setFeedback("Message saved to the admin Contact inbox on this browser. No email was sent.");
      } catch { setFeedback("Could not save your message. Your text is still here; check browser storage and try again."); }
    }}>
      <label>Name (optional)<input name="name" autoComplete="name" maxLength={100}/></label>
      <label>Email (optional)<input type="email" name="email" autoComplete="email" maxLength={254} placeholder="so we can reply"/></label>
      <label>Subject (optional)<input name="subject" maxLength={200}/></label>
      <label>Message<textarea name="message" value={message} onChange={event => setMessage(event.target.value)} required minLength={1} maxLength={5000} rows={7}/></label>
      <button className="button primary" type="submit" disabled={!message.trim()}>Send message</button>
      {feedback && <p role="status" className="form-feedback">{feedback}</p>}
    </form>
  </main>;
}
export function ResetPasswordView() { const [feedback, setFeedback] = useState(""); return <main id="main-content" className="reset-page"><Link href="/" className="logo">Novel<span>Verse</span></Link><h1>Reset your password</h1><p className="muted">Enter your account email and we&apos;ll send you a reset link.</p><form className="public-form" onSubmit={e => { e.preventDefault(); setFeedback("This is a frontend preview. No email has been sent; password reset requires an authentication backend."); }}><label>Email<input type="email" name="email" required autoComplete="email"/></label><button className="button primary" type="submit">Send reset link</button>{feedback && <p role="status" className="form-feedback">{feedback}</p>}</form><p className="auth-footnote">Remembered it? <Link href="/login">Log in</Link></p></main>; }
export function RequestView() { const {user}=useLocalAccount(); const member=useMember(); const [feedback,setFeedback]=useState(""); const [query, setQuery] = useState(""), [searched, setSearched] = useState(false); const [results, setResults] = useState<PublicWork[]>([]);
  const [loading, setLoading] = useState(false), [error, setError] = useState(false);
  const [completedQuery, setCompletedQuery] = useState("");
  async function search(title: string) {
    setLoading(true);
    setError(false);
    setSearched(false);
    try {
      const {items} = await searchPublicWorks({q: title, limit: 12});
      setResults(items);
      setCompletedQuery(title);
      setSearched(true);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  } return <main id="main-content" className="form-page request-page"><h1>Request a series</h1><p className="muted">Search for the novel you want. Requesting it will add it to the queue (pending staff approval)</p><p>This form adds new series only.</p><form className="request-search" onSubmit={e => { e.preventDefault(); void search(query.trim()); }}><input aria-label="Novel title" placeholder="Novel title" value={query} onChange={e => { setQuery(e.target.value); setSearched(false); setError(false); }} maxLength={100} required/><button className="button primary" disabled={loading || !query.trim()}><Search size={16}/>Search</button></form><p className="muted small-copy">Try the original title or the English one, whichever you know it by.</p>{loading && <p role="status">Searching novels…</p>}{error && <p role="alert">Could not search the catalog.</p>}{searched && query.trim() === completedQuery && (results.length ? <section className="request-results"><h2>Already in the catalog</h2><div className="shelf-grid">{results.map(b => <SeriesCard key={b.id} series={publicWorkToSeries(b)}/>)}</div></section> : <div className="empty-panel"><h2>No matching novel in the catalog</h2>{user ? <><p>Request a title for the local approval queue.</p><button className="button primary" disabled={member.data.requests.includes(query.trim())} onClick={()=>{if(member.update(d=>({...d,requests:[...d.requests,query.trim()]})))setFeedback("Request added to the local queue. Staff have not been contacted.");}}>{member.data.requests.includes(query.trim())?"Requested":"Request this series"}</button><p role="status">{feedback}</p></> : <><p>Sign in to request a new title.</p><Link href="/login" className="button primary">Log in</Link></>}</div>)}</main>; }
