export type ContentRating = "safe" | "mature";
export type StoryMedium = "novel";
export type StoryType = "novel";
export const WORK_LANGUAGES = [
  "Vietnamese",
  "English",
  "Chinese (Simplified)",
  "Japanese",
  "Korean",
] as const;
export type WorkLanguage = (typeof WORK_LANGUAGES)[number];

export type Taxonomy = {
  id: string;
  kind: "genre" | "tag" | "warning";
  slug: string;
  name: string;
  minimumContentRating: ContentRating;
};

export type PolicyBlock = {
  tag: string;
  text?: string;
  items?: string[];
};

export type PolicyDocument = {
  slug: string;
  version: number;
  blocks: PolicyBlock[];
  updatedAt: string;
};

export type AuthorRestriction = {
  kind: "none" | "temporary" | "permanent";
  endsAt: string | null;
};

export type AuthorCapabilities = {
  canAuthor: boolean;
  canCreateWork: boolean;
  canEditWork: boolean;
  authorRestriction: AuthorRestriction;
};

export type AuthUser = {
  id: string;
  username: string;
  displayName: string;
  penName: string | null;
  bio: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  email: string;
  role: "member" | "admin";
  status: "active" | "suspended" | "banned";
  version: number;
  statistics: {
    publishedWorks?: number;
    publishedChapters?: number;
  };
  canAuthor: boolean;
  canCreateWork: boolean;
  canEditWork: boolean;
  authorRestriction: AuthorRestriction;
};

export type OwnedWork = {
  id: string;
  slug: string;
  title: string;
  synopsis: string;
  medium: StoryMedium;
  type: string;
  language: WorkLanguage;
  releaseYear: number | null;
  owner: {
    id: string;
    username: string;
    displayName: string;
    penName: string | null;
    bio: string;
    avatarUrl: string | null;
    bannerUrl: string | null;
    canAuthor: boolean;
    statistics: {
      publishedWorks: number;
      publishedChapters: number;
    };
  } | null;
  authors: {
    id: string;
    slug: string;
    name: string;
    bio: string;
    userId: string;
    canFollow: boolean;
    publishedWorks: number;
    publishedChapters: number;
  }[];
  coverUrl: string | null;
  coverId: string;
  genres: Taxonomy[];
  tags: Taxonomy[];
  warnings: Taxonomy[];
  status: "draft" | "releasing" | "hiatus" | "completed";
  publishedChapterCount: number;
  rating: number | null;
  bookmarkCount: number;
  createdAt: string;
  updatedAt: string;
  visibility: "private" | "public" | "hidden";
  locked: boolean;
  creationComplete: boolean;
  version: number;
  contentRating: ContentRating;
  firstPublishedAt: string | null;
  declaredContentRating: ContentRating;
  canEditWork: boolean;
};

export type CreateNovelInput = {
  title: string;
  synopsis: string;
  medium: "novel";
  language?: WorkLanguage;
  coverId: string;
  genreIds: string[];
  warningIds: string[];
  declaredContentRating: ContentRating;
};

export type CreateNovelResult = {
  work: OwnedWork;
  warnings: "DUPLICATE_TITLE"[];
};

export type UpdateWorkDetailsInput = {
  expectedVersion: number;
  title?: string;
  synopsis?: string;
  language?: WorkLanguage;
  coverId?: string;
  genreIds?: string[];
  warningIds?: string[];
  declaredContentRating?: ContentRating;
};

export type WorkStatistics = {
  workId: string;
  title: string;
  totalChapters: number;
  publishedChapters: number;
  draftChapters: number;
  scheduledChapters: number;
  medium: "novel";
  manuscriptCharacters: number;
  manuscriptPages: null;
  manuscriptBytes: null;
};
