import { LogOut, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { ALLERGENS, CITIES, type DietType, type UserProfile } from '../types';

interface AuthModalProps {
  user: UserProfile | null;
  onClose: () => void;
  onAuthenticated: (token: string, user: UserProfile) => void;
  onProfileUpdated: (user: UserProfile) => void;
  onLogout: () => void;
}

export function AuthModal({
  user,
  onClose,
  onAuthenticated,
  onProfileUpdated,
  onLogout,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState(user?.name ?? '');
  const [city, setCity] = useState(user?.city ?? 'Bengaluru');
  const [address, setAddress] = useState(user?.address ?? '');
  const [diet, setDiet] = useState<DietType>(user?.diet ?? 'veg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [budget, setBudget] = useState(String(user?.budget ?? 500));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleDemo = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.demoLogin();
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Demo sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') {
        const res = await api.login(email, password);
        onAuthenticated(res.token, res.user);
      } else {
        const res = await api.register({
          email,
          password,
          name,
          city,
          address,
          diet,
          allergens,
          budget: Number(budget) || 500,
        });
        onAuthenticated(res.token, res.user);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await api.updateProfile({
        name,
        city,
        address,
        diet,
        allergens,
        budget: Number(budget) || 500,
      });
      onProfileUpdated(res.user);
      setSavedMsg('Profile updated. Guardrails now enforce your new diet and allergens.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
          <h2 className="font-display text-lg font-semibold text-[#141413]">
            {user ? 'Your Dietary Profile' : mode === 'login' ? 'Sign in to Twiggy Genie' : 'Create your account'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-[#141413]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[80vh] overflow-y-auto px-6 py-5">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {error}
            </div>
          )}
          {savedMsg && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
              {savedMsg}
            </div>
          )}

          {user ? (
            <form onSubmit={handleProfileSave} className="space-y-4">
              <div className="text-xs text-stone-500">
                {user.email} <span aria-hidden="true">·</span> Per-user isolated cart & orders
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-600">Full name</span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-[#141413] outline-none focus:border-[#C84B11] focus:bg-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-600">City</span>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-[#141413] outline-none focus:border-[#C84B11] focus:bg-white"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-stone-600">Delivery address</span>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-[#141413] outline-none focus:border-[#C84B11] focus:bg-white"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-600">Diet guardrail</span>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-[#141413] outline-none focus:border-[#C84B11] focus:bg-white"
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain-friendly</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-vegetarian</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-600">Default budget (₹)</span>
                  <input
                    type="number"
                    min={50}
                    max={50000}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-sm tabular-nums text-[#141413] outline-none focus:border-[#C84B11] focus:bg-white"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-stone-600">Allergens to strictly block</span>
                <div className="flex flex-wrap gap-2">
                  {ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        type="button"
                        key={a}
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                          active
                            ? 'border-[#C84B11] bg-[#C84B11] text-white'
                            : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-stone-200 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    onLogout();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-red-700"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#C84B11] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#A93D0B] disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Save profile'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center gap-1 rounded-lg bg-stone-100 p-1">
                <button
                  type="button"
                  onClick={() => { setMode('login'); setError(null); }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                    mode === 'login' ? 'bg-white text-[#141413] shadow-sm' : 'text-stone-600 hover:text-[#141413]'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('register'); setError(null); }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                    mode === 'register' ? 'bg-white text-[#141413] shadow-sm' : 'text-stone-600 hover:text-[#141413]'
                  }`}
                >
                  Create account
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                {mode === 'register' && (
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-stone-600">Full name</span>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Priya Nair"
                      className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-[#C84B11] focus:bg-white"
                    />
                  </label>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-600">Email</span>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-[#C84B11] focus:bg-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-600">Password</span>
                  <input
                    required
                    type="password"
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-[#C84B11] focus:bg-white"
                  />
                </label>

                {mode === 'register' && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-stone-600">City</span>
                        <select
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-[#C84B11] focus:bg-white"
                        >
                          {CITIES.map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-stone-600">Diet</span>
                        <select
                          value={diet}
                          onChange={(e) => setDiet(e.target.value as DietType)}
                          className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-[#C84B11] focus:bg-white"
                        >
                          <option value="veg">Vegetarian</option>
                          <option value="jain">Jain-friendly</option>
                          <option value="eggetarian">Eggetarian</option>
                          <option value="nonveg">Non-vegetarian</option>
                        </select>
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-stone-600">Address</span>
                      <input
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Leave blank to use a default city landmark"
                        className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-[#C84B11] focus:bg-white"
                      />
                    </label>
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-stone-600">Allergens</span>
                      <div className="flex flex-wrap gap-1.5">
                        {ALLERGENS.map((a) => {
                          const active = allergens.includes(a);
                          return (
                            <button
                              type="button"
                              key={a}
                              onClick={() => toggleAllergen(a)}
                              className={`rounded-md border px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                                active
                                  ? 'border-[#C84B11] bg-[#C84B11] text-white'
                                  : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
                              }`}
                            >
                              {a.replace('_', ' ')}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-[#C84B11] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#A93D0B] disabled:opacity-50"
                >
                  {busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}
                </button>
              </form>

              <div className="border-t border-stone-200 pt-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDemo}
                  className="w-full rounded-lg border border-stone-200 bg-stone-50 py-2.5 text-sm font-medium text-[#141413] transition-colors hover:bg-stone-100"
                >
                  Continue with Demo Profile (Veg · No Peanut · Bengaluru)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
