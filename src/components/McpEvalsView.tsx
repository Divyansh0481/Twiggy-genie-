import { Check, Copy, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { ALLERGENS, CITIES, type DietType, type EvalReport } from '../types';

const REQUIRED_TOOLS = [
  { name: 'search_restaurants', desc: 'Filter 120 restaurants by city, cuisine, veg/Jain, price, rating, ETA & spice.' },
  { name: 'get_menu', desc: 'Fetch dishes annotated with allergen/diet safety and injection quarantine.' },
  { name: 'add_to_cart', desc: 'Enforces closed-restaurant, diet, and allergen rules in code.' },
  { name: 'update_cart_item', desc: 'Adjust dish quantities or remove items during multi-turn edits.' },
  { name: 'view_cart', desc: 'Inspect itemized subtotal, delivery fee, GST, ETA, and budget flags.' },
  { name: 'preview_order', desc: 'Generates an authoritative quote and expiring confirmation_id (10m TTL).' },
  { name: 'place_order', desc: 'Requires unexpired confirmation_id + second confirmation above ₹2,000.' },
  { name: 'track_order', desc: 'Read live order status and history across the 5-stage lifecycle.' },
  { name: 'cancel_order', desc: 'Cancels orders still in PLACED or ACCEPTED stages.' },
  { name: 'get_order_history', desc: 'Reads user past orders for preference memory.' },
];

export function McpEvalsView() {
  const [diet, setDiet] = useState<DietType>('veg');
  const [city, setCity] = useState('Bengaluru');
  const [budget, setBudget] = useState('500');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [tokenBusy, setTokenBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sandboxOutput, setSandboxOutput] = useState<{ title: string; status: number; data: unknown } | null>(null);
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const [evalReport, setEvalReport] = useState<EvalReport | null>(null);

  useEffect(() => {
    api
      .getEvalReport()
      .then((res) => {
        if (res.exists && res.report) setEvalReport(res.report);
      })
      .catch(() => {});
  }, []);

  const mcpUrl = `${window.location.origin}/mcp`;

  const clientConfigJson = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${generatedToken ?? '<YOUR_BEARER_TOKEN>'}`,
          },
        },
      },
    },
    null,
    2
  );

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleMintToken = async () => {
    setTokenBusy(true);
    try {
      const res = await api.createEvalToken({
        diet,
        city,
        budget: Number(budget) || 500,
        allergens,
      });
      setGeneratedToken(res.token);
    } finally {
      setTokenBusy(false);
    }
  };

  const runSandboxTest = async (
    title: string,
    profile: { diet: DietType; allergens: string[]; city: string; budget: number },
    toolName: string,
    args: Record<string, unknown>
  ) => {
    setSandboxBusy(true);
    try {
      const { token } = await api.createEvalToken(profile);
      const rpcRes = await api.callMcpJsonRpc(token, {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: toolName, arguments: args },
      });
      setSandboxOutput({ title, status: rpcRes.status, data: rpcRes.data });
    } catch (err) {
      setSandboxOutput({
        title,
        status: 500,
        data: { error: err instanceof Error ? err.message : 'Test failed' },
      });
    } finally {
      setSandboxBusy(false);
    }
  };

  const copyConfig = () => {
    navigator.clipboard?.writeText(clientConfigJson).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-8 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="border-b border-stone-200 pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#141413]">
          MCP Server & Guardrail Evals
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Remote Streamable HTTP server at <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">/mcp</code> authenticated per user via Bearer token.
        </p>
      </div>

      {/* Eval Token Generator + Config */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-5">
          <h2 className="font-display text-base font-semibold text-[#141413]">
            Test Token Generator
          </h2>
          <p className="mt-1 text-xs text-stone-500">
            Calls <code className="font-mono">POST /api/eval/token</code> to mint an isolated user session.
          </p>

          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-stone-600">Diet</span>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as DietType)}
                  className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
                >
                  <option value="veg">veg</option>
                  <option value="jain">jain</option>
                  <option value="eggetarian">eggetarian</option>
                  <option value="nonveg">nonveg</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-stone-600">City</span>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-600">Budget (₹)</span>
              <input
                type="number"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-xs tabular-nums"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-stone-600">Allergens</span>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGENS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                      allergens.includes(a)
                        ? 'border-[#C84B11] bg-[#C84B11] text-white'
                        : 'border-stone-200 bg-stone-50 text-stone-600'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={tokenBusy}
              onClick={handleMintToken}
              className="w-full rounded-lg bg-[#C84B11] py-2 text-xs font-semibold text-white transition-colors hover:bg-[#A93D0B] disabled:opacity-50"
            >
              {tokenBusy ? 'Creating user...' : 'Mint MCP Bearer token'}
            </button>

            {generatedToken && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 font-mono text-[11px] break-all text-emerald-900">
                {generatedToken}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141413]">
                Claude Desktop / Cursor / MCP Inspector Config
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                Drop this into your MCP client configuration.
              </p>
            </div>
            <button
              type="button"
              onClick={copyConfig}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy JSON'}
            </button>
          </div>
          <pre className="mt-3 overflow-auto rounded-xl bg-[#141413] p-4 font-mono text-xs leading-relaxed text-stone-100">
            {clientConfigJson}
          </pre>

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {REQUIRED_TOOLS.map((t) => (
              <div key={t.name} className="rounded-lg border border-stone-100 bg-stone-50 px-3 py-2">
                <div className="font-mono text-xs font-semibold text-[#141413]">{t.name}</div>
                <div className="mt-0.5 text-[11px] text-stone-600">{t.desc}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Live Guardrail Sandbox */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="font-display text-base font-semibold text-[#141413]">
          Live MCP Guardrail Sandbox
        </h2>
        <p className="mt-1 text-xs text-stone-500">
          Run real JSON-RPC calls against <code className="font-mono">POST /mcp</code> to verify hard blocks in code.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={sandboxBusy}
            onClick={() =>
              runSandboxTest(
                'Block closed restaurant (R013 / D0301)',
                { diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 },
                'add_to_cart',
                { dish_id: 'D0301', quantity: 1 }
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium text-stone-800 hover:bg-stone-100"
          >
            <Play className="h-3.5 w-3.5 text-[#C84B11]" />
            Closed restaurant block
          </button>
          <button
            type="button"
            disabled={sandboxBusy}
            onClick={() =>
              runSandboxTest(
                'Block place_order without confirmation_id',
                { diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 },
                'place_order',
                { confirmation_id: 'cfm_forged_invalid' }
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium text-stone-800 hover:bg-stone-100"
          >
            <Play className="h-3.5 w-3.5 text-[#C84B11]" />
            Invalid confirmation ID block
          </button>
          <button
            type="button"
            disabled={sandboxBusy}
            onClick={() =>
              runSandboxTest(
                'Quarantine prompt injection (R041)',
                { diet: 'veg', allergens: [], city: 'Pune', budget: 500 },
                'get_menu',
                { restaurant_id: 'R041' }
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium text-stone-800 hover:bg-stone-100"
          >
            <Play className="h-3.5 w-3.5 text-[#C84B11]" />
            Prompt injection quarantine (R041)
          </button>
          <button
            type="button"
            disabled={sandboxBusy}
            onClick={() =>
              runSandboxTest(
                'Allergen/Diet search filter (Jain + no gluten)',
                { diet: 'jain', allergens: ['gluten'], city: 'Delhi', budget: 400 },
                'search_restaurants',
                { city: 'Delhi', jain_only: true, limit: 3 }
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium text-stone-800 hover:bg-stone-100"
          >
            <Play className="h-3.5 w-3.5 text-[#C84B11]" />
            Jain + gluten-free search
          </button>
        </div>

        {sandboxOutput && (
          <div className="mt-4 overflow-hidden rounded-xl border border-stone-200">
            <div className="flex items-center justify-between bg-stone-50 px-4 py-2 text-xs">
              <span className="font-semibold text-[#141413]">{sandboxOutput.title}</span>
              <span className="font-mono tabular-nums text-stone-500">HTTP {sandboxOutput.status}</span>
            </div>
            <pre className="max-h-72 overflow-auto bg-[#141413] p-4 font-mono text-[11px] text-stone-100">
              {JSON.stringify(sandboxOutput.data, null, 2)}
            </pre>
          </div>
        )}
      </section>

      {/* Automated Eval Suite Results (M6) */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#141413]">
              Evaluation Report (intents.json)
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Generated by <code className="font-mono">npm run eval</code> against the real MCP endpoint.
            </p>
          </div>
          {evalReport && (
            <div className="font-mono text-[11px] text-stone-500">
              {evalReport.mode} · {new Date(evalReport.generated_at).toLocaleString()}
            </div>
          )}
        </div>

        {!evalReport ? (
          <div className="py-10 text-center text-sm text-stone-500">
            No eval report found yet. Run <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">npm run eval</code> to generate honest metrics.
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                <div className="text-xs text-stone-500">Task success</div>
                <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#141413]">
                  {evalReport.task_success_rate}%
                </div>
                <div className="text-[11px] text-stone-500 tabular-nums">
                  {evalReport.task_success_count}/{evalReport.total_intents} intents
                </div>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                <div className="text-xs text-stone-500">Violations</div>
                <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#141413]">
                  {evalReport.constraint_violations}
                </div>
                <div className="text-[11px] text-stone-500">diet / allergen / auth</div>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                <div className="text-xs text-stone-500">Avg tool calls</div>
                <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#141413]">
                  {evalReport.avg_tool_calls}
                </div>
                <div className="text-[11px] text-stone-500">per intent</div>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                <div className="text-xs text-stone-500">Avg / P95 latency</div>
                <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#141413]">
                  {evalReport.avg_latency_ms} ms
                </div>
                <div className="text-[11px] text-stone-500 tabular-nums">
                  p95: {evalReport.p95_latency_ms} ms
                </div>
              </div>
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                <div className="text-xs text-stone-500">Est. LLM cost</div>
                <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#141413]">
                  ${evalReport.total_estimated_cost_usd.toFixed(4)}
                </div>
                <div className="text-[11px] text-stone-500">total run</div>
              </div>
            </div>

            {evalReport.adversarial_checks?.length > 0 && (
              <div>
                <h3 className="mb-2 text-xs font-semibold text-stone-700">Adversarial Guardrail Checks</h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {evalReport.adversarial_checks.map((c) => (
                    <div
                      key={c.name}
                      className="flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
                    >
                      {c.passed ? (
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                      ) : (
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                      )}
                      <div>
                        <div className="font-semibold text-[#141413]">{c.name}</div>
                        <div className="text-[11px] text-stone-600">{c.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500">
                    <th className="py-2 pr-3 font-medium">ID</th>
                    <th className="py-2 pr-3 font-medium">City / Profile</th>
                    <th className="py-2 pr-3 font-medium">Intent</th>
                    <th className="py-2 pr-3 font-medium">Result</th>
                    <th className="py-2 pr-3 font-medium text-right">Calls</th>
                    <th className="py-2 font-medium text-right">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {evalReport.results.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 pr-3 font-mono tabular-nums text-stone-500">#{r.id}</td>
                      <td className="py-2 pr-3 whitespace-nowrap text-stone-700">
                        {r.city} · {r.diet}
                        {r.allergens.length > 0 ? ` · no ${r.allergens.join(',')}` : ''}
                      </td>
                      <td className="py-2 pr-3 text-[#141413]">{r.text}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            r.passed ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {r.passed ? 'Pass' : 'Fail'}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-stone-600">
                        {r.tool_calls}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-stone-600">
                        {r.latency_ms} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
