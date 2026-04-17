import { useState, useEffect, useMemo } from "react";
import {
  LayoutDashboard,
  FolderOpen,
  Plus,
  Search,
  MapPin,
  Calendar,
  User,
  Wallet,
  Scan,
  Camera,
  Trash2,
  Edit3,
  ArrowLeft,
  Check,
  X,
  AlertCircle,
  TrendingUp,
  Clock,
  FileText,
  MessageSquarePlus,
  Upload,
  Loader2,
  ChevronRight,
  Droplets,
  Filter,
} from "lucide-react";

/* ---------------------------------------------------------------------------
 * Données administratives Mauritanie (15 wilayas / moughataas)
 * ------------------------------------------------------------------------- */
const WILAYAS = {
  "Hodh Ech Chargui": ["Néma", "Amourj", "Bassikounou", "Djigueni", "Timbédra", "Oualata"],
  "Hodh El Gharbi": ["Aïoun", "Kobeni", "Tamchekett", "Tintane"],
  "Assaba": ["Kiffa", "Barkéol", "Boumdeid", "Guérou", "Kankossa"],
  "Gorgol": ["Kaédi", "Maghama", "M'Bout", "Monguel"],
  "Brakna": ["Aleg", "Bababé", "Boghé", "Magta Lahjar", "M'Bagne"],
  "Trarza": ["Rosso", "Boutilimit", "Keur Macène", "Mederdra", "Ouad Naga", "R'Kiz", "Tékane"],
  "Adrar": ["Atar", "Aoujeft", "Chinguetti", "Ouadane"],
  "Dakhlet Nouadhibou": ["Nouadhibou", "Boulenoir"],
  "Tagant": ["Tidjikja", "Moudjéria", "Tichit"],
  "Guidimakha": ["Sélibaby", "Ghabou", "Ould Yengé", "Wompou"],
  "Tiris Zemmour": ["Zouérat", "Bir Moghrein", "F'dérik"],
  "Inchiri": ["Akjoujt", "Benichab"],
  "Nouakchott Ouest": ["Tevragh Zeina", "Ksar", "Sebkha"],
  "Nouakchott Nord": ["Dar Naim", "Teyarett", "Toujounine"],
  "Nouakchott Sud": ["Arafat", "El Mina", "Riyad"],
};

const STATUTS = [
  { id: "planifie", label: "Planifié", tone: "#8B7355" },
  { id: "en_cours", label: "En cours", tone: "#C65D3B" },
  { id: "termine", label: "Terminé", tone: "#5B8C5A" },
  { id: "retard", label: "En retard", tone: "#B03030" },
  { id: "suspendu", label: "Suspendu", tone: "#6B6B6B" },
];

const UNITES = ["ml", "m²", "m³", "Fo", "man/J", "J", "pce", "kg", "forfait"];

/* ---------------------------------------------------------------------------
 * Helpers
 * ------------------------------------------------------------------------- */
const fmtMRU = (n) =>
  new Intl.NumberFormat("fr-FR").format(Math.round(Number(n) || 0)) + " MRU";

const fmtDate = (d) => {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return d;
  }
};

const uid = () =>
  "prj_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const fileToBase64 = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result.split(",")[1]);
    r.onerror = () => reject(new Error("Impossible de lire le fichier"));
    r.readAsDataURL(file);
  });

// Redimensionne les grandes images (photos mobiles = 5-15 Mo)
// pour rester sous la limite API et accélérer l'envoi
const compressImage = (file, maxDim = 1600) =>
  new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width <= maxDim && height <= maxDim && file.size < 2_000_000) {
        // Déjà petit, pas besoin de compresser
        fileToBase64(file).then(resolve);
        return;
      }
      if (width > height) {
        if (width > maxDim) { height = Math.round(height * maxDim / width); width = maxDim; }
      } else {
        if (height > maxDim) { width = Math.round(width * maxDim / height); height = maxDim; }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      resolve(dataUrl.split(",")[1]);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      fileToBase64(file).then(resolve);
    };
    img.src = url;
  });

const detectMediaType = (file) => {
  if (file.type && file.type.startsWith("image/")) return file.type;
  const name = (file.name || "").toLowerCase();
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".webp")) return "image/webp";
  if (name.endsWith(".gif")) return "image/gif";
  return "image/jpeg"; // Fallback sûr pour photos mobiles
};

const getStatut = (id) => STATUTS.find((s) => s.id === id) || STATUTS[0];

const emptyProject = () => ({
  id: uid(),
  titre: "",
  wilaya: "",
  moughataa: "",
  responsable: "",
  dateEmissionCheque: "",
  dateDebut: "",
  duree: 30,
  statut: "planifie",
  progression: 0,
  articles: [],
  consistance: [],
  commentaires: [],
  dateCreation: new Date().toISOString(),
});

/* ---------------------------------------------------------------------------
 * Composant principal
 * ------------------------------------------------------------------------- */
export default function App() {
  const [view, setView] = useState("dashboard");
  const [projects, setProjects] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ q: "", wilaya: "", moughataa: "", statut: "" });

  // Chargement des polices + design tokens
  useEffect(() => {
    const link = document.createElement("link");
    link.href =
      "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap";
    link.rel = "stylesheet";
    document.head.appendChild(link);

    const style = document.createElement("style");
    style.innerHTML = `
      .font-display { font-family: 'Fraunces', Georgia, serif; font-optical-sizing: auto; font-variation-settings: 'opsz' 40; letter-spacing: -0.02em; }
      .font-body { font-family: 'DM Sans', system-ui, sans-serif; }
      .font-mono { font-family: 'JetBrains Mono', ui-monospace, monospace; }
      .app-root { background: #FAF7F2; color: #1A1A1A; }
      .surface { background: #FFFFFF; border: 1px solid #ECE6D9; }
      .surface-sunken { background: #F3EEE3; }
      .ink { color: #0E3B43; }
      .accent { color: #C65D3B; }
      .border-soft { border-color: #ECE6D9; }
      .hover-surface:hover { background: #F6F1E5; }
      .btn-primary { background: #0E3B43; color: #FAF7F2; transition: all .15s ease; }
      .btn-primary:hover { background: #155260; }
      .btn-accent { background: #C65D3B; color: #FAF7F2; transition: all .15s ease; }
      .btn-accent:hover { background: #A84D2F; }
      .btn-ghost { background: transparent; color: #0E3B43; transition: all .15s ease; border: 1px solid #ECE6D9; }
      .btn-ghost:hover { background: #F3EEE3; }
      .pill { display: inline-flex; align-items: center; gap: 6px; padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 500; letter-spacing: 0.02em; text-transform: uppercase; }
      .grain::before { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: 0.04; background-image: radial-gradient(#0E3B43 1px, transparent 1px); background-size: 4px 4px; }
      input, select, textarea { font-family: 'DM Sans', sans-serif; }
      input:focus, select:focus, textarea:focus { outline: none; border-color: #0E3B43 !important; box-shadow: 0 0 0 3px rgba(14, 59, 67, 0.08); }
      .fade-in { animation: fadeIn 0.3s ease; }
      @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
      .scrollbar::-webkit-scrollbar { width: 8px; height: 8px; }
      .scrollbar::-webkit-scrollbar-thumb { background: #D9D1BF; border-radius: 999px; }
      .scrollbar::-webkit-scrollbar-track { background: transparent; }
    `;
    document.head.appendChild(style);
  }, []);

  // Chargement des projets depuis le stockage persistant
  useEffect(() => {
    (async () => {
      try {
        const list = await window.storage.list("project:");
        const loaded = [];
        if (list && list.keys) {
          for (const key of list.keys) {
            try {
              const r = await window.storage.get(key);
              if (r && r.value) loaded.push(JSON.parse(r.value));
            } catch {}
          }
        }
        loaded.sort((a, b) => (b.dateCreation || "").localeCompare(a.dateCreation || ""));
        setProjects(loaded);
      } catch (e) {
        console.error("Erreur de chargement:", e);
      }
      setLoading(false);
    })();
  }, []);

  async function saveProject(p) {
    try {
      await window.storage.set(`project:${p.id}`, JSON.stringify(p));
      setProjects((prev) => {
        const exists = prev.find((x) => x.id === p.id);
        const next = exists ? prev.map((x) => (x.id === p.id ? p : x)) : [p, ...prev];
        return next.sort((a, b) => (b.dateCreation || "").localeCompare(a.dateCreation || ""));
      });
    } catch (e) {
      alert("Erreur d'enregistrement : " + e.message);
    }
  }

  async function removeProject(id) {
    if (!confirm("Supprimer définitivement ce plan d'action ?")) return;
    try {
      await window.storage.delete(`project:${id}`);
      setProjects((prev) => prev.filter((x) => x.id !== id));
      if (selected?.id === id) setSelected(null);
      setView("list");
    } catch (e) {
      alert("Erreur : " + e.message);
    }
  }

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (filters.wilaya && p.wilaya !== filters.wilaya) return false;
      if (filters.moughataa && p.moughataa !== filters.moughataa) return false;
      if (filters.statut && p.statut !== filters.statut) return false;
      if (filters.q) {
        const q = filters.q.toLowerCase();
        const hay = `${p.titre} ${p.responsable} ${p.moughataa} ${p.wilaya}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [projects, filters]);

  return (
    <div className="app-root font-body min-h-screen">
      <Header view={view} setView={setView} onNew={() => { setSelected(null); setView("form"); }} />
      <main className="max-w-7xl mx-auto px-6 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-32">
            <Loader2 className="w-6 h-6 animate-spin ink" />
          </div>
        ) : view === "dashboard" ? (
          <Dashboard projects={projects} onOpen={(p) => { setSelected(p); setView("detail"); }} onNew={() => { setSelected(null); setView("form"); }} setView={setView} />
        ) : view === "list" ? (
          <ListView
            projects={filtered}
            allCount={projects.length}
            filters={filters}
            setFilters={setFilters}
            onOpen={(p) => { setSelected(p); setView("detail"); }}
            onNew={() => { setSelected(null); setView("form"); }}
          />
        ) : view === "form" ? (
          <ProjectForm
            initial={selected || emptyProject()}
            onSave={async (p) => { await saveProject(p); setSelected(p); setView("detail"); }}
            onCancel={() => setView(selected ? "detail" : "list")}
          />
        ) : view === "detail" && selected ? (
          <ProjectDetail
            project={selected}
            onEdit={() => setView("form")}
            onDelete={() => removeProject(selected.id)}
            onBack={() => setView("list")}
            onUpdate={async (p) => { await saveProject(p); setSelected(p); }}
          />
        ) : null}
      </main>
      <footer className="max-w-7xl mx-auto px-6 py-10 text-center text-xs" style={{ color: "#8A8270" }}>
        <span className="font-mono">SNDE</span> · Suivi des plans d'action · Données stockées localement sur cet appareil
      </footer>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * En-tête
 * ------------------------------------------------------------------------- */
function Header({ view, setView, onNew }) {
  const nav = [
    { id: "dashboard", label: "Tableau de bord", icon: LayoutDashboard },
    { id: "list", label: "Plans d'action", icon: FolderOpen },
  ];
  return (
    <header className="surface border-0 border-b-soft" style={{ borderBottom: "1px solid #ECE6D9" }}>
      <div className="max-w-7xl mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 flex items-center justify-center rounded-lg"
            style={{ background: "linear-gradient(135deg, #0E3B43 0%, #155260 100%)" }}
          >
            <Droplets className="w-5 h-5" style={{ color: "#FAF7F2" }} />
          </div>
          <div>
            <div className="font-display text-xl leading-none" style={{ color: "#0E3B43", fontWeight: 600 }}>
              Suivi SNDE
            </div>
            <div className="text-[11px] font-mono mt-1" style={{ color: "#8A8270", letterSpacing: "0.05em" }}>
              DIRECTION DES TRAVAUX · MAURITANIE
            </div>
          </div>
        </div>
        <nav className="flex items-center gap-1">
          {nav.map((n) => {
            const Icon = n.icon;
            const active = view === n.id;
            return (
              <button
                key={n.id}
                onClick={() => setView(n.id)}
                className="px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition"
                style={{
                  background: active ? "#0E3B43" : "transparent",
                  color: active ? "#FAF7F2" : "#1A1A1A",
                }}
              >
                <Icon className="w-4 h-4" />
                <span className="hidden sm:inline">{n.label}</span>
              </button>
            );
          })}
          <button
            onClick={onNew}
            className="ml-2 px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 btn-accent"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Nouveau plan</span>
          </button>
        </nav>
      </div>
    </header>
  );
}

/* ---------------------------------------------------------------------------
 * Tableau de bord
 * ------------------------------------------------------------------------- */
function Dashboard({ projects, onOpen, onNew, setView }) {
  const stats = useMemo(() => {
    const total = projects.length;
    const enCours = projects.filter((p) => p.statut === "en_cours").length;
    const termines = projects.filter((p) => p.statut === "termine").length;
    const retards = projects.filter((p) => p.statut === "retard").length;
    const montantTotal = projects.reduce(
      (s, p) => s + (p.articles || []).reduce((a, ar) => a + (Number(ar.total) || 0), 0),
      0
    );
    const parWilaya = {};
    projects.forEach((p) => {
      if (p.wilaya) parWilaya[p.wilaya] = (parWilaya[p.wilaya] || 0) + 1;
    });
    return { total, enCours, termines, retards, montantTotal, parWilaya };
  }, [projects]);

  const recent = projects.slice(0, 5);

  if (projects.length === 0) {
    return <EmptyState onNew={onNew} />;
  }

  return (
    <div className="fade-in space-y-8">
      <div>
        <h1 className="font-display text-4xl" style={{ fontWeight: 600, color: "#0E3B43" }}>
          Tableau de bord
        </h1>
        <p className="mt-2 text-sm" style={{ color: "#6B6B6B" }}>
          Vue d'ensemble des plans d'action suivis par la Direction des Travaux
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard icon={FolderOpen} label="Total plans" value={stats.total} tone="#0E3B43" />
        <StatCard icon={TrendingUp} label="En cours" value={stats.enCours} tone="#C65D3B" />
        <StatCard icon={Check} label="Terminés" value={stats.termines} tone="#5B8C5A" />
        <StatCard icon={AlertCircle} label="En retard" value={stats.retards} tone="#B03030" />
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        <div className="md:col-span-2 surface rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-xl" style={{ fontWeight: 600, color: "#0E3B43" }}>
              Plans récents
            </h2>
            <button
              onClick={() => setView("list")}
              className="text-sm flex items-center gap-1 hover:underline"
              style={{ color: "#C65D3B" }}
            >
              Tout voir <ChevronRight className="w-3 h-3" />
            </button>
          </div>
          <div className="space-y-2">
            {recent.map((p) => (
              <button
                key={p.id}
                onClick={() => onOpen(p)}
                className="w-full text-left p-4 rounded-lg hover-surface border-soft border flex items-start justify-between gap-4"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className="pill"
                      style={{ background: getStatut(p.statut).tone + "18", color: getStatut(p.statut).tone }}
                    >
                      {getStatut(p.statut).label}
                    </span>
                    <span className="text-xs" style={{ color: "#8A8270" }}>
                      {p.moughataa || "—"}
                    </span>
                  </div>
                  <div className="font-medium truncate" style={{ color: "#1A1A1A" }}>
                    {p.titre || "Plan sans titre"}
                  </div>
                  <div className="text-xs mt-1 font-mono" style={{ color: "#6B6B6B" }}>
                    {fmtMRU((p.articles || []).reduce((s, a) => s + (Number(a.total) || 0), 0))}
                  </div>
                </div>
                <div className="flex-shrink-0 w-20">
                  <Progress value={p.progression || 0} />
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="surface rounded-xl p-6">
          <h2 className="font-display text-xl mb-4" style={{ fontWeight: 600, color: "#0E3B43" }}>
            Montant engagé
          </h2>
          <div className="font-display text-3xl mb-6 accent" style={{ fontWeight: 600 }}>
            {fmtMRU(stats.montantTotal)}
          </div>
          <h3 className="text-xs uppercase tracking-wide mb-3" style={{ color: "#8A8270", letterSpacing: "0.1em" }}>
            Par wilaya
          </h3>
          <div className="space-y-2">
            {Object.entries(stats.parWilaya)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 6)
              .map(([w, n]) => (
                <div key={w} className="flex items-center justify-between text-sm">
                  <span className="truncate mr-2" style={{ color: "#1A1A1A" }}>{w}</span>
                  <span className="font-mono text-xs" style={{ color: "#6B6B6B" }}>{n}</span>
                </div>
              ))}
            {Object.keys(stats.parWilaya).length === 0 && (
              <div className="text-sm" style={{ color: "#8A8270" }}>Aucune donnée</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, tone }) {
  return (
    <div className="surface rounded-xl p-5 relative overflow-hidden">
      <div className="flex items-center justify-between mb-3">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center"
          style={{ background: tone + "15" }}
        >
          <Icon className="w-4 h-4" style={{ color: tone }} />
        </div>
      </div>
      <div className="font-display text-3xl" style={{ fontWeight: 600, color: "#0E3B43" }}>
        {value}
      </div>
      <div className="text-xs mt-1" style={{ color: "#6B6B6B" }}>
        {label}
      </div>
    </div>
  );
}

function EmptyState({ onNew }) {
  return (
    <div className="fade-in text-center py-20">
      <div
        className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center mb-6"
        style={{ background: "#0E3B4315" }}
      >
        <FileText className="w-8 h-8" style={{ color: "#0E3B43" }} />
      </div>
      <h1 className="font-display text-3xl mb-3" style={{ fontWeight: 600, color: "#0E3B43" }}>
        Aucun plan d'action enregistré
      </h1>
      <p className="text-sm mb-8 max-w-md mx-auto" style={{ color: "#6B6B6B" }}>
        Commencez par créer votre premier plan d'action, ou importez-le directement depuis une photo du document papier.
      </p>
      <button
        onClick={onNew}
        className="btn-primary px-6 py-3 rounded-lg text-sm font-medium inline-flex items-center gap-2"
      >
        <Plus className="w-4 h-4" />
        Créer un plan d'action
      </button>
    </div>
  );
}

function Progress({ value }) {
  return (
    <div className="w-full">
      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "#ECE6D9" }}>
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: "#C65D3B" }}
        />
      </div>
      <div className="text-[10px] font-mono mt-1 text-right" style={{ color: "#8A8270" }}>
        {Math.round(value)}%
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Vue liste + filtres
 * ------------------------------------------------------------------------- */
function ListView({ projects, allCount, filters, setFilters, onOpen, onNew }) {
  const moughataas = filters.wilaya ? WILAYAS[filters.wilaya] || [] : [];
  return (
    <div className="fade-in space-y-6">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <h1 className="font-display text-4xl" style={{ fontWeight: 600, color: "#0E3B43" }}>
            Plans d'action
          </h1>
          <p className="mt-2 text-sm" style={{ color: "#6B6B6B" }}>
            {projects.length} résultat{projects.length > 1 ? "s" : ""}
            {projects.length !== allCount ? ` sur ${allCount}` : ""}
          </p>
        </div>
        <button onClick={onNew} className="btn-accent px-4 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2">
          <Plus className="w-4 h-4" /> Nouveau plan
        </button>
      </div>

      <div className="surface rounded-xl p-4 flex flex-wrap gap-3 items-center">
        <Filter className="w-4 h-4 ml-1" style={{ color: "#8A8270" }} />
        <div className="flex-1 min-w-[200px] relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "#8A8270" }} />
          <input
            type="text"
            placeholder="Rechercher un plan, responsable, moughataa..."
            value={filters.q}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
            className="w-full pl-9 pr-3 py-2 rounded-lg border-soft border text-sm"
            style={{ background: "#FAF7F2" }}
          />
        </div>
        <select
          value={filters.wilaya}
          onChange={(e) => setFilters({ ...filters, wilaya: e.target.value, moughataa: "" })}
          className="px-3 py-2 rounded-lg border-soft border text-sm"
          style={{ background: "#FAF7F2", minWidth: 160 }}
        >
          <option value="">Toutes wilayas</option>
          {Object.keys(WILAYAS).map((w) => (
            <option key={w} value={w}>{w}</option>
          ))}
        </select>
        <select
          value={filters.moughataa}
          onChange={(e) => setFilters({ ...filters, moughataa: e.target.value })}
          disabled={!filters.wilaya}
          className="px-3 py-2 rounded-lg border-soft border text-sm disabled:opacity-50"
          style={{ background: "#FAF7F2", minWidth: 160 }}
        >
          <option value="">Toutes moughataas</option>
          {moughataas.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <select
          value={filters.statut}
          onChange={(e) => setFilters({ ...filters, statut: e.target.value })}
          className="px-3 py-2 rounded-lg border-soft border text-sm"
          style={{ background: "#FAF7F2", minWidth: 140 }}
        >
          <option value="">Tous statuts</option>
          {STATUTS.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
        {(filters.q || filters.wilaya || filters.moughataa || filters.statut) && (
          <button
            onClick={() => setFilters({ q: "", wilaya: "", moughataa: "", statut: "" })}
            className="text-xs px-2 py-1 hover:underline"
            style={{ color: "#C65D3B" }}
          >
            Réinitialiser
          </button>
        )}
      </div>

      {projects.length === 0 ? (
        <div className="surface rounded-xl py-16 text-center">
          <div className="text-sm" style={{ color: "#8A8270" }}>Aucun plan ne correspond à ces critères</div>
        </div>
      ) : (
        <div className="surface rounded-xl overflow-hidden">
          <div className="overflow-x-auto scrollbar">
            <table className="w-full text-sm">
              <thead>
                <tr className="surface-sunken" style={{ background: "#F3EEE3" }}>
                  <th className="text-left p-4 font-medium text-xs uppercase tracking-wide" style={{ color: "#6B6B6B", letterSpacing: "0.08em" }}>Plan d'action</th>
                  <th className="text-left p-4 font-medium text-xs uppercase tracking-wide" style={{ color: "#6B6B6B", letterSpacing: "0.08em" }}>Localisation</th>
                  <th className="text-left p-4 font-medium text-xs uppercase tracking-wide" style={{ color: "#6B6B6B", letterSpacing: "0.08em" }}>Responsable</th>
                  <th className="text-right p-4 font-medium text-xs uppercase tracking-wide" style={{ color: "#6B6B6B", letterSpacing: "0.08em" }}>Montant</th>
                  <th className="text-left p-4 font-medium text-xs uppercase tracking-wide" style={{ color: "#6B6B6B", letterSpacing: "0.08em" }}>Statut</th>
                  <th className="text-left p-4 font-medium text-xs uppercase tracking-wide" style={{ color: "#6B6B6B", letterSpacing: "0.08em" }}>Avancement</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => {
                  const total = (p.articles || []).reduce((s, a) => s + (Number(a.total) || 0), 0);
                  const st = getStatut(p.statut);
                  return (
                    <tr
                      key={p.id}
                      onClick={() => onOpen(p)}
                      className="cursor-pointer hover-surface border-t border-soft"
                    >
                      <td className="p-4 max-w-xs">
                        <div className="font-medium truncate" style={{ color: "#1A1A1A" }}>{p.titre || "Sans titre"}</div>
                        <div className="text-xs mt-0.5 font-mono" style={{ color: "#8A8270" }}>
                          {fmtDate(p.dateCreation)}
                        </div>
                      </td>
                      <td className="p-4">
                        <div className="text-sm" style={{ color: "#1A1A1A" }}>{p.moughataa || "—"}</div>
                        <div className="text-xs" style={{ color: "#8A8270" }}>{p.wilaya || "—"}</div>
                      </td>
                      <td className="p-4 text-sm">{p.responsable || "—"}</td>
                      <td className="p-4 text-right font-mono text-sm" style={{ color: "#0E3B43" }}>{fmtMRU(total)}</td>
                      <td className="p-4">
                        <span className="pill" style={{ background: st.tone + "18", color: st.tone }}>
                          {st.label}
                        </span>
                      </td>
                      <td className="p-4 w-32">
                        <Progress value={p.progression || 0} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Formulaire (création / édition) avec OCR
 * ------------------------------------------------------------------------- */
function ProjectForm({ initial, onSave, onCancel }) {
  const [p, setP] = useState(initial);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");

  const moughataas = p.wilaya ? WILAYAS[p.wilaya] || [] : [];
  const totalArticles = (p.articles || []).reduce((s, a) => s + (Number(a.total) || 0), 0);

  const update = (field, val) => setP((x) => ({ ...x, [field]: val }));

  const addArticle = () =>
    setP((x) => ({
      ...x,
      articles: [...(x.articles || []), { description: "", quantite: 0, unite: "ml", prixUnitaire: 0, total: 0 }],
    }));

  const updateArticle = (i, field, val) =>
    setP((x) => {
      const articles = [...x.articles];
      articles[i] = { ...articles[i], [field]: val };
      if (field === "quantite" || field === "prixUnitaire") {
        articles[i].total = (Number(articles[i].quantite) || 0) * (Number(articles[i].prixUnitaire) || 0);
      }
      return { ...x, articles };
    });

  const removeArticle = (i) =>
    setP((x) => ({ ...x, articles: x.articles.filter((_, j) => j !== i) }));

  const addConsistance = () =>
    setP((x) => ({
      ...x,
      consistance: [...(x.consistance || []), { quartier: "", longueur: 0, unite: "ml" }],
    }));

  const updateConsistance = (i, field, val) =>
    setP((x) => {
      const c = [...x.consistance];
      c[i] = { ...c[i], [field]: val };
      return { ...x, consistance: c };
    });

  const removeConsistance = (i) =>
    setP((x) => ({ ...x, consistance: x.consistance.filter((_, j) => j !== i) }));

  async function handleScan(file) {
    setScanning(true);
    setScanError("");

    // Étape 1 — Compression et conversion base64
    let base64;
    let mediaType;
    try {
      mediaType = detectMediaType(file);
      base64 = await compressImage(file, 1600);
      // Après compression, le format est toujours JPEG
      if (base64 !== await fileToBase64(file).catch(() => null)) {
        mediaType = "image/jpeg";
      }
    } catch (e) {
      setScanError("Impossible de lire l'image. Essayez avec une autre photo.");
      setScanning(false);
      return;
    }

    // Étape 2 — Appel API
    const prompt = `Tu analyses un plan d'action SNDE (Société Nationale d'Eau, Mauritanie).
Extrait les données et renvoie UNIQUEMENT un objet JSON valide, sans texte autour, sans balises markdown.

Structure exacte attendue :
{
  "titre": "titre complet du plan d'action",
  "dateEmissionCheque": "YYYY-MM-DD ou chaîne vide",
  "responsable": "nom du responsable (Chef département / signataire principal)",
  "wilaya": "nom de la wilaya si déductible (sinon vide)",
  "moughataa": "nom de la moughataa (ex: Tidjikja, Kiffa, Atar...)",
  "articles": [
    { "description": "libellé de l'article", "quantite": nombre, "unite": "ml|Fo|man/J|J|m²|kg|forfait|...", "prixUnitaire": nombre, "total": nombre }
  ],
  "consistance": [
    { "quartier": "nom du quartier", "longueur": nombre, "unite": "ml" }
  ]
}

Règles :
- Les montants sont en MRU (nouvelle ouguiya), sans espaces.
- "Tranchée terrain rocheux : 2500 ml x 70 MRU/ml = 175000 MRU" → { description: "Tranchée terrain rocheux", quantite: 2500, unite: "ml", prixUnitaire: 70, total: 175000 }
- "Fouilles ; 04 fouilles x 1000 MRU/Fo = 4000 MRU" → { description: "Fouilles", quantite: 4, unite: "Fo", prixUnitaire: 1000, total: 4000 }
- "Bardage des conduites= 2 man x 500 MRU/man/J X 6js = 6000 MRU" → quantite = 2*6 = 12, unite: "man/J", prixUnitaire: 500, total: 6000
- "Rafraîchissement : 1000 MRU/J X 6 Js = 6000 MRU" → quantite: 6, unite: "J", prixUnitaire: 1000, total: 6000
- "Frais de soudure = 4000 MRU" → quantite: 1, unite: "forfait", prixUnitaire: 4000, total: 4000
- Pour la consistance : "Quartier JERJERI : 1000 ml" → { quartier: "JERJERI", longueur: 1000, unite: "ml" }
- Les dates françaises "26 Mars 2026" → "2026-03-26"`;

    let data;
    try {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 2000,
          messages: [
            {
              role: "user",
              content: [
                { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } },
                { type: "text", text: prompt },
              ],
            },
          ],
        }),
      });
      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        throw new Error(`Erreur serveur ${response.status}${errText ? " : " + errText.slice(0, 200) : ""}`);
      }
      data = await response.json();
    } catch (e) {
      if (e.message.includes("Failed to fetch") || e.message.includes("did not match")) {
        setScanError("Connexion à l'API bloquée. Veuillez vérifier votre connexion internet ou réessayer.");
      } else {
        setScanError("Erreur API : " + e.message);
      }
      setScanning(false);
      return;
    }

    // Étape 3 — Extraction du JSON depuis la réponse
    try {
      const text = data.content.map((c) => c.text || "").join("");
      const clean = text.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(clean);

      // Résolution wilaya si seulement moughataa détectée
      let wilaya = parsed.wilaya || "";
      if (!wilaya && parsed.moughataa) {
        for (const [w, ms] of Object.entries(WILAYAS)) {
          if (ms.some((m) => m.toLowerCase() === parsed.moughataa.toLowerCase())) {
            wilaya = w;
            break;
          }
        }
      }

      setP((prev) => ({
        ...prev,
        titre: parsed.titre || prev.titre,
        responsable: parsed.responsable || prev.responsable,
        dateEmissionCheque: parsed.dateEmissionCheque || prev.dateEmissionCheque,
        wilaya: wilaya || prev.wilaya,
        moughataa: parsed.moughataa || prev.moughataa,
        articles: Array.isArray(parsed.articles) && parsed.articles.length > 0 ? parsed.articles : prev.articles,
        consistance: Array.isArray(parsed.consistance) && parsed.consistance.length > 0 ? parsed.consistance : prev.consistance,
      }));
    } catch (e) {
      setScanError("L'IA n'a pas pu extraire les données. Essayez avec une photo plus nette du document.");
    }
    setScanning(false);
  }

  const canSave = p.titre && p.wilaya && p.moughataa;

  return (
    <div className="fade-in space-y-6">
      <div className="flex items-center gap-3">
        <button onClick={onCancel} className="btn-ghost p-2 rounded-lg">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-3xl" style={{ fontWeight: 600, color: "#0E3B43" }}>
          {initial.titre ? "Modifier le plan" : "Nouveau plan d'action"}
        </h1>
      </div>

      {/* Scan OCR */}
      <div
        className="rounded-xl p-5 relative overflow-hidden"
        style={{ background: "linear-gradient(135deg, #0E3B43 0%, #155260 100%)", color: "#FAF7F2" }}
      >
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-lg" style={{ background: "#C65D3B" }}>
            <Scan className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <h3 className="font-display text-lg" style={{ fontWeight: 600 }}>
              Saisie automatique par photo
            </h3>
            <p className="text-sm mt-1 opacity-80">
              Photographiez le document papier ou importez une image existante. L'IA extrait automatiquement tous les champs.
            </p>
            {scanning ? (
              <div className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium" style={{ background: "#C65D3B" }}>
                <Loader2 className="w-4 h-4 animate-spin" /> Analyse en cours…
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {/* Bouton 1 — Ouvre la caméra directement (mobile) */}
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg cursor-pointer text-sm font-medium transition" style={{ background: "#C65D3B" }}>
                  <Camera className="w-4 h-4" /> Scanner le document
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    disabled={scanning}
                    onChange={(e) => e.target.files?.[0] && handleScan(e.target.files[0])}
                  />
                </label>
                {/* Bouton 2 — Ouvre la galerie / fichiers */}
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg cursor-pointer text-sm font-medium transition" style={{ background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)" }}>
                  <Upload className="w-4 h-4" /> Depuis la galerie
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={scanning}
                    onChange={(e) => e.target.files?.[0] && handleScan(e.target.files[0])}
                  />
                </label>
              </div>
            )}
            {scanError && (
              <div className="mt-3 text-xs flex items-center gap-2" style={{ color: "#FFB4A2" }}>
                <AlertCircle className="w-3.5 h-3.5" /> {scanError}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Informations générales */}
      <section className="surface rounded-xl p-6 space-y-4">
        <h2 className="font-display text-xl mb-2" style={{ fontWeight: 600, color: "#0E3B43" }}>
          Informations générales
        </h2>
        <Field label="Titre du plan d'action" required>
          <input
            type="text"
            value={p.titre}
            onChange={(e) => update("titre", e.target.value)}
            placeholder="Ex. Plan d'action des extensions de réseau au niveau des quartiers..."
            className="w-full px-3 py-2.5 rounded-lg border-soft border text-sm"
            style={{ background: "#FAF7F2" }}
          />
        </Field>
        <div className="grid md:grid-cols-2 gap-4">
          <Field label="Wilaya" required>
            <select
              value={p.wilaya}
              onChange={(e) => setP({ ...p, wilaya: e.target.value, moughataa: "" })}
              className="w-full px-3 py-2.5 rounded-lg border-soft border text-sm"
              style={{ background: "#FAF7F2" }}
            >
              <option value="">Sélectionner...</option>
              {Object.keys(WILAYAS).map((w) => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>
          </Field>
          <Field label="Moughataa" required>
            <select
              value={p.moughataa}
              onChange={(e) => update("moughataa", e.target.value)}
              disabled={!p.wilaya}
              className="w-full px-3 py-2.5 rounded-lg border-soft border text-sm disabled:opacity-50"
              style={{ background: "#FAF7F2" }}
            >
              <option value="">Sélectionner...</option>
              {moughataas.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Responsable / Chef département">
            <input
              type="text"
              value={p.responsable}
              onChange={(e) => update("responsable", e.target.value)}
              placeholder="Ex. Hamed Ould Hamed"
              className="w-full px-3 py-2.5 rounded-lg border-soft border text-sm"
              style={{ background: "#FAF7F2" }}
            />
          </Field>
          <Field label="Statut">
            <select
              value={p.statut}
              onChange={(e) => update("statut", e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border-soft border text-sm"
              style={{ background: "#FAF7F2" }}
            >
              {STATUTS.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Date d'émission du chèque">
            <input
              type="date"
              value={p.dateEmissionCheque}
              onChange={(e) => update("dateEmissionCheque", e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border-soft border text-sm"
              style={{ background: "#FAF7F2" }}
            />
          </Field>
          <Field label="Date de démarrage">
            <input
              type="date"
              value={p.dateDebut}
              onChange={(e) => update("dateDebut", e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border-soft border text-sm"
              style={{ background: "#FAF7F2" }}
            />
          </Field>
          <Field label="Durée (jours)">
            <input
              type="number"
              min="1"
              value={p.duree}
              onChange={(e) => update("duree", Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-lg border-soft border text-sm"
              style={{ background: "#FAF7F2" }}
            />
          </Field>
          <Field label={`Progression : ${p.progression}%`}>
            <input
              type="range"
              min="0"
              max="100"
              value={p.progression}
              onChange={(e) => update("progression", Number(e.target.value))}
              className="w-full"
              style={{ accentColor: "#C65D3B" }}
            />
          </Field>
        </div>
      </section>

      {/* Articles / Matériel / Travaux */}
      <section className="surface rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-xl" style={{ fontWeight: 600, color: "#0E3B43" }}>
              Détail des articles & montants
            </h2>
            <p className="text-xs mt-1" style={{ color: "#6B6B6B" }}>
              Partie matériel / travaux avec quantité, prix unitaire et montant
            </p>
          </div>
          <button onClick={addArticle} className="btn-ghost px-3 py-2 rounded-lg text-sm flex items-center gap-2">
            <Plus className="w-4 h-4" /> Article
          </button>
        </div>

        {(p.articles || []).length === 0 ? (
          <div className="text-center py-8 rounded-lg surface-sunken text-sm" style={{ color: "#8A8270" }}>
            Aucun article. Cliquez sur « Article » ou utilisez le scan automatique ci-dessus.
          </div>
        ) : (
          <div className="space-y-2">
            {p.articles.map((a, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-start p-3 rounded-lg surface-sunken">
                <input
                  type="text"
                  placeholder="Description"
                  value={a.description}
                  onChange={(e) => updateArticle(i, "description", e.target.value)}
                  className="col-span-12 md:col-span-4 px-3 py-2 rounded-md border-soft border text-sm bg-white"
                />
                <input
                  type="number"
                  placeholder="Qté"
                  value={a.quantite}
                  onChange={(e) => updateArticle(i, "quantite", Number(e.target.value))}
                  className="col-span-3 md:col-span-1 px-2 py-2 rounded-md border-soft border text-sm bg-white font-mono"
                />
                <select
                  value={a.unite}
                  onChange={(e) => updateArticle(i, "unite", e.target.value)}
                  className="col-span-3 md:col-span-2 px-2 py-2 rounded-md border-soft border text-sm bg-white"
                >
                  {UNITES.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
                <input
                  type="number"
                  placeholder="PU (MRU)"
                  value={a.prixUnitaire}
                  onChange={(e) => updateArticle(i, "prixUnitaire", Number(e.target.value))}
                  className="col-span-3 md:col-span-2 px-2 py-2 rounded-md border-soft border text-sm bg-white font-mono"
                />
                <div className="col-span-2 md:col-span-2 px-2 py-2 font-mono text-sm text-right" style={{ color: "#0E3B43" }}>
                  {fmtMRU(a.total)}
                </div>
                <button
                  onClick={() => removeArticle(i)}
                  className="col-span-1 p-2 rounded-md hover:bg-white transition"
                  style={{ color: "#B03030" }}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <div className="flex justify-between items-center pt-3 mt-3 border-t border-soft">
              <span className="text-sm" style={{ color: "#6B6B6B" }}>Total articles</span>
              <span className="font-display text-2xl accent" style={{ fontWeight: 600 }}>
                {fmtMRU(totalArticles)}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Consistance des travaux */}
      <section className="surface rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-xl" style={{ fontWeight: 600, color: "#0E3B43" }}>
              Consistance des travaux
            </h2>
            <p className="text-xs mt-1" style={{ color: "#6B6B6B" }}>
              Extensions de réseau par quartier
            </p>
          </div>
          <button onClick={addConsistance} className="btn-ghost px-3 py-2 rounded-lg text-sm flex items-center gap-2">
            <Plus className="w-4 h-4" /> Quartier
          </button>
        </div>
        {(p.consistance || []).length === 0 ? (
          <div className="text-center py-6 rounded-lg surface-sunken text-sm" style={{ color: "#8A8270" }}>
            Aucun quartier renseigné
          </div>
        ) : (
          <div className="space-y-2">
            {p.consistance.map((c, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-center p-3 rounded-lg surface-sunken">
                <input
                  type="text"
                  placeholder="Nom du quartier"
                  value={c.quartier}
                  onChange={(e) => updateConsistance(i, "quartier", e.target.value)}
                  className="col-span-6 md:col-span-7 px-3 py-2 rounded-md border-soft border text-sm bg-white"
                />
                <input
                  type="number"
                  placeholder="Longueur"
                  value={c.longueur}
                  onChange={(e) => updateConsistance(i, "longueur", Number(e.target.value))}
                  className="col-span-3 md:col-span-2 px-2 py-2 rounded-md border-soft border text-sm bg-white font-mono"
                />
                <select
                  value={c.unite}
                  onChange={(e) => updateConsistance(i, "unite", e.target.value)}
                  className="col-span-2 md:col-span-2 px-2 py-2 rounded-md border-soft border text-sm bg-white"
                >
                  <option value="ml">ml</option>
                  <option value="m²">m²</option>
                  <option value="m³">m³</option>
                </select>
                <button
                  onClick={() => removeConsistance(i)}
                  className="col-span-1 p-2 rounded-md hover:bg-white transition"
                  style={{ color: "#B03030" }}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Actions */}
      <div className="flex justify-end gap-3 sticky bottom-0 py-4" style={{ background: "linear-gradient(to top, #FAF7F2 70%, transparent)" }}>
        <button onClick={onCancel} className="btn-ghost px-5 py-2.5 rounded-lg text-sm font-medium">
          Annuler
        </button>
        <button
          onClick={() => onSave(p)}
          disabled={!canSave}
          className="btn-primary px-5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Check className="w-4 h-4" /> Enregistrer le plan
        </button>
      </div>
    </div>
  );
}

function Field({ label, required, children }) {
  return (
    <div>
      <label className="block text-xs mb-1.5" style={{ color: "#6B6B6B", letterSpacing: "0.02em" }}>
        {label} {required && <span style={{ color: "#C65D3B" }}>*</span>}
      </label>
      {children}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Vue détail + journal
 * ------------------------------------------------------------------------- */
function ProjectDetail({ project, onEdit, onDelete, onBack, onUpdate }) {
  const [comment, setComment] = useState("");
  const [author, setAuthor] = useState("");
  const st = getStatut(project.statut);
  const total = (project.articles || []).reduce((s, a) => s + (Number(a.total) || 0), 0);

  const addComment = () => {
    if (!comment.trim()) return;
    const c = {
      id: Date.now().toString(),
      date: new Date().toISOString(),
      auteur: author.trim() || "Anonyme",
      texte: comment.trim(),
    };
    onUpdate({ ...project, commentaires: [c, ...(project.commentaires || [])] });
    setComment("");
  };

  const removeComment = (id) => {
    onUpdate({ ...project, commentaires: (project.commentaires || []).filter((c) => c.id !== id) });
  };

  const updateStatut = (statut) => onUpdate({ ...project, statut });
  const updateProgression = (v) => onUpdate({ ...project, progression: v });

  return (
    <div className="fade-in space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <button onClick={onBack} className="btn-ghost p-2 rounded-lg mt-1">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <span className="pill" style={{ background: st.tone + "18", color: st.tone }}>{st.label}</span>
              <span className="text-xs flex items-center gap-1" style={{ color: "#8A8270" }}>
                <MapPin className="w-3 h-3" /> {project.wilaya} · {project.moughataa}
              </span>
            </div>
            <h1 className="font-display text-3xl leading-tight" style={{ fontWeight: 600, color: "#0E3B43" }}>
              {project.titre || "Plan sans titre"}
            </h1>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={onEdit} className="btn-ghost px-4 py-2 rounded-lg text-sm flex items-center gap-2">
            <Edit3 className="w-4 h-4" /> Modifier
          </button>
          <button
            onClick={onDelete}
            className="btn-ghost px-4 py-2 rounded-lg text-sm flex items-center gap-2"
            style={{ color: "#B03030" }}
          >
            <Trash2 className="w-4 h-4" /> Supprimer
          </button>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <InfoTile icon={User} label="Responsable" value={project.responsable || "—"} />
        <InfoTile icon={Calendar} label="Chèque émis le" value={fmtDate(project.dateEmissionCheque)} />
        <InfoTile icon={Clock} label="Durée" value={`${project.duree || 0} jours`} sub={project.dateDebut ? `Début ${fmtDate(project.dateDebut)}` : undefined} />
      </div>

      {/* Contrôle rapide statut / progression */}
      <div className="surface rounded-xl p-5 grid md:grid-cols-2 gap-6">
        <div>
          <label className="block text-xs mb-2" style={{ color: "#6B6B6B" }}>Statut</label>
          <div className="flex flex-wrap gap-1.5">
            {STATUTS.map((s) => (
              <button
                key={s.id}
                onClick={() => updateStatut(s.id)}
                className="pill transition"
                style={{
                  background: project.statut === s.id ? s.tone : s.tone + "15",
                  color: project.statut === s.id ? "#FAF7F2" : s.tone,
                  cursor: "pointer",
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-xs mb-2" style={{ color: "#6B6B6B" }}>
            Avancement : <span className="font-mono" style={{ color: "#C65D3B" }}>{project.progression}%</span>
          </label>
          <input
            type="range"
            min="0"
            max="100"
            value={project.progression}
            onChange={(e) => updateProgression(Number(e.target.value))}
            className="w-full"
            style={{ accentColor: "#C65D3B" }}
          />
        </div>
      </div>

      {/* Articles */}
      <section className="surface rounded-xl p-6">
        <h2 className="font-display text-xl mb-4" style={{ fontWeight: 600, color: "#0E3B43" }}>
          Détail des articles
        </h2>
        {(project.articles || []).length === 0 ? (
          <div className="text-sm" style={{ color: "#8A8270" }}>Aucun article renseigné</div>
        ) : (
          <div className="overflow-x-auto scrollbar">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ borderBottom: "1px solid #ECE6D9" }}>
                  <th className="text-left py-2 text-xs uppercase tracking-wide font-medium" style={{ color: "#8A8270" }}>Description</th>
                  <th className="text-right py-2 text-xs uppercase tracking-wide font-medium" style={{ color: "#8A8270" }}>Qté</th>
                  <th className="text-left py-2 text-xs uppercase tracking-wide font-medium pl-2" style={{ color: "#8A8270" }}>Unité</th>
                  <th className="text-right py-2 text-xs uppercase tracking-wide font-medium" style={{ color: "#8A8270" }}>P.U.</th>
                  <th className="text-right py-2 text-xs uppercase tracking-wide font-medium" style={{ color: "#8A8270" }}>Montant</th>
                </tr>
              </thead>
              <tbody>
                {project.articles.map((a, i) => (
                  <tr key={i} style={{ borderBottom: "1px solid #F3EEE3" }}>
                    <td className="py-2.5">{a.description || "—"}</td>
                    <td className="text-right py-2.5 font-mono">{a.quantite}</td>
                    <td className="py-2.5 pl-2 text-xs" style={{ color: "#6B6B6B" }}>{a.unite}</td>
                    <td className="text-right py-2.5 font-mono">{fmtMRU(a.prixUnitaire)}</td>
                    <td className="text-right py-2.5 font-mono" style={{ color: "#0E3B43" }}>{fmtMRU(a.total)}</td>
                  </tr>
                ))}
                <tr>
                  <td colSpan="4" className="text-right pt-4 text-sm" style={{ color: "#6B6B6B" }}>Total</td>
                  <td className="text-right pt-4 font-display text-xl accent" style={{ fontWeight: 600 }}>
                    {fmtMRU(total)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Consistance */}
      {(project.consistance || []).length > 0 && (
        <section className="surface rounded-xl p-6">
          <h2 className="font-display text-xl mb-4" style={{ fontWeight: 600, color: "#0E3B43" }}>
            Consistance des travaux
          </h2>
          <div className="grid md:grid-cols-2 gap-3">
            {project.consistance.map((c, i) => (
              <div key={i} className="flex justify-between items-center p-3 rounded-lg surface-sunken">
                <span className="font-medium">{c.quartier || "—"}</span>
                <span className="font-mono text-sm" style={{ color: "#0E3B43" }}>
                  {c.longueur} {c.unite}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Journal de suivi */}
      <section className="surface rounded-xl p-6">
        <h2 className="font-display text-xl mb-4 flex items-center gap-2" style={{ fontWeight: 600, color: "#0E3B43" }}>
          <MessageSquarePlus className="w-5 h-5" /> Journal de suivi
        </h2>

        <div className="p-4 rounded-lg surface-sunken mb-4 space-y-2">
          <input
            type="text"
            placeholder="Votre nom (optionnel)"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            className="w-full px-3 py-2 rounded-md border-soft border text-sm bg-white"
          />
          <textarea
            placeholder="Ajouter un commentaire sur l'état d'avancement, un blocage, une décision..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            className="w-full px-3 py-2 rounded-md border-soft border text-sm bg-white resize-none"
          />
          <div className="flex justify-end">
            <button
              onClick={addComment}
              disabled={!comment.trim()}
              className="btn-primary px-4 py-2 rounded-lg text-sm disabled:opacity-40"
            >
              Ajouter au journal
            </button>
          </div>
        </div>

        {(project.commentaires || []).length === 0 ? (
          <div className="text-sm text-center py-6" style={{ color: "#8A8270" }}>
            Aucune entrée dans le journal
          </div>
        ) : (
          <div className="space-y-3">
            {project.commentaires.map((c) => (
              <div key={c.id} className="p-4 rounded-lg border-soft border group">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <div
                      className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium"
                      style={{ background: "#0E3B4318", color: "#0E3B43" }}
                    >
                      {c.auteur.charAt(0).toUpperCase()}
                    </div>
                    <span className="text-sm font-medium">{c.auteur}</span>
                    <span className="text-xs font-mono" style={{ color: "#8A8270" }}>
                      {new Date(c.date).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                    </span>
                  </div>
                  <button
                    onClick={() => removeComment(c.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded transition"
                    style={{ color: "#B03030" }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-sm whitespace-pre-wrap" style={{ color: "#1A1A1A" }}>{c.texte}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function InfoTile({ icon: Icon, label, value, sub }) {
  return (
    <div className="surface rounded-xl p-4 flex items-start gap-3">
      <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: "#0E3B4315" }}>
        <Icon className="w-4 h-4" style={{ color: "#0E3B43" }} />
      </div>
      <div className="min-w-0">
        <div className="text-xs" style={{ color: "#8A8270" }}>{label}</div>
        <div className="font-medium truncate">{value}</div>
        {sub && <div className="text-xs mt-0.5" style={{ color: "#6B6B6B" }}>{sub}</div>}
      </div>
    </div>
  );
}
