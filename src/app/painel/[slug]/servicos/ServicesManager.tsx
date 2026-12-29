"use client";

import { useState, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Input, Label, Select } from "@/components/ui";
import { Switch } from "@/components/Switch";
import { AnimatePresence } from "framer-motion";
import { MotionModal } from "@/components/MotionModal";
import { formatServicePrice, formatDuration, formatBRL, cn } from "@/lib/utils";
import type { Tables } from "@/lib/database.types";
import type { Niche } from "@/lib/themes";
import { SERVICE_PRESETS } from "@/lib/servicePresets";
import { SERVICE_COLORS, defaultServiceColor } from "@/lib/serviceColors";
import type { ServiceInsight } from "@/lib/serviceInsights";
import {
  ArrowsClockwise,
  CalendarX,
  CaretDown,
  Check,
  CircleNotch,
  Clock,
  House,
  MagicWand,
  PencilSimple,
  Percent,
  Plus,
  ShieldCheck,
  Sparkle,
  Stack,
  Tag,
  Timer,
  Warning,
  Trash,
  TrendUp,
  X,
} from "@phosphor-icons/react/dist/ssr";

type Service = Tables<"services">;
type PriceType = "fixed" | "from" | "on_request";
type Prod = { id: string; name: string; unit: string | null; cost_price?: number; package_size?: number | null };
type SP = { service_id: string; product_id: string; quantity: number };
type RecipeRow = { product_id: string; quantity: string };
type Category = { id: string; name: string; sort_order: number };

const PRICE_TYPE_LABEL: Record<PriceType, string> = {
  fixed: "Valor exato",
  from: "A partir de",
  on_request: "Sob consulta",
};

export function ServicesManager({
  salonId,
  niche,
  homeServiceEnabled = false,
  initial,
  products,
  serviceProducts,
  initialCategories,
  insights = {},
}: {
  salonId: string;
  niche: Niche;
  /** Liga a marcação de domicílio. Desligado, o campo nem aparece — não
      adianta escolher o que sai do salão se o salão não atende fora dele. */
  homeServiceEnabled?: boolean;
  initial: Service[];
  products: Prod[];
  serviceProducts: SP[];
  initialCategories: Category[];
  insights?: Record<string, ServiceInsight>;
}) {
  const [services, setServices] = useState<Service[]>(initial);
  const [svcProducts, setSvcProducts] = useState<SP[]>(serviceProducts);
  const [categories, setCategories] = useState<Category[]>(initialCategories);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [presetOpen, setPresetOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [catBusy, setCatBusy] = useState(false);
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [duration, setDuration] = useState("30");
  const [price, setPrice] = useState("");
  const [priceType, setPriceType] = useState<PriceType>("fixed");
  const [commission, setCommission] = useState("");
  const [color, setColor] = useState<string>(SERVICE_COLORS[0]);
  const [hasProcessing, setHasProcessing] = useState(false);
  const [processing, setProcessing] = useState("30");
  const [finish, setFinish] = useState("15");
  const [bringOwnTools, setBringOwnTools] = useState(false);
  const [allowsHome, setAllowsHome] = useState(false);
  // Dias até o lembrete "hora do retorno" no WhatsApp; vazio = não lembra.
  const [returnDays, setReturnDays] = useState("");
  const [recipe, setRecipe] = useState<RecipeRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const supabase = createClient();

  // Custo de insumos por serviço → margem (preço − comissão − insumos).
  // Guarda o custo por UNIDADE BASE: pra produto de peso, custo por embalagem
  // dividido pelo tamanho da embalagem (ex.: R$45 / 1000g). Pra 'un',
  // package_size = 1, então continua sendo o custo por unidade.
  const productCost = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of products) m[p.id] = Number(p.cost_price ?? 0) / (Number(p.package_size) || 1);
    return m;
  }, [products]);

  function insumoCostOf(serviceId: string) {
    return svcProducts
      .filter((sp) => sp.service_id === serviceId)
      .reduce((s, sp) => s + sp.quantity * (productCost[sp.product_id] ?? 0), 0);
  }

  function marginOf(s: Service): number | null {
    if (s.price_type === "on_request") return null;
    const price = Number(s.price);
    const commission = price * ((s.commission_percent ?? 0) / 100);
    return price - commission - insumoCostOf(s.id);
  }

  // Margem real (90 dias): preço e comissão médios de verdade, não os do
  // cadastro — só o custo de insumo continua estimado (não tem como saber
  // ao certo quanto foi consumido por atendimento específico).
  function realMarginOf(s: Service): number | null {
    const ins = insights[s.id];
    if (!ins || ins.bookings === 0) return null;
    const avgPrice = ins.revenue / ins.bookings;
    return avgPrice - ins.avgCommission - insumoCostOf(s.id);
  }

  const DORMANT_WINDOW_DAYS = 90;
  function isDormant(s: Service): boolean {
    if (!s.is_active) return false;
    return !insights[s.id] || insights[s.id].bookings === 0;
  }

  function resetForm() {
    setName(""); setPrice(""); setDuration("30"); setCommission("");
    setPriceType("fixed"); setCategoryId(null);
    setColor(defaultServiceColor(services.length));
    setHasProcessing(false); setProcessing("30"); setFinish("15");
    setBringOwnTools(false);
    setAllowsHome(false);
    setReturnDays("");
    setRecipe([]);
    setEditingId(null);
  }

  function openNew() {
    resetForm();
    setAdding(true);
  }

  function openEdit(svc: Service) {
    setName(svc.name);
    setCategoryId(svc.category_id ?? null);
    setDuration(String(svc.duration_min));
    setPrice(svc.price ? String(svc.price).replace(".", ",") : "");
    setPriceType((svc.price_type as PriceType) ?? "fixed");
    setCommission(svc.commission_percent != null ? String(svc.commission_percent) : "");
    setColor(svc.color ?? defaultServiceColor(0));
    setHasProcessing(svc.processing_time_min > 0);
    setProcessing(String(svc.processing_time_min || 30));
    setFinish(String(svc.finish_time_min || 15));
    setBringOwnTools(svc.bring_own_tools ?? false);
    setAllowsHome(svc.allows_home_service ?? false);
    setReturnDays(svc.return_days != null ? String(svc.return_days) : "");
    setRecipe(
      svcProducts
        .filter((sp) => sp.service_id === svc.id)
        .map((sp) => ({ product_id: sp.product_id, quantity: String(sp.quantity) })),
    );
    setEditingId(svc.id);
    setAdding(true);
  }

  function setRecipeRow(idx: number, patch: Partial<RecipeRow>) {
    setRecipe((r) => r.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  function closeForm() {
    resetForm();
    setErr(null);
    setAdding(false);
  }

  async function save() {
    if (!name) return;
    // Mesma faixa do CHECK no banco: fora dela o save falharia com erro genérico.
    const retorno = returnDays.trim() === "" ? null : parseInt(returnDays, 10);
    if (retorno !== null && (!Number.isInteger(retorno) || retorno < 5 || retorno > 365)) {
      setErr("O retorno precisa ficar entre 5 e 365 dias, ou em branco.");
      return;
    }
    setBusy(true);
    setErr(null);
    const payload = {
      name,
      category_id: categoryId,
      duration_min: parseInt(duration) || 30,
      price: priceType === "on_request" ? 0 : parseFloat(price.replace(",", ".")) || 0,
      price_type: priceType,
      commission_percent: commission ? parseFloat(commission.replace(",", ".")) : null,
      color,
      processing_time_min: hasProcessing ? parseInt(processing) || 0 : 0,
      finish_time_min: hasProcessing ? parseInt(finish) || 0 : 0,
      bring_own_tools: bringOwnTools,
      allows_home_service: allowsHome,
      return_days: retorno,
    };
    let saved: Service | null = null;
    if (editingId) {
      const { data, error } = await supabase
        .from("services").update(payload).eq("id", editingId).select().single();
      if (error || !data) { setErr("Não foi possível salvar o serviço. Tente novamente."); setBusy(false); return; }
      saved = data as Service;
      setServices((s) => s.map((x) => (x.id === editingId ? saved! : x)));
    } else {
      const { data, error } = await supabase
        .from("services").insert({ salon_id: salonId, ...payload }).select().single();
      if (error || !data) { setErr("Não foi possível criar o serviço. Tente novamente."); setBusy(false); return; }
      saved = data as Service;
      setServices((s) => [saved!, ...s]);
    }

    // sincroniza a receita de insumos (service_products)
    const svcId = saved.id;
    const prevRecipe = svcProducts.filter((x) => x.service_id === svcId);
    const { error: delErr } = await supabase.from("service_products").delete().eq("service_id", svcId);
    if (delErr) {
      setErr("Serviço salvo, mas não foi possível atualizar os insumos. Edite novamente.");
      setBusy(false);
      return;
    }
    const rows = recipe
      .filter((r) => r.product_id && (parseFloat(r.quantity.replace(",", ".")) || 0) > 0)
      .map((r) => ({
        salon_id: salonId,
        service_id: svcId,
        product_id: r.product_id,
        quantity: parseFloat(r.quantity.replace(",", ".")) || 1,
      }));
    if (rows.length) {
      const { error: insErr } = await supabase.from("service_products").insert(rows);
      if (insErr) {
        // restaura a receita anterior para não deixar o serviço sem insumos
        if (prevRecipe.length) {
          await supabase.from("service_products").insert(
            prevRecipe.map((r) => ({ salon_id: salonId, service_id: svcId, product_id: r.product_id, quantity: r.quantity })),
          );
        }
        setErr("Serviço salvo, mas não foi possível atualizar os insumos. Edite novamente.");
        setBusy(false);
        return;
      }
    }
    setSvcProducts((sp) => [
      ...sp.filter((x) => x.service_id !== svcId),
      ...rows.map((r) => ({ service_id: r.service_id, product_id: r.product_id, quantity: r.quantity })),
    ]);

    setBusy(false);
    closeForm();
  }

  async function addPresets(picked: { name: string; duration: number }[]) {
    if (!picked.length) {
      setPresetOpen(false);
      return;
    }
    const rows = picked.map((p, i) => ({
      salon_id: salonId,
      name: p.name,
      duration_min: p.duration,
      price: 0,
      commission_percent: null,
      color: defaultServiceColor(services.length + i),
      processing_time_min: 0,
      finish_time_min: 0,
    }));
    const { data, error } = await supabase.from("services").insert(rows).select();
    if (error || !data) {
      setErr("Não foi possível adicionar os serviços escolhidos. Tente novamente.");
    } else {
      setServices((s) => [...(data as Service[]), ...s]);
    }
    setPresetOpen(false);
  }

  /**
   * A lixeira apagava no primeiro clique, sem perguntar — e ela fica colada
   * no lápis de editar. Serviço apagado leva junto preço, comissão e receita
   * de insumos; não há desfazer.
   */
  async function remove(svc: Service) {
    if (!window.confirm(
      `Excluir o serviço "${svc.name}"? Ele sai da sua lista e do link de agendamento.`,
    )) return;
    const prev = services;
    setErr(null);
    setServices((s) => s.filter((x) => x.id !== svc.id));
    const { error } = await supabase.from("services").delete().eq("id", svc.id);
    if (error) {
      setServices(prev);
      setErr(`Não foi possível excluir "${svc.name}" — ele pode estar em agendamentos já registrados.`);
    }
  }

  async function addCategory() {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    setCatBusy(true);
    const { data, error } = await supabase
      .from("service_categories")
      .insert({ salon_id: salonId, name: trimmed, sort_order: categories.length })
      .select("id, name, sort_order")
      .single();
    if (error || !data) {
      setErr("Não foi possível criar a categoria. Tente novamente.");
    } else {
      setCategories((c) => [...c, data as Category]);
      setNewCatName("");
    }
    setCatBusy(false);
  }

  async function deleteCategory(cat: Category) {
    const usados = services.filter((x) => x.category_id === cat.id).length;
    if (!window.confirm(
      usados > 0
        ? `Excluir a categoria "${cat.name}"? Os ${usados} serviço(s) dela ficam sem categoria (não são apagados).`
        : `Excluir a categoria "${cat.name}"?`,
    )) return;
    setErr(null);
    const { error } = await supabase.from("service_categories").delete().eq("id", cat.id);
    if (error) {
      setErr(`Não foi possível excluir a categoria "${cat.name}".`);
      return;
    }
    setCategories((c) => c.filter((x) => x.id !== cat.id));
    setServices((s) => s.map((x) => x.category_id === cat.id ? { ...x, category_id: null } : x));
  }

  async function toggleActive(svc: Service) {
    const prev = services;
    setErr(null);
    setServices((s) => s.map((x) => (x.id === svc.id ? { ...x, is_active: !x.is_active } : x)));
    const { error } = await supabase.from("services").update({ is_active: !svc.is_active }).eq("id", svc.id);
    if (error) {
      setServices(prev); // desfaz se o banco recusar
      setErr(`Não foi possível ${svc.is_active ? "desativar" : "ativar"} "${svc.name}".`);
    }
  }

  // Margem ao vivo no editor (a partir do formulário aberto).
  const livePrice = priceType === "on_request" ? 0 : parseFloat(price.replace(",", ".")) || 0;
  const liveCommission = livePrice * ((parseFloat(commission.replace(",", ".")) || 0) / 100);
  const liveInsumo = recipe.reduce(
    (s, r) => s + (parseFloat(r.quantity.replace(",", ".")) || 0) * (productCost[r.product_id] ?? 0),
    0,
  );
  const liveMargin = livePrice - liveCommission - liveInsumo;

  return (
    <div className="space-y-6 zl-fade isolate">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Serviços</h1>
          <p className="text-muted-foreground text-sm">Os serviços que aparecem no link de agendamento.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setPresetOpen(true)}>
            <MagicWand aria-hidden className="h-4 w-4" /> Serviços comuns
          </Button>
          <Button onClick={openNew}>
            <Plus aria-hidden className="h-4 w-4" /> Novo serviço
          </Button>
        </div>
      </div>

      {/* Falhas fora do editor — excluir, ativar, categoria — precisavam de um
          lugar na página: o aviso do formulário só existe com o modal aberto. */}
      {err && !adding && (
        <div role="alert" className="flex items-start gap-2 rounded-[var(--radius)] border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          <Warning aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{err}</span>
          <button
            type="button" onClick={() => setErr(null)} aria-label="Dispensar aviso"
            className="shrink-0 rounded p-0.5 hover:bg-red-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
          >
            <X aria-hidden className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Gerenciar categorias */}
      <div className="rounded-[var(--radius)] border border-border bg-card overflow-hidden">
        <button
          type="button"
          onClick={() => setCatOpen((v) => !v)}
          aria-expanded={catOpen}
          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <Tag aria-hidden className="h-4 w-4 text-primary" /> Categorias de serviço
            {categories.length > 0 && (
              <span className="text-xs bg-muted text-muted-foreground rounded-full px-2 py-0.5">{categories.length}</span>
            )}
          </span>
          <CaretDown aria-hidden className={`h-4 w-4 text-muted-foreground transition-transform ${catOpen ? "rotate-180" : ""}`} />
        </button>
        {catOpen && (
          <div className="border-t border-border p-4 space-y-3">
            <p className="text-xs text-muted-foreground">
              Crie categorias para organizar seus serviços (ex: Cortes, Coloração, Manicure). Elas aparecem como filtros no link de agendamento.
            </p>
            {categories.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <span key={c.id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-sm">
                    {c.name}
                    <button
                      type="button"
                      onClick={() => deleteCategory(c)}
                      aria-label={`Excluir categoria ${c.name}`}
                      className="rounded-full text-muted-foreground transition hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <Input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nome da categoria"
                onKeyDown={(e) => e.key === "Enter" && addCategory()}
                className="flex-1"
              />
              <Button onClick={addCategory} disabled={catBusy || !newCatName.trim()} variant="outline">
                {catBusy ? <CircleNotch className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Adicionar
              </Button>
            </div>
          </div>
        )}
      </div>

      <AnimatePresence>
        {presetOpen && (
          <PresetPicker
            key="presets"
            niche={niche}
            existing={services.map((s) => s.name.trim().toLowerCase())}
            onClose={() => setPresetOpen(false)}
            onConfirm={addPresets}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {adding && (
          <MotionModal key="add-service" onClose={closeForm} lado>
            <Card className="w-full sm:max-w-lg mx-auto max-h-[90vh] overflow-auto p-6 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
          <div className="flex items-center justify-between mb-1">
            <h2 className="font-display font-semibold">
              {editingId ? "Editar serviço" : "Novo serviço"}
            </h2>
            <button
              type="button" onClick={closeForm} aria-label="Fechar"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sname">Nome do serviço</Label>
              <Input id="sname" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Corte feminino" />
            </div>
            {categories.length > 0 && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="scat">Categoria — opcional</Label>
                <Select id="scat" value={categoryId ?? ""} onValueChange={(v) => setCategoryId(v || null)}>
                  <option value="">Sem categoria</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="sdur">Duração (min)</Label>
              <Input id="sdur" type="number" value={duration} onChange={(e) => setDuration(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="scom">Comissão (%) — opcional</Label>
              <Input id="scom" value={commission} onChange={(e) => setCommission(e.target.value)} placeholder="Ex: 40" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sptype">Tipo de preço</Label>
              <Select id="sptype" value={priceType} onValueChange={(v) => setPriceType(v as PriceType)}>
                {(Object.keys(PRICE_TYPE_LABEL) as PriceType[]).map((t) => (
                  <option key={t} value={t}>{PRICE_TYPE_LABEL[t]}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sprice">
                {priceType === "from" ? "Valor inicial (R$)" : "Preço (R$)"}
              </Label>
              <Input
                id="sprice"
                value={priceType === "on_request" ? "" : price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0,00"
                disabled={priceType === "on_request"}
              />
              {priceType === "on_request" && (
                <p className="text-xs text-muted-foreground">A cliente vê &ldquo;Sob consulta&rdquo;.</p>
              )}
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Cor na agenda</Label>
              <div className="flex flex-wrap gap-2">
                {SERVICE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={color === c}
                    onClick={() => setColor(c)}
                    aria-label={`Cor ${c}`}
                    className={`h-7 w-7 rounded-full transition ${color === c ? "ring-2 ring-offset-2 ring-foreground/60" : "hover:scale-110"}`}
                    style={{ background: c }}
                  >
                    {color === c && <Check className="h-4 w-4 text-white mx-auto" />}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Usada para identificar o serviço na agenda (quando a cor está por serviço).</p>
            </div>
          </div>
          {/* Tempo de pausa (química / coloração) */}
          <div className="rounded-[var(--radius)] border border-border p-4">
            <div className="flex items-start gap-3">
              <Switch
                checked={hasProcessing}
                onChange={setHasProcessing}
                label="Este serviço tem tempo de pausa"
                className="mt-0.5"
              />
              <div>
                <p className="text-sm font-medium flex items-center gap-1.5">
                  <Timer className="h-4 w-4 text-primary" /> Tem tempo de pausa?
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Para coloração/química: a profissional fica livre enquanto o produto age e
                  pode atender outra cliente nesse intervalo.
                </p>
              </div>
            </div>
            {hasProcessing && (
              <>
                <div className="grid sm:grid-cols-2 gap-4 mt-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="proc">Pausa — produto agindo (min)</Label>
                    <Input id="proc" type="number" value={processing} onChange={(e) => setProcessing(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fin">Trabalho final (min)</Label>
                    <Input id="fin" type="number" value={finish} onChange={(e) => setFinish(e.target.value)} />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  Tempo total da cliente:{" "}
                  <b className="text-foreground">{(parseInt(duration) || 0) + (parseInt(processing) || 0) + (parseInt(finish) || 0)} min</b>{" "}
                  · profissional ocupada apenas{" "}
                  <b className="text-foreground">{(parseInt(duration) || 0) + (parseInt(finish) || 0)} min</b>.
                </p>
              </>
            )}
          </div>

          {/* Selo: cliente pode trazer o próprio material (manicure/pedicure).
              Não faz sentido em barbearia — oculto nesse nicho. */}
          {niche !== "barbearia" && (
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="flex items-start gap-3">
                <Switch
                  checked={bringOwnTools}
                  onChange={setBringOwnTools}
                  label="Cliente pode trazer o próprio material"
                  className="mt-0.5"
                />
                <div>
                  <p className="text-sm font-medium flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-primary" /> Cliente pode trazer o próprio material?
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Para manicure/pedicure e afins: mostra no agendamento um convite para a cliente
                    trazer o próprio alicate/esmalte se quiser (uso pessoal). Deixa claro que é opcional
                    e que o salão segue todos os protocolos de higiene.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Domicílio por serviço, não por salão: dá pra fazer esmaltação na
              casa da cliente e não dá pra fazer alongamento em fibra (precisa
              de cabine, exaustor). Chave geral traria pedido do serviço errado
              e a profissional só descobriria na porta. */}
          {homeServiceEnabled && (
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="flex items-start gap-3">
                <Switch
                  checked={allowsHome}
                  onChange={setAllowsHome}
                  label="Faz este serviço em domicílio"
                  className="mt-0.5"
                />
                <div>
                  <p className="text-sm font-medium flex items-center gap-1.5">
                    <House className="h-4 w-4 text-primary" /> Você faz este serviço em domicílio?
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Só os serviços marcados aqui podem ser pedidos para atendimento
                    em casa. Deixe desligado o que depende de equipamento do salão.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Retorno: alimenta o lembrete "Hora do retorno" do WhatsApp. */}
          <div className="rounded-[var(--radius)] border border-border p-4">
            <Label htmlFor="svc-return" className="flex items-center gap-1.5">
              <ArrowsClockwise className="h-4 w-4 text-primary" /> Retorno em quantos dias?
            </Label>
            <p className="text-xs text-muted-foreground mt-0.5">
              Opcional. Ex.: coloração 30, sobrancelha 15, barba 10. Com o WhatsApp
              conectado e &ldquo;Hora do retorno&rdquo; ligado, a cliente recebe um lembrete
              quando o prazo chega.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <Input
                id="svc-return"
                type="number"
                inputMode="numeric"
                min={5}
                max={365}
                value={returnDays}
                onChange={(e) => setReturnDays(e.target.value)}
                placeholder="—"
                className="w-24"
              />
              <span className="text-sm text-muted-foreground">dias</span>
            </div>
          </div>

          {/* Insumos consumidos por atendimento (estoque inteligente) */}
          <div className="rounded-[var(--radius)] border border-border p-4">
            <p className="text-sm font-medium flex items-center gap-1.5">
              <Stack className="h-4 w-4 text-primary" /> Insumos consumidos por atendimento
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Ao finalizar o atendimento, estes produtos são descontados do estoque automaticamente.
            </p>
            {products.length === 0 ? (
              <p className="text-xs text-muted-foreground mt-3">
                Cadastre produtos no Estoque para vincular insumos.
              </p>
            ) : (
              <div className="space-y-2 mt-3">
                {recipe.map((r, idx) => {
                  const prod = products.find((p) => p.id === r.product_id);
                  return (
                    <div key={idx} className="flex gap-2 items-center">
                      <Select value={r.product_id} onValueChange={(v) => setRecipeRow(idx, { product_id: v })} className="flex-1">
                        <option value="">Selecione o produto</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </Select>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={r.quantity}
                        onChange={(e) => setRecipeRow(idx, { quantity: e.target.value })}
                        className="w-24"
                        placeholder="Qtd"
                      />
                      <span className="text-xs text-muted-foreground w-10 shrink-0">{prod?.unit ?? ""}</span>
                      <button type="button" onClick={() => setRecipe((a) => a.filter((_, i) => i !== idx))} className="p-2 text-muted-foreground hover:text-red-600">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setRecipe((a) => [...a, { product_id: "", quantity: "1" }])}
                  className="text-sm text-primary font-medium flex items-center gap-1"
                >
                  <Plus className="h-3.5 w-3.5" /> Adicionar insumo
                </button>
              </div>
            )}
          </div>

          {/* Margem estimada do serviço */}
          {priceType !== "on_request" && (
            <div className="rounded-[var(--radius)] border border-border p-4 bg-secondary/40">
              <p className="text-sm font-medium flex items-center gap-1.5">
                <Percent className="h-4 w-4 text-primary" /> Lucro estimado por atendimento
              </p>
              <div className="mt-2 space-y-1 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Preço</span><span>{formatBRL(livePrice)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">− Comissão</span><span>{formatBRL(liveCommission)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">− Insumos</span><span>{formatBRL(liveInsumo)}</span></div>
                <div className="flex justify-between font-semibold pt-1 border-t border-border">
                  <span>Lucro</span>
                  <span className={liveMargin < 0 ? "text-red-600" : "text-emerald-600"}>{formatBRL(liveMargin)}</span>
                </div>
              </div>
            </div>
          )}

          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}

          <div className="flex gap-2 mt-2">
            <Button onClick={save} disabled={busy || !name} className="flex-1">
              {busy && <CircleNotch className="h-4 w-4 animate-spin" />}
              {editingId ? "Salvar" : "Adicionar"}
            </Button>
            <Button variant="ghost" onClick={closeForm}>Cancelar</Button>
          </div>
            </Card>
          </MotionModal>
        )}
      </AnimatePresence>

      {services.length === 0 ? (
        <div className="rounded-[var(--radius)] border border-dashed border-border p-10 text-center">
          <Sparkle className="h-8 w-8 mx-auto text-muted-foreground" />
          <p className="text-sm text-muted-foreground mt-3">Nenhum serviço cadastrado ainda.</p>
        </div>
      ) : categories.length === 0 ? (
        <ServiceList
          services={services} onEdit={openEdit} onRemove={remove} onToggle={toggleActive}
          margin={marginOf} realMargin={realMarginOf} insights={insights} isDormant={isDormant}
          dormantWindowDays={DORMANT_WINDOW_DAYS}
        />
      ) : (
        <div className="space-y-4">
          <ServiceListHeader />
          {[...categories, { id: "__none__", name: "Sem categoria", sort_order: 9999 }].map((cat) => {
            const group = services.filter((s) =>
              cat.id === "__none__" ? !s.category_id : s.category_id === cat.id,
            );
            if (group.length === 0) return null;
            return (
              <div key={cat.id}>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1.5">
                  <Tag className="h-3 w-3" /> {cat.name}
                </p>
                <ServiceList
                  services={group} showHeader={false} onEdit={openEdit} onRemove={remove} onToggle={toggleActive}
                  margin={marginOf} realMargin={realMarginOf} insights={insights} isDormant={isDormant}
                  dormantWindowDays={DORMANT_WINDOW_DAYS}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ───────────────────── Lista de serviços (reutilizável) ───────────────────── */
/** Colunas no desktop largo; cabeçalho e linhas usam a mesma grade para alinhar. */
const SERVICE_COLS = "lg:grid lg:grid-cols-[minmax(0,1fr)_6.5rem_5.5rem_7rem_6.5rem_10rem] lg:items-center lg:gap-4";

function ServiceListHeader() {
  return (
    <div aria-hidden className={cn("hidden px-4 text-xs font-medium text-muted-foreground", SERVICE_COLS)}>
      <span className="pl-6">Serviço</span>
      <span>Duração</span>
      <span>Comissão</span>
      <span>Lucro</span>
      <span>Preço</span>
      <span className="text-right">Status e ações</span>
    </div>
  );
}

function ServiceList({
  services,
  showHeader = true,
  onEdit,
  onRemove,
  onToggle,
  margin,
  realMargin,
  insights,
  isDormant,
  dormantWindowDays,
}: {
  services: Tables<"services">[];
  onEdit: (s: Tables<"services">) => void;
  onRemove: (s: Tables<"services">) => void;
  onToggle: (s: Tables<"services">) => void;
  margin?: (s: Tables<"services">) => number | null;
  realMargin?: (s: Tables<"services">) => number | null;
  insights?: Record<string, ServiceInsight>;
  isDormant?: (s: Tables<"services">) => boolean;
  dormantWindowDays?: number;
  /** Agrupado por categoria, o cabeçalho aparece uma vez só, no topo. */
  showHeader?: boolean;
}) {
  return (
    <div className="space-y-2">
      {showHeader && <ServiceListHeader />}
      {services.map((s) => {
        const real = realMargin?.(s) ?? null;
        const estimated = margin?.(s) ?? null;
        const m = real ?? estimated;
        const bookings = insights?.[s.id]?.bookings ?? 0;
        const dormant = isDormant?.(s) ?? false;
        return (
        <div
          key={s.id}
          className={cn(
            "flex flex-col gap-3 rounded-[var(--radius)] border border-border bg-card p-4 sm:flex-row sm:items-center sm:gap-4",
            SERVICE_COLS,
            !s.is_active && "opacity-60",
          )}
        >
          {/* Bloco de informações — ocupa a linha toda no mobile */}
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span aria-hidden className="mt-1 h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: s.color ?? "#cbd5e1" }} title="Cor na agenda" />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                <span className="min-w-0 lg:truncate">{s.name}</span>
                {bookings > 0 && (
                  <span
                    className="hidden lg:inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-foreground/70"
                    title={`${bookings} atendimento(s) concluído(s) nos últimos ${dormantWindowDays ?? 90} dias`}
                  >
                    <TrendUp aria-hidden className="h-3 w-3" /> {bookings}x
                  </span>
                )}
                {dormant && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 text-amber-700 px-2 py-0.5 text-[10px] font-medium">
                    <CalendarX className="h-3 w-3" /> parado há {dormantWindowDays ?? 90}+ dias
                  </span>
                )}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground lg:hidden">
                <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {formatDuration(s.duration_min)}</span>
                {s.commission_percent != null && (
                  <span className="flex items-center gap-1"><Percent className="h-3 w-3" /> {s.commission_percent}%</span>
                )}
                {s.processing_time_min > 0 && (
                  <span className="flex items-center gap-1 text-primary"><Timer className="h-3 w-3" /> pausa {s.processing_time_min}min</span>
                )}
                {bookings > 0 && (
                  <span className="flex items-center gap-1 text-foreground/70" title={`${bookings} atendimento(s) concluído(s) nos últimos ${dormantWindowDays ?? 90} dias`}>
                    <TrendUp className="h-3 w-3" /> {bookings}x
                  </span>
                )}
                {m != null && (
                  <span className={`flex items-center gap-1 ${m < 0 ? "text-red-600" : "text-emerald-600"}`}>
                    <Percent aria-hidden className="h-3 w-3" /> lucro{real != null ? " real" : " est."} {formatBRL(m)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Colunas do desktop largo; abaixo disso os mesmos dados ficam na
              linha de detalhes embaixo do nome. */}
          <span className="hidden lg:block text-sm tabular-nums">
            {formatDuration(s.duration_min)}
            {s.processing_time_min > 0 && (
              <span className="block text-xs text-primary">+ pausa {s.processing_time_min}min</span>
            )}
          </span>
          <span className="hidden lg:block text-sm tabular-nums">
            {s.commission_percent != null ? `${s.commission_percent}%` : <span className="text-muted-foreground">—</span>}
          </span>
          <span className="hidden lg:block text-sm tabular-nums">
            {m != null ? (
              <>
                <span className={m < 0 ? "text-red-600" : "text-emerald-600"}>{formatBRL(m)}</span>
                <span className="block text-xs text-muted-foreground">{real != null ? "real" : "estimado"}</span>
              </>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </span>

          {/* Preço + ações — descem para baixo do bloco no mobile, alinhados à
              direita no tablet e viram duas colunas no desktop largo */}
          <div className="flex items-center justify-between gap-1 border-t border-border pt-3 pl-6 sm:justify-end sm:border-t-0 sm:pt-0 sm:pl-0 lg:contents">
            <span className="font-semibold text-primary text-sm tabular-nums">
              {formatServicePrice(Number(s.price), s.price_type)}
            </span>
            <div className="flex items-center gap-1 lg:justify-end">
              {/* O rótulo mostra o estado ATUAL, mas o clique inverte — sem
                  aria-pressed dava para entender "Ativo" como "ativar". */}
              <button
                type="button"
                onClick={() => onToggle(s)}
                aria-pressed={s.is_active}
                aria-label={`${s.name}: ${s.is_active ? "ativo" : "inativo"}`}
                className="rounded-full border border-border px-2.5 py-1 max-lg:min-h-9 max-lg:px-3 text-xs transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                {s.is_active ? "Ativo" : "Inativo"}
              </button>
              <button
                type="button" onClick={() => onEdit(s)} aria-label={`Editar ${s.name}`}
                className="grid h-9 w-9 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <PencilSimple aria-hidden className="h-4 w-4" />
              </button>
              <button
                type="button" onClick={() => onRemove(s)} aria-label={`Excluir ${s.name}`}
                className="grid h-9 w-9 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <Trash aria-hidden className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
        );
      })}
    </div>
  );
}

/* ───────────────────── Seletor de serviços comuns ───────────────────── */
function PresetPicker({
  niche,
  existing,
  onClose,
  onConfirm,
}: {
  niche: Niche;
  existing: string[];
  onClose: () => void;
  onConfirm: (picked: { name: string; duration: number }[]) => Promise<void>;
}) {
  const presets = SERVICE_PRESETS[niche] ?? [];
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const has = (name: string) => existing.includes(name.trim().toLowerCase());

  function toggle(name: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(name)) n.delete(name);
      else n.add(name);
      return n;
    });
  }

  // agrupa por categoria
  const grouped = presets.reduce<Record<string, typeof presets>>((acc, p) => {
    (acc[p.category] ??= []).push(p);
    return acc;
  }, {});

  async function confirm() {
    setBusy(true);
    await onConfirm(presets.filter((p) => selected.has(p.name)));
    setBusy(false);
  }

  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-lg mx-auto max-h-[85vh] overflow-auto p-6 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-display text-lg font-bold flex items-center gap-2">
            <MagicWand className="h-5 w-5 text-primary" /> Serviços comuns
          </h3>
          <button
            type="button" onClick={onClose} aria-label="Fechar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          Marque os serviços que o seu salão oferece. Depois você ajusta preço e duração.
        </p>

        <div className="space-y-5">
          {Object.entries(grouped).map(([cat, items]) => (
            <div key={cat}>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">{cat}</p>
              <div className="flex flex-wrap gap-2">
                {items.map((p) => {
                  const added = has(p.name);
                  const on = selected.has(p.name);
                  return (
                    <button
                      key={p.name}
                      type="button"
                      disabled={added}
                      onClick={() => toggle(p.name)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${
                        added
                          ? "border-border bg-muted text-muted-foreground cursor-default"
                          : on
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border hover:border-foreground/30"
                      }`}
                    >
                      {added ? <Check className="h-3.5 w-3.5" /> : on ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                      {p.name}
                      {added && <span className="text-[10px]">já tem</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="flex gap-2 mt-6 sticky bottom-0 bg-card pt-3">
          <Button onClick={confirm} disabled={busy || selected.size === 0}>
            {busy && <CircleNotch className="h-4 w-4 animate-spin" />}
            Adicionar {selected.size > 0 ? `(${selected.size})` : ""}
          </Button>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        </div>
      </Card>
    </MotionModal>
  );
}
