import { useCallback, useMemo, useRef, useEffect, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { fetchAlbum, type AlbumResponse } from "@/lib/albumApi";
import { getCatalogEntry } from "@/lib/cardCatalog";
import { DEFAULT_CARD_BACK_ID, resolveCardBack } from "@/lib/cardBacks";
import { preloadImages } from "@/lib/preloadImage";
import { SERIES, seriesIdFromSlug, seriesCatalogOrder } from "@/lib/seriesMeta";
import type { AlbumViewState, CardDef } from "./types";
import { CFG } from "./rarityConfig";
import { CARDS } from "./demoCards";
import { ruCount, cardTiltTransform, srng } from "./utils";
import { StarPoly } from "./cards/svgHelpers";
import { CardTile } from "./cards/CardTile";
import { CardBackTile } from "./cards/CardBackTile";
import { CardModal } from "./CardModal";
import { SeriesFilterBar, type SeriesFilterItem } from "./SeriesFilterBar";
import { FilterIcon } from "./icons/FilterIcon";
import { RefreshIcon } from "./icons/RefreshIcon";
import { SortTriangleIcon } from "./icons/SortTriangleIcon";
import { isSummerTheme, isWinterTheme } from "./pageTheme";
import { FallingLeaves } from "./FallingLeaves";
import { FallingSnow } from "./FallingSnow";
import bgAutumnForest from "@/imports/bg-autumn-forest.webp";
import bgWinterGarden from "@/imports/bg-winter-garden.webp";

type SortMode = "off" | "asc" | "desc";

const seasonalBackground = isWinterTheme ? bgWinterGarden : isSummerTheme ? bgAutumnForest : null;
const pageThemeClass = isWinterTheme
  ? "theme-winter bg-[#0A1522]"
  : isSummerTheme
    ? "theme-summer bg-[#141008]"
    : "bg-[#030610]";

function mapOwnedCards(data: AlbumResponse): CardDef[] {
  return data.cards
    .map((c): CardDef | null => {
      const entry = getCatalogEntry(c.id);
      if (!entry) return null;
      return {
        princess: c.name,
        slug: c.id,
        rarity: c.rarity,
        portrait: entry.portrait,
        obtainedDate: c.d,
        booster: c.b,
        cardBackId: c.card_back_id || DEFAULT_CARD_BACK_ID,
      };
    })
    .filter((c): c is CardDef => c !== null);
}

const toolbarIconBtnClass = (active: boolean) =>
  [
    "inline-flex items-center justify-center rounded-full p-1 cursor-pointer align-middle",
    "transition-[color,background-color,opacity] duration-200",
    "focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-[#D4AF37]",
    "disabled:opacity-60 disabled:cursor-wait disabled:pointer-events-none",
    active
      ? "text-[#D4AF37] bg-[rgba(212,175,55,0.14)]"
      : "toolbar-icon-idle text-[#465577] opacity-80 hover:opacity-100 hover:text-[#8494BC] hover:bg-[rgba(132,148,188,0.08)]",
  ].join(" ");

/** Крохотные инлайн-переключатели фильтра, сортировки и обновления в строке сводки. */
function AlbumToolbarIcons({
  showFilter,
  filterOpen,
  onToggleFilter,
  sortMode,
  sortAriaLabel,
  onCycleSort,
  showRefresh = false,
  refreshing = false,
  onRefresh,
}: {
  showFilter: boolean;
  filterOpen: boolean;
  onToggleFilter: () => void;
  sortMode: SortMode;
  sortAriaLabel: string;
  onCycleSort: () => void;
  showRefresh?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1 ml-1.5 align-middle">
      {showFilter && (
        <button
          type="button"
          aria-pressed={filterOpen}
          aria-label={filterOpen ? "Скрыть фильтр по сериям" : "Показать фильтр по сериям"}
          onClick={onToggleFilter}
          className={toolbarIconBtnClass(filterOpen)}
        >
          <FilterIcon width={14} height={14} />
        </button>
      )}
      <button
        type="button"
        aria-label={sortAriaLabel}
        onClick={onCycleSort}
        className={toolbarIconBtnClass(sortMode !== "off")}
      >
        <SortTriangleIcon
          width={14}
          height={14}
          style={{ transform: sortMode === "desc" ? "rotate(180deg)" : undefined, transition: "transform 0.25s" }}
        />
      </button>
      {showRefresh && onRefresh && (
        <button
          type="button"
          aria-label="Обновить альбом"
          aria-busy={refreshing}
          disabled={refreshing}
          onClick={onRefresh}
          className={toolbarIconBtnClass(false)}
        >
          <RefreshIcon
            width={14}
            height={14}
            className={refreshing ? "animate-spin" : undefined}
          />
        </button>
      )}
    </span>
  );
}

export default function App() {
  const tileRefs = useRef<(HTMLDivElement | null)[]>([]);
  const loadGenRef = useRef(0);
  const [selectedCard, setSelectedCard] = useState<CardDef | null>(null);
  const [albumView, setAlbumView] = useState<AlbumViewState>("landing");
  const [albumData, setAlbumData] = useState<AlbumResponse | null>(null);
  const [displayCards, setDisplayCards] = useState<CardDef[]>(CARDS);
  const [selectedSeriesId, setSelectedSeriesId] = useState<string | null>(null);
  const [filterBarOpen, setFilterBarOpen] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>("off");
  const [refreshing, setRefreshing] = useState(false);

  const albumSecret = import.meta.env.VITE_ALBUM_LINK_SECRET ?? "";

  const loadAlbum = useCallback(async ({ soft = false }: { soft?: boolean } = {}) => {
    const params = new URLSearchParams(window.location.search);
    const u = params.get("u");
    if (!u || !params.get("k") || !params.get("exp")) {
      if (!soft) {
        // Hard load may supersede an in-flight soft refresh (e.g. effect cleanup bumped gen).
        setRefreshing(false);
        setAlbumView("landing");
        setDisplayCards([]);
      }
      return;
    }

    const gen = ++loadGenRef.current;
    if (soft) {
      setRefreshing(true);
    } else {
      // Drop soft-refresh spinner — superseded soft finally won't clear it (stale gen).
      setRefreshing(false);
      setAlbumView("loading");
    }

    try {
      const result = await fetchAlbum(params, albumSecret);
      if (gen !== loadGenRef.current) return;

      if (!result.ok) {
        if (!soft) {
          setAlbumView(
            result.error === "unauthorized"
              ? "unauthorized"
              : result.error === "not_found"
                ? "not_found"
                : "offline",
          );
          setDisplayCards([]);
        }
        return;
      }

      const owned = mapOwnedCards(result.data);

      // Keep loading screen until portraits are decoded — avoids white/shimmer cascade.
      const portraitUrls = owned
        .map((c) => c.portrait)
        .filter((url): url is string => Boolean(url));
      await preloadImages(portraitUrls);
      if (gen !== loadGenRef.current) return;

      setAlbumData(result.data);
      setSelectedSeriesId((prev) => {
        if (!soft) return null;
        return prev && result.data.series.some((s) => s.id === prev) ? prev : null;
      });
      setDisplayCards(owned);
      setAlbumView("album");

      // Card backs only needed in 3D modal — warm in background.
      void preloadImages(owned.map((c) => resolveCardBack(c.cardBackId)));
    } finally {
      // Soft: clear only if still latest (a newer soft owns the spinner otherwise).
      // Hard: clear if still latest (covers any path that didn't reset at start).
      if (gen === loadGenRef.current) {
        setRefreshing(false);
      }
    }
  }, [albumSecret]);

  useEffect(() => {
    void loadAlbum({ soft: false });
    return () => {
      loadGenRef.current += 1;
    };
  }, [loadAlbum]);

  const showPreviewGrid = import.meta.env.DEV && albumView === "landing";
  const baseCards = albumView === "album" ? displayCards : showPreviewGrid ? CARDS : [];

  const seriesFilterItems: SeriesFilterItem[] = useMemo(() => {
    if (albumView === "album" && albumData) {
      if (albumData.series.length < 2) return [];
      return [
        { id: null, name: "Все", owned: albumData.collection.owned, total: albumData.collection.total },
        ...albumData.series.map((s) => ({ id: s.id, name: s.name, owned: s.owned, total: s.total })),
      ];
    }
    if (showPreviewGrid) {
      const seriesList = Object.values(SERIES);
      if (seriesList.length < 2) return [];
      return [
        { id: null, name: "Все", owned: CARDS.length, total: CARDS.length },
        ...seriesList.map((s) => {
          const total = seriesCatalogOrder(s.id).length;
          return { id: s.id, name: s.name, owned: total, total };
        }),
      ];
    }
    return [];
  }, [albumView, albumData, showPreviewGrid]);

  const gridCards = selectedSeriesId
    ? baseCards.filter((c) => seriesIdFromSlug(c.slug) === selectedSeriesId)
    : baseCards;

  const RARITY_ORDER = Object.keys(CFG) as CardDef["rarity"][];
  const sortedCards = sortMode === "off"
    ? gridCards
    : [...gridCards].sort((a, b) => {
      const diff = RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity);
      return sortMode === "asc" ? diff : -diff;
    });

  const cycleSortMode = () => {
    setSortMode((m) => (m === "off" ? "asc" : m === "asc" ? "desc" : "off"));
  };
  const sortAriaLabel = sortMode === "off"
    ? "Сортировка по редкости: выключена"
    : sortMode === "asc"
      ? "Сортировка по редкости: Common → Secret Rare"
      : "Сортировка по редкости: Secret Rare → Common";

  const stars = useMemo(() => Array.from({ length: 120 }, (_, i) => ({
    x: srng(i * 3) * 100,
    y: srng(i * 3 + 1) * 100,
    s: 0.4 + srng(i * 3 + 2) * 2.2,
    o: 0.1 + srng(i * 3 + 3) * 0.4,
    d: 2 + srng(i * 3 + 4) * 3.5,
  })), []);

  useEffect(() => {
    const RADIUS = 320;
    const MAX_DEG = 18;
    const MAX_SCALE = 0.06;

    const resetAll = () => {
      tileRefs.current.forEach(el => {
        if (!el) return;
        el.style.transition = "transform 0.6s cubic-bezier(0.25,0.46,0.45,0.94)";
        el.style.transform = "";
        el.style.zIndex = "";
      });
    };

    const onMove = (e: PointerEvent) => {
      tileRefs.current.forEach(el => {
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < RADIUS) {
          const t = 1 - dist / RADIUS;
          const strength = t * t * MAX_DEG;
          const d = Math.max(dist, 1);
          const rx = -(dy / d) * strength;
          const ry =  (dx / d) * strength;
          const scale = 1 + t * MAX_SCALE;
          el.style.transition = "transform 0.06s linear";
          el.style.transform = cardTiltTransform(rx, ry, scale);
          el.style.zIndex = "10";
        } else {
          el.style.transition = "transform 0.5s cubic-bezier(0.25,0.46,0.45,0.94)";
          el.style.transform = "";
          el.style.zIndex = "";
        }
      });
    };

    window.addEventListener("pointermove", onMove);
    document.addEventListener("pointerleave", resetAll);

    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", resetAll);
    };
  }, []);

  return (
    <div className={`min-h-screen relative ${pageThemeClass}`}>
      {seasonalBackground ? (
        <>
          <div
            className="fixed inset-0 pointer-events-none bg-cover bg-center bg-no-repeat"
            style={{ backgroundImage: `url(${seasonalBackground})` }}
            aria-hidden
          />
          <div
            className="fixed inset-0 pointer-events-none"
            style={{
              background:
                "linear-gradient(180deg, rgba(2,12,26,0.72) 0%, rgba(3,18,34,0.18) 45%, rgba(2,10,22,0.78) 100%)",
            }}
            aria-hidden
          />
          {isSummerTheme && <FallingLeaves />}
          {isWinterTheme && <FallingSnow />}
        </>
      ) : (
        <>
          {/* Star field */}
          <svg className="fixed inset-0 w-full h-full pointer-events-none" xmlns="http://www.w3.org/2000/svg">
            {stars.map((s, i) => (
              <circle key={i} cx={`${s.x}%`} cy={`${s.y}%`} r={s.s} fill="#D4AF37" opacity={s.o}
                style={{ "--op": s.o, animation: `twinkle ${s.d}s ${i * 0.12}s ease-in-out infinite` } as CSSProperties} />
            ))}
          </svg>

          {/* Atmospheric glows */}
          <div className="fixed inset-0 pointer-events-none overflow-hidden">
            <div className="absolute -top-32 left-1/4 w-[700px] h-[500px] rounded-full opacity-[0.035]"
              style={{ background: "radial-gradient(ellipse, #4080E0, transparent)" }} />
            <div className="absolute -bottom-32 right-1/4 w-[700px] h-[500px] rounded-full opacity-[0.035]"
              style={{ background: "radial-gradient(ellipse, #9040E0, transparent)" }} />
          </div>
        </>
      )}

      {/* Header */}
      <header className="relative z-10 text-center px-4 pt-7 pb-6 sm:pt-10 sm:pb-8">
        <div className="album-header-scrim hidden" aria-hidden />
        <div className="relative">
          <p className="album-eyebrow-hero type-eyebrow type-eyebrow--hero text-[#3A4A6A] mb-2">
            Дворцовая сокровищница
          </p>
          <h1 className="album-title type-display-1"
            style={{
              background: "linear-gradient(135deg, #9A8050 0%, #F0D060 35%, #D4AF37 55%, #F0D060 75%, #9A8050 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}>
            Enchanted Vault
          </h1>
          <p className="album-eyebrow type-eyebrow mt-3 text-[#50608A]">
            {albumView === "album" && albumData ? (
              <>
                @{albumData.u} · Коллекция {albumData.collection.owned} из {albumData.collection.total}
                <AlbumToolbarIcons
                  showFilter={seriesFilterItems.length > 0}
                  filterOpen={filterBarOpen}
                  onToggleFilter={() => setFilterBarOpen((v) => !v)}
                  sortMode={sortMode}
                  sortAriaLabel={sortAriaLabel}
                  onCycleSort={cycleSortMode}
                  showRefresh
                  refreshing={refreshing}
                  onRefresh={() => void loadAlbum({ soft: true })}
                />
              </>
            ) : albumView === "loading" ? (
              "Загрузка альбома…"
            ) : albumView === "offline" ? (
              "Альбом доступен на стриме"
            ) : albumView === "unauthorized" ? (
              "Ссылка недействительна"
            ) : albumView === "not_found" ? (
              "Игрок не найден"
            ) : albumView === "landing" ? (
              showPreviewGrid ? (
                <>
                  {ruCount(CARDS.length, ["карта", "карты", "карт"])} ·{" "}
                  {ruCount(Object.keys(CFG).length, ["редкость", "редкости", "редкостей"])} · предпросмотр
                  <AlbumToolbarIcons
                    showFilter={seriesFilterItems.length > 0}
                    filterOpen={filterBarOpen}
                    onToggleFilter={() => setFilterBarOpen((v) => !v)}
                    sortMode={sortMode}
                    sortAriaLabel={sortAriaLabel}
                    onCycleSort={cycleSortMode}
                  />
                </>
              ) : (
                "Получите ссылку командой !альбом в чате стрима"
              )
            ) : (
              <>
                {ruCount(CARDS.length, ["карта", "карты", "карт"])} ·{" "}
                {ruCount(Object.keys(CFG).length, ["редкость", "редкости", "редкостей"])}
              </>
            )}
          </p>
          <div className="album-ornament flex items-center justify-center gap-2 sm:gap-3 mt-3 sm:mt-4 opacity-35">
            <div className="h-px w-16 sm:w-28 md:w-44" style={{ background: "linear-gradient(to right, transparent, #D4AF37)" }} />
            <svg width="14" height="14" viewBox="-7 -7 14 14">
              <StarPoly cx={0} cy={0} r={6} n={8} inner={0.5} fill="#D4AF37" opacity={1} />
            </svg>
            <div className="h-px w-16 sm:w-28 md:w-44" style={{ background: "linear-gradient(to left, transparent, #D4AF37)" }} />
          </div>
        </div>
      </header>

      {/* Card grid */}
      <main className="relative z-10 px-3 sm:px-5 md:px-6 pb-16 sm:pb-20">
        {albumView === "loading" && (
          <p className="album-status text-center type-eyebrow text-[#50608A] py-20">Загрузка альбома…</p>
        )}
        {(albumView === "offline" || albumView === "unauthorized" || albumView === "not_found") && (
          <p className="album-status text-center type-eyebrow text-[#50608A] py-20">
            {albumView === "offline" && "Альбом доступен на стриме — туннель выключен или API недоступен."}
            {albumView === "unauthorized" && "Ссылка недействительна или устарела."}
            {albumView === "not_found" && "Игрок не найден."}
          </p>
        )}
        {albumView === "landing" && !showPreviewGrid && (
          <p className="album-status text-center type-eyebrow text-[#50608A] max-w-lg mx-auto py-10">
            Откройте альбом по персональной ссылке из чата GoodGame. Полный каталог карт здесь не показывается.
          </p>
        )}
        <AnimatePresence initial={false}>
          {filterBarOpen && seriesFilterItems.length > 0 && baseCards.length > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              style={{ overflow: "hidden" }}
            >
              <SeriesFilterBar
                items={seriesFilterItems}
                selectedId={selectedSeriesId}
                onSelect={setSelectedSeriesId}
              />
            </motion.div>
          )}
        </AnimatePresence>
        {sortedCards.length > 0 && (
        <div className="grid grid-cols-2 min-[480px]:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-4 md:gap-5 max-w-[1600px] mx-auto">
          {sortedCards.map((card, idx) => (
            <CardTile
              key={`${card.princess}-${idx}`}
              idx={idx}
              princess={card.princess}
              rarity={card.rarity}
              portrait={card.portrait}
              tileRef={el => { tileRefs.current[idx] = el; }}
              onClick={() => setSelectedCard(card)}
            />
          ))}
          {/* Рубашка — только в DEV-превью каталога; в !альбом не показываем (owned-only). */}
          {showPreviewGrid && (
            <CardBackTile
              idx={sortedCards.length}
              tileRef={el => { tileRefs.current[sortedCards.length] = el; }}
            />
          )}
        </div>
        )}
        {albumView === "album" && displayCards.length === 0 && (
          <p className="album-status text-center type-eyebrow text-[#50608A] py-20">В альбоме пока нет карт.</p>
        )}
        {albumView === "album" && displayCards.length > 0 && sortedCards.length === 0 && (
          <p className="album-status text-center type-eyebrow text-[#50608A] py-20">В этой серии пока нет полученных карт.</p>
        )}

        {/* Footer ornament */}
        <div className="text-center mt-14 flex flex-col items-center gap-2">
          <div className="album-footer-ornament flex items-center gap-3 opacity-20">
            <div className="h-px w-16" style={{ background: "linear-gradient(to right, transparent, #D4AF37)" }} />
            <svg width="10" height="10" viewBox="-5 -5 10 10">
              <StarPoly cx={0} cy={0} r={4} n={4} fill="#D4AF37" opacity={1} />
            </svg>
            <div className="h-px w-16" style={{ background: "linear-gradient(to left, transparent, #D4AF37)" }} />
          </div>
          <p className="album-meta type-meta" style={{ color: "#5C6C94" }}>
            {showPreviewGrid
              ? "Фантастический коллекционер · Классический набор"
              : albumData?.series?.length
                ? albumData.series.map((s) => s.name).join(" · ")
                : "Серия «Фантастический коллекционер» · Тираж № 001"}
          </p>
          <p className="album-meta-dim type-meta mt-1" style={{ color: "#465577" }}>
            © 2026 klon008
          </p>
        </div>
      </main>

      <AnimatePresence>
        {selectedCard && (
          <CardModal card={selectedCard} onClose={() => setSelectedCard(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}
