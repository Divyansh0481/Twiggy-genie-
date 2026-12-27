import { Plus, ShieldCheck, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { CartSummary, DietType, Dish, Restaurant } from '../types';

interface GroupOrderViewProps {
  code: string;
  onExit: () => void;
}

export function GroupOrderView({ code, onExit }: GroupOrderViewProps) {
  const [friendName, setFriendName] = useState('');
  const [hostName, setHostName] = useState('');
  const [hostDiet, setHostDiet] = useState<DietType>('veg');
  const [hostAllergens, setHostAllergens] = useState<string[]>([]);
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadGroup = () => {
    setLoading(true);
    api
      .getGroupCart(code)
      .then((res) => {
        setHostName(res.host_name);
        setHostDiet(res.host_diet);
        setHostAllergens(res.host_allergens);
        setCart(res.cart);
        setRestaurant(res.menu?.restaurant ?? null);
        setDishes(res.menu?.dishes ?? []);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Group link not found.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadGroup();
  }, [code]);

  const handleAdd = async (dish: Dish) => {
    setFeedback(null);
    setError(null);
    try {
      const res = await api.addGroupCartItem(
        code,
        dish.id,
        1,
        friendName.trim() || 'Guest Friend'
      );
      setCart(res.cart);
      setFeedback(`Added ${dish.name} to ${hostName}'s group cart.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add dish.');
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-stone-500">
            <Users className="h-3.5 w-3.5 text-[#C84B11]" />
            Group Order <span className="font-mono font-semibold text-[#141413]">{code}</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#141413]">
            Join {hostName || 'host'}&apos;s order
          </h1>
          <p className="mt-1 text-xs text-stone-600">
            Host guardrails enforced: <span className="capitalize font-medium">{hostDiet}</span>
            {hostAllergens.length > 0 ? ` · No ${hostAllergens.join(', ')}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
        >
          Back to Twiggy Genie
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-stone-500">Loading group cart...</div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-600">Your name</span>
              <input
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                placeholder="e.g. Rohan"
                className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#C84B11]"
              />
            </label>

            {feedback && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                {feedback}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </div>
            )}

            {!restaurant ? (
              <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
                The host hasn&apos;t picked a restaurant yet. Ask them to add the first dish.
              </div>
            ) : (
              <div className="rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
                <div className="px-4 py-3 text-sm font-semibold text-[#141413]">
                  {restaurant.name} · {restaurant.cuisine}
                </div>
                {dishes.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <div className="text-sm font-medium text-[#141413]">{d.name}</div>
                      <div className="text-xs text-stone-500">
                        {d.veg_type} · Spice {d.spice_level}/5 · ₹{d.price}
                        {d.safe_for_user ? (
                          <span className="ml-2 inline-flex items-center gap-0.5 text-emerald-700">
                            <ShieldCheck className="h-3 w-3" /> Safe
                          </span>
                        ) : (
                          <span className="ml-2 text-[#C84B11]">Blocked by host rules</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAdd(d)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#C84B11] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#A93D0B]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-5 lg:col-span-5 lg:self-start">
            <h2 className="font-display text-base font-semibold text-[#141413]">Shared Cart</h2>
            {!cart || cart.items.length === 0 ? (
              <p className="mt-4 text-xs text-stone-500">No items added yet.</p>
            ) : (
              <div className="mt-3 space-y-2 text-xs">
                {cart.items.map((it) => (
                  <div key={`${it.dish_id}-${it.added_by}`} className="flex justify-between gap-2">
                    <span>
                      {it.quantity}× {it.dish_name}{' '}
                      <span className="text-stone-400">({it.added_by})</span>
                    </span>
                    <span className="font-mono tabular-nums">₹{it.line_total}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t border-stone-200 pt-2 font-semibold text-[#141413]">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">₹{cart.total}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
