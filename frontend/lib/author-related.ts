// Server database cascades and APIs now govern cross-domain relationships.
// Cross-domain localStorage deletion/rollback across other users' browser keys has been removed.

type Store = {
  books: {
    id: string;
    title: string;
    author: string;
    visibility?: string;
    status?: string;
    locked?: boolean;
    chapters: {
      id: string;
      number: number;
      title: string;
      state: string;
      notifyFollowers?: boolean;
      notified?: boolean;
      publishedVersion?: { number: number; title: string };
    }[];
  }[];
};

export function commitAuthorData(
  _key: string,
  _raw: string,
  _before: Store,
  _after: Store,
) {
  // No-op: Backend relations and PG transactions are authoritative.
  // Foreign browser keys and member records are never mutated client-side.
}
