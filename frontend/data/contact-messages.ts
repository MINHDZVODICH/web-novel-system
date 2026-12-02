import type { ContactMessage } from "@/lib/contact";

export const sampleContacts: ContactMessage[] = [
  {
    id: "sample-contact-1", name: "Olivia Tran", email: "olivia@example.com",
    subject: "[Sample] Unable to reset my password",
    message: "I requested a password reset but have not received an email.\n\nCould you check whether my account email is correct and help me regain access?",
    createdAt: "2026-10-18T09:25:00Z", status: "new", note: "",
  },
  {
    id: "sample-contact-2", name: "James Lee", email: "james@example.com",
    subject: "[Sample] Update my account email",
    message: "I no longer have access to the email linked to my account. Please let me know what information is needed to verify ownership and change it.",
    createdAt: "2026-10-18T08:10:00Z", status: "in_progress",
    note: "Checking the account details before confirming the email change.",
  },
  {
    id: "sample-contact-3", name: "Amina Nguyen", email: "amina@example.com",
    subject: "[Sample] Remove personal information",
    message: "An old profile description includes personal information that I would like removed. Could you explain the process for requesting its removal?",
    createdAt: "2026-10-17T16:40:00Z", status: "new", note: "",
  },
  {
    id: "sample-contact-4", name: "", email: "",
    subject: "[Sample] Question about account deletion",
    message: "If I delete my account, what happens to my reading history, bookmarks, and comments? I would like to understand the available options before proceeding.",
    createdAt: "2026-10-17T11:00:00Z", status: "in_progress",
    note: "Reviewing the account deletion options and data-retention information.",
  },
  {
    id: "sample-contact-5", name: "Daniel Park", email: "daniel@example.com",
    subject: "[Sample] Attribution inquiry",
    message: "I noticed an illustration in the catalog that may be missing an attribution. Please review the credit information associated with the image.",
    createdAt: "2026-10-16T14:15:00Z", status: "resolved",
    note: "Reviewed the sample request and recorded the attribution correction.",
  },
];
