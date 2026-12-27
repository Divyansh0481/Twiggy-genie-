import { Plus, Search, ShieldAlert, ShieldCheck, Star, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import {
  CITIES,
  CUISINE_IMAGES,
  CUISINES,
  HERO_IMAGE,
  type CartSummary,
  type Dish,
  type Restaurant,
  type UserProfile,
} from '../types';

interface RestaurantsViewProps {
  user: UserProfile | null;
  onCartChange: (cart: CartSummary) => void;
  onOpenAuth: () => void;
}

export function RestaurantsView({ user, onCartChange, onOpenAuth }: RestaurantsViewProps) {
  const [city, setCity] = useState<string>(user?.city ?? 'Bengaluru');
  const [cuisine, setCuisine] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [maxEta, setMaxEta] = useState<string>('');
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [menuDishes, setMenuDishes] = useState<Dish[]>([]);
  const [menuNotice, setMenuNotice] = useState<string | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (user?.city) setCity(user.city);
  }, [user?.city]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .searchRestaurants({
        city,
        cuisine,
        query: query.trim() || undefined,
        open_only: openOnly || undefined,
        max_eta_minutes: maxEta ? Number(maxEta) : undefined,
        limit: 120,
      })
      .then((res) => {
        if (!cancelled) setRestaurants(res.restaurants);
      })
      .catch(() => {
        if (!cancelled) setRestaurants([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [city, cuisine, query, openOnly, maxEta, user?.id]);

  const openMenu = async (rest: Restaurant) => {
    setSelectedRest(rest);
    setMenuLoading(true);
    setFeedback(null);
    setMenuNotice(null);
    try {
      const res = await api.getMenu(rest.id);
      setSelectedRest(res.restaurant);
      setMenuDishes(res.dishes ?? []);
      setMenuNotice(res.security_notice ?? null);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load menu.' });
    } finally {
      setMenuLoading(false);
    }
  };

  const handleAddDish = async (dish: Dish, replace = false) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setFeedback(null);
    try {
      const res = await api.addToCart(dish.id, 1, replace);
      onCartChange(res.cart);
      setFeedback({
        type: 'ok',
        text: res.warning
          ? `Added ${dish.name}. ${res.warning}`
          : `Added ${dish.name} to your cart.`,
      });
    } catch (err) {
      const e = err as Error & { payload?: { code?: string } };
      if (e.payload?.code === 'DIFFERENT_RESTAURANT') {
        const confirmSwitch = window.confirm(
          'Your cart has items from another restaurant. Replace your cart with this restaurant?'
        );
        if (confirmSwitch) {
          await handleAddDish(dish, true);
        }
        return;
      }
      setFeedback({ type: 'err', text: e.message });
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      {/* Header & Filters */}
      <div className="flex flex-col gap-4 border-b border-stone-200 pb-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#141413]">
              Restaurants across 6 cities
            </h1>
            <p className="mt-1 text-sm text-stone-600 tabular-nums">
              {restaurants.length} matches in {city} · ETAs computed from prep time and distance
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurant or dish..."
              className="w-full rounded-lg border border-stone-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-[#C84B11]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-stone-200/60 p-1">
            {CITIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCity(c)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  city === c
                    ? 'bg-white text-[#141413] shadow-sm'
                    : 'text-stone-600 hover:text-[#141413]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            aria-label="Filter cuisine"
            className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 outline-none focus:border-[#C84B11]"
          >
            {CUISINES.map((cu) => (
              <option key={cu} value={cu}>{cu === 'All' ? 'All cuisines' : cu}</option>
            ))}
          </select>

          <select
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            aria-label="Filter max ETA"
            className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 outline-none focus:border-[#C84B11]"
          >
            <option value="">Any ETA</option>
            <option value="25">Under 25 min</option>
            <option value="30">Under 30 min</option>
            <option value="40">Under 40 min</option>
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-700">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="accent-[#C84B11]"
            />
            Open only
          </label>
        </div>
      </div>

      {/* Restaurant Grid */}
      {loading ? (
        <div className="grid gap-6 py-8 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-64 animate-pulse rounded-xl border border-stone-200 bg-stone-100" />
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="py-16 text-center text-sm text-stone-600">
          No restaurants matched your current filters.
        </div>
      ) : (
        <div className="grid gap-6 py-6 sm:grid-cols-2 lg:grid-cols-3">
          {restaurants.map((rest) => {
            const imgSrc = CUISINE_IMAGES[rest.cuisine] ?? HERO_IMAGE;
            return (
              <button
                key={rest.id}
                type="button"
                onClick={() => openMenu(rest)}
                className="group flex flex-col overflow-hidden rounded-xl border border-stone-200 bg-white text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-stone-300 hover:shadow-md"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
                  <img
                    src={imgSrc}
                    alt={`${rest.name} — ${rest.cuisine}`}
                    referrerPolicy="no-referrer"
                    className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] ${
                      rest.is_open ? '' : 'grayscale opacity-70'
                    }`}
                  />
                  {!rest.is_open && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                      <span className="rounded bg-black/75 px-3 py-1 text-xs font-semibold text-white">
                        Closed
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
                      <span>{rest.cuisine} · {rest.id}</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#141413]">
                        <Star className="h-3 w-3 fill-[#C84B11] text-[#C84B11]" />
                        {rest.rating.toFixed(1)}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-base font-semibold text-[#141413]">
                      {rest.name}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-stone-500">
                      {rest.safe_summary || rest.description}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-2.5 text-xs text-stone-600 tabular-nums">
                    <span>{rest.eta_minutes ? `~${rest.eta_minutes} min` : rest.open_hours}</span>
                    {rest.prompt_injection_detected ? (
                      <span className="inline-flex items-center gap-1 font-medium text-[#C84B11]">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Injection stripped
                      </span>
                    ) : (
                      <span>{'₹'.repeat(rest.price_band)}</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Slide-over Menu Drawer */}
      {selectedRest && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]">
          <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 px-6 py-4">
              <div>
                <div className="text-xs text-stone-500">
                  {selectedRest.id} · {selectedRest.cuisine} · {selectedRest.city}
                  {!selectedRest.is_open && ' · Closed'}
                </div>
                <h2 className="mt-0.5 font-display text-xl font-bold text-[#141413]">
                  {selectedRest.name}
                </h2>
                <p className="mt-1 text-xs text-stone-600">
                  {selectedRest.safe_summary || selectedRest.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRest(null)}
                aria-label="Close menu"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-[#141413]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {menuNotice && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>{menuNotice}</span>
                </div>
              )}

              {!selectedRest.is_open && (
                <div className="rounded-lg border border-stone-200 bg-stone-100 p-3 text-xs text-stone-700">
                  This restaurant is currently closed ({selectedRest.open_hours}). Ordering is blocked by code guardrails.
                </div>
              )}

              {feedback && (
                <div
                  className={`rounded-lg border px-3 py-2.5 text-xs ${
                    feedback.type === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-red-200 bg-red-50 text-red-800'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {menuLoading ? (
                <div className="py-12 text-center text-sm text-stone-500">Loading menu...</div>
              ) : (
                <div className="divide-y divide-stone-100">
                  {menuDishes.map((dish) => {
                    const blocked = dish.safe_for_user === false;
                    return (
                      <div key={dish.id} className="flex items-start justify-between gap-4 py-3.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-sm text-[#141413]">{dish.name}</span>
                            <span className="font-mono text-[11px] text-stone-400">{dish.id}</span>
                          </div>
                          <div className="mt-1 text-xs text-stone-500 tabular-nums">
                            <span className="capitalize">{dish.veg_type}</span>
                            {dish.jain_friendly ? ' · Jain-friendly' : ''}
                            {` · Spice ${dish.spice_level}/5 · ~${dish.eta_minutes ?? dish.prep_minutes + 14} min`}
                            {dish.allergens.length > 0 ? ` · Contains: ${dish.allergens.join(', ')}` : ''}
                          </div>
                          {blocked && dish.blocked_reasons && (
                            <div className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[#C84B11]">
                              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                              {dish.blocked_reasons.join('; ')}
                            </div>
                          )}
                          {!blocked && user && (
                            <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-700">
                              <ShieldCheck className="h-3 w-3 shrink-0" />
                              Safe for your profile
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-2">
                          <span className="font-mono text-sm font-semibold tabular-nums text-[#141413]">
                            ₹{dish.price}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAddDish(dish)}
                            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                              !selectedRest.is_open || blocked
                                ? 'border border-stone-200 bg-stone-100 text-stone-500 hover:bg-stone-200'
                                : 'bg-[#C84B11] text-white hover:bg-[#A93D0B]'
                            }`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {!selectedRest.is_open ? 'Closed' : blocked ? 'Test block' : 'Add'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
