"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownUp, Check, Search, SlidersHorizontal, X } from "lucide-react";
import { usePreferences } from "../preferences";
import { SeriesCard } from "../shelves";
import { FilterPicker } from "./filter-picker";
import { WORK_LANGUAGES } from "@/features/author/models";
import {
  fetchTaxonomies,
  publicWorkToSeries,
  searchPublicWorks,
  type PublicWorkTaxonomy,
} from "@/features/catalog/public-catalog-adapter";
import type { Series } from "@/lib/catalog";

const sorts = [
  ["trending", "Trending"],
  ["popular", "Popularity"],
  ["top_rated", "Top Rated"],
  ["updated", "Recently Updated"],
  ["added", "Recently Added"],
  ["most_bookmarked", "Most Bookmarked"],
  ["random", "Random"],
  ["bingeable", "Complete & Bingeable"],
];

export function SearchView() {
  return <SearchResults />;
}

function SearchResults() {
  const routeParams = useSearchParams();
  const router = useRouter();
  const preferences = usePreferences();

  const [queryString, setQueryString] = useState(routeParams.toString());
  useEffect(() => {
    setQueryString(window.location.search.slice(1));
  }, [routeParams]);

  const params = new URLSearchParams(queryString);
  const medium = "novel";

  const query = params.get("q") || "";
  const selectedGenres = params.getAll("genre");
  const selectedTags = params.getAll("tag");
  const selectedLanguages = params.getAll("language");
  const statuses = params.getAll("status");
  const more = params.get("more") === "1";
  const minChapters = params.get("minChapters") || "";
  const year = params.get("year") || "";
  const sort = params.get("sort") || "popular";
  const requestedLimit = Number(params.get("limit"));
  const visible = Number.isFinite(requestedLimit)
    ? Math.max(36, Math.min(100, Math.floor(requestedLimit)))
    : 36;

  const [genreList, setGenreList] = useState<PublicWorkTaxonomy[]>([]);
  const [tagList, setTagList] = useState<PublicWorkTaxonomy[]>([]);
  const [results, setResults] = useState<Series[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [hasNext, setHasNext] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    let active = true;
    Promise.all([fetchTaxonomies("genre"), fetchTaxonomies("tag")])
      .then(([g, t]) => {
        if (!active) return;
        setGenreList(g);
        setTagList(t);
      })
      .catch(() => {
        /* Filters remain functional without preloaded taxonomy names */
      });
    return () => {
      active = false;
    };
  }, []);

  function replaceParams(change: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(window.location.search);
    next.set("medium", medium);
    next.delete("type");
    change(next);
    setQueryString(next.toString());
    window.history.replaceState(null, "", "/search?" + next.toString());
  }

  function setValue(key: string, value: string, resetLimit = true) {
    replaceParams((next) => {
      if (value) next.set(key, value);
      else next.delete(key);
      if (resetLimit) next.delete("limit");
    });
  }

  function setValues(key: string, values: string[]) {
    replaceParams((next) => {
      next.delete(key);
      values.forEach((value) => next.append(key, value));
      next.delete("limit");
    });
  }

  const setQuery = (value: string) => setValue("q", value);
  const setGenres = (values: string[]) => setValues("genre", values);
  const setTags = (values: string[]) => setValues("tag", values);
  const setLanguages = (values: string[]) => setValues("language", values);
  const setStatuses = (values: string[]) => setValues("status", values);
  const setMinChapters = (value: string) => setValue("minChapters", value);
  const setYear = (value: string) => setValue("year", value);
  const setMore = (value: boolean) => setValue("more", value ? "1" : "", false);
  const setVisible = (value: number) =>
    setValue("limit", value > 36 ? String(Math.min(100, value)) : "", false);

  const apiSort =
    sort === "popular"
      ? "popularity"
      : (sort as
          | "trending"
          | "popularity"
          | "top_rated"
          | "updated"
          | "added"
          | "most_bookmarked"
          | "random"
          | "bingeable");

  const resolvedGenreIds = useMemo(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return selectedGenres
      .map((val) => {
        if (uuidRegex.test(val)) return val.toLowerCase();
        const found = genreList.find(
          (g) => g.slug.toLowerCase() === val.toLowerCase(),
        );
        return found?.id || null;
      })
      .filter((id): id is string => !!id);
  }, [selectedGenres, genreList]);

  const resolvedTagIds = useMemo(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return selectedTags
      .map((val) => {
        if (uuidRegex.test(val)) return val.toLowerCase();
        const found = tagList.find(
          (t) =>
            t.slug.toLowerCase() === val.toLowerCase() ||
            t.name.toLowerCase() === val.toLowerCase(),
        );
        return found?.id || null;
      })
      .filter((id): id is string => !!id);
  }, [selectedTags, tagList]);

  const contentMode = preferences.discovery.ratings.some((r) => r !== "safe")
    ? "all"
    : "safe";

  useEffect(() => {
    setPage(1);
  }, [
    query,
    medium,
    JSON.stringify(resolvedGenreIds),
    JSON.stringify(resolvedTagIds),
    JSON.stringify(selectedLanguages),
    JSON.stringify(statuses),
    year,
    minChapters,
    apiSort,
    contentMode,
  ]);

  useEffect(() => {
    // Wait for taxonomy lookup if genre/tag slugs were passed via URL
    if (
      (selectedGenres.length > 0 && genreList.length === 0) ||
      (selectedTags.length > 0 && tagList.length === 0)
    ) {
      return;
    }

    let active = true;
    if (page === 1) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }
    setError("");

    const validStatuses = statuses.filter((s) =>
      ["releasing", "hiatus", "completed"].includes(s),
    );

    searchPublicWorks({
      q: query.trim() || undefined,
      medium,
      genreId: resolvedGenreIds.length ? resolvedGenreIds : undefined,
      tagId: resolvedTagIds.length ? resolvedTagIds : undefined,
      language: selectedLanguages.length ? selectedLanguages : undefined,
      status: validStatuses.length ? (validStatuses as string[]) : undefined,
      year: year ? Number(year) : undefined,
      minChapters: minChapters ? Number(minChapters) : undefined,
      sort: apiSort,
      contentMode,
      limit: 36,
      page,
    })
      .then((data) => {
        if (!active) return;
        const series = data.items.map(publicWorkToSeries);
        setResults((prev) => (page === 1 ? series : [...prev, ...series]));
        setTotalCount(data.total);
        setHasNext(data.hasNext);
      })
      .catch((err: any) => {
        if (active) {
          if (page === 1) {
            setResults([]);
            setTotalCount(0);
            setHasNext(false);
          }
          setError(err?.message || "Catalog service is currently unavailable.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setLoadingMore(false);
        }
      });

    return () => {
      active = false;
    };
  }, [
    query,
    medium,
    JSON.stringify(resolvedGenreIds),
    JSON.stringify(resolvedTagIds),
    genreList.length,
    tagList.length,
    JSON.stringify(selectedLanguages),
    JSON.stringify(statuses),
    year,
    minChapters,
    apiSort,
    contentMode,
    page,
  ]);

  function navigate(nextSort: string) {
    const next = new URLSearchParams(window.location.search);
    next.set("sort", nextSort);
    next.set("medium", medium);
    next.delete("type");
    next.delete("limit");
    const href = "/search?" + next.toString();
    if (href !== window.location.pathname + window.location.search) {
      router.push(href, { scroll: false });
    }
  }

  function clear() {
    replaceParams((next) => {
      for (const key of [
        "q",
        "genre",
        "tag",
        "type",
        "status",
        "language",
        "minChapters",
        "year",
        "limit",
      ])
        next.delete(key);
    });
  }

  const hasFilters = !!(
    query.trim() ||
    selectedGenres.length ||
    selectedTags.length ||
    selectedLanguages.length ||
    statuses.length ||
    minChapters ||
    year
  );

  const chips = [
    ...(query.trim()
      ? [{ label: `Search: ${query.trim()}`, remove: () => setQuery("") }]
      : []),
    ...selectedGenres.map((value) => ({
      label: `Genre: ${genreList.find((g) => g.slug === value || g.id === value)?.name || value}`,
      remove: () => setGenres(selectedGenres.filter((g) => g !== value)),
    })),
    ...selectedTags.map((value) => ({
      label: `Tag: ${tagList.find((t) => t.slug === value || t.id === value)?.name || value}`,
      remove: () => setTags(selectedTags.filter((t) => t !== value)),
    })),
    ...selectedLanguages.map((value) => ({
      label: `Language: ${WORK_LANGUAGES.find((l) => l.toLowerCase() === value.toLowerCase()) || value}`,
      remove: () =>
        setLanguages(selectedLanguages.filter((l) => l !== value)),
    })),
    ...statuses.map((value) => ({
      label: `Status: ${value}`,
      remove: () => setStatuses(statuses.filter((s) => s !== value)),
    })),
    ...(minChapters
      ? [
          {
            label: `Min ${minChapters} chapters`,
            remove: () => setMinChapters(""),
          },
        ]
      : []),
    ...(year ? [{ label: `Year: ${year}`, remove: () => setYear("") }] : []),
  ];

  return (
    <main id="main-content" className="catalog-page">
      <h1 className="sr-only">Search</h1>
      <form
        className="catalog-filter-bar novel-search-filters"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(sort);
        }}
      >
        <div className="catalog-field search-field">
          <label htmlFor="catalog-query">Search</label>
          <div className="browse-search">
            <Search size={17} />
            <input
              id="catalog-query"
              aria-label="Search titles"
              placeholder="Search novels…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisible(36);
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>
        <div className="catalog-field genre-field">
          <label>Genres</label>
          <FilterPicker
            label="Genres"
            options={genreList.map((g) => ({
              value: g.slug,
              label: g.name,
            }))}
            value={selectedGenres}
            onChange={setGenres}
            wide
          />
        </div>
        <div className="catalog-field secondary-filter tag-field">
          <label>Tags</label>
          <FilterPicker
            label="Tags"
            options={tagList.slice(0, 300).map((t) => ({
              value: t.slug,
              label: t.name,
            }))}
            value={selectedTags}
            onChange={setTags}
            wide
          />
        </div>
        <div className="catalog-field secondary-filter language-field">
          <label>Language</label>
          <FilterPicker
            label="Languages"
            options={WORK_LANGUAGES.map((lang) => ({
              value: lang.toLowerCase(),
              label: lang,
            }))}
            value={selectedLanguages.map((v) => v.toLowerCase())}
            onChange={setLanguages}
          />
        </div>
        <div className="catalog-field secondary-filter status-field">
          <label>Publishing Status</label>
          <FilterPicker
            label="Statuses"
            options={["releasing", "completed", "hiatus"].map((t) => ({
              value: t,
              label: t[0].toUpperCase() + t.slice(1),
            }))}
            value={statuses}
            onChange={setStatuses}
          />
        </div>
        <button
          type="button"
          className={`icon-button more-filters-button ${more ? "active" : ""}`}
          aria-label="More filters"
          aria-expanded={more}
          onClick={() => setMore(!more)}
        >
          <SlidersHorizontal size={18} />
        </button>
        {more && (
          <div className="more-filter-fields">
            <label>
              Year
              <input
                type="number"
                aria-label="Publication year"
                min="1900"
                max="2030"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="Any"
              />
            </label>
            <label>
              Minimum Chapters
              <input
                type="number"
                aria-label="Minimum chapters"
                min="0"
                value={minChapters}
                onChange={(e) => setMinChapters(e.target.value)}
                placeholder="Any"
              />
            </label>
            <div className="mobile-extra-types">
              <FilterPicker
                label="Languages"
                options={WORK_LANGUAGES.map((lang) => ({
                  value: lang.toLowerCase(),
                  label: lang,
                }))}
                value={selectedLanguages.map((v) => v.toLowerCase())}
                onChange={setLanguages}
              />
              <FilterPicker
                label="Statuses"
                options={["releasing", "completed", "hiatus"].map((t) => ({
                  value: t,
                  label: t[0].toUpperCase() + t.slice(1),
                }))}
                value={statuses}
                onChange={setStatuses}
              />
            </div>
            <button type="button" className="button secondary" onClick={clear}>
              Clear filters
            </button>
          </div>
        )}
      </form>
      {hasFilters && (
        <div
          className="active-filter-chips"
          role="group"
          aria-label="Active filters"
        >
          {chips.map((chip) => (
            <button
              type="button"
              className="active-chip"
              key={chip.label}
              aria-label={`Remove filter ${chip.label}`}
              onClick={() => {
                chip.remove();
                setVisible(36);
                document.getElementById("catalog-query")?.focus();
              }}
            >
              {chip.label}
              <X size={12} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      <div className="catalog-sort">
        <span aria-live="polite">
          {loading
            ? "Loading…"
            : hasFilters || totalCount > 0
              ? `${totalCount} series in this catalog`
              : ""}
        </span>
        <div className="catalog-sort-picker">
          <button
            type="button"
            className="catalog-sort-trigger"
            popoverTarget="catalog-sort-menu"
            aria-haspopup="menu"
            aria-label={`Sort series: ${sorts.find(([value]) => value === sort)?.[1] || "Popularity"}`}
          >
            {sorts.find(([value]) => value === sort)?.[1] || "Popularity"}
            <ArrowDownUp size={15} />
          </button>
          <div
            id="catalog-sort-menu"
            className="catalog-sort-menu"
            popover="auto"
            role="menu"
            aria-label="Sort series"
            onKeyDown={(event) => {
              if (
                !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
              )
                return;
              event.preventDefault();
              const buttons = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>(
                  "button",
                ),
              );
              const index = buttons.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              const next =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? buttons.length - 1
                    : (index +
                        (event.key === "ArrowDown" ? 1 : -1) +
                        buttons.length) %
                      buttons.length;
              buttons[next]?.focus();
            }}
          >
            {sorts.map(([value, label]) => (
              <button
                type="button"
                role="menuitemradio"
                autoFocus={sort === value}
                aria-checked={sort === value}
                key={value}
                onClick={(event) => {
                  event.currentTarget
                    .closest<HTMLElement>("[popover]")
                    ?.hidePopover();
                  navigate(value);
                }}
              >
                {label}
                {sort === value && <Check size={15} />}
              </button>
            ))}
          </div>
        </div>
      </div>
      {error ? (
        <div className="empty-panel" role="alert">
          <h2>Unable to load catalog</h2>
          <p>{error}</p>
        </div>
      ) : results.length ? (
        <>
          <div className="shelf-grid catalog-results">
            {results.map((s) => (
              <SeriesCard key={s.medium + s.slug} series={s} />
            ))}
          </div>
          {hasNext && (
            <div className="load-more">
              <button
                className="button secondary"
                disabled={loadingMore}
                onClick={() => setPage((p) => p + 1)}
              >
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            </div>
          )}
        </>
      ) : !loading ? (
        <div className="empty-panel">
          <h2>No series found</h2>
          <p>No series match these filters.</p>
          <button className="button secondary" onClick={clear}>
            Clear filters
          </button>
        </div>
      ) : null}
    </main>
  );
}
