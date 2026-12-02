"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useMember, demoFollowers, readImage, type LocalProfile } from "../member/member-provider";
import { ReportAction } from "../member/actions";
import { ProfileStatistics } from "./profile-statistics";
import { ArrowLeft, Ban, Clock3, Flag, List, Pencil, Star, UserPlus, Users } from "lucide-react";
import { compact, connections, findAuthor, leaderboards, people, profile, joyboyProfile, demoProfile, type Person } from "@/lib/public-data";
import { Avatar, Badges, LoginAction, PersonName, RichText, Tabs } from "./common";
import { SeriesCard } from "../shelves";
import { normalizeMediaUrl, publicWorkToSeries, searchPublicWorks, type PublicWork } from "@/features/catalog/public-catalog-adapter";
import { usePreferences } from "../preferences";
import { useLocalAccount } from "@/lib/local-account";
import { customButtonStyle, personNameStyle } from "@/lib/profile-style";
import { isDarkColor } from "@/lib/theme";
import { Dialog } from "../dialog";
import type { components } from "@/shared/api/generated";
import { ApiError, apiRequest } from "@/shared/api/client";
import { sessionClient } from "@/shared/auth/session-client";
import { uploadImage } from "@/features/media/cover";
import { ProfileSocialActions } from "./profile-social-actions";
function PeopleRows({ items, metric = "rep", ranks = false }: {
    items: Person[];
    metric?: string;
    ranks?: boolean;
}) { const [limit, setLimit] = useState(40); return <><ol className="people-rows">{items.slice(0, limit).map((p, i) => <li key={p.username}>{ranks && <span className={`rank rank-${i + 1}`}>{i + 1}</span>}<Link className="people-user" href={`/u/${encodeURIComponent(p.username)}`}><Avatar person={p} size={42}/><div><PersonName person={p} linked={false}/><div className="people-badges"><Badges person={p}/><span className="rep-chip">{metric === "followers" ? `${p.followers ?? 0} followers` : metric === "time" ? `${Math.floor((p.secondsRead ?? 0) / 3600)}h` : compact(p.reputation)}</span></div></div></Link></li>)}</ol>{items.length > limit && <div className="load-more"><button className="button secondary" onClick={() => setLimit(limit + 40)}>Load more</button></div>}</>; }
export function LeaderboardView() { const [tab, setTab] = useState("User reputation"); const [period, setPeriod] = useState("All time"); const metric = tab === "Most Followers" ? "followers" : tab === "Reading time" ? "time" : "rep"; return <section className="leaderboard-existing" aria-label="Community rankings"><h2>Community rankings</h2><p>{metric === "rep" ? "Reputation is calculated based on upvotes and downvotes." : metric === "followers" ? "Ranked by number of followers." : "Ranked by time spent reading."}</p><Tabs label="Leaderboard metric" value={tab} options={["User reputation", "Most Followers", "Reading time"]} icons={{"User reputation": <Star size={16} aria-hidden="true"/>, "Most Followers": <Users size={16} aria-hidden="true"/>, "Reading time": <Clock3 size={16} aria-hidden="true"/>}} onChange={setTab}/>{metric === "time" && <Tabs label="Reading time period" value={period} options={["All time", "This month", "This week", "Today"]} onChange={setPeriod}/>}<PeopleRows key={metric} items={leaderboards[metric] || []} metric={metric} ranks/></section>; }
export function ProfileView({ person, localProfile, directoryProfile: initialProfile }: {
    person: Person;
    localProfile?: LocalProfile;
    directoryProfile?: components["schemas"]["PublicUser"] &
        Partial<Pick<components["schemas"]["AdminUser"], "status">>;
}) {
    const member = useMember();
    const { user } = useLocalAccount();
    const [savedProfile, setSavedProfile] = useState<components["schemas"]["AuthUser"]>();
    const directoryProfile = savedProfile ? { ...initialProfile, ...savedProfile } : initialProfile;
    const local = !directoryProfile && (!!localProfile || person.username === member.person.username);
    const profileData = localProfile?.data || member.data;
    const own = Boolean(user && (directoryProfile
      ? user.id === directoryProfile.id
      : localProfile ? user.id === localProfile.id : user.username.toLowerCase() === person.username.toLowerCase()));
    const full = directoryProfile ? null : local ? { ...demoProfile, ...person, bio:profileData.bio, banner:profileData.banner } : [profile,joyboyProfile].find(p=>p.username===person.username)||null;
    const displayPerson = full || person;
    const banner = normalizeMediaUrl(directoryProfile?.bannerUrl) || full?.banner;
    const joined = directoryProfile?.createdAt || full?.joined;
    const profileBio = directoryProfile?.bio ?? full?.bio;
    const [avatarFailed, setAvatarFailed] = useState(false);
    const [editing,setEditing]=useState(false),[bio,setBio]=useState(member.data.bio),[feedback,setFeedback]=useState("");
    const style = directoryProfile ? directoryProfile.profileStyle : local ? profileData.customization : undefined;
    const styledPerson = style ? {
      ...displayPerson,
      color: style.color,
      colors: [],
      font: style.font,
      nameStyle: style.colorStyle,
      shape: style.shape,
      ring: style.ring,
    } : displayPerson;
    const actionStyle = style ? ({
      ...(style.buttonFill ? { "--profile-button-fill": style.buttonFill, "--profile-button-text": isDarkColor(style.buttonFill) ? "#ffffff" : "#111827" } : {}),
      ...(style.buttonOutline ? { "--profile-button-outline": style.buttonOutline } : {}),
    } as CSSProperties) : undefined;
    const [media, setMedia] = useState<"avatar" | "banner" | null>(null);
    const mediaInput = useRef<HTMLInputElement>(null);
    const [saving, setSaving] = useState(false);
    const [nameDraft, setNameDraft] = useState<string | null>(null);
    const [nameError, setNameError] = useState("");
    const displayName = directoryProfile?.displayName?.trim() || displayPerson.username;
    const mediaUrl = media ? (directoryProfile
      ? normalizeMediaUrl(media === "avatar" ? directoryProfile.avatarUrl : directoryProfile.bannerUrl)
      : member.data[media]) : null;
    const displayedAvatar = directoryProfile
      ? normalizeMediaUrl(directoryProfile.avatarUrl)
      : displayPerson.avatar;
    useEffect(() => {
      setAvatarFailed(false);
    }, [displayedAvatar]);
    const avatar = <Avatar
      person={{ ...styledPerson, avatar: avatarFailed ? "" : displayedAvatar }}
      size={112}
      onError={directoryProfile ? () => setAvatarFailed(true) : undefined}
    />;

    async function saveProfile(patch: { displayName?: string; bio?: string; avatarId?: string | null; bannerId?: string | null }) {
      const account = sessionClient.getSnapshot().user;
      const version = savedProfile?.version ?? account?.version;
      if (!own || account?.id !== directoryProfile?.id || version == null) {
        throw new Error("Reload the profile before saving.");
      }
      try {
        const { data } = await apiRequest<components["schemas"]["AuthUser"]>("/me", {
          method: "PATCH", body: { ...patch, expectedVersion: version },
        });
        setSavedProfile(data);
        setAvatarFailed(false);
        void sessionClient.reloadUser();
      } catch (error) {
        if (error instanceof ApiError && error.code === "VERSION_409") {
          const latest = await sessionClient.reloadUser();
          if (latest?.id === account?.id) setSavedProfile(latest ?? undefined);
        }
        throw error;
      }
    }

    async function saveDisplayName() {
      const next = nameDraft?.trim();
      if (!own || !directoryProfile || saving || !next || next.length > 100) return;
      if (next === displayName) {
        setNameDraft(null);
        return;
      }
      setSaving(true);
      setNameError("");
      try {
        await saveProfile({ displayName: next });
        setNameDraft(null);
      } catch (error) {
        setNameError(error instanceof Error ? error.message : "Could not save your display name.");
      } finally {
        setSaving(false);
      }
    }

    async function changeMedia(kind: "avatar" | "banner", file?: File) {
      if (!own || saving) return;
      setSaving(true);
      setFeedback("");
      try {
        if (directoryProfile) {
          const assetId = file ? (await uploadImage(file, kind)).assetId : null;
          await saveProfile(kind === "avatar" ? { avatarId: assetId } : { bannerId: assetId });
        } else {
          const image = file ? await readImage(file) : "";
          member.update(data => ({ ...data, [kind]: image }));
        }
      } catch (error) {
        setFeedback(error instanceof Error ? error.message : "Could not update profile image.");
      } finally {
        setSaving(false);
      }
    }

    async function saveBio() {
      if (!own || saving) return;
      setSaving(true);
      setFeedback("");
      try {
        if (directoryProfile) await saveProfile({ bio: bio.trim() });
        else if (!member.update(data => ({ ...data, bio: bio.trim() }))) return;
        setEditing(false);
      } catch (error) {
        setFeedback(error instanceof Error ? error.message : "Could not save bio.");
      } finally {
        setSaving(false);
      }
    }
    const following=member.data.followed.includes(person.username), blocked=member.data.blocked.includes(person.username);
    if(local && !own && !profileData.visibility["Public profile"]) return <main id="main-content" className="profile-page"><h1>Private profile</h1><p>This reader has made their profile private.</p></main>;
    return <main id="main-content" className="profile-page" data-profile={displayPerson.username} data-card={style && style.card !== "Default" ? style.card : undefined}><div className="profile-banner">{banner && (local || directoryProfile ? <img className="local-profile-banner" src={banner} alt="Profile banner"/> : <Image src={banner} alt="" fill sizes="1120px" preload unoptimized/>)}{own && <button className="profile-banner-trigger" aria-label="View banner" onClick={()=>{setFeedback("");setMedia("banner");}}/>}</div><div className="profile-heading">{own ? <button className="profile-avatar-trigger" aria-label="View avatar" onClick={()=>{setFeedback("");setMedia("avatar");}}>{avatar}</button> : avatar}<div>
      <div className="profile-name-row">
        <h1>{directoryProfile ? (
          <span className="person-name" data-animated={style?.colorStyle === "Animated gradient" || undefined}
            style={personNameStyle(styledPerson)}>{displayName}</span>
        ) : <PersonName person={styledPerson} linked={false} />}</h1>
        {own && directoryProfile && nameDraft === null && <button type="button" className="icon-button"
          aria-label="Edit display name" title="Edit display name" disabled={saving}
          onClick={() => { setNameError(""); setNameDraft(displayName); }}>
          <Pencil size={16} aria-hidden="true" />
        </button>}
      </div>
      {own && directoryProfile && nameDraft !== null && <form className="profile-name-form"
        onSubmit={event => { event.preventDefault(); void saveDisplayName(); }}>
        <input aria-label="Display name" autoFocus required maxLength={100} value={nameDraft}
          onChange={event => setNameDraft(event.target.value)} disabled={saving} />
        <button className="button primary" disabled={saving || !nameDraft.trim()}>Save</button>
        <button className="button secondary" type="button" disabled={saving} onClick={() => setNameDraft(null)}>Cancel</button>
        {nameError && <p role="alert">{nameError}</p>}
      </form>}
      {joined && <p className="muted">
        Member since <time dateTime={joined}>{new Date(joined).toLocaleDateString("en-US", { timeZone: "Asia/Bangkok" })}</time>
      </p>}
      {directoryProfile?.status === "locked" && <p className="muted">Locked account</p>}
    </div></div>
    {!own && <div className="profile-actions" data-fill={style?.buttonFill ? true : undefined} data-outline={style?.buttonOutline ? true : undefined} style={actionStyle}>{user && directoryProfile ? (
      <ProfileSocialActions key={`${user.id}:${directoryProfile.id}`} id={directoryProfile.id} username={person.username} locked={directoryProfile.status === "locked"} />
    ) : user ? <><button className="button secondary" aria-pressed={following} onClick={()=>member.update(d=>({...d,followed:following?d.followed.filter(n=>n!==person.username):[...d.followed,person.username]}))}><UserPlus size={16}/>{following?"Following":"Follow"}</button><button className="button secondary" aria-pressed={blocked} onClick={()=>{if(blocked||confirm(`Block ${person.username}?`))member.update(d=>({...d,blocked:blocked?d.blocked.filter(n=>n!==person.username):[...d.blocked,person.username]}));}}><Ban size={16}/>{blocked?"Unblock":"Block"}</button><ReportAction target={"user:"+person.username}/></> : <><LoginAction label="Log in to follow this reader"><UserPlus size={16}/>Follow</LoginAction><LoginAction label="Log in to block this reader"><Ban size={16}/>Block</LoginAction><LoginAction className="icon-button" label="Log in to report this reader"><Flag size={17}/></LoginAction></>}</div>}
    <Dialog open={!!media} onClose={()=>setMedia(null)} title={`Profile ${media || "image"}`} className="profile-media-dialog">
      {own && media && <>
        <h2>{media === "avatar" ? "Profile avatar" : "Profile banner"}</h2>
        <div className={`profile-media-preview profile-media-${media}`}>
          {mediaUrl ? <img src={mediaUrl} alt={`Profile ${media}`} /> : <button type="button" className="button primary"
            disabled={saving} onClick={() => mediaInput.current?.click()}>Select image</button>}
        </div>
        <input ref={mediaInput} hidden aria-label={`Change ${media}`} type="file"
          accept={directoryProfile ? "image/png,image/jpeg,image/webp" : "image/png,image/jpeg,image/gif,image/webp"}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void changeMedia(media, file);
          }} />
        <div className="profile-media-actions">
          <button type="button" className="button primary" disabled={saving || !mediaUrl} onClick={() => mediaInput.current?.click()}>Change</button>
          <button type="button" className="button secondary" disabled={saving || !mediaUrl} onClick={() => void changeMedia(media)}>Delete</button>
        </div>
        <p role="status">{saving ? "Saving image…" : feedback}</p>
      </>}
    </Dialog>
    <div className="profile-connections">
      <Link href={`/u/${encodeURIComponent(displayPerson.username)}/followers`}><strong>{local ? demoFollowers.length : directoryProfile?.sampleStatistics?.followers ?? displayPerson.followers ?? "—"}</strong> followers</Link>
      <Link href={`/u/${encodeURIComponent(displayPerson.username)}/following`}><strong>{local ? profileData.followed.length : directoryProfile?.sampleStatistics?.following ?? displayPerson.following ?? "—"}</strong> following</Link>
      {directoryProfile?.sampleStatistics && <span className="muted">Sample data</span>}
    </div>
    {own&&!editing&&<button className="button secondary" style={customButtonStyle(style?.buttonFill, style?.buttonOutline)} onClick={()=>{setBio(profileBio ?? "");setEditing(true);}}>{profileBio ? "Edit bio" : "Create bio"}</button>}{own && editing ? <form className="member-form" onSubmit={event => { event.preventDefault(); void saveBio(); }}><label>Bio<textarea aria-label="Bio" maxLength={2500} rows={5} value={bio} onChange={e=>setBio(e.target.value)}/></label><div className="member-form-actions"><button className="button primary" disabled={saving}>Save</button><button className="button secondary" type="button" disabled={saving} onClick={()=>setEditing(false)}>Cancel</button></div></form> : profileBio !== undefined ? <RichText doc={local ? null : full?.bioDoc} fallback={profileBio}/> : <p className="muted profile-basic-note">This profile appears in the public catalog.</p>}
    <nav className="profile-links"><Link href={own?"/profile/lists":`/u/${encodeURIComponent(displayPerson.username)}/lists`}><List size={16}/>Lists</Link><Link href={`/u/${encodeURIComponent(displayPerson.username)}/works`}>Works</Link></nav>
    <ProfileStatistics own={own} data={local ? profileData : undefined} person={displayPerson}
      sample={local ? undefined : full || undefined} serverProfile={Boolean(directoryProfile)} storedSample={directoryProfile?.sampleStatistics} />
    <p role="status">{feedback}</p></main>;
}
export function ConnectionView({ username, kind, localProfile }: {
    localProfile?: LocalProfile;
    username: string;
    kind: "followers" | "following";
}) {
    const [sort, setSort] = useState("Rep");
    const member=useMember();
    const author = findAuthor(username);
    const person = people.find(p => p.username === username);
    let items = username === profile.username ? connections[kind] || [] : [];
    const targetData = localProfile?.data || member.data;
    if(localProfile || username===member.person.username)items=kind==="followers"?demoFollowers:people.filter(p=>targetData.followed.includes(p.username));
    else if(!items.length && author)items=kind==="followers"?demoFollowers:[];
    if (sort === "Rep")
        items = [...items].sort((a, b) => b.reputation - a.reputation);
    if (sort === "Oldest")
        items = [...items].reverse();
    const followersCount = person?.followers ?? (author ? 116 : undefined);
    const followingCount = person?.following ?? (author ? 45 : undefined);
    const title = kind[0].toUpperCase() + kind.slice(1);
    return <main id="main-content" className="leaderboard-page"><Link href={`/u/${encodeURIComponent(username)}`} className="back-link"><ArrowLeft size={15}/>{username}</Link><nav className="connection-tabs">{["followers", "following"].map(k => <Link aria-current={kind === k ? "page" : undefined} key={k} href={`/u/${encodeURIComponent(username)}/${k}`}>{k[0].toUpperCase() + k.slice(1)} {k === "followers" ? followersCount : followingCount}</Link>)}</nav><h1>{title}</h1><Tabs label="Sort people" value={sort} options={["Rep", "Newest", "Oldest"]} disabled={["Newest", "Oldest"]} onChange={setSort}/>{items.length ? <PeopleRows key={sort} items={items}/> : <div className="empty-panel"><Users size={30}/><h2>No captured {kind}</h2><p>This collection is not included in the local snapshot.</p></div>}</main>;
}
export function UserWorks({ username, authorSlug, name }: { username?: string; authorSlug?: string; name: string }) {
    const { discovery } = usePreferences();
    const contentMode = discovery.ratings.some((rating) => rating !== "safe") ? "all" : "safe";
    const [result, setResult] = useState<{ mode: string; works: PublicWork[] | null }>();

    useEffect(() => {
        const controller = new AbortController();
        async function load() {
            const works: PublicWork[] = [];
            let page = 1;
            try {
                while (!controller.signal.aborted) {
                    const response = await searchPublicWorks({
                        authorUsername: username, authorSlug, contentMode, page, limit: 100, signal: controller.signal,
                    });
                    works.push(...response.items);
                    if (!response.hasNext) break;
                    page += 1;
                }
                if (!controller.signal.aborted) setResult({ mode: contentMode, works });
            } catch {
                if (!controller.signal.aborted) setResult({ mode: contentMode, works: null });
            }
        }
        void load();
        return () => controller.abort();
    }, [authorSlug, contentMode, username]);

    const works = result?.mode === contentMode ? result.works : undefined;
    const profileHref = username ? `/u/${encodeURIComponent(username)}` : null;
    return <main id="main-content" className="main">
        {profileHref && <Link href={profileHref} className="back-link"><ArrowLeft size={15}/>{name}</Link>}
        <h1 className="page-title">Works by {name}</h1>
        {works === undefined ? <p role="status">Loading works…</p>
            : works === null ? <p role="alert">Could not load published novels.</p>
            : works.length ? <div className="shelf-grid">{works.map(work => (
                <SeriesCard key={work.id} series={publicWorkToSeries(work)} />
            ))}</div> : <p className="member-empty">No published novels yet.</p>}
    </main>;
}
