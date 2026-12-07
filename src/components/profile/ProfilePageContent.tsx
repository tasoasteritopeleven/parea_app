import React, { useState, useEffect, useRef, useCallback } from "react";
import { Card } from "../common/Card";
import { Badge } from "../common/Badge";
import { Button } from "../common/Button";
import { AppSelect } from "../common/AppSelect";
import { useStore } from "../../store";
import { tierLabelEl, tierLabelEn } from "../../lib/trust";
import { pressable } from "../../lib/a11y";
import type { TrustTier } from "../../types";
import {
  CheckCircle2,
  History,
  Camera,
  Edit2,
  X,
  Plus,
  Shield,
  ShieldCheck,
  Users,
  Calendar,
  Bookmark,
  Star,
  MapPin,
  Award,
  Settings,
  LogOut,
  MessageSquare,
  TrendingUp,
  Eye,
  Lock,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  Share2,
  SlidersHorizontal,
  CreditCard as CreditCardIcon,
  Bot,
  Newspaper,
  CalendarCheck,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { TabBar } from "../common/TabBar";
import { cn } from "../../lib/utils";
import { useLanguage } from "../../lib/i18n";
import { PROFILE_TYPO } from "../../lib/typographyTokens";
import { attendedEvents } from "../../lib/attendedEvents";
import { useEventsResource } from "../../hooks/useEventsQuery";
import { canonicalInterest, interestLabel, sameInterest } from "../../lib/interests";
import { useProfileContrast } from "../../hooks/usePageContrast";
import { ProfileCompletionMeter } from "./ProfileCompletionMeter";
import { useFormDraft, type FormDraftFields } from "../../lib/formDraft";
import { fileToResizedDataUrl, imageErrorText } from "../../lib/imageResize";
import { profilePathFor } from "../../lib/profileLinks";
import { useWallAccess, useWallStore } from "../../store/wallStore";
import { pendingTagReviews, profileWallPosts, profileVisibilityToAudience } from "../../lib/audience";
import { resolveProfileAudience } from "../../lib/profilePrivacy";
import { AudienceChip } from "../wall/AudienceChip";
import { AudiencePickerModal } from "../wall/AudiencePickerModal";
import { PostComposer } from "../wall/PostComposer";
import { WallPostList } from "../wall/WallPostList";
import { WallPrivacyPanel } from "../wall/WallPrivacyPanel";
import { PersonAvatar } from "../wall/PersonAvatar";
import { VibeProfileCard } from '../outings/VibeProfileCard';
import { PhotoOrInitials } from "../common/PhotoOrInitials";
import { formatLocationArea } from '../../lib/eventDisplay';
import { useUIStore } from '../../store/uiStore';

// ─── Main component ──────────────────────────────────────────
export default function ProfilePageContent() {
  const navigate = useNavigate();
  const { t, tu, language } = useLanguage();
  const a = useProfileContrast();
  const currentUser = useStore((state) => state.currentUser);
  const updateUser = useStore((state) => state.updateUser);
  const logout = useStore((state) => state.logout);
  const users = useStore((state) => state.users);
  const groups = useStore((state) => state.groups);
  const { events: catalogEvents } = useEventsResource();
  const userSettings = useStore((state) => state.userSettings);
  const updatePrivacySettings = useStore((state) => state.updatePrivacySettings);

  const [photoUrl, setPhotoUrl] = useState(currentUser?.photoUrl);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [bio, setBio] = useState(currentUser?.bio || "");
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [tempBio, setTempBio] = useState(bio);
  const [isEditingName, setIsEditingName] = useState(false);
  const [tempName, setTempName] = useState(currentUser?.name || "");
  const [interests, setInterests] = useState(currentUser?.interests || []);
  const [isAddingInterest, setIsAddingInterest] = useState(false);
  const [newInterest, setNewInterest] = useState("");

  // Φ25 (port from nakamas): progressive disclosure — one purpose per tab, deep-linkable via ?tab=.
  type ProfileTab = "overview" | "wall" | "trust" | "privacy";
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: ProfileTab = tabParam === "trust" || tabParam === "privacy" || tabParam === "wall" ? tabParam : "overview";
  const minimalMode = useUIStore((s) => s.minimalMode);
  const [minimalDetailsOpen, setMinimalDetailsOpen] = useState(
    () => tabParam === "trust" || tabParam === "privacy" || tabParam === "wall",
  );
  const [profileAudienceOpen, setProfileAudienceOpen] = useState(false);
  const wallPostsAll = useWallStore((state) => state.posts);
  const wallAccess = useWallAccess();
  const myWallPosts = React.useMemo(
    () => (currentUser ? profileWallPosts(currentUser.id, currentUser.id, wallPostsAll, wallAccess) : []),
    [currentUser, wallPostsAll, wallAccess],
  );
  const myPendingTags = React.useMemo(
    () => (currentUser ? pendingTagReviews(currentUser.id, wallPostsAll, wallAccess) : []),
    [currentUser, wallPostsAll, wallAccess],
  );
  const setActiveTab = (id: string) => {
    const next = new URLSearchParams(searchParams);
    if (id === "overview") next.delete("tab");
    else next.set("tab", id);
    setSearchParams(next, { replace: true });
  };

  const applyProfileDraft = useCallback(
    (fields: FormDraftFields) => {
      if (typeof fields.bio === "string") {
        setTempBio(fields.bio);
        setIsEditingBio(true);
      }
      if (typeof fields.name === "string") {
        setTempName(fields.name);
        setIsEditingName(true);
      }
      if (typeof fields.interest === "string" && fields.interest.trim()) {
        setNewInterest(fields.interest);
        setIsAddingInterest(true);
      }
    },
    [],
  );
  const profileDraft = useFormDraft("profile", applyProfileDraft, Boolean(currentUser));

  const handleInvite = async () => {
    const url = `${window.location.origin}/login?ref=${encodeURIComponent(currentUser?.id ?? "")}`;
    const text = t("Έλα στο Nakamas — βρίσκουμε παρέα για εκδηλώσεις!", "Join me on Nakamas — we find company for events!");
    try {
      if (navigator.share) {
        await navigator.share({ title: "Nakamas", text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast.success(t("Ο σύνδεσμος πρόσκλησης αντιγράφηκε", "Invite link copied"));
    } catch {
      toast.info(t("Η κοινοποίηση ακυρώθηκε", "Share cancelled"));
    }
  };

  const patchPrivacy = (patch: Partial<typeof userSettings.privacy>) => {
    updatePrivacySettings(patch);
    toast.success(t('Οι ρυθμίσεις απορρήτου αποθηκεύτηκαν', 'Privacy settings saved'));
  };

  useEffect(() => {
    if (!currentUser) { navigate("/login"); return; }
  }, [currentUser, navigate]);

  useEffect(() => {
    if (activeTab !== "overview") setMinimalDetailsOpen(true);
  }, [activeTab]);

  // Deep link from Settings › «Τοίχος & κοινό»: open the wall/audience block directly.
  useEffect(() => {
    if (activeTab !== "privacy" || window.location.hash !== "#wall-privacy") return;
    const id = window.setTimeout(() => document.getElementById("wall-privacy")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    return () => window.clearTimeout(id);
  }, [activeTab]);

  if (!currentUser) return null;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Allow picking the same file again later.
    e.target.value = "";
    if (!file) return;
    try {
      // A downscaled data URL survives reloads (blob: links died on refresh).
      const newUrl = await fileToResizedDataUrl(file, { maxSize: 320, quality: 0.85 });
      setPhotoUrl(newUrl);
      updateUser(currentUser.id, { photoUrl: newUrl });
      toast.success(t('Η φωτογραφία ενημερώθηκε', 'Photo updated'));
    } catch (err) {
      toast.error(imageErrorText(err, t));
    }
  };

  // Computed
  const connectionCount = (currentUser.connections || []).length;
  const connectedUsers = users.filter((u) => (currentUser.connections || []).includes(u.id));
  // Events you went to, rated or not: the same list as History.
  const attendedEventsCount = attendedEvents(catalogEvents, groups, currentUser.id).length;
  const tierLabel = t(tierLabelEl(currentUser.trustTier as TrustTier), tierLabelEn(currentUser.trustTier as TrustTier));

  const heading = a.isDark ? "text-white" : "text-ink";
  const sub = a.isDark ? "text-gray-400" : "text-gray-500";
  const label = a.isDark ? "text-gray-400" : "text-[#6B7280]";
  const bodyText = a.isDark ? "text-gray-300" : "text-gray-700";
  const bodyTextLight = a.isDark ? "text-gray-400" : "text-gray-600";
  const sectionBorder = a.isDark ? "border-gray-700/40" : "border-gray-100";
  const inputBg = a.isDark ? "bg-gray-800/60 border-gray-700/60 text-white placeholder-gray-500" : "bg-gray-50 border-gray-200 text-gray-900";
  const historyBg = a.isDark ? "bg-gray-800/40 border-gray-700/40" : "bg-gray-50 border-gray-200";
  const subtleBg = a.isDark ? "bg-gray-800/30" : "bg-gray-50/50";

  return (
    <div className={cn(minimalMode ? 'mx-auto max-w-2xl space-y-6 pb-24 md:pb-10' : 'mx-auto max-w-full space-y-4', 'animate-in slide-in-from-bottom-4 duration-500 fade-in')}>
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className={cn(PROFILE_TYPO.pageTitle, heading)}>{t("Προφίλ", "Profile")}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate("/settings")} className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5" /> {t("Ρυθμίσεις", "Settings")}
          </Button>
          {!minimalMode && (
            <Button variant="outline" size="sm" onClick={() => navigate("/trust")} className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" /> {t("Αξιοπιστία", "Reliability")}
            </Button>
          )}
        </div>
      </div>

      {profileDraft.filled.length > 0 && (
        <p role="status" className={cn("flex items-center gap-2 rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-ink", PROFILE_TYPO.statusNote)}>
          <Bot className="h-4 w-4 shrink-0 text-accent" aria-hidden />
          <span className="flex-1">
            {t(
              "Το Nakamas AI πρότεινε αλλαγές — έλεγξέ τις και πάτα Αποθήκευση.",
              "Nakamas AI proposed changes — review them and press Save.",
            )}
          </span>
          <button type="button" onClick={profileDraft.dismiss} className="text-xs font-bold underline shrink-0">
            {t("Απόκρυψη", "Dismiss")}
          </button>
        </p>
      )}

      {/* ═══ Profile Card ═══ */}
      <Card className={cn("p-0 overflow-hidden", minimalMode && "!rounded-3xl !border-[var(--minimal-rim)]")}>
        <div className={cn(minimalMode ? 'p-5' : 'px-4 pt-4 pb-4', subtleBg)}>
          <div className="flex items-start gap-3 sm:gap-4">
            <div className="relative shrink-0">
              <div className={`h-20 w-20 rounded-2xl flex items-center justify-center border-2 overflow-hidden shadow-soft ${a.avatarBg}`}>
                <span className={cn(PROFILE_TYPO.identityName, a.avatarText, 'contents')}>
                  <PhotoOrInitials src={photoUrl} name={currentUser.name} />
                </span>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface-raised text-ink shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                title={t("Ανέβασμα φωτογραφίας", "Upload photo")}
                aria-label={t("Ανέβασμα φωτογραφίας", "Upload photo")}
              >
                <Camera className="h-3.5 w-3.5" aria-hidden />
              </button>
              <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handlePhotoUpload} />
            </div>

            <div className="flex-1 space-y-1 min-w-0">
              <div className="flex items-center justify-between">
                {isEditingName ? (
                  <div className="flex w-full items-center gap-2">
                    {/* eslint-disable-next-line jsx-a11y/no-autofocus -- focus moves only after the user opened this field */}
                    <input autoFocus value={tempName} onChange={(e) => setTempName(e.target.value)}
                      className={cn("flex-1 rounded-2xl px-3 py-1.5 focus:ring-2 outline-none", PROFILE_TYPO.identityName, inputBg, a.ring)} />
                    <Button size="sm" variant="outline" onClick={() => { if (tempName.trim()) { updateUser(currentUser.id, { name: tempName }); setIsEditingName(false); toast.success(t('Το όνομα αποθηκεύτηκε', 'Name saved')); } }}>{t("Αποθήκευση", "Save")}</Button>
                    <Button size="sm" variant="ghost" aria-label={t('Ακύρωση', 'Cancel')} onClick={() => { setTempName(currentUser.name); setIsEditingName(false); }}><X className="w-4 h-4" aria-hidden /></Button>
                  </div>
                ) : (
                  <div className="flex w-full items-center justify-between gap-2">
                    <h2 className={cn(PROFILE_TYPO.identityName, 'min-w-0 truncate', heading)}>{currentUser.name}</h2>
                    <button
                      type="button"
                      onClick={() => setIsEditingName(true)}
                      aria-label={t("Επεξεργασία ονόματος", "Edit name")}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${a.isDark ? "text-gray-400 hover:bg-gray-700/40" : "text-gray-400 hover:bg-white/80"} ${a.accent}`}
                    >
                      <Edit2 className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  </div>
                )}
              </div>
              <div className={cn("flex flex-wrap gap-2", PROFILE_TYPO.identityMeta, sub)}>
                <span>{currentUser.ageRange}</span><span>•</span><span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{formatLocationArea(currentUser.city, language)}</span>
              </div>

              <div className="mt-3">
                {isEditingBio ? (
                  <div className="space-y-2">
                    <textarea value={tempBio} onChange={(e) => setTempBio(e.target.value)} className={cn("w-full rounded-2xl p-3 focus:ring-2 outline-none resize-none", PROFILE_TYPO.identityBio, inputBg, a.ring)} rows={3} />
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => { setBio(tempBio); setIsEditingBio(false); updateUser(currentUser.id, { bio: tempBio }); toast.success(t('Η περιγραφή αποθηκεύτηκε', 'Bio saved')); }}>{t("Αποθήκευση", "Save")}</Button>
                      <Button size="sm" variant="outline" onClick={() => { setTempBio(bio); setIsEditingBio(false); }}>{t("Ακύρωση", "Cancel")}</Button>
                    </div>
                  </div>
                ) : (
                  <p className={cn(PROFILE_TYPO.identityBio, 'leading-snug', bodyTextLight)}>{bio}</p>
                )}
              </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setIsEditingBio(true)} className="flex items-center gap-1.5">
                <Edit2 className="w-3 h-3" aria-hidden /> {t("Επεξεργασία περιγραφής", "Edit bio")}
              </Button>
              {currentUser.isOrganizer ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => navigate(`/organizer/${currentUser.id}`)}>
                    {t('Προφίλ διοργανωτή', 'Organizer Profile')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => navigate('/manage')}
                    className="flex items-center gap-1.5"
                  >
                    <Star className="w-3 h-3" /> {t('Πίνακας διοργανωτή', 'Organizer Workspace')}
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => navigate('/create')}
                  className="flex items-center gap-1.5"
                >
                  <Star className="w-3 h-3" /> {t('Γίνε διοργανωτής', 'Become Organizer')}
                </Button>
              )}
            </div>
            </div>
          </div>
        </div>
      </Card>

      {minimalMode && (
        <div className="minimal-group-card overflow-hidden">
          <div className="minimal-inset-list">
            <button
              type="button"
              onClick={() => navigate("/saved")}
              className="group flex w-full min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ink/[0.03]"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <Bookmark className="h-[18px] w-[18px] shrink-0 text-accent stroke-[1.6]" aria-hidden />
                <span className="text-sm font-medium text-ink truncate">{t("Αποθηκευμένες", "Saved")}</span>
              </div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-accent/75 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </button>

            <button
              type="button"
              onClick={() => navigate("/trust")}
              className="group flex w-full min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ink/[0.03]"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <ShieldCheck className="h-[18px] w-[18px] shrink-0 text-accent stroke-[1.6]" aria-hidden />
                <span className="text-sm font-medium text-ink truncate">{t("Αξιοπιστία", "Reliability")}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="card-copy font-medium text-ink-muted tabular-nums">
                  {currentUser.reliabilityScore}%
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-accent/75 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </div>
            </button>

            <button
              type="button"
              onClick={() => void handleInvite()}
              className="group flex w-full min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ink/[0.03]"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <Share2 className="h-[18px] w-[18px] shrink-0 text-accent stroke-[1.6]" aria-hidden />
                <span className="text-sm font-medium text-ink truncate">{t("Πρόσκληση φίλων", "Invite friends")}</span>
              </div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-accent/75 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </button>

            <button
              type="button"
              onClick={() => setMinimalDetailsOpen((v) => !v)}
              aria-expanded={minimalDetailsOpen}
              className="flex w-full min-h-[52px] items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ink/[0.03]"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <SlidersHorizontal className="h-[18px] w-[18px] shrink-0 text-accent stroke-[1.6]" aria-hidden />
                <span className="text-sm font-medium text-ink truncate">
                  {t('Ενδιαφέροντα, τοίχος, στατιστικά & απόρρητο', 'Interests, wall, stats & privacy')}
                </span>
              </div>
              <ChevronDown
                className={cn('h-4 w-4 shrink-0 text-accent/75 transition-transform duration-200', minimalDetailsOpen && 'rotate-180')}
                aria-hidden
              />
            </button>
          </div>
        </div>
      )}

      {(!minimalMode || minimalDetailsOpen) && (
        <>
      <ProfileCompletionMeter />

      {/* ═══ Quick Stats ═══ */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { icon: Users, label: t("Nakamas", "Nakamas"), value: connectionCount, to: "/connections", color: a.accent },
          { icon: Calendar, label: t("Εκδηλώσεις", "Events"), value: attendedEventsCount, to: attendedEventsCount > 0 ? "/history" : "/", color: a.accent },
          { icon: TrendingUp, label: t("Αξιοπιστία", "Reliability"), value: `${currentUser.reliabilityScore}%`, to: "/trust", color: currentUser.reliabilityScore >= 80 ? (a.isDark ? "text-green-400" : "text-green-600") : a.accent },
          { icon: Award, label: t("Επίπεδο", "Tier"), value: tierLabel, to: "/trust", color: a.accent },
        ].map((stat) => (
          <button
            key={stat.label}
            type="button"
            onClick={() => navigate(stat.to)}
            className={cn(
              "rounded-2xl border p-3.5 text-left text-xs shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              a.isDark ? "bg-gray-800/60 border-gray-700/50" : "bg-white border-gray-100",
            )}
          >
            <div className="flex items-center justify-between">
              <span className={cn(PROFILE_TYPO.kpiLabel, sub)}>{stat.label}</span>
              <stat.icon className={`w-4 h-4 ${stat.color}`} aria-hidden />
            </div>
            <p className={cn(PROFILE_TYPO.kpiValue, 'mt-2', heading)}>{stat.value}</p>
          </button>
        ))}
      </div>

      {/* ═══ Progressive disclosure (Φ25, from nakamas) ═══ */}
      <TabBar
        variant="segmented"
        className="w-full"
        idBase="profile"
        ariaLabel={t("Ενότητες προφίλ", "Profile sections")}
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: "overview", label: t("Ενδιαφέροντα", "Interests") },
          { id: "wall", label: t("Τοίχος", "Wall"), count: myWallPosts.length },
          { id: "trust", label: t("Επίπεδα", "Tiers") },
          { id: "privacy", label: t("Απόρρητο", "Privacy") },
        ]}
      />

      <Card className={activeTab === "wall" ? "p-0 border-0 shadow-none bg-transparent" : "p-4"} role="tabpanel" id={`profile-panel-${activeTab}`} aria-labelledby={`profile-tab-${activeTab}`}>
        {activeTab === "overview" && (
          <div className="space-y-5 [&>*:first-child]:mt-0 [&>*:first-child]:pt-0 [&>*:first-child]:border-t-0">
        {/* ─── Interests ─── */}
        <div className={`mt-5 pt-4 border-t ${sectionBorder}`}>
          <h3 className={cn(PROFILE_TYPO.sectionTitle, 'mb-4', label)}>{tu("Ενδιαφέροντα", "Interests")}</h3>
          <div className="flex flex-wrap gap-2 items-center">
            {interests.map((i) => (
              <Badge key={i} variant="neutral" className={`pr-1.5 select-none ${a.isDark ? "" : "bg-gray-50 border-gray-200 text-gray-700"}`}>
                {interestLabel(i, language)}
                <button onClick={() => {
                    const updated = interests.filter((int) => int !== i);
                    setInterests(updated);
                    updateUser(currentUser.id, { interests: updated });
                    toast.success(t('Το ενδιαφέρον αφαιρέθηκε', 'Interest removed'));
                  }}
                  type="button"
                  aria-label={t(`Αφαίρεση ενδιαφέροντος ${interestLabel(i, 'el')}`, `Remove interest ${interestLabel(i, 'en')}`)}
                  title={t('Αφαίρεση', 'Remove')}
                  className={`tap-area ml-1.5 p-0.5 rounded-full transition-colors ${a.isDark ? "hover:bg-gray-600 text-gray-400 hover:text-gray-200" : "hover:bg-gray-200 text-gray-400 hover:text-gray-600"}`}>
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </Badge>
            ))}
            {isAddingInterest ? (
              <form onSubmit={(e) => { e.preventDefault(); if (!newInterest.trim()) return; if (interests.some((x) => sameInterest(x, newInterest))) { toast.message(t(`Το «${interestLabel(newInterest, "el")}» υπάρχει ήδη`, `«${interestLabel(newInterest, "en")}» is already in your interests`)); return; } const updated = [...interests, canonicalInterest(newInterest)]; setInterests(updated); updateUser(currentUser.id, { interests: updated }); setNewInterest(""); setIsAddingInterest(false); toast.success(t('Το ενδιαφέρον προστέθηκε', 'Interest added')); }} className="flex items-center gap-2">
                <input type="text" value={newInterest} onChange={(e) => setNewInterest(e.target.value)} placeholder={t("Νέο ενδιαφέρον...", "New interest...")}
                  aria-label={t("Νέο ενδιαφέρον", "New interest")}
                  // eslint-disable-next-line jsx-a11y/no-autofocus -- focus moves only after the user opened this field
                  className={`text-xs border rounded-lg px-2 py-1 w-28 focus:outline-none ${inputBg} ${a.ring}`} autoFocus onBlur={() => { if (!newInterest.trim()) setIsAddingInterest(false); }} />
                <Button type="submit" size="sm" variant="ghost" className={`h-6 px-2 font-bold capitalize text-xs ${a.accent}`}>{t("Προσθήκη", "Add")}</Button>
              </form>
            ) : (
              <Button variant="ghost" size="sm" className={`h-6 px-2 text-xs font-medium flex items-center gap-1 ${a.isDark ? "bg-gray-800 border border-gray-700 text-gray-300 hover:bg-gray-700" : "bg-gray-50 border border-gray-200 text-gray-600 hover:bg-gray-100"}`} onClick={() => setIsAddingInterest(true)}>
                <Plus className="w-3 h-3" /> {t("Προσθήκη", "Add Interest")}
              </Button>
            )}
          </div>
        </div>

        {/* ─── Availability ─── */}
        <div className={`mt-5 pt-4 border-t ${sectionBorder}`}>
          <h3 className={cn(PROFILE_TYPO.sectionTitle, 'mb-4', label)}>{tu("Προτιμήσεις διαθεσιμότητας", "Availability Preferences")}</h3>
          <div className="flex flex-wrap gap-2">
            {userSettings.availability.includes('weekends') && <Badge variant="neutral">{t("Σαββατοκύριακα", "Weekends")}</Badge>}
            {userSettings.availability.includes('weekday_evenings') && <Badge variant="neutral">{t("Βράδια καθημερινών", "Weekday Evenings")}</Badge>}
            {userSettings.availability.includes('weekday_mornings') && <Badge variant="neutral">{t("Πρωινά καθημερινών", "Weekday mornings")}</Badge>}
            {userSettings.availability.length === 0 && (
              <span className={cn(PROFILE_TYPO.rowMeta, sub)}>{t('Δεν έχεις ορίσει διαθεσιμότητα', 'No availability set yet')}</span>
            )}
            <Button variant="ghost" size="sm" className={`${a.isDark ? "bg-gray-800 border border-gray-700 text-gray-300" : "bg-gray-50 border border-gray-200"}`} onClick={() => navigate("/settings?availability=1")}>
              + {t("Επεξεργασία", "Edit")}
            </Button>
          </div>
        </div>

        {/* ─── History & Reviews ─── */}
        <div className={`mt-5 pt-4 border-t ${sectionBorder}`}>
          <div className="flex items-center justify-between mb-4">
            <h3 className={cn(PROFILE_TYPO.sectionTitle, label)}>{tu("Ιστορικό & αξιολογήσεις", "History & Reviews")}</h3>
            <Button variant="ghost" size="sm" onClick={() => navigate("/history")} className={`font-bold ${a.btnAccent}`}>{t("Προβολή όλων", "View All")}</Button>
          </div>
          <div className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${historyBg}`}>
            <div className="flex items-center gap-3 min-w-0">
              <div className={`p-2.5 rounded-xl shrink-0 ${a.historyIcon}`}><History className="h-5 w-5" /></div>
              <div className="min-w-0">
                <p className={cn(PROFILE_TYPO.rowTitle, heading)}>{t("Παρελθούσες εκδηλώσεις", "Past events")}</p>
                <p className={cn(PROFILE_TYPO.rowMeta, sub)}>{t("Αξιολόγησε ιδιωτικά τις εμπειρίες σου", "Review your experiences privately")}</p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate("/history")} className="shrink-0">{t("Αξιολόγηση", "Review")}</Button>
          </div>
        </div>

        {/* ─── Connected Nakamas Preview ─── */}
        {connectedUsers.length > 0 && (
          <div className={`mt-5 pt-4 border-t ${sectionBorder}`}>
            <div className="flex items-center justify-between mb-4">
              <h3 className={cn(PROFILE_TYPO.sectionTitle, label)}>{tu("Οι Nakamas μου", "My Nakamas")} <span className={cn('ml-1 font-medium tracking-normal', sub)}>({connectionCount})</span></h3>
              <Button variant="ghost" size="sm" onClick={() => navigate("/connections")} className={`font-bold ${a.btnAccent}`}>{t("Προβολή όλων", "View All")}</Button>
            </div>
            <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
              {connectedUsers.slice(0, 8).map((u) => (
                <div key={u.id} className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer group" {...pressable<HTMLDivElement>(() => navigate(profilePathFor(u)))}>
                  <PersonAvatar user={u} className={`w-11 h-11 rounded-xl border-2 transition-all ${a.isDark ? "border-gray-700/50 group-hover:border-gray-500" : "border-gray-200 group-hover:border-gray-300"} group-hover:scale-105`} />
                  <span className={cn(PROFILE_TYPO.microBold, 'line-clamp-2 max-w-[4.5rem] text-center leading-tight', a.isDark ? "text-gray-300" : "text-gray-700")}>{u.name}</span>
                </div>
              ))}
            </div>
          </div>
        )}
            {/* Φ27 — «Το στυλ παρέας μου» + optional gender identity (private). */}
            <VibeProfileCard className="mt-4" />
          </div>
        )}
        {activeTab === "wall" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-end gap-2 rounded-2xl border border-border bg-surface-raised px-4 py-3">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => navigate(`/u/${currentUser.id}?viewAs=public`)} className="gap-1.5">
                  <Eye className="w-3.5 h-3.5" aria-hidden /> {t("Δες ως…", "View as…")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => navigate("/wall")} className="gap-1.5">
                  <Newspaper className="w-3.5 h-3.5" aria-hidden /> {t("Ροή Nakamas", "Nakamas feed")}
                </Button>
              </div>
            </div>
            {myPendingTags.length > 0 && (
              <section aria-labelledby="pending-tags-title" className="space-y-2 rounded-2xl border border-accent bg-accent-soft p-3">
                <h3 id="pending-tags-title" className={cn(PROFILE_TYPO.rowTitle, "text-ink")}>
                  {myPendingTags.length === 1
                    ? t("1 ετικέτα περιμένει την έγκρισή σου", "1 tag is waiting for your approval")
                    : t(`${myPendingTags.length} ετικέτες περιμένουν την έγκρισή σου`, `${myPendingTags.length} tags are waiting for your approval`)}
                </h3>
                <WallPostList posts={myPendingTags} />
              </section>
            )}
            <PostComposer />
            {myWallPosts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center space-y-2">
                <p className={cn(PROFILE_TYPO.pageSub, "text-ink-muted")}>
                  {t("Ο τοίχος σου είναι άδειος — γράψε τι σχεδιάζεις.", "Your wall is empty — share what you are planning.")}
                </p>
                <button
                  type="button"
                  className="text-xs font-bold text-ink underline underline-offset-2"
                  onClick={() => {
                    document
                      .querySelector<HTMLElement>('[data-testid="wall-composer"], textarea, [contenteditable="true"]')
                      ?.focus();
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  {t('Γράψε μια δημοσίευση', 'Write a post')}
                </button>
              </div>
            ) : (
              <WallPostList posts={myWallPosts} />
            )}
          </div>
        )}
        {activeTab === "trust" && (
          <div className="space-y-5 [&>*:first-child]:mt-0 [&>*:first-child]:pt-0 [&>*:first-child]:border-t-0">
        {/* ─── Identity Tiers ─── */}
        <div className={`mt-4 pt-4 border-t ${sectionBorder}`}>
          <h3 className={cn(PROFILE_TYPO.sectionTitle, 'mb-4', label)}>{tu("Επίπεδα ταυτότητας & δικαιώματα", "Identity Tiers & Permissions")}</h3>
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${a.isDark ? "bg-emerald-900/20" : "bg-emerald-100"}`}>
                <CheckCircle2 className={`h-4 w-4 ${a.isDark ? "text-emerald-400" : "text-emerald-600"}`} />
              </div>
              <div className="flex-1">
                <p className={cn(PROFILE_TYPO.rowTitle, heading)}>{t("Επίπεδο 1: Εξερευνητής", "Tier 1: Explorer")}</p>
                <p className={cn(PROFILE_TYPO.rowMeta, 'mt-0.5', sub)}>{t("Email/Τηλέφωνο επαληθευμένο. Συμμετοχή σε Δημόσιες Εκδηλώσεις.", "Email/Phone verified. Can join Public Free Events.")}</p>
              </div>
            </div>
            <div
              className={`flex items-center gap-3 cursor-pointer p-3 rounded-lg transition-colors ${a.isDark ? "hover:bg-gray-700/30" : "hover:bg-gray-50"}`}
              {...pressable<HTMLDivElement>(() => navigate("/wallet"))}
            >
              <div className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${
                currentUser.paymentVerified
                  ? (a.isDark ? "bg-emerald-900/20" : "bg-emerald-100")
                  : (a.isDark ? "bg-gray-800/40 border border-gray-600/40" : "bg-gray-100 border border-gray-200")
              }`}>
                {currentUser.paymentVerified ? (
                  <CheckCircle2 className={`h-4 w-4 ${a.isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                ) : (
                  <CreditCardIcon className={`h-4 w-4 ${a.isDark ? "text-gray-500" : "text-gray-400"}`} />
                )}
              </div>
              <div className={`flex-1 border p-3 rounded-lg ${currentUser.paymentVerified ? a.tierHighlight : (a.isDark ? "border-gray-700/40" : "border-gray-200")}`}>
                <p className={cn(PROFILE_TYPO.rowTitle, currentUser.paymentVerified ? a.tierHighlightText : heading)}>{t("Επίπεδο 2: Επιβεβαιωμένος", "Tier 2: Confirmed")}</p>
                <p className={cn(PROFILE_TYPO.rowMeta, 'mt-0.5', currentUser.paymentVerified ? a.tierHighlightSub : sub)}>
                  {currentUser.paymentVerified
                    ? t("Προσθήκη Μεθόδου Πληρωμής. Συμμετοχή σε Πληρωμένες/Μικρές Ομάδες.", "Payment Method added. Can join Paid/Small Group Events.")
                    : t("Πρόσθεσε μέθοδο πληρωμής για πληρωμένες/μικρές ομάδες.", "Add a payment method for paid/small group events.")}
                </p>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${sub}`} aria-hidden />
            </div>
            <div className={`flex items-center gap-3 cursor-pointer p-3 rounded-lg transition-colors ${a.isDark ? "hover:bg-gray-700/30" : "hover:bg-gray-50"}`} {...pressable<HTMLDivElement>(() => navigate("/verification"))}>
              <div className={`h-7 w-7 rounded-lg border flex items-center justify-center shrink-0 ${a.isDark ? "bg-gray-800/40 border-gray-600/40" : "bg-gray-100 border-gray-200"}`}>
                <Shield className={`h-4 w-4 ${a.isDark ? "text-gray-500" : "text-gray-400"}`} />
              </div>
              <div className="flex-1">
                <p className={cn(PROFILE_TYPO.rowTitle, a.isDark ? "text-gray-300" : "text-gray-700")}>{t("Επίπεδο 3: Πλήρως επαληθευμένο", "Level 3: Fully verified")}</p>
                <p className={cn(PROFILE_TYPO.rowMeta, 'mt-0.5', sub)}>{t("Ταυτότητα/Selfie + Υψηλή Αξιοπιστία → Ιδιωτικές/Εκδρομές", "ID/Selfie + High Reliability → Private/Trips")}</p>
              </div>
              <ChevronRight className={`w-4 h-4 shrink-0 ${sub}`} />
            </div>
          </div>
        </div>

        {/* ─── Group Preferences ─── */}
        <div className={`mt-5 pt-4 border-t ${sectionBorder}`}>
          <h3 className={cn(PROFILE_TYPO.sectionTitle, 'mb-4', label)}>{tu("Προτιμήσεις ομάδας", "Group Preferences")}</h3>
          <div className="space-y-3">
            <label className={`flex items-start gap-3 p-4 border rounded-2xl cursor-pointer transition-colors ${a.radioActive}`}>
              <input type="radio" name="groupsize" defaultChecked className={`mt-0.5 h-4 w-4 rounded-full ${a.checkbox}`} />
              <div>
                <span className={cn(PROFILE_TYPO.rowTitle, 'block', a.radioText)}>{t("Προεπιλογή: Ομάδες (3-5 άτομα)", "Default: Groups (3-5 people)")}</span>
              </div>
            </label>
            <label className={`flex items-start gap-3 p-4 border rounded-2xl cursor-pointer transition-colors opacity-60 ${a.isDark ? "border-gray-700/40" : "border-gray-200"}`}>
              <input type="radio" name="groupsize" disabled className="mt-0.5 h-4 w-4 text-gray-400 rounded-full border-gray-300" />
              <div>
                <div className="flex items-center gap-2">
                  <span className={cn(PROFILE_TYPO.rowTitle, 'block', a.isDark ? "text-gray-300" : "text-gray-700")}>{t("1-προς-1 Εμπειρίες", "1-on-1 Experiences")}</span>
                  <Badge variant="neutral" className="rounded-lg">{t("Επίπεδο 3", "Tier 3")}</Badge>
                </div>
                <span className={cn(PROFILE_TYPO.rowMeta, 'leading-relaxed block mt-1', sub)}>{t("Απαιτεί πλήρη επαλήθευση.", "Requires full verification.")}</span>
              </div>
            </label>
          </div>
        </div>

          </div>
        )}
        {activeTab === "privacy" && (
          <div className="space-y-5 [&>*:first-child]:mt-0 [&>*:first-child]:pt-0 [&>*:first-child]:border-t-0">
        {/* ─── Privacy Settings ─── */}
        <div className={`mt-5 pt-4 border-t ${sectionBorder}`}>
          <h3 className={cn(PROFILE_TYPO.sectionTitle, 'mb-4', label)}>{tu("Ορατότητα, Nakamas & απόρρητο", "Visibility, Nakamas & Privacy")}</h3>
          <div className="space-y-3">
            {/* Profile Visibility */}
            <div className={`flex flex-col sm:flex-row sm:items-start justify-between gap-3 p-4 border rounded-2xl transition-colors ${a.settingCard}`}>
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-lg shrink-0 ${a.isDark ? "bg-gray-700/30" : "bg-gray-100"}`}><Eye className={`w-4 h-4 ${sub}`} /></div>
                <div>
                  <p className={cn(PROFILE_TYPO.rowTitle, heading)}>{t("Ορατότητα προφίλ", "Profile Visibility")}</p>
                  <p className={cn(PROFILE_TYPO.rowMeta, 'mt-0.5', sub)}>{t("Δημόσιο, Nakamas, συγκεκριμένα άτομα, λίστα ή «εκτός από…».", "Public, Nakamas, specific people, a list or “except…”.")}</p>
                </div>
              </div>
              <AudienceChip
                audience={resolveProfileAudience(userSettings.privacy) ?? profileVisibilityToAudience(userSettings.privacy.profileVisibility)}
                onClick={() => setProfileAudienceOpen(true)}
                className="self-start"
              />
              <AudiencePickerModal
                open={profileAudienceOpen}
                onClose={() => setProfileAudienceOpen(false)}
                value={resolveProfileAudience(userSettings.privacy) ?? profileVisibilityToAudience(userSettings.privacy.profileVisibility)}
                context="profile"
                title={t("Ποιος βλέπει το προφίλ μου;", "Who can see my profile?")}
                description={t("Όσοι δεν είναι στο κοινό βλέπουν μόνο ότι το προφίλ είναι ιδιωτικό.", "People outside the audience only see that the profile is private.")}
                onSave={(a) => patchPrivacy({ profileAudience: a })}
              />
            </div>

            {/* Message Permission */}
            <div className={`flex flex-col sm:flex-row sm:items-start justify-between gap-3 p-4 border rounded-2xl transition-colors ${a.settingCard}`}>
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-lg shrink-0 ${a.isDark ? "bg-gray-700/30" : "bg-gray-100"}`}><MessageSquare className={`w-4 h-4 ${sub}`} /></div>
                <div>
                  <p className={cn(PROFILE_TYPO.rowTitle, heading)}>{t("Ποιοι μπορούν να μου στείλουν μήνυμα", "Who can message me")}</p>
                  <p className={cn(PROFILE_TYPO.rowMeta, 'mt-0.5', sub)}>{t("Ποιοι μπορούν να ξεκινήσουν συνομιλία.", "Who can start a chat with you.")}</p>
                </div>
              </div>
              <AppSelect
                ariaLabel={t("Ποιος μπορεί να σου στείλει μήνυμα", "Who can message you")}
                value={userSettings.privacy.messagePermission}
                onValueChange={(v) => {
                  if (v === 'everyone' || v === 'connections' || v === 'groups') {
                    patchPrivacy({ messagePermission: v });
                  }
                }}
                className={`filter-select outline-none border ${a.selectBg} ${a.selectRing}`}
                options={[
                  { value: "everyone", label: t("Όλοι", "Everyone") },
                  { value: "connections", label: t("Μόνο οι Nakamas μου", "My Nakamas only") },
                  { value: "groups", label: t("Ομάδες ίδιας εκδήλωσης", "Same event groups") },
                ]}
              />
            </div>

            {/* Share Location */}
            <label className={`flex items-start gap-3 p-4 border rounded-2xl cursor-pointer transition-colors ${a.settingCard} ${a.isDark ? "hover:bg-gray-700/20" : "hover:bg-gray-50"}`}>
              <div className={`p-2 rounded-lg shrink-0 ${a.isDark ? "bg-gray-700/30" : "bg-gray-100"}`}><MapPin className={`w-4 h-4 ${sub}`} /></div>
              <div className="flex-1">
                <span className={cn(PROFILE_TYPO.rowTitle, 'block', heading)}>{t("Κοινοποίηση τοποθεσίας", "Share Location")}</span>
              </div>
              <input
                type="checkbox"
                checked={userSettings.privacy.shareLocation}
                onChange={(e) => patchPrivacy({ shareLocation: e.target.checked })}
                className={`mt-1 h-4 w-4 rounded-lg border-gray-300 ${a.checkbox} focus:ring-2`}
              />
            </label>

            {/* Toggle Checkboxes */}
            <div className={`p-4 border rounded-2xl space-y-4 ${a.settingCard}`}>
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-lg shrink-0 ${a.isDark ? "bg-gray-700/30" : "bg-gray-100"}`}><Lock className={`w-4 h-4 ${sub}`} /></div>
                <span className={cn(PROFILE_TYPO.rowTitle, heading)}>{t("Ρυθμίσεις απορρήτου", "Privacy Controls")}</span>
              </div>
              {[
                { key: "revealPhoto", icon: Camera, label: t("Φωτογραφία και σε όσους δεν είναι Nakamas μου", "Show photo to people outside my Nakamas") },
                { key: "allowMutualPing", icon: Users, label: t("Αμοιβαία αιτήματα μετά εκδήλωση", 'Allow "Keep in touch" post-event') },
                { key: "allowOrganizerMsg", icon: MessageSquare, label: t("Μηνύματα διοργανωτών μετά εκδήλωση", "Organizer messages after event") },
              ].map((opt) => (
                <label key={opt.key} className={`flex items-center justify-between gap-3 py-2 cursor-pointer ${a.isDark ? "border-gray-700/30" : "border-gray-100"}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <opt.icon className={`w-3.5 h-3.5 shrink-0 ${sub}`} />
                    <span className={`card-copy font-medium ${bodyText}`}>{opt.label}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={userSettings.privacy[opt.key as keyof typeof userSettings.privacy] as boolean}
                    onChange={(e) => patchPrivacy({ [opt.key]: e.target.checked } as Partial<typeof userSettings.privacy>)}
                    className={`h-4 w-4 rounded-lg border-gray-300 shrink-0 ${a.checkbox} focus:ring-2`}
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* ─── Wall, sections & audience lists (Φ26) ─── */}
        <div className={`mt-5 pt-4 border-t ${sectionBorder}`}>
          <WallPrivacyPanel showProfileRow={false} />
        </div>

          </div>
        )}
      </Card>
        </>
      )}

      {!minimalMode && activeTab === "overview" && (
        <Card className="p-4 flex flex-wrap items-center gap-3">
          <div className={`h-11 w-11 shrink-0 rounded-xl flex items-center justify-center ${a.isDark ? "bg-gray-700/40" : "bg-gray-100"}`}>
            <Share2 className={`h-5 w-5 ${a.accent}`} aria-hidden />
          </div>
          <div className="flex-1 min-w-0">
            <p className={cn(PROFILE_TYPO.bannerTitle, heading)}>{t("Φέρε τους δικούς σου Nakamas", "Bring your own Nakamas")}</p>
          </div>
          <Button size="sm" variant="primary" onClick={() => void handleInvite()} className="flex items-center gap-1.5 shrink-0 max-sm:w-full">
            <Share2 className="w-3.5 h-3.5" aria-hidden /> {t("Πρόσκληση φίλων", "Invite friends")}
          </Button>
        </Card>
      )}

      {/* ═══ Quick Links (in Minimal mode these live in BottomNav & the pill strip above) ═══ */}
      {!minimalMode && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            // «Ρυθμίσεις» is already the first button at the top of this page (declutter, Φ28).
            // Icon and name are enough; a second line only repeated the name.
            { icon: CalendarCheck, label: t("Τα Σχέδιά μου", "My Plans"), to: "/plans" },
            { icon: ShieldCheck, label: t("Επαλήθευση", "Verification"), to: "/verification" },
            { icon: Bookmark, label: t("Αποθηκευμένες", "Saved"), to: "/saved" },
            { icon: MessageSquare, label: t("Συνομιλίες", "Chats"), to: "/chats" },
          ].map((link) => (
            <button
              key={link.to}
              type="button"
              onClick={() => navigate(link.to)}
              className={cn(
                "group rounded-2xl border p-4 text-left shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                a.isDark ? "bg-gray-800/60 border-gray-700/50" : "bg-white border-gray-100",
              )}
            >
              <div className="flex items-center justify-between">
                <link.icon className={`w-4 h-4 ${a.accent}`} aria-hidden />
                <ChevronRight className={`w-3.5 h-3.5 ${sub} opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity`} aria-hidden />
              </div>
              <p className={cn(PROFILE_TYPO.rowTitle, 'mt-2', heading)}>{link.label}</p>
            </button>
          ))}
        </div>
      )}

      {/* Sign Out */}
      <div className="flex justify-center">
        {minimalMode ? (
          <button
            type="button"
            onClick={() => { logout(); navigate("/login"); }}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-accent hover:bg-accent/[0.08] transition-colors"
          >
            <LogOut className="h-4 w-4 stroke-[1.6]" aria-hidden />
            <span>{t("Αποσύνδεση", "Sign Out")}</span>
          </button>
        ) : (
          <Button onClick={() => { logout(); navigate("/login"); }} variant="ghost" className="text-gray-400 hover:text-red-500 font-bold capitalize tracking-wide text-xs">
            <LogOut className="w-3.5 h-3.5 mr-1.5" /> {t("Αποσύνδεση", "Sign Out")}
          </Button>
        )}
      </div>
    </div>
  );
}
