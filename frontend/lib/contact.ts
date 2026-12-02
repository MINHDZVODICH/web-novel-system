import { readAccount } from "@/lib/local-account";
import { sampleContacts } from "@/data/contact-messages";
import { reviewStatuses } from "@/lib/review-status";

export const contactStorageKey = "chikari-contact-messages";
export const contactStatuses = reviewStatuses;
export type ContactStatus = keyof typeof contactStatuses;
export type ContactSubmission = { name: string; email: string; subject: string; message: string };
export type ContactMessage = ContactSubmission & { id: string; createdAt: string; status: ContactStatus; note: string };

function validSubmission(value: unknown): value is ContactSubmission {
  if (!value || typeof value !== "object") return false;
  const fields = value as Record<string, unknown>;
  return typeof fields.name === "string" && fields.name.length <= 100 && typeof fields.email === "string" && fields.email.length <= 254 &&
    (!fields.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) && typeof fields.subject === "string" && fields.subject.length <= 200 &&
    typeof fields.message === "string" && fields.message.trim().length > 0 && fields.message.length <= 5000;
}

export function readContacts(): ContactMessage[] {
  const raw = localStorage.getItem(contactStorageKey);
  if (raw === null) return sampleContacts;
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value) || !value.every(item => validSubmission(item) &&
    "id" in item && typeof item.id === "string" && item.id.length > 0 && item.id.length <= 100 &&
    "createdAt" in item && typeof item.createdAt === "string" && Number.isFinite(Date.parse(item.createdAt)) &&
    "status" in item && typeof item.status === "string" && Object.hasOwn(contactStatuses, item.status) &&
    "note" in item && typeof item.note === "string" && item.note.length <= 4000
  )) throw Error("Saved contact messages could not be read.");
  return [...value, ...sampleContacts.filter(sample => !value.some(message => message.id === sample.id))];
}

// shortcut: submissions are stored in this browser only; use a server inbox when connecting real contact delivery.
export function submitContact(input: ContactSubmission) {
  if (!validSubmission(input)) throw Error("Enter a message of up to 5,000 characters and a valid email if provided.");
  const messages = readContacts();
  const message: ContactMessage = { name: input.name.trim(), email: input.email.trim(), subject: input.subject.trim(), message: input.message.trim(), id: crypto.randomUUID(), createdAt: new Date().toISOString(), status: "new", note: "" };
  localStorage.setItem(contactStorageKey, JSON.stringify([message, ...messages]));
  window.dispatchEvent(new Event("chikari-contact"));
}

export function updateContactReview(id: string, status: ContactStatus, note: string): ContactMessage[] {
  if (readAccount()?.role !== "admin") throw Error("Sign in as an administrator to handle contact messages.");
  if (!Object.hasOwn(contactStatuses, status) || typeof note !== "string" || note.length > 4000) throw Error("Choose a valid status and keep the note under 4,000 characters.");
  const messages = readContacts();
  if (!messages.some(message => message.id === id)) throw Error("This contact message is no longer available.");
  const next = messages.map(message => message.id === id ? { ...message, status, note } : message);
  localStorage.setItem(contactStorageKey, JSON.stringify(next));
  window.dispatchEvent(new Event("chikari-contact"));
  return next;
}
