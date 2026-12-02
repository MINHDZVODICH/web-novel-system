import { notFound } from "next/navigation";
import { bookPath, bookReference, details, findBook, type Medium } from "@/lib/public-data";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Comments } from "./common";
import { ReviewCard } from "./review-card";
import { LocalPostRoute } from "../member/posts";
export function ReviewPage({ medium, slug, id }: {
    medium: Medium;
    slug: string;
    id: string;
}) {
    if (/^local-\d+$/.test(id) && findBook(medium, slug)) return <LocalPostRoute id={id.slice(6)} expectedScope={`${medium === "novel" ? "/novels" : "/series"}/${slug}`}/>;
    if (!/^\d+$/.test(id)) notFound();
    const book = findBook(medium, slug), review = details[medium + ":" + slug]?.reviews.find(r => String(r.id) === id) || bookReference.reviews.find(r => String(r.id) === id);
    if (!book || !review)
        notFound();
    return <main id="main-content" className="post-page review-page"><h1 className="sr-only">{review.title || "Review"}</h1><nav className="review-navigation"><Link href={bookPath(book) + "?tab=reviews"} className="back-link"><ArrowLeft size={15}/>{book.title}</Link><Link href={bookPath(book)}>{book.title}<span aria-hidden="true">›</span></Link></nav><ReviewCard review={review} href={bookPath(book)} detail/><section id="review-comments" className="book-discussion review-comments"><Comments items={review.comments || []} total={review.commentCount} bookStyle/></section></main>;
}
