import React, { useCallback, useState } from "react";
import {
  Camera,
  MapPin,
  Clock,
  Calendar,
  Users,
  Target,
  Lock,
  Globe,
  CheckCircle,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useStore } from "../../store";
import { motion, AnimatePresence } from "motion/react";
import { Card } from "../common/Card";
import { Button } from "../common/Button";
import { useLanguage } from "../../lib/i18n";
import { MapPinPicker } from "../common/MapPinPicker";
import { cn } from "../../lib/utils";
import { pressable } from "../../lib/a11y";
import { usePageContrast } from "../../hooks/usePageContrast";
import { useProfileContrast } from "../../hooks/usePageContrast";
import { getHomeCategoryTranslations } from "../../lib/homeCategoryLabels";
import { generateEventBlurb } from "../../services/gemini";
import { Bot } from "lucide-react";
import { useFormDraft, type FormDraftFields } from "../../lib/formDraft";
import { APP_TYPO } from "../../lib/typographyTokens";
import { AppSelect } from "../common/AppSelect";
import { formatEur } from '../../lib/money';
import { useUIStore } from "../../store/uiStore";
import { CreateEventMinimal } from "./CreateEventMinimal";

export default function CreateEventFlowPageContent() {
  const [step, setStep] = useState(1);
  const totalSteps = 4;
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const createEvent = useStore((state) => state.createEvent);
  const currentUser = useStore((state) => state.currentUser);
  const p = usePageContrast();
  const pc = useProfileContrast();
  const minimalMode = useUIStore((s) => s.minimalMode);

  const inputClass = cn(
    "w-full border rounded-2xl px-4 py-2 text-sm focus:ring-2 focus:border-transparent outline-none transition-all",
    p.inputBg,
    p.ring,
  );
  const labelClass = cn(
    "block text-sm font-semibold capitalize tracking-tight mb-2",
    p.head,
  );
  const progressFill = p.iconAccent.replace("text-", "bg-");
  const visSelected = cn("border-2 shadow-soft ring-1", pc.accentBorder, pc.accentBg);
  const visIdle = cn(
    "border rounded-2xl p-4 cursor-pointer transition-all duration-200",
    p.isDark ? "border-white/10 hover:border-white/20" : "border-gray-100 hover:border-gray-200",
  );

  // Form State — Φ24: Nakamas AI can pre-fill via /create?ai=1&title=…&category=…
  const [params] = useSearchParams();
  const prefilledByAi = params.get("ai") === "1";
  const categoryLabels = getHomeCategoryTranslations(t);
  // Organizer dashboard deep links: ?edit=<eventId> updates in place, ?template=<slug> pre-selects a category.
  const editId = params.get("edit");
  const editEvent = useStore((state) => (editId ? state.events.find((e) => e.id === editId) : undefined));
  const updateEvent = useStore((state) => state.updateEvent);
  const TEMPLATE_CATEGORY: Record<string, string> = { hiking: "Hiking", cinema: "Cinema", "stand-up": "Stand-up", "board-games": "Board games" };
  const templateCategory = TEMPLATE_CATEGORY[params.get("template") ?? ""];
  const [title, setTitle] = useState(
    params.get("title") ?? editEvent?.title ?? (templateCategory ? `${categoryLabels[templateCategory] ?? templateCategory} ${t("με Nakamas", "with Nakamas")}` : ""),
  );
  const [category, setCategory] = useState(params.get("category") ?? editEvent?.category ?? templateCategory ?? "");
  const [description, setDescription] = useState(params.get("description") ?? editEvent?.description ?? "");
  const [date, setDate] = useState(params.get("date") ?? editEvent?.date ?? "");
  const [time, setTime] = useState(params.get("time") ?? editEvent?.time ?? "");
  const [location, setLocation] = useState(params.get("location") ?? editEvent?.locationArea ?? "");
  const [aiWriting, setAiWriting] = useState(false);
  const [coordinates, setCoordinates] = useState({ lat: 0, lng: 0 });
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [maxAttendees, setMaxAttendees] = useState(() => {
    const n = Number(params.get("max") ?? editEvent?.maxParticipants);
    return Number.isFinite(n) && n >= 2 && n <= 12 ? n : 4;
  });
  const [duration, setDuration] = useState("2h");
  const [isPaid, setIsPaid] = useState(() => Number(params.get("price")) > 0 || Boolean(editEvent?.isPaid));
  const [price, setPrice] = useState(() => {
    const fromUrl = Number(params.get("price"));
    if (fromUrl > 0) return fromUrl;
    return editEvent?.isPaid && editEvent.price > 0 ? editEvent.price : 10;
  });

  const applyAiDraft = useCallback((fields: FormDraftFields) => {
    if (typeof fields.title === "string") setTitle(fields.title);
    if (typeof fields.category === "string") setCategory(fields.category);
    if (typeof fields.description === "string") setDescription(fields.description);
    if (typeof fields.date === "string") setDate(fields.date);
    if (typeof fields.time === "string") setTime(fields.time);
    if (typeof fields.location === "string") setLocation(fields.location);
    if (typeof fields.max === "number" && fields.max >= 2 && fields.max <= 12) setMaxAttendees(fields.max);
    if (typeof fields.max === "string") {
      const n = Number(fields.max);
      if (Number.isFinite(n) && n >= 2 && n <= 12) setMaxAttendees(n);
    }
    if (typeof fields.price === "number" && fields.price > 0) {
      setIsPaid(true);
      setPrice(fields.price);
    }
    if (typeof fields.price === "string") {
      const n = Number(fields.price);
      if (n > 0) {
        setIsPaid(true);
        setPrice(n);
      }
    }
  }, []);
  const aiDraft = useFormDraft("event", applyAiDraft, true);

  /** Φ24 — AI description: Gemini via the server proxy, deterministic bilingual template otherwise. */
  const writeDescriptionWithAi = async () => {
    if (!title.trim()) {
      toast.info(t("Γράψε πρώτα έναν τίτλο.", "Add a title first."));
      return;
    }
    setAiWriting(true);
    const catLabel = category ? categoryLabels[category] ?? category : t("κοινωνική έξοδος", "social outing");
    const ai = await generateEventBlurb(title.trim(), catLabel, language).catch(() => null);
    const fallback = t(
      `${title.trim()}: μια χαλαρή ${catLabel.toLowerCase()} σε μικρή παρέα ${maxAttendees} ατόμων. Συναντιόμαστε σε δημόσιο σημείο, γνωριζόμαστε και περνάμε όμορφα — ιδανικό και αν έρχεσαι μόνος/η.`,
      `${title.trim()}: a relaxed ${catLabel.toLowerCase()} in a small group of ${maxAttendees}. We meet at a public spot, get to know each other and have a good time — perfect if you're coming solo.`,
    );
    setDescription(ai || fallback);
    setAiWriting(false);
    toast.success(t("Η περιγραφή γράφτηκε — προσάρμοσέ τη ελεύθερα.", "Description drafted — feel free to edit it."));
  };

  const [imagePreview, setImagePreview] = useState<string | null>(editEvent?.imageUrl ?? null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setImagePreview(URL.createObjectURL(e.target.files[0]));
    }
  };

  const handleSubmit = () => {
    if (!currentUser) {
      navigate("/login");
      return;
    }
    if (editEvent) {
      updateEvent(editEvent.id, {
        title: title || editEvent.title,
        category: category || editEvent.category,
        description: description || editEvent.description,
        date: date || editEvent.date,
        time: time || editEvent.time,
        duration,
        locationArea: location || editEvent.locationArea,
        isPaid,
        price: isPaid ? Math.max(0, Number(price) || 0) : 0,
        maxParticipants: maxAttendees,
        minTrustTierAccess: visibility === "private" ? "2_confirmed" : editEvent.minTrustTierAccess,
        imageUrl: imagePreview || editEvent.imageUrl,
      });
      toast.success(t("Η εκδήλωση ενημερώθηκε", "Event updated"), {
        action: {
          label: t("Προβολή", "View"),
          onClick: () => navigate(`/events/${editEvent.id}`),
        },
      });
      navigate("/manage");
      return;
    }
    const newEventId = `e${Date.now()}`;
    const newEvent = {
      id: newEventId,
      title: title || "New Experience",
      category: category || "Social",
      description: description || "A new gathering created from the app.",
      date: date || new Date().toISOString().split("T")[0],
      time: time || "18:00",
      duration: duration || "2h",
      locationArea: location || "Athens",
      exactLocation: location || "Athens (TBD)",
      lat: coordinates.lat || 37.9838,
      lng: coordinates.lng || 23.7275,
      isPaid,
      price: isPaid ? Math.max(0, Number(price) || 0) : 0,
      organizerId: currentUser.id,
      timeZone: "EET (Athens)",
      safetyLevel: "low" as const,
      minTrustTierAccess: (visibility === "private" ? "2_confirmed" : "1_explorer") as import("../../types").TrustTier,
      maxParticipants: maxAttendees,
      tags: ["social"],
      imageUrl: imagePreview || `https://picsum.photos/seed/${Date.now()}/800/600`,
    };

    createEvent(newEvent);
    const hosted = useStore.getState().groups.find(
      (g) => g.eventId === newEventId && g.hostId === currentUser.id,
    );
    toast.success(
      t("Η εμπειρία δημοσιεύτηκε!", "Experience published!"),
      {
        description: isPaid
          ? t(`Τιμή εισόδου ${formatEur(newEvent.price, 'el')}`, `Entry price ${formatEur(newEvent.price, 'en')}`)
          : t("Δωρεάν εκδήλωση", "Free event"),
        action: {
          label: hosted ? t("Η βραδιά μας", "Our night") : t("Προβολή", "View"),
          onClick: () => navigate(hosted ? `/night/${hosted.id}` : `/events/${newEventId}`),
        },
      },
    );
    navigate("/manage");
  };

  const stepVariants = {
    hidden: { opacity: 0, x: 20 },
    visible: { opacity: 1, x: 0, transition: { duration: 0.3 } },
    exit: { opacity: 0, x: -20, transition: { duration: 0.2 } },
  };

  if (minimalMode) {
    return (
      <CreateEventMinimal
        isEdit={Boolean(editEvent)}
        prefilledByAi={prefilledByAi}
        aiDraftFilled={aiDraft.filled.length > 0}
        onDismissAiDraft={aiDraft.dismiss}
        title={title}
        setTitle={setTitle}
        category={category}
        setCategory={setCategory}
        categoryLabels={categoryLabels}
        description={description}
        setDescription={setDescription}
        aiWriting={aiWriting}
        onWriteDescriptionWithAi={() => void writeDescriptionWithAi()}
        imagePreview={imagePreview}
        onRemoveImage={() => setImagePreview(null)}
        fileInputRef={fileInputRef}
        onImageUpload={handleImageUpload}
        date={date}
        setDate={setDate}
        time={time}
        setTime={setTime}
        duration={duration}
        setDuration={setDuration}
        location={location}
        setLocation={setLocation}
        coordinates={coordinates}
        setCoordinates={setCoordinates}
        visibility={visibility}
        setVisibility={setVisibility}
        maxAttendees={maxAttendees}
        setMaxAttendees={setMaxAttendees}
        isPaid={isPaid}
        setIsPaid={setIsPaid}
        price={price}
        setPrice={setPrice}
        onSubmit={handleSubmit}
      />
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-full mx-auto pb-24 md:pb-5"
    >
      <div className="mb-5">
        {(prefilledByAi || aiDraft.filled.length > 0) && (
          <p role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-sm font-medium text-ink">
            <Bot className="h-4 w-4 shrink-0 text-accent" aria-hidden />
            <span className="flex-1">
              {t("Το Nakamas AI συμπλήρωσε τη φόρμα. Έλεγξε τα στοιχεία και συνέχισε.", "Nakamas AI pre-filled this form. Review the details and continue.")}
            </span>
            {aiDraft.filled.length > 0 && (
              <button type="button" onClick={aiDraft.dismiss} className="text-xs font-bold underline shrink-0">
                {t("Απόκρυψη", "Dismiss")}
              </button>
            )}
          </p>
        )}
        <h1 className={cn(APP_TYPO.pageTitle, p.head)}>
          {editEvent ? t("Επεξεργασία εκδήλωσης", "Edit Event") : t("Δημιουργία εκδήλωσης", "Create Event")}
        </h1>

        <div className="flex items-center gap-2 mt-4">
          {Array.from({ length: totalSteps }).map((_, i) => (
            <motion.div
              key={i}
              className={cn("h-1.5 flex-1 rounded-full", i < step ? progressFill : p.progressBg)}
              initial={false}
            />
          ))}
        </div>
      </div>

      <Card className="p-4 md:p-5 overflow-hidden relative min-h-[400px]">
        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div
              key="step1"
              variants={stepVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="space-y-4"
            >
              <h2 className={cn("text-sm md:text-base font-bold", p.head)}>
                {t("Τα Βασικά", "The Basics")}
              </h2>

              <div className="space-y-4">
                <div>
                  <label className={labelClass}>
                    {t("Εικόνα εκδήλωσης", "Event Image")}
                  </label>
                  <div 
                    className={cn(
                      "w-full h-40 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center transition-all duration-200 cursor-pointer relative overflow-hidden",
                      p.uploadArea,
                      p.cardHover,
                    )}
                    {...pressable<HTMLDivElement>(() => fileInputRef.current?.click())}
                    aria-label={t("Ανέβασμα εικόνας εκδήλωσης", "Upload event image")}
                  >
                    {imagePreview ? (
                       <img src={imagePreview} className="absolute inset-0 w-full h-full object-cover" alt={t('Προεπισκόπηση εκδήλωσης', 'Event preview')} />
                    ) : (
                       <>
                         <Camera className={cn("w-8 h-8 mb-2", p.muted)} />
                         <span className={cn("text-sm font-bold block", p.head)}>{t('Ανέβασμα εικόνας', 'Upload Image')}</span>
                         <span className={cn("text-xs mt-1 capitalize tracking-tight", p.muted)}>{t('JPG, PNG έως 5MB', 'JPG, PNG up to 5MB')}</span>
                       </>
                    )}
                  </div>
                  <input type="file" ref={fileInputRef} className="hidden" accept="image/jpeg, image/png" onChange={handleImageUpload} />
                  {imagePreview && (
                     <button onClick={() => setImagePreview(null)} className="text-xs text-red-500 font-bold capitalize tracking-tight mt-2 hover:underline">
                        {t('Αφαίρεση εικόνας', 'Remove Image')}
                     </button>
                  )}
                </div>

                <div>
                  <label className={labelClass}>
                    {t("Τίτλος εκδήλωσης", "Event Title")}
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t(
                      "π.χ Κοινωνικός Καφές Κυριακής",
                      "e.g. Sunday Morning Hike & Coffee",
                    )}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="create-category" className={labelClass}>
                    {t("Κατηγορία", "Category")}
                  </label>
                  <AppSelect
                    id="create-category"
                    ariaLabel={t("Κατηγορία", "Category")}
                    value={category}
                    onValueChange={setCategory}
                    placeholder={t("Επίλεξε κατηγορία...", "Select a category...")}
                    className={cn(inputClass, "bg-transparent")}
                    options={[
                      { value: "", label: t("Επίλεξε κατηγορία...", "Select a category...") },
                      ...Object.entries(categoryLabels)
                        .filter(([key]) => key !== "All")
                        .map(([key, label]) => ({ value: key, label })),
                      ...(category && !(category in categoryLabels)
                        ? [{ value: category, label: category }]
                        : []),
                    ]}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label htmlFor="create-description" className={cn(labelClass, "mb-0")}>
                      {t("Περιγραφή", "Description")}
                    </label>
                    <button
                      type="button"
                      onClick={() => void writeDescriptionWithAi()}
                      disabled={aiWriting}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-accent/15 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <Bot className="h-3.5 w-3.5 text-accent" aria-hidden />
                      {aiWriting ? t("Γράφω…", "Writing…") : t("Γράψε με AI", "Write with AI")}
                    </button>
                  </div>
                  <textarea
                    id="create-description"
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t(
                      "Τι πρόκειται να κάνουμε; Τι πρέπει να περιμένουν οι συμμετέχοντες;",
                      "What are we going to do? What should people expect?",
                    )}
                    className={cn(inputClass, "resize-none")}
                  ></textarea>
                </div>
              </div>

              <Button
                onClick={() => setStep(2)}
                className="w-full"
                disabled={!title || !category}
              >
                {t("Επόμενο: Πότε & πού", "Next: When & Where")}
              </Button>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step2"
              variants={stepVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="space-y-4"
            >
              <h2 className={cn("text-sm md:text-base font-bold", p.head)}>
                {t("Πότε & πού", "When & Where")}
              </h2>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className={cn(labelClass, "flex items-center gap-1.5")}>
                      <Calendar className="w-3.5 h-3.5" />{" "}
                      {t("Ημερομηνία", "Date")}
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={cn(labelClass, "flex items-center gap-1.5")}>
                      <Clock className="w-3.5 h-3.5" /> {t("Ώρα", "Time")}
                    </label>
                    <input
                      type="time"
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="create-duration" className={cn(labelClass, "flex items-center gap-1.5")}>
                    <Clock className="w-3.5 h-3.5" /> {t("Διάρκεια", "Duration")}
                  </label>
                  <AppSelect
                    id="create-duration"
                    ariaLabel={t("Διάρκεια", "Duration")}
                    value={duration}
                    onValueChange={setDuration}
                    className={cn(inputClass, "bg-transparent")}
                    options={[
                      { value: "1h", label: `1 ${t("ώρα", "hour")}` },
                      { value: "2h", label: `2 ${t("ώρες", "hours")}` },
                      { value: "3h", label: `3 ${t("ώρες", "hours")}` },
                      { value: "4+h", label: `4+ ${t("ώρες", "hours")}` },
                      { value: "custom", label: t("Προσαρμοσμένη", "Custom") },
                    ]}
                  />
                  {duration === "custom" && (
                     <input 
                       type="text" 
                       placeholder={t("Λεπτομέρειες (π.χ. Όλη μέρα)...", "Details (e.g. All day)...")}
                       className={cn(inputClass, "mt-2")}
                       onChange={(e) => setDuration(e.target.value)}
                     />
                  )}
                </div>

                <div>
                  <label className={cn(labelClass, "flex items-center gap-1.5")}>
                    <MapPin className="w-3.5 h-3.5" />{" "}
                    {t("Τοποθεσία", "Location")}
                  </label>
                  <div className="relative mb-2">
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder={t(
                        "Αναζήτηση χώρου ή διεύθυνσης...",
                        "Search venue or address...",
                      )}
                      className={cn(inputClass, "pl-10")}
                    />
                    <MapPin className={cn("absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4", p.muted)} />
                  </div>
                  <div className="w-full">
                    <p className={cn("text-2xs mb-2", p.muted)}>
                      {t(
                        "Επίλεξε το ακριβές σημείο στον χάρτη:",
                        "Select exact location on map:",
                      )}
                    </p>
                    <MapPinPicker
                      location={coordinates}
                      onChange={setCoordinates}
                      height="200px"
                    />
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  onClick={() => setStep(1)}
                  className="flex-1"
                >
                  {t("Πίσω", "Back")}
                </Button>
                <Button
                  onClick={() => setStep(3)}
                  className="flex-[2]"
                  disabled={!date || !time || !location}
                >
                  {t("Επόμενο: Δυναμική ομάδας", "Next: Group Dynamics")}
                </Button>
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step3"
              variants={stepVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="space-y-4"
            >
              <h2 className={cn("text-sm md:text-base font-bold", p.head)}>
                {t("Δυναμική ομάδας", "Group Dynamics")}
              </h2>

              <div className="space-y-4">
                <div>
                  <label className={cn(labelClass, "mb-3")}>
                    {t("Ορατότητα", "Visibility")}
                  </label>
                  <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={t("Ορατότητα", "Visibility")}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={visibility === "public"}
                      className={cn("text-left", visibility === "public" ? visSelected : visIdle)}
                      onClick={() => setVisibility("public")}
                    >
                      <Globe
                        className={cn("w-5 h-5 mb-2", visibility === "public" ? pc.accent : p.muted)}
                        aria-hidden
                      />
                      <h4 className={cn("text-sm font-bold mb-1", p.head)}>
                        {t("Δημόσια", "Public")}
                      </h4>
                      <p className={cn("text-2xs", p.muted)}>
                        {t(
                          "Όλοι μπορούν να βρουν και να ζητήσουν να συμμετάσχουν.",
                          "Anyone can find and request to join.",
                        )}
                      </p>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={visibility === "private"}
                      className={cn("text-left", visibility === "private" ? visSelected : visIdle)}
                      onClick={() => setVisibility("private")}
                    >
                      <Lock
                        className={cn("w-5 h-5 mb-2", visibility === "private" ? pc.accent : p.muted)}
                        aria-hidden
                      />
                      <h4 className={cn("text-sm font-bold mb-1", p.head)}>
                        {t("Ιδιωτική", "Private")}
                      </h4>
                      <p className={cn("text-2xs", p.muted)}>
                        {t(
                          "Ορατή μόνο μέσω απευθείας συνδέσμου πρόσκλησης.",
                          "Only visible via direct invite link.",
                        )}
                      </p>
                    </button>
                  </div>
                </div>

                <div>
                  <label className={cn(labelClass, "flex items-center gap-1.5")}>
                    <Users className="w-3.5 h-3.5" />{" "}
                    {t("Όριο μεγέθους ομάδας", "Group Size limit")}
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min="2"
                      max="50"
                      value={maxAttendees}
                      onChange={(e) => setMaxAttendees(Number(e.target.value))}
                      className={cn(inputClass, "w-20 px-3 text-center")}
                    />
                    <span className={cn("text-sm font-medium", p.muted)}>
                      {t("άτομα το μέγιστο", "people maximum")}
                    </span>
                  </div>
                </div>

                <div>
                  <label className={cn(labelClass, "mb-3")}>
                    {t("Τιμολόγηση", "Pricing")}
                  </label>
                  <div className="flex flex-wrap gap-2 mb-3">
                    <button
                      type="button"
                      onClick={() => setIsPaid(false)}
                      className={cn(
                        "min-h-8 px-4 rounded-2xl text-xs font-bold border transition-colors",
                        !isPaid ? visSelected : visIdle,
                      )}
                    >
                      {t("Δωρεάν", "Free")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPaid(true)}
                      className={cn(
                        "min-h-8 px-4 rounded-2xl text-xs font-bold border transition-colors",
                        isPaid ? visSelected : visIdle,
                      )}
                    >
                      {t("Με εισιτήριο", "Paid entry")}
                    </button>
                  </div>
                  {isPaid && (
                    <div className="flex items-center gap-3">
                      <span className={cn("text-sm font-bold", p.head)}>€</span>
                      <input
                        type="number"
                        min="1"
                        max="500"
                        step="1"
                        value={price}
                        onChange={(e) => setPrice(Number(e.target.value))}
                        className={cn(inputClass, "w-28 px-3 text-center")}
                        aria-label={t("Τιμή σε ευρώ", "Price in euros")}
                      />
                      <span className={cn("text-sm font-medium", p.muted)}>
                        {t("ανά άτομο (demo)", "per person (demo)")}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  onClick={() => setStep(2)}
                  className="flex-1"
                >
                  {t("Πίσω", "Back")}
                </Button>
                <Button onClick={() => setStep(4)} className="flex-[2]">
                  {t("Επόμενο: Αναθεώρηση", "Next: Review")}
                </Button>
              </div>
            </motion.div>
          )}

          {step === 4 && (
            <motion.div
              key="step4"
              variants={stepVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="space-y-4"
            >
              <div className="text-center">
                <div className={cn("w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3", pc.accentBg)}>
                  <CheckCircle className={cn("w-6 h-6", pc.accent)} />
                </div>
                <h2 className={cn("text-sm md:text-base font-bold", p.head)}>
                  {editEvent ? t("Έτοιμο για αποθήκευση!", "Ready to save!") : t("Έτοιμο για δημοσίευση!", "Ready to Publish!")}
                </h2>
                <p className={cn("text-sm font-medium mt-1", p.muted)}>
                  {t(
                    "Έλεγξε τις λεπτομέρειες πριν τη δημοσίευση.",
                    "Review your event details before sharing.",
                  )}
                </p>
              </div>

              <div className={cn("nakamas-card rounded-2xl p-4 space-y-3 shadow-soft", p.infoBg)}>
                <div className={cn("flex justify-between pb-3 border-b", p.borderB)}>
                  <span className={cn("font-medium", p.muted)}>
                    {t("Τίτλος", "Title")}
                  </span>
                  <span className={cn("font-bold truncate max-w-[200px] text-right", p.head)}>
                    {title || t("Χωρίς τίτλο", "Untitled")}
                  </span>
                </div>
                <div className={cn("flex justify-between pb-3 border-b", p.borderB)}>
                  <span className={cn("font-medium", p.muted)}>
                    {t("Ημερομηνία & ώρα", "Date & Time")}
                  </span>
                  <span className={cn("font-bold", p.head)}>
                    {date} • {time}
                  </span>
                </div>
                <div className={cn("flex justify-between pb-3 border-b", p.borderB)}>
                  <span className={cn("font-medium", p.muted)}>
                    {t("Ορατότητα", "Visibility")}
                  </span>
                  <span className={cn("font-bold capitalize", p.head)}>
                    {visibility === "public"
                      ? t("Δημόσια", "Public")
                      : t("Ιδιωτική", "Private")}
                  </span>
                </div>
                <div className={cn("flex justify-between pb-3 border-b", p.borderB)}>
                  <span className={cn("font-medium", p.muted)}>
                    {t("Χωρητικότητα", "Capacity")}
                  </span>
                  <span className={cn("font-bold", p.head)}>
                    {maxAttendees} {t("θέσεις", "spots")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={cn("font-medium", p.muted)}>
                    {t("Τιμή", "Price")}
                  </span>
                  <span className={cn("font-bold", p.head)}>
                    {isPaid
                      ? formatEur(Math.max(0, Number(price) || 0), language)
                      : t("Δωρεάν", "Free")}
                  </span>
                </div>
              </div>

              <div className={cn("nakamas-card rounded-2xl p-3 flex gap-3 shadow-soft border", p.isDark ? "bg-amber-950/30 border-amber-800/40 text-amber-200" : "bg-amber-50 border-amber-200 text-amber-800")}>
                <Target className="w-5 h-5 shrink-0 mt-0.5" />
                <p className="text-xs">
                  {t(
                    "Μόλις δημοσιευθεί, οι συμμετέχοντες μπορούν να ζητήσουν συμμετοχή. Μπορείς να εγκρίνεις τα αιτήματα χειροκίνητα ή αυτόματα.",
                    "Once published, attendees can start joining. You can manually approve requests or set it to auto-approve.",
                  )}
                </p>
              </div>

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  onClick={() => setStep(3)}
                  className="flex-1"
                >
                  {t("Πίσω", "Back")}
                </Button>
                <Button
                  onClick={handleSubmit}
                  className="flex-[2]"
                >
                  {editEvent ? t("Αποθήκευση αλλαγών", "Save changes") : t("Δημοσίευση εκδήλωσης", "Publish Event")}
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
    </motion.div>
  );
}
