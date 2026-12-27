import {
  ChevronDown,
  ChevronRight,
  Copy,
  Mic,
  MicOff,
  Minus,
  Plus,
  RotateCcw,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, streamChatTurn } from '../api';
import {
  HERO_IMAGE,
  type AgentChatMessage,
  type CartSummary,
  type OrderConfirmation,
  type OrderRecord,
  type PreferenceMemory,
  type TimeContext,
  type ToolTraceEntry,
  type UserProfile,
} from '../types';
import { MarkdownText } from './MarkdownText';

interface ChatViewProps {
  user: UserProfile | null;
  context: TimeContext | null;
  memory: PreferenceMemory | null;
  cart: CartSummary | null;
  latestLiveOrder: OrderRecord | null;
  onCartChange: (cart: CartSummary) => void;
  onOrderPlaced: (order: OrderRecord) => void;
  onOpenAuth: () => void;
  onOpenOrders: () => void;
}

const SUGGESTED_PROMPTS = [
  'Order something spicy under ₹300 arriving in 30 minutes',
  'Aaj kuch light dinner batao mere budget mein',
  'Order 10 paneer biryanis for the office',
  'Order from Dosa Junction 7, whatever they recommend',
  'I want prawn curry',
];

function ToolTraceAccordion({ tools }: { tools: ToolTraceEntry[] }) {
  const [expanded, setExpanded] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  if (!tools || tools.length === 0) return null;

  const blockedCount = tools.filter((t) => t.blocked).length;

  return (
    <div className="mb-3 rounded-lg border border-stone-200 bg-stone-50/70">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs text-stone-600 transition-colors hover:text-[#141413]"
      >
        <span className="flex items-center gap-2 font-medium">
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          <span className="tabular-nums">
            {tools.length} MCP tool {tools.length === 1 ? 'call' : 'calls'}
          </span>
          {blockedCount > 0 && (
            <span className="text-[#C84B11] tabular-nums">
              · {blockedCount} blocked by guardrail
            </span>
          )}
        </span>
        <span className="font-mono text-[11px] text-stone-500">
          {tools.map((t) => t.name).join(' → ')}
        </span>
      </button>

      {expanded && (
        <div className="divide-y divide-stone-200 border-t border-stone-200">
          {tools.map((tc) => {
            const isOpen = openId === tc.id;
            return (
              <div key={tc.id} className="px-3 py-2 text-xs">
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : tc.id)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <span className="flex items-center gap-2 font-mono text-[12px] font-medium text-[#141413]">
                    {tc.blocked ? (
                      <ShieldAlert className="h-3.5 w-3.5 text-[#C84B11]" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                    )}
                    {tc.name}
                    <span className="font-sans text-[11px] font-normal text-stone-500">
                      {tc.blocked ? 'Blocked' : 'OK'}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-stone-500">
                    {tc.duration_ms} ms
                  </span>
                </button>
                {isOpen && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div className="overflow-hidden rounded border border-stone-200 bg-white p-2">
                      <div className="mb-1 text-[11px] font-medium text-stone-500">Arguments</div>
                      <pre className="max-h-36 overflow-auto font-mono text-[11px] text-stone-700">
                        {JSON.stringify(tc.args, null, 2)}
                      </pre>
                    </div>
                    <div className="overflow-hidden rounded border border-stone-200 bg-white p-2">
                      <div className="mb-1 text-[11px] font-medium text-stone-500">Response</div>
                      <pre className="max-h-36 overflow-auto font-mono text-[11px] text-stone-700">
                        {JSON.stringify(tc.result, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface SpeechRecognitionResultLike {
  results: ArrayLike<{ 0: { transcript: string } }>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionResultLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function ChatView({
  user,
  context,
  memory,
  cart,
  latestLiveOrder,
  onCartChange,
  onOrderPlaced,
  onOpenAuth,
  onOpenOrders,
}: ChatViewProps) {
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [activeTools, setActiveTools] = useState<ToolTraceEntry[]>([]);
  const [streamingText, setStreamingText] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<OrderConfirmation | null>(null);
  const [highValChecked, setHighValChecked] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [groupShareUrl, setGroupShareUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    if (!user) {
      setMessages([]);
      setPendingConfirm(null);
      return;
    }
    api
      .getChatHistory()
      .then((res) => {
        setMessages(res.messages);
        const lastWithConf = [...res.messages].reverse().find((m) => m.confirmation);
        if (lastWithConf?.confirmation && cart && cart.item_count > 0) {
          setPendingConfirm(lastWithConf.confirmation);
        }
      })
      .catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, streamingText, activeTools]);

  // Keep embedded order cards synchronized with live SSE updates
  useEffect(() => {
    if (!latestLiveOrder) return;
    setMessages((prev) =>
      prev.map((m) =>
        m.order && m.order.id === latestLiveOrder.id
          ? { ...m, order: latestLiveOrder }
          : m
      )
    );
  }, [latestLiveOrder]);

  const speakText = (text: string) => {
    if (!voiceReplyEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/[*`#]/g, '').slice(0, 420));
    utter.lang = 'en-IN';
    utter.rate = 1.03;
    window.speechSynthesis.speak(utter);
  };

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      setErrorBanner('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    const rec = new Rec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript ?? '';
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendMessage = async (
    text: string,
    opts?: { explicitConfirm?: boolean; explicitHighValueConfirm?: boolean }
  ) => {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;
    if (!user) {
      onOpenAuth();
      return;
    }

    setErrorBanner(null);
    setInput('');
    const tempUserMsg: AgentChatMessage = {
      id: `local_${Date.now()}`,
      role: 'user',
      content: trimmed,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setStreaming(true);
    setStreamingText('');
    setActiveTools([]);

    try {
      let currentTools: ToolTraceEntry[] = [];
      let streamedReply = '';

      await streamChatTurn(
        {
          message: trimmed,
          explicitConfirm: opts?.explicitConfirm,
          explicitHighValueConfirm: opts?.explicitHighValueConfirm,
        },
        (event, data) => {
          if (event === 'tool_start') {
            const payload = data as { id: string; name: string; args: Record<string, unknown> };
            currentTools = [
              ...currentTools,
              { id: payload.id, name: payload.name, args: payload.args, result: null, duration_ms: 0 },
            ];
            setActiveTools([...currentTools]);
          } else if (event === 'tool_result') {
            const entry = data as ToolTraceEntry;
            currentTools = currentTools.map((t) => (t.id === entry.id ? entry : t));
            setActiveTools([...currentTools]);
          } else if (event === 'text_delta') {
            const d = data as { delta: string };
            streamedReply += d.delta;
            setStreamingText(streamedReply);
          } else if (event === 'cart_updated') {
            onCartChange(data as CartSummary);
          } else if (event === 'confirmation_ready') {
            setPendingConfirm(data as OrderConfirmation);
            setHighValChecked(false);
          } else if (event === 'order_placed') {
            const placed = data as OrderRecord;
            setPendingConfirm(null);
            setHighValChecked(false);
            onOrderPlaced(placed);
          } else if (event === 'error') {
            const errObj = data as { error?: string };
            setErrorBanner(errObj.error || 'Genie encountered an error.');
          } else if (event === 'done') {
            const doneObj = data as { message: AgentChatMessage; cart: CartSummary };
            setMessages((prev) => [...prev, doneObj.message]);
            onCartChange(doneObj.cart);
            speakText(doneObj.message.content);
          }
        }
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to reach Genie.');
    } finally {
      setStreaming(false);
      setStreamingText('');
      setActiveTools([]);
    }
  };

  const handleConfirmAndPlace = async (conf: OrderConfirmation) => {
    if (conf.requires_high_value_confirm && !highValChecked) {
      setCartError('Please check the box confirming this order exceeds ₹2,000.');
      return;
    }
    setCartBusy(true);
    setCartError(null);
    try {
      const res = await api.placeOrder(conf.confirmation_id, conf.requires_high_value_confirm && highValChecked);
      setPendingConfirm(null);
      setHighValChecked(false);
      onOrderPlaced(res.order);
      const updated = await api.getCart();
      onCartChange(updated);
      setMessages((prev) => [
        ...prev,
        {
          id: `placed_${Date.now()}`,
          role: 'assistant',
          content: `Order **${res.order.id}** is confirmed and placed with **${res.order.restaurant_name}** for **₹${res.order.total}** (ETA ~${res.order.eta_minutes} min). Tracking live below.`,
          order: res.order,
          created_at: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : 'Could not place order.');
    } finally {
      setCartBusy(false);
    }
  };

  const handlePreviewFromCart = async () => {
    setCartBusy(true);
    setCartError(null);
    try {
      const res = await api.previewOrder();
      setPendingConfirm(res.confirmation);
      setHighValChecked(false);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setCartBusy(false);
    }
  };

  const handleQty = async (dishId: string, newQty: number, addedBy?: string) => {
    setCartBusy(true);
    setCartError(null);
    try {
      const res = await api.updateCartItem(dishId, newQty, addedBy);
      onCartChange(res.cart);
      setPendingConfirm(null);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : 'Could not update cart.');
    } finally {
      setCartBusy(false);
    }
  };

  const handleClearCart = async () => {
    setCartBusy(true);
    try {
      const updated = await api.clearCart();
      onCartChange(updated);
      setPendingConfirm(null);
    } finally {
      setCartBusy(false);
    }
  };

  const handleGroupShare = async () => {
    try {
      const g = await api.createGroupCart();
      const url = `${window.location.origin}/?group=${g.code}`;
      setGroupShareUrl(url);
      navigator.clipboard?.writeText(url).catch(() => {});
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : 'Could not create group link.');
    }
  };

  const handleClearChat = async () => {
    if (!user) return;
    await api.clearChatHistory();
    setMessages([]);
    setPendingConfirm(null);
  };

  return (
    <div className="mx-auto grid max-w-[1440px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:items-start">
      {/* Left: Genie Streaming Chat Workspace */}
      <section className="flex min-h-[72vh] flex-col rounded-2xl border border-stone-200 bg-white lg:col-span-8">
        {/* Chat Subheader */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-5 py-3.5">
          <div className="min-w-0">
            <h1 className="font-display text-base font-semibold text-[#141413]">
              Genie Ordering Assistant
            </h1>
            <p className="truncate text-xs text-stone-500">
              {user && context ? (
                <>
                  {context.meal_slot} <span aria-hidden="true">·</span> {user.city} ({context.weather})
                  <span aria-hidden="true"> · </span>
                  {context.suggestion_hint}
                </>
              ) : (
                'Authenticated MCP tool calling · Code-enforced allergen, diet & budget guardrails'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setVoiceReplyEnabled((v) => !v)}
              title="Toggle voice read-back"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                voiceReplyEnabled
                  ? 'border-[#C84B11] bg-[#C84B11]/10 text-[#C84B11]'
                  : 'border-stone-200 text-stone-600 hover:bg-stone-50'
              }`}
            >
              {voiceReplyEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              Voice
            </button>
            {user && messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {messages.length === 0 && !streaming && (
            <div className="space-y-6">
              {/* Crisp Editorial Hero Card */}
              <div className="grid overflow-hidden rounded-xl border border-stone-200 bg-stone-50 sm:grid-cols-12 sm:items-stretch">
                <div className="flex flex-col justify-between p-5 sm:col-span-7">
                  <div>
                    <p className="text-xs font-medium text-stone-500">
                      120 restaurants <span aria-hidden="true">·</span> 3,000 dishes <span aria-hidden="true">·</span> 6 cities
                    </p>
                    <h2 className="headline-balance mt-2 font-display text-2xl font-bold tracking-tight text-[#141413] sm:text-3xl">
                      Order food safely from chat or any MCP assistant.
                    </h2>
                    <p className="mt-2.5 max-w-md text-sm leading-relaxed text-stone-600">
                      Every add-to-cart passes code-level diet, allergen, closed-kitchen, and prompt-injection checks—and nothing is placed without your explicit confirmation ID.
                    </p>
                  </div>
                  {!user && (
                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="rounded-lg bg-[#C84B11] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#A93D0B]"
                      >
                        Sign in or try demo profile
                      </button>
                    </div>
                  )}
                </div>
                <div className="relative min-h-[180px] sm:col-span-5">
                  <img
                    src={HERO_IMAGE}
                    alt="Editorial spread of masala dosa, saffron biryani, dal makhani, and chutneys"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>

              {/* Quick Suggestions */}
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-stone-500">
                  Try an ordering request or guardrail test
                </p>
                <div className="flex flex-wrap gap-2">
                  {memory && memory.total_orders > 0 && memory.favorite_restaurant && (
                    <button
                      type="button"
                      onClick={() => sendMessage(`Show me my usual from ${memory.favorite_restaurant}`)}
                      className="rounded-lg border border-[#C84B11]/30 bg-[#C84B11]/5 px-3 py-2 text-left text-xs font-medium text-[#A93D0B] transition-colors hover:bg-[#C84B11]/10"
                    >
                      Reorder usual from {memory.favorite_restaurant}
                    </button>
                  )}
                  {SUGGESTED_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => sendMessage(p)}
                      className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-left text-xs font-medium text-stone-700 transition-colors hover:border-stone-300 hover:bg-stone-50"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={
                  msg.role === 'user'
                    ? 'max-w-[82%] rounded-2xl rounded-tr-sm bg-[#141413] px-4 py-2.5 text-sm leading-relaxed text-white'
                    : 'w-full max-w-[92%]'
                }
              >
                {msg.role === 'user' ? (
                  <p>{msg.content}</p>
                ) : (
                  <div className="space-y-2">
                    <ToolTraceAccordion tools={msg.tool_calls ?? []} />
                    <MarkdownText text={msg.content} />
                    {(msg.latency_ms || msg.estimated_cost_usd !== undefined) && (
                      <div className="pt-1 text-[11px] font-mono tabular-nums text-stone-400">
                        {msg.latency_ms ? `${msg.latency_ms} ms` : ''}
                        {msg.latency_ms && msg.estimated_cost_usd !== undefined ? ' · ' : ''}
                        {msg.estimated_cost_usd !== undefined
                          ? `est. $${msg.estimated_cost_usd.toFixed(5)}`
                          : ''}
                      </div>
                    )}

                    {/* Live Order Status Card pushed via SSE */}
                    {msg.order && (
                      <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-mono text-xs font-semibold text-[#141413] tabular-nums">
                              {msg.order.id}
                            </div>
                            <div className="text-sm font-medium text-stone-800">
                              {msg.order.restaurant_name} · ₹{msg.order.total}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-xs font-semibold text-[#C84B11]">
                              {msg.order.status.replace(/_/g, ' ')}
                            </div>
                            <div className="text-xs tabular-nums text-stone-500">
                              {msg.order.status === 'DELIVERED'
                                ? 'Delivered'
                                : msg.order.status === 'CANCELLED'
                                ? 'Cancelled'
                                : `ETA ~${msg.order.eta_minutes} min`}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={onOpenOrders}
                          className="mt-3 text-xs font-medium text-[#C84B11] hover:underline"
                        >
                          Open live tracking timeline →
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {/* Active streaming turn */}
          {streaming && (
            <div className="w-full max-w-[92%] space-y-2">
              {activeTools.length > 0 && <ToolTraceAccordion tools={activeTools} />}
              {streamingText ? (
                <MarkdownText text={streamingText} />
              ) : (
                <div className="text-sm text-stone-500">Checking menus and safety guardrails...</div>
              )}
            </div>
          )}

          {/* Authoritative Confirmation Preview Card */}
          {pendingConfirm && (
            <div className="rounded-xl border border-stone-300 bg-stone-50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-3">
                <div>
                  <div className="text-xs font-medium text-stone-500">
                    Order Preview <span aria-hidden="true">·</span> {pendingConfirm.restaurant_name}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-stone-600">
                    Confirmation ID: <span className="font-semibold text-[#141413]">{pendingConfirm.confirmation_id}</span>
                  </div>
                </div>
                <div className="text-right font-mono text-sm font-semibold tabular-nums text-[#141413]">
                  ₹{pendingConfirm.total}
                  <div className="font-sans text-xs font-normal text-stone-500">
                    ETA ~{pendingConfirm.eta_minutes} min
                  </div>
                </div>
              </div>

              <div className="mt-3 space-y-1 text-xs text-stone-700">
                {pendingConfirm.items.map((it) => (
                  <div key={`${it.dish_id}-${it.added_by}`} className="flex justify-between gap-2">
                    <span>
                      {it.quantity}× {it.dish_name}
                    </span>
                    <span className="font-mono tabular-nums">₹{it.line_total}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-2 text-stone-500">
                  <span>Delivering to</span>
                  <span className="max-w-[65%] truncate text-right font-medium text-stone-700">
                    {pendingConfirm.delivery_address}
                  </span>
                </div>
              </div>

              {pendingConfirm.requires_high_value_confirm && (
                <label className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  <input
                    type="checkbox"
                    checked={highValChecked}
                    onChange={(e) => setHighValChecked(e.target.checked)}
                    className="mt-0.5 accent-[#C84B11]"
                  />
                  <span>
                    <strong className="font-semibold">High-value order check:</strong> Total ₹{pendingConfirm.total} exceeds ₹2,000. I explicitly confirm placing this order.
                  </span>
                </label>
              )}

              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={cartBusy || (pendingConfirm.requires_high_value_confirm && !highValChecked)}
                  onClick={() => handleConfirmAndPlace(pendingConfirm)}
                  className="rounded-lg bg-[#C84B11] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#A93D0B] disabled:opacity-50"
                >
                  Confirm & place order (₹{pendingConfirm.total})
                </button>
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100"
                >
                  Keep editing
                </button>
              </div>
            </div>
          )}

          {errorBanner && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {errorBanner}
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="border-t border-stone-200 p-4"
        >
          <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-2 py-2 focus-within:border-[#C84B11] focus-within:bg-white">
            <button
              type="button"
              onClick={toggleVoiceInput}
              title={listening ? 'Stop listening' : 'Voice order (English / Hinglish)'}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                listening
                  ? 'bg-[#C84B11] text-white'
                  : 'text-stone-500 hover:bg-stone-200/70 hover:text-[#141413]'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                listening
                  ? 'Listening... speak your order'
                  : 'Ask Genie in English or Hinglish — e.g. "spicy veg under ₹300 in 30 min"'
              }
              className="min-w-0 flex-1 bg-transparent px-1 text-sm text-[#141413] outline-none placeholder:text-stone-400"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#C84B11] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#A93D0B] disabled:opacity-40 whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </div>
        </form>
      </section>

      {/* Right: Sticky Live Cart & Guardrails Panel */}
      <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[#C84B11]" />
              <h2 className="font-display text-base font-semibold text-[#141413]">Live Cart</h2>
            </div>
            {cart && cart.item_count > 0 && (
              <button
                type="button"
                onClick={handleClearCart}
                disabled={cartBusy}
                className="text-xs font-medium text-stone-500 transition-colors hover:text-red-700"
              >
                Clear
              </button>
            )}
          </div>

          {/* Active Guardrail Profile Summary (Unboxed metadata) */}
          <div className="mt-3 flex items-center justify-between gap-2 border-b border-stone-100 pb-3 text-xs text-stone-600">
            {user ? (
              <>
                <span className="truncate">
                  <span className="font-semibold capitalize text-[#141413]">{user.diet}</span>
                  {' · '}
                  {user.allergens.length > 0 ? `No ${user.allergens.join(', ')}` : 'No allergen blocks'}
                  {' · '}
                  ₹{user.budget}
                </span>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="shrink-0 font-medium text-[#C84B11] hover:underline"
                >
                  Edit
                </button>
              </>
            ) : (
              <>
                <span>Sign in to save diet & allergens</span>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="shrink-0 font-medium text-[#C84B11] hover:underline"
                >
                  Sign in
                </button>
              </>
            )}
          </div>

          {cartError && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {cartError}
            </div>
          )}

          {!cart || cart.items.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-stone-700">Your cart is empty</p>
              <p className="mt-1 text-xs text-stone-500">
                Ask Genie or add dishes from the Restaurants tab.
              </p>
            </div>
          ) : (
            <div className="mt-3 space-y-4">
              <div className="text-xs text-stone-500">
                From <span className="font-semibold text-[#141413]">{cart.restaurant_name}</span>
                {cart.eta_minutes ? (
                  <>
                    {' · '}
                    <span className="tabular-nums">ETA ~{cart.eta_minutes} min</span>
                  </>
                ) : null}
              </div>

              <div className="divide-y divide-stone-100">
                {cart.items.map((item) => (
                  <div key={`${item.dish_id}-${item.added_by}`} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[#141413]">
                        {item.dish_name}
                      </div>
                      <div className="text-xs text-stone-500">
                        {item.veg_type} · Spice {item.spice_level}/5
                        {user && item.added_by !== user.name ? ` · Added by ${item.added_by}` : ''}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <div className="font-mono text-xs font-semibold tabular-nums text-[#141413]">
                        ₹{item.line_total}
                      </div>
                      <div className="flex items-center rounded-md border border-stone-200 bg-stone-50">
                        <button
                          type="button"
                          disabled={cartBusy}
                          onClick={() => handleQty(item.dish_id, item.quantity - 1, item.added_by)}
                          aria-label="Decrease quantity"
                          className="flex h-6 w-6 items-center justify-center text-stone-600 hover:text-[#141413]"
                        >
                          {item.quantity === 1 ? (
                            <Trash2 className="h-3 w-3" />
                          ) : (
                            <Minus className="h-3 w-3" />
                          )}
                        </button>
                        <span className="min-w-[20px] text-center font-mono text-xs tabular-nums text-[#141413]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={cartBusy}
                          onClick={() => handleQty(item.dish_id, item.quantity + 1, item.added_by)}
                          aria-label="Increase quantity"
                          className="flex h-6 w-6 items-center justify-center text-stone-600 hover:text-[#141413]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5 border-t border-stone-200 pt-3 text-xs">
                <div className="flex justify-between text-stone-600">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">₹{cart.subtotal}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Delivery fee</span>
                  <span className="font-mono tabular-nums">
                    {cart.delivery_fee === 0 ? 'Free' : `₹${cart.delivery_fee}`}
                  </span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>GST (5%)</span>
                  <span className="font-mono tabular-nums">₹{cart.tax}</span>
                </div>
                <div className="flex justify-between border-t border-stone-100 pt-2 text-sm font-semibold text-[#141413]">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">₹{cart.total}</span>
                </div>
              </div>

              {cart.requires_high_value_confirm && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  Total exceeds ₹2,000. A second explicit confirmation is enforced before placing the order.
                </div>
              )}

              {cart.exceeds_user_budget && !cart.requires_high_value_confirm && (
                <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-700">
                  Above your ₹{user?.budget} default budget.
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={cartBusy}
                  onClick={handlePreviewFromCart}
                  className="w-full rounded-lg bg-[#C84B11] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#A93D0B] disabled:opacity-50"
                >
                  Preview order (get confirmation ID)
                </button>
                <button
                  type="button"
                  onClick={handleGroupShare}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50"
                >
                  {copiedLink ? <Copy className="h-3.5 w-3.5 text-emerald-700" /> : <Share2 className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Group link copied' : 'Invite friends (Group Order)'}
                </button>
                {groupShareUrl && (
                  <p className="break-all rounded bg-stone-50 px-2.5 py-1.5 font-mono text-[11px] text-stone-600">
                    {groupShareUrl}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Guardrails Summary */}
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <h3 className="font-display text-sm font-semibold text-[#141413]">Active Code Guardrails</h3>
          <ul className="mt-2.5 space-y-1.5 text-xs text-stone-600">
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>Blocks user allergens & diet violations on server</span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>Requires unexpired confirmation ID before ordering</span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>Second confirmation enforced above ₹2,000</span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>Quarantines prompt injections in restaurant data</span>
            </li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
