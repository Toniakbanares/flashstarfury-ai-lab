import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, Download, FileText, Flag, Image as ImageIcon, Loader2, Mail, Music, Sparkles, Users, Video } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAdmin } from "@/hooks/useAdmin";
import { useAuth } from "@/contexts/AuthContext";
import {
  canAccessAdminHistory,
  downloadGeneration,
  generationKind,
  generationTitle,
  type GenerationHistoryItem,
} from "@/lib/generationHistory";

type Stats = {
  users: number; users_7d: number; generations: number; generations_7d: number;
  generations_by_type: Record<string, number>; posts: number; posts_7d: number; reports: number; leads: number;
};

type Filter = "all" | "images" | "video" | "lyrics" | "text";

const PAGE_SIZE = 50;

const Card = ({ icon: Icon, label, value, sub }: { icon: typeof Users; label: string; value: number; sub?: string }) => (
  <div className="rounded-2xl border border-border bg-card p-4">
    <div className="flex items-center gap-2 text-muted-foreground text-xs"><Icon className="h-4 w-4 text-primary" />{label}</div>
    <p className="font-heading text-3xl font-bold text-foreground mt-2">{value}</p>
    {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
  </div>
);

const GenerationIcon = ({ type }: { type: string }) => {
  if (type === "video") return <Video className="h-5 w-5 text-primary" />;
  if (type === "lyrics") return <Music className="h-5 w-5 text-primary" />;
  if (type === "text") return <FileText className="h-5 w-5 text-primary" />;
  return <ImageIcon className="h-5 w-5 text-primary" />;
};

const Admin = () => {
  const { user } = useAuth();
  const isAdmin = useAdmin();
  const canView = canAccessAdminHistory(user?.id ?? null, isAdmin);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<GenerationHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadHistory = useCallback(async (append = false) => {
    if (!canView) return;
    setHistoryLoading(true);
    setHistoryError(null);
    const offset = append ? history.length : 0;
    const { data, error: loadError } = await supabase.rpc("admin_generation_history", { _limit: PAGE_SIZE, _offset: offset });
    if (loadError) {
      setHistoryError("Não foi possível carregar o histórico de gerações.");
    } else {
      const rows = (data || []) as GenerationHistoryItem[];
      setHistory((current) => append ? [...current, ...rows] : rows);
      setHasMore(rows.length === PAGE_SIZE);
    }
    setHistoryLoading(false);
  }, [canView, history.length]);

  useEffect(() => {
    if (!canView) return;
    supabase.rpc("admin_usage_stats").then(({ data, error: statsError }) => {
      if (statsError) setError("Não foi possível carregar os números agora.");
      else setStats(data as unknown as Stats);
    });
    loadHistory();
  }, [canView]);

  const visibleHistory = useMemo(() => history.filter((item) => {
    if (filter === "all") return true;
    if (filter === "images") return ["image", "avatar", "logo", "3d"].includes(item.tool_type);
    return item.tool_type === filter;
  }), [filter, history]);

  const handleDownload = async (item: GenerationHistoryItem) => {
    setDownloadingId(item.id);
    try {
      await downloadGeneration(item);
      toast.success("Download iniciado");
    } catch (downloadError) {
      toast.error(downloadError instanceof Error ? downloadError.message : "Não foi possível baixar esta geração.");
    } finally {
      setDownloadingId(null);
    }
  };

  if (!canView) {
    return (
      <div className="container mx-auto max-w-xl py-16 px-4 text-center">
        <h1 className="font-heading text-2xl font-bold text-foreground">Área restrita</h1>
        <p className="text-muted-foreground mt-2">Somente administradores podem ver este painel.</p>
      </div>
    );
  }

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "Todas" },
    { id: "images", label: "Imagens e 3D" },
    { id: "video", label: "Vídeos" },
    { id: "lyrics", label: "Letras" },
    { id: "text", label: "Textos" },
  ];

  return (
    <div className="container mx-auto max-w-5xl py-8 px-4 space-y-6">
      <div className="flex items-center gap-3">
        <BarChart3 className="h-6 w-6 text-primary" />
        <h1 className="font-heading text-2xl font-bold text-foreground">Painel do Administrador</h1>
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
      {!stats && !error && <p className="text-muted-foreground text-sm">Carregando…</p>}
      {stats && (
        <>
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            <Card icon={Users} label="Usuários" value={stats.users} sub={`+${stats.users_7d} nos últimos 7 dias`} />
            <Card icon={Sparkles} label="Gerações salvas" value={stats.generations} sub={`+${stats.generations_7d} nos últimos 7 dias`} />
            <Card icon={ImageIcon} label="Posts na comunidade" value={stats.posts} sub={`+${stats.posts_7d} nos últimos 7 dias`} />
            <Card icon={Flag} label="Denúncias pendentes" value={stats.reports} />
            <Card icon={Mail} label="Contatos capturados" value={stats.leads} />
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <h2 className="font-heading text-sm font-bold text-foreground mb-3">Gerações por ferramenta</h2>
            {Object.keys(stats.generations_by_type).length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhuma geração salva ainda.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {Object.entries(stats.generations_by_type).sort((a, b) => b[1] - a[1]).map(([type, count]) => (
                  <li key={type} className="flex justify-between"><span className="text-foreground">{generationKind(type)}</span><span className="text-muted-foreground">{count}</span></li>
                ))}
              </ul>
            )}
          </div>
          {stats.reports > 0 && (
            <Link to="/community" className="inline-block text-sm text-primary hover:underline">Revisar denúncias na Comunidade →</Link>
          )}
        </>
      )}

      <section className="rounded-2xl border border-border bg-card p-4 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-heading text-lg font-bold text-foreground">Todas as gerações</h2>
            <p className="text-xs text-muted-foreground mt-1">Imagens, vídeos, letras e textos salvos por usuários conectados.</p>
          </div>
          <button onClick={() => loadHistory()} disabled={historyLoading} className="self-start rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-50">
            Atualizar
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {filters.map((item) => (
            <button key={item.id} onClick={() => setFilter(item.id)} className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${filter === item.id ? "border-primary/50 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
              {item.label}
            </button>
          ))}
        </div>

        {historyError && <p className="text-destructive text-sm">{historyError}</p>}
        {historyLoading && history.length === 0 && <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>}
        {!historyLoading && !historyError && visibleHistory.length === 0 && (
          <p className="text-sm text-muted-foreground py-6 text-center">Nenhuma geração nesta categoria.</p>
        )}

        <div className="space-y-2">
          {visibleHistory.map((item) => (
            <article key={item.id} className="flex gap-3 rounded-xl border border-border bg-background/40 p-3">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-muted flex items-center justify-center">
                {item.image_url ? <img src={item.image_url} alt="" className="h-full w-full object-cover" loading="lazy" /> : <GenerationIcon type={item.tool_type} />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">{generationKind(item.tool_type)}</span>
                  <span className="text-[11px] text-muted-foreground">{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.created_at))}</span>
                </div>
                <h3 className="mt-1 text-sm font-semibold text-foreground line-clamp-2">{generationTitle(item)}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground truncate">por {item.author_name || "Usuário sem nome"}</p>
              </div>
              <button onClick={() => handleDownload(item)} disabled={downloadingId === item.id} className="self-center shrink-0 rounded-lg border border-border p-2 text-muted-foreground hover:border-primary/40 hover:text-primary disabled:opacity-50" title={`Baixar ${generationTitle(item)}`} aria-label={`Baixar ${generationTitle(item)}`}>
                {downloadingId === item.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              </button>
            </article>
          ))}
        </div>

        {hasMore && (
          <button onClick={() => loadHistory(true)} disabled={historyLoading} className="mx-auto flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50">
            {historyLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Carregar mais
          </button>
        )}
      </section>
    </div>
  );
};

export default Admin;
