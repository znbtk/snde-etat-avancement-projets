"""
Suivi SNDE v2 — Plans d'action · Bons de commande · Demandes de prélèvement
Streamlit + SQLite · Saisie manuelle · Tableau de bord DG
"""

from __future__ import annotations
import json, sqlite3, uuid
from datetime import datetime
from pathlib import Path
import pandas as pd
import streamlit as st

WILAYAS = {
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
}

STATUTS_PLAN = ["Planifié", "En cours", "Terminé", "En retard", "Suspendu"]
STATUTS_BC = ["Émis", "Livré partiellement", "Livré", "Payé", "Annulé"]
STATUTS_DP = ["Brouillon", "Soumise", "Validée", "Exécutée", "Rejetée"]
UNITES = ["ml", "m²", "m³", "Fo", "man/J", "J", "pce", "kg", "forfait", "UNITE"]
SIGNATAIRES_DP = ["Service", "Département", "Directeur", "Directeur Général", "DAL", "DAI", "SGS", "Décharge"]
STAT_COLORS = {
    "Planifié":"#8B7355","En cours":"#C65D3B","Terminé":"#5B8C5A","En retard":"#B03030","Suspendu":"#6B6B6B",
    "Émis":"#8B7355","Livré partiellement":"#C65D3B","Livré":"#5B8C5A","Payé":"#0E3B43","Annulé":"#B03030",
    "Brouillon":"#8B7355","Soumise":"#C65D3B","Validée":"#0E3B43","Exécutée":"#5B8C5A","Rejetée":"#B03030",
}

DB_PATH = Path(__file__).parent / "snde_v2.db"

def get_db():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn

def init_db():
    with get_db() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS plans (
            id TEXT PRIMARY KEY, titre TEXT NOT NULL, wilaya TEXT, moughataa TEXT,
            responsable TEXT, date_emission_cheque TEXT, date_debut TEXT,
            duree INTEGER DEFAULT 30, statut TEXT DEFAULT 'Planifié', progression INTEGER DEFAULT 0,
            articles TEXT DEFAULT '[]', consistance TEXT DEFAULT '[]',
            commentaire_directeur TEXT DEFAULT '', date_creation TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS bons_commande (
            id TEXT PRIMARY KEY, plan_id TEXT NOT NULL, numero TEXT, date_bc TEXT,
            direction TEXT, fournisseur_nom TEXT, fournisseur_rc TEXT, objet TEXT,
            lieu_livraison TEXT, articles TEXT DEFAULT '[]',
            total_ht REAL DEFAULT 0, remise REAL DEFAULT 0, tva REAL DEFAULT 0, total_ttc REAL DEFAULT 0,
            condition_paiement TEXT, delai_livraison TEXT, statut TEXT DEFAULT 'Émis',
            date_creation TEXT NOT NULL,
            FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE);
        CREATE TABLE IF NOT EXISTS demandes_prelevement (
            id TEXT PRIMARY KEY, plan_id TEXT NOT NULL, numero TEXT, date_dp TEXT,
            magasin TEXT, direction TEXT, demandeur TEXT, objet TEXT,
            articles TEXT DEFAULT '[]', total REAL DEFAULT 0,
            signatures TEXT DEFAULT '{}', statut TEXT DEFAULT 'Brouillon',
            date_creation TEXT NOT NULL,
            FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE);
        CREATE TABLE IF NOT EXISTS journal (
            id TEXT PRIMARY KEY, plan_id TEXT NOT NULL, date TEXT NOT NULL,
            auteur TEXT, texte TEXT NOT NULL,
            FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE);
        """)

def _jload(s): return json.loads(s or "[]")
def _jdict(s): return json.loads(s or "{}")

def plan_row(r):
    d = dict(r); d["articles"] = _jload(d.get("articles")); d["consistance"] = _jload(d.get("consistance")); return d

def list_plans(filters=None):
    q = "SELECT * FROM plans WHERE 1=1"; p = []
    if filters:
        if filters.get("wilaya"): q += " AND wilaya=?"; p.append(filters["wilaya"])
        if filters.get("moughataa"): q += " AND moughataa=?"; p.append(filters["moughataa"])
        if filters.get("statut"): q += " AND statut=?"; p.append(filters["statut"])
        if filters.get("q"):
            q += " AND (LOWER(titre) LIKE ? OR LOWER(responsable) LIKE ? OR LOWER(moughataa) LIKE ?)"
            s = f"%{filters['q'].lower()}%"; p += [s, s, s]
    q += " ORDER BY date_creation DESC"
    with get_db() as c: return [plan_row(r) for r in c.execute(q, p).fetchall()]

def get_plan(pid):
    with get_db() as c:
        r = c.execute("SELECT * FROM plans WHERE id=?", (pid,)).fetchone()
    return plan_row(r) if r else None

def save_plan(p):
    with get_db() as c:
        c.execute("""INSERT INTO plans (id,titre,wilaya,moughataa,responsable,date_emission_cheque,
            date_debut,duree,statut,progression,articles,consistance,commentaire_directeur,date_creation)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET titre=excluded.titre,wilaya=excluded.wilaya,
            moughataa=excluded.moughataa,responsable=excluded.responsable,
            date_emission_cheque=excluded.date_emission_cheque,date_debut=excluded.date_debut,
            duree=excluded.duree,statut=excluded.statut,progression=excluded.progression,
            articles=excluded.articles,consistance=excluded.consistance,
            commentaire_directeur=excluded.commentaire_directeur""",
            (p["id"],p["titre"],p.get("wilaya"),p.get("moughataa"),p.get("responsable"),
             p.get("date_emission_cheque"),p.get("date_debut"),int(p.get("duree") or 30),
             p.get("statut","Planifié"),int(p.get("progression") or 0),
             json.dumps(p.get("articles",[]),ensure_ascii=False),
             json.dumps(p.get("consistance",[]),ensure_ascii=False),
             p.get("commentaire_directeur",""),
             p.get("date_creation") or datetime.now().isoformat()))

def delete_plan(pid):
    with get_db() as c: c.execute("DELETE FROM plans WHERE id=?", (pid,))

def plan_total(p): return sum(float(a.get("total") or 0) for a in p.get("articles",[]))

def list_bc(plan_id):
    with get_db() as c:
        return [dict(r)|{"articles":_jload(r["articles"])} for r in c.execute("SELECT * FROM bons_commande WHERE plan_id=? ORDER BY date_creation DESC",(plan_id,)).fetchall()]

def save_bc(bc):
    with get_db() as c:
        c.execute("""INSERT INTO bons_commande (id,plan_id,numero,date_bc,direction,fournisseur_nom,
            fournisseur_rc,objet,lieu_livraison,articles,total_ht,remise,tva,total_ttc,
            condition_paiement,delai_livraison,statut,date_creation) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET numero=excluded.numero,date_bc=excluded.date_bc,
            direction=excluded.direction,fournisseur_nom=excluded.fournisseur_nom,
            fournisseur_rc=excluded.fournisseur_rc,objet=excluded.objet,
            lieu_livraison=excluded.lieu_livraison,articles=excluded.articles,
            total_ht=excluded.total_ht,remise=excluded.remise,tva=excluded.tva,
            total_ttc=excluded.total_ttc,condition_paiement=excluded.condition_paiement,
            delai_livraison=excluded.delai_livraison,statut=excluded.statut""",
            (bc["id"],bc["plan_id"],bc.get("numero"),bc.get("date_bc"),bc.get("direction"),
             bc.get("fournisseur_nom"),bc.get("fournisseur_rc"),bc.get("objet"),bc.get("lieu_livraison"),
             json.dumps(bc.get("articles",[]),ensure_ascii=False),float(bc.get("total_ht") or 0),
             float(bc.get("remise") or 0),float(bc.get("tva") or 0),float(bc.get("total_ttc") or 0),
             bc.get("condition_paiement"),bc.get("delai_livraison"),bc.get("statut","Émis"),
             bc.get("date_creation") or datetime.now().isoformat()))

def delete_bc(bid):
    with get_db() as c: c.execute("DELETE FROM bons_commande WHERE id=?",(bid,))

def list_dp(plan_id):
    with get_db() as c:
        return [dict(r)|{"articles":_jload(r["articles"]),"signatures":_jdict(r["signatures"])} for r in c.execute("SELECT * FROM demandes_prelevement WHERE plan_id=? ORDER BY date_creation DESC",(plan_id,)).fetchall()]

def save_dp(dp):
    with get_db() as c:
        c.execute("""INSERT INTO demandes_prelevement (id,plan_id,numero,date_dp,magasin,direction,
            demandeur,objet,articles,total,signatures,statut,date_creation)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET numero=excluded.numero,date_dp=excluded.date_dp,
            magasin=excluded.magasin,direction=excluded.direction,demandeur=excluded.demandeur,
            objet=excluded.objet,articles=excluded.articles,total=excluded.total,
            signatures=excluded.signatures,statut=excluded.statut""",
            (dp["id"],dp["plan_id"],dp.get("numero"),dp.get("date_dp"),dp.get("magasin"),
             dp.get("direction"),dp.get("demandeur"),dp.get("objet"),
             json.dumps(dp.get("articles",[]),ensure_ascii=False),float(dp.get("total") or 0),
             json.dumps(dp.get("signatures",{}),ensure_ascii=False),
             dp.get("statut","Brouillon"),dp.get("date_creation") or datetime.now().isoformat()))

def delete_dp(did):
    with get_db() as c: c.execute("DELETE FROM demandes_prelevement WHERE id=?",(did,))

def all_bc():
    with get_db() as c: return [dict(r) for r in c.execute("SELECT * FROM bons_commande").fetchall()]

def all_dp():
    with get_db() as c: return [dict(r) for r in c.execute("SELECT * FROM demandes_prelevement").fetchall()]

def list_journal(plan_id):
    with get_db() as c: return [dict(r) for r in c.execute("SELECT * FROM journal WHERE plan_id=? ORDER BY date DESC",(plan_id,)).fetchall()]

def add_journal(plan_id, auteur, texte):
    with get_db() as c:
        c.execute("INSERT INTO journal (id,plan_id,date,auteur,texte) VALUES (?,?,?,?,?)",
                  (str(uuid.uuid4()),plan_id,datetime.now().isoformat(),auteur or "Anonyme",texte))

def delete_journal(jid):
    with get_db() as c: c.execute("DELETE FROM journal WHERE id=?",(jid,))

def fmt_mru(n):
    try: n = round(float(n or 0))
    except: n = 0
    return f"{n:,}".replace(",", " ") + " MRU"

def fmt_date(d):
    if not d: return "—"
    try: return datetime.fromisoformat(str(d)).strftime("%d/%m/%Y")
    except: return str(d)

def parse_date(d):
    if not d: return None
    try: return datetime.fromisoformat(str(d)).date()
    except: return None

def badge(label, color):
    return f'<span style="background:{color}18;color:{color};padding:2px 10px;border-radius:999px;font-size:11px;font-weight:500;text-transform:uppercase;letter-spacing:0.03em">{label}</span>'

def inject_css():
    st.markdown("""
    <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
    <style>
    .stApp{background:#FAF7F2} html,body,[class*="css"]{font-family:'DM Sans',system-ui,sans-serif}
    h1,h2,h3{font-family:'Fraunces',Georgia,serif!important;font-weight:600!important;letter-spacing:-0.02em!important;color:#0E3B43!important}
    .card{background:#fff;border:1px solid #ECE6D9;border-radius:12px;padding:1.25rem;margin-bottom:0.75rem}
    .muted{color:#6B6B6B;font-size:0.85rem} .mono{font-family:'JetBrains Mono',monospace}
    .accent{color:#C65D3B} .ink{color:#0E3B43}
    header[data-testid="stHeader"]{display:none}
    .stProgress > div > div > div > div{background-color:#C65D3B}
    [data-testid="stMetricValue"]{font-family:'Fraunces',serif;color:#0E3B43}
    .big-num{font-family:'Fraunces',serif;font-size:2rem;font-weight:600;color:#C65D3B}
    .director-box{background:#FFF8F0;border:2px solid #C65D3B;border-radius:12px;padding:1.25rem;margin:0.5rem 0}
    .director-label{color:#C65D3B;font-size:0.75rem;font-weight:600;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:0.5rem}
    </style>""", unsafe_allow_html=True)

# ============================================================================
# PAGES
# ============================================================================

def page_dashboard():
    st.markdown("# Tableau de bord — Direction Générale")
    plans = list_plans()
    if not plans:
        st.info("Aucun plan d'action. Cliquez sur **➕ Nouveau plan** dans la barre latérale."); return
    bcs = all_bc(); dps = all_dp()
    total_plans = len(plans)
    en_cours = sum(1 for p in plans if p["statut"]=="En cours")
    termines = sum(1 for p in plans if p["statut"]=="Terminé")
    retards = sum(1 for p in plans if p["statut"]=="En retard")
    budget = sum(plan_total(p) for p in plans)
    cmd = sum(float(b.get("total_ttc") or 0) for b in bcs)
    prel = sum(float(d.get("total") or 0) for d in dps)

    c1,c2,c3,c4 = st.columns(4)
    c1.metric("Plans d'action",total_plans); c2.metric("En cours",en_cours)
    c3.metric("Terminés",termines); c4.metric("En retard",retards,delta=f"-{retards}" if retards else None,delta_color="inverse")
    st.write("")
    b1,b2,b3 = st.columns(3)
    b1.markdown(f'<div class="card"><div class="muted">Budget total (plans)</div><div class="big-num">{fmt_mru(budget)}</div></div>',unsafe_allow_html=True)
    b2.markdown(f'<div class="card"><div class="muted">Commandé (BC)</div><div class="big-num">{fmt_mru(cmd)}</div></div>',unsafe_allow_html=True)
    b3.markdown(f'<div class="card"><div class="muted">Prélevé (DP)</div><div class="big-num">{fmt_mru(prel)}</div></div>',unsafe_allow_html=True)

    st.markdown("### Avancement par wilaya")
    wd = {}
    for p in plans:
        w = p.get("wilaya") or "N/A"
        if w not in wd: wd[w] = {"plans":0,"prog":[],"budget":0,"retards":0}
        wd[w]["plans"] += 1; wd[w]["prog"].append(int(p.get("progression") or 0))
        wd[w]["budget"] += plan_total(p)
        if p["statut"]=="En retard": wd[w]["retards"] += 1
    rows = [{"Wilaya":w,"Plans":d["plans"],"Avancement":f"{round(sum(d['prog'])/len(d['prog']))}%",
             "Budget":fmt_mru(d["budget"]),"Retards":d["retards"]} for w,d in sorted(wd.items())]
    st.dataframe(pd.DataFrame(rows),use_container_width=True,hide_index=True)

    st.markdown("### Détail par moughataa")
    sel_w = st.selectbox("Filtrer par wilaya",["Toutes"]+list(WILAYAS.keys()),key="dw")
    filtered = plans if sel_w=="Toutes" else [p for p in plans if p.get("wilaya")==sel_w]
    for p in filtered:
        prog = int(p.get("progression") or 0); tot = plan_total(p); col = STAT_COLORS.get(p["statut"],"#6B6B6B")
        with st.container():
            cs = st.columns([3,1.5,1.5,1.5,1])
            cs[0].markdown(f'**{p["titre"] or "Sans titre"}**')
            cs[0].markdown(f'<span class="muted">{p.get("moughataa","—")} · {p.get("wilaya","—")}</span>',unsafe_allow_html=True)
            cs[1].markdown(f'<span class="mono ink">{fmt_mru(tot)}</span>',unsafe_allow_html=True)
            cs[2].markdown(badge(p["statut"],col),unsafe_allow_html=True)
            cs[3].progress(min(100,prog)/100,text=f"{prog}%")
            if cs[4].button("Voir",key=f"dv_{p['id']}"):
                st.session_state.view="detail"; st.session_state.plan_id=p["id"]; st.rerun()
            st.divider()
    retard_plans = [p for p in plans if p["statut"]=="En retard"]
    if retard_plans:
        st.markdown("### ⚠ Alertes")
        for p in retard_plans:
            st.warning(f'**{p["titre"]}** ({p.get("moughataa","—")}) — en retard, avancement {p.get("progression",0)}%')


def page_list():
    st.markdown("# Plans d'action")
    f1,f2,f3,f4 = st.columns([2,1.5,1.5,1])
    q = f1.text_input("🔍",placeholder="Rechercher...",label_visibility="collapsed")
    wil = f2.selectbox("W",[""] + list(WILAYAS.keys()),format_func=lambda x: x or "Toutes wilayas",label_visibility="collapsed")
    mopts = WILAYAS.get(wil,[]) if wil else []
    moug = f3.selectbox("M",[""] + mopts,format_func=lambda x: x or "Toutes",disabled=not wil,label_visibility="collapsed")
    stat = f4.selectbox("S",[""] + STATUTS_PLAN,format_func=lambda x: x or "Tous",label_visibility="collapsed")
    plans = list_plans({"q":q,"wilaya":wil,"moughataa":moug,"statut":stat})
    st.markdown(f'<p class="muted">{len(plans)} résultat{"s" if len(plans)!=1 else ""}</p>',unsafe_allow_html=True)
    for p in plans:
        tot = plan_total(p); col = STAT_COLORS.get(p["statut"],"#6B6B6B")
        with st.container():
            cs = st.columns([3,2,1.5,1.5,1])
            cs[0].markdown(f'**{p["titre"] or "Sans titre"}**')
            cs[0].markdown(f'<span class="muted">{fmt_date(p.get("date_creation"))} · {p.get("moughataa","—")}</span>',unsafe_allow_html=True)
            cs[1].markdown(p.get("responsable") or "—")
            cs[2].markdown(f'<span class="mono ink">{fmt_mru(tot)}</span>',unsafe_allow_html=True)
            cs[3].markdown(badge(p["statut"],col),unsafe_allow_html=True)
            if cs[4].button("Ouvrir",key=f"ol_{p['id']}"):
                st.session_state.view="detail"; st.session_state.plan_id=p["id"]; st.rerun()
            st.divider()


def page_form_plan():
    eid = st.session_state.get("edit_plan_id")
    is_edit = bool(eid)
    p = get_plan(eid) if is_edit else {"id":str(uuid.uuid4()),"titre":"","wilaya":"","moughataa":"",
        "responsable":"","date_emission_cheque":None,"date_debut":None,"duree":30,"statut":"Planifié",
        "progression":0,"articles":[],"consistance":[],"commentaire_directeur":"",
        "date_creation":datetime.now().isoformat()}
    if not p: st.error("Plan introuvable"); return

    cb,ct = st.columns([1,10])
    if cb.button("←",key="bfp"): st.session_state.view = "detail" if is_edit else "list"; st.rerun()
    ct.markdown("# " + ("Modifier le plan" if is_edit else "Nouveau plan d'action"))

    st.markdown("### 1 — Informations générales")
    titre = st.text_input("Titre du plan d'action *",p["titre"],placeholder="Ex. Extensions de réseau quartiers Jerjeri et Leedeyla")
    c1,c2 = st.columns(2)
    wo = [""]+list(WILAYAS.keys()); wi = wo.index(p.get("wilaya") or "") if (p.get("wilaya") or "") in wo else 0
    wilaya = c1.selectbox("Wilaya *",wo,index=wi,format_func=lambda x: x or "Sélectionner...")
    ml = WILAYAS.get(wilaya,[]) if wilaya else []; mo = [""]+ml
    mi = mo.index(p.get("moughataa") or "") if (p.get("moughataa") or "") in mo else 0
    moughataa = c2.selectbox("Moughataa *",mo,index=mi,format_func=lambda x: x or "Sélectionner...",disabled=not wilaya)

    c3,c4 = st.columns(2)
    responsable = c3.text_input("Responsable (à remplir manuellement)",p.get("responsable") or "",
                                placeholder="Nom du responsable désigné — indépendant du document papier")
    si = STATUTS_PLAN.index(p.get("statut","Planifié")) if p.get("statut") in STATUTS_PLAN else 0
    statut = c4.selectbox("Statut",STATUTS_PLAN,index=si)

    c5,c6,c7 = st.columns(3)
    date_cheque = c5.date_input("Date chèque (à remplir manuellement)",value=parse_date(p.get("date_emission_cheque")),format="DD/MM/YYYY")
    date_debut = c6.date_input("Date de démarrage",value=parse_date(p.get("date_debut")),format="DD/MM/YYYY")
    duree = c7.number_input("Durée (jours)",min_value=1,value=int(p.get("duree") or 30))
    progression = st.slider("Avancement (%)",0,100,int(p.get("progression") or 0))

    st.markdown("---")
    st.markdown('<div class="director-box"><div class="director-label">📋 Commentaire — État d\'avancement</div>',unsafe_allow_html=True)
    st.markdown('<p class="muted">Obstacles, justificatifs, suggestions, décisions à prendre...</p>',unsafe_allow_html=True)
    commentaire = st.text_area("Commentaire ",value=p.get("commentaire_directeur") or "",height=120,
        placeholder="Ex. Travaux bloqués au quartier Jerjeri — problème d'accès. Suggestion : démarrer par Leedeyla en attendant l'autorisation.",
        label_visibility="collapsed")
    st.markdown('</div>',unsafe_allow_html=True)

    st.markdown("### 2 — Articles & montants")
    adf = pd.DataFrame(p.get("articles") or [],columns=["description","quantite","unite","prixUnitaire","total"])
    if adf.empty: adf = pd.DataFrame([{"description":"","quantite":0.0,"unite":"ml","prixUnitaire":0.0,"total":0.0}])
    for c in ["quantite","prixUnitaire","total"]: adf[c] = pd.to_numeric(adf[c],errors="coerce").fillna(0.0)
    adf["description"] = adf["description"].fillna("").astype(str)
    adf["unite"] = adf["unite"].fillna("ml").astype(str)
    ea = st.data_editor(adf,num_rows="dynamic",use_container_width=True,hide_index=True,
        column_config={"description":st.column_config.TextColumn("Description"),
            "quantite":st.column_config.NumberColumn("Qté",min_value=0.0,format="%g"),
            "unite":st.column_config.SelectboxColumn("Unité",options=UNITES),
            "prixUnitaire":st.column_config.NumberColumn("P.U. (MRU)",min_value=0.0,format="%g"),
            "total":st.column_config.NumberColumn("Total (MRU)",disabled=True,format="%g")},key="ae")
    ea["total"] = ea["quantite"].fillna(0)*ea["prixUnitaire"].fillna(0)
    st.markdown(f'<div style="text-align:right"><span class="big-num">{fmt_mru(ea["total"].sum())}</span></div>',unsafe_allow_html=True)

    st.markdown("### 3 — Consistance des travaux")
    cdf = pd.DataFrame(p.get("consistance") or [],columns=["quartier","longueur","unite"])
    if cdf.empty: cdf = pd.DataFrame([{"quartier":"","longueur":0.0,"unite":"ml"}])
    cdf["longueur"] = pd.to_numeric(cdf["longueur"],errors="coerce").fillna(0.0)
    ec = st.data_editor(cdf,num_rows="dynamic",use_container_width=True,hide_index=True,
        column_config={"quartier":st.column_config.TextColumn("Quartier"),
            "longueur":st.column_config.NumberColumn("Longueur",min_value=0.0,format="%g"),
            "unite":st.column_config.SelectboxColumn("Unité",options=["ml","m²","m³"])},key="ce")

    st.write("")
    a1,a2,a3 = st.columns([5,1,1])
    if a2.button("Annuler",use_container_width=True): st.session_state.view="detail" if is_edit else "list"; st.rerun()
    if a3.button("Enregistrer",type="primary",use_container_width=True):
        if not titre or not wilaya or not moughataa: st.error("Titre, Wilaya et Moughataa sont obligatoires.")
        else:
            ac = [{**r,"total":float(r["quantite"] or 0)*float(r["prixUnitaire"] or 0)} for r in ea.to_dict("records") if (r.get("description") or "").strip() or r.get("quantite")]
            cc = [r for r in ec.to_dict("records") if (r.get("quartier") or "").strip() or r.get("longueur")]
            save_plan({"id":p["id"],"titre":titre,"wilaya":wilaya,"moughataa":moughataa,
                "responsable":responsable,"date_emission_cheque":date_cheque.isoformat() if date_cheque else None,
                "date_debut":date_debut.isoformat() if date_debut else None,"duree":int(duree),
                "statut":statut,"progression":int(progression),"articles":ac,"consistance":cc,
                "commentaire_directeur":commentaire,"date_creation":p["date_creation"]})
            st.session_state.view="detail"; st.session_state.plan_id=p["id"]; st.session_state.edit_plan_id=None
            st.toast("Plan enregistré ✅"); st.rerun()


def page_detail():
    pid = st.session_state.get("plan_id"); p = get_plan(pid) if pid else None
    if not p: st.error("Plan introuvable"); st.session_state.view="list"; return
    col = STAT_COLORS.get(p["statut"],"#6B6B6B")

    h1,h2,h3,h4 = st.columns([1,7,1.5,1.5])
    if h1.button("←",key="bd"): st.session_state.view="list"; st.rerun()
    h2.markdown(f'{badge(p["statut"],col)} <span class="muted" style="margin-left:10px">📍 {p.get("wilaya","—")} · {p.get("moughataa","—")}</span>',unsafe_allow_html=True)
    h2.markdown(f'# {p["titre"] or "Sans titre"}')
    if h3.button("Modifier",use_container_width=True):
        st.session_state.edit_plan_id=p["id"]; st.session_state.view="form_plan"; st.rerun()
    if h4.button("Supprimer",use_container_width=True):
        if st.session_state.get("cdel")==p["id"]: delete_plan(p["id"]); st.session_state.view="list"; st.toast("Supprimé"); st.rerun()
        else: st.session_state.cdel=p["id"]; st.rerun()
    if st.session_state.get("cdel")==p["id"]:
        dc1,dc2,dc3 = st.columns([4,1,1]); dc1.warning("Confirmer ?")
        if dc2.button("Non",key="cn"): st.session_state.cdel=None; st.rerun()
        if dc3.button("Oui",type="primary",key="cy"): delete_plan(p["id"]); st.session_state.view="list"; st.toast("Supprimé"); st.rerun()

    i1,i2,i3 = st.columns(3)
    i1.markdown(f'<div class="card"><div class="muted">Responsable</div><div style="font-weight:500">{p.get("responsable") or "À renseigner"}</div></div>',unsafe_allow_html=True)
    i2.markdown(f'<div class="card"><div class="muted">Date chèque</div><div style="font-weight:500">{fmt_date(p.get("date_emission_cheque"))}</div></div>',unsafe_allow_html=True)
    i3.markdown(f'<div class="card"><div class="muted">Durée</div><div style="font-weight:500">{p.get("duree",0)} jours</div><div class="muted" style="font-size:0.75rem">Début {fmt_date(p.get("date_debut"))}</div></div>',unsafe_allow_html=True)

    qc1,qc2 = st.columns(2)
    with qc1:
        sc = st.columns(len(STATUTS_PLAN))
        for i,s in enumerate(STATUTS_PLAN):
            if sc[i].button(s,key=f"qs_{s}",type="primary" if p["statut"]==s else "secondary",use_container_width=True):
                p["statut"]=s; save_plan(p); st.rerun()
    with qc2:
        np = st.slider("Avancement",0,100,int(p.get("progression") or 0),key="qp")
        if np != int(p.get("progression") or 0): p["progression"]=np; save_plan(p); st.rerun()

    if p.get("commentaire_directeur"):
        st.markdown(f'<div class="director-box"><div class="director-label">📋 Commentaire </div><div style="white-space:pre-wrap">{p["commentaire_directeur"]}</div></div>',unsafe_allow_html=True)

    st.markdown("### Détail des articles")
    arts = p.get("articles",[])
    if arts:
        df = pd.DataFrame(arts).rename(columns={"description":"Description","quantite":"Qté","unite":"Unité","prixUnitaire":"P.U.","total":"Montant"})
        st.dataframe(df,use_container_width=True,hide_index=True,
                     column_config={"P.U.":st.column_config.NumberColumn(format="%g MRU"),"Montant":st.column_config.NumberColumn(format="%g MRU")})
        st.markdown(f'<div style="text-align:right"><span class="big-num">Total : {fmt_mru(plan_total(p))}</span></div>',unsafe_allow_html=True)
    else: st.markdown('<p class="muted">Aucun article</p>',unsafe_allow_html=True)

    if p.get("consistance"):
        st.markdown("### Consistance des travaux")
        for c in p["consistance"]:
            cc1,cc2 = st.columns([3,1])
            cc1.markdown(f'**{c.get("quartier","—")}**')
            cc2.markdown(f'<div class="mono ink" style="text-align:right">{c.get("longueur",0)} {c.get("unite","ml")}</div>',unsafe_allow_html=True)

    bcs = list_bc(p["id"]); dps = list_dp(p["id"])
    bp = plan_total(p); tc = sum(float(b.get("total_ttc") or 0) for b in bcs); td = sum(float(d.get("total") or 0) for d in dps)
    reste = bp - tc

    st.markdown("### Budget consolidé")
    bc1,bc2,bc3,bc4 = st.columns(4)
    bc1.metric("Budget plan",fmt_mru(bp)); bc2.metric("Commandé (BC)",fmt_mru(tc))
    bc3.metric("Prélevé (DP)",fmt_mru(td)); bc4.metric("Reste",fmt_mru(reste),delta_color="inverse" if reste<0 else "normal")

    tab_bc,tab_dp,tab_j = st.tabs(["📦 Bons de commande","📋 Demandes prélèvement","💬 Journal"])

    with tab_bc:
        if st.button("➕ Nouveau BC",key="nbc"):
            st.session_state.update(view="form_bc",bc_plan_id=p["id"],edit_bc_id=None); st.rerun()
        if not bcs: st.markdown('<p class="muted">Aucun BC</p>',unsafe_allow_html=True)
        for b in bcs:
            bcol = STAT_COLORS.get(b.get("statut",""),"#6B6B6B")
            with st.expander(f'BC {b.get("numero","—")} — {b.get("fournisseur_nom","—")} — {fmt_mru(b.get("total_ttc",0))}'):
                st.markdown(f'{badge(b.get("statut",""),bcol)} <span class="muted" style="margin-left:8px">{fmt_date(b.get("date_bc"))}</span>',unsafe_allow_html=True)
                st.markdown(f'**Objet :** {b.get("objet","—")}')
                st.markdown(f'**Fournisseur :** {b.get("fournisseur_nom","—")} (RC : {b.get("fournisseur_rc","—")})')
                st.markdown(f'**Direction :** {b.get("direction","—")} | **Lieu :** {b.get("lieu_livraison","—")}')
                ba = _jload(b["articles"]) if isinstance(b.get("articles"),str) else b.get("articles",[])
                if ba: st.dataframe(pd.DataFrame(ba),use_container_width=True,hide_index=True)
                m1,m2,m3,m4 = st.columns(4)
                m1.markdown(f'HT: **{fmt_mru(b.get("total_ht",0))}**'); m2.markdown(f'Remise: **{fmt_mru(b.get("remise",0))}**')
                m3.markdown(f'TVA: **{fmt_mru(b.get("tva",0))}**'); m4.markdown(f'TTC: **{fmt_mru(b.get("total_ttc",0))}**')
                st.markdown(f'Paiement: {b.get("condition_paiement","—")} | Délai: {b.get("delai_livraison","—")}')
                e1,e2 = st.columns(2)
                if e1.button("Modifier",key=f"eb_{b['id']}"): st.session_state.update(view="form_bc",bc_plan_id=p["id"],edit_bc_id=b["id"]); st.rerun()
                if e2.button("Supprimer",key=f"db_{b['id']}"): delete_bc(b["id"]); st.toast("BC supprimé"); st.rerun()

    with tab_dp:
        if st.button("➕ Nouvelle DP",key="ndp"):
            st.session_state.update(view="form_dp",dp_plan_id=p["id"],edit_dp_id=None); st.rerun()
        if not dps: st.markdown('<p class="muted">Aucune DP</p>',unsafe_allow_html=True)
        for d in dps:
            dcol = STAT_COLORS.get(d.get("statut",""),"#6B6B6B")
            with st.expander(f'DP {d.get("numero","—")} — {d.get("demandeur","—")} — {fmt_mru(d.get("total",0))}'):
                st.markdown(f'{badge(d.get("statut",""),dcol)} <span class="muted" style="margin-left:8px">{fmt_date(d.get("date_dp"))}</span>',unsafe_allow_html=True)
                st.markdown(f'**Objet :** {d.get("objet","—")}')
                st.markdown(f'**Magasin :** {d.get("magasin","—")} | **Direction :** {d.get("direction","—")}')
                da = d.get("articles",[])
                if da: st.dataframe(pd.DataFrame(da),use_container_width=True,hide_index=True)
                st.markdown(f'**Total : {fmt_mru(d.get("total",0))}**')
                sigs = d.get("signatures",{}); st.markdown("**Validation :**")
                sc = st.columns(4)
                for i,s in enumerate(SIGNATAIRES_DP):
                    sg = sigs.get(s,{}); ic = "✅" if sg.get("signe") else "⬜"; ds = sg.get("date","")
                    sc[i%4].markdown(f'{ic} **{s}** {f"({ds})" if ds else ""}')
                e1,e2 = st.columns(2)
                if e1.button("Modifier",key=f"ed_{d['id']}"): st.session_state.update(view="form_dp",dp_plan_id=p["id"],edit_dp_id=d["id"]); st.rerun()
                if e2.button("Supprimer",key=f"dd_{d['id']}"): delete_dp(d["id"]); st.toast("DP supprimée"); st.rerun()

    with tab_j:
        auteur = st.text_input("Votre nom",key="ja")
        texte = st.text_area("Commentaire",placeholder="Avancement, blocage, décision...",key="jt",height=100)
        if st.button("Ajouter",type="primary",key="jb"):
            if texte.strip(): add_journal(p["id"],auteur,texte.strip()); st.toast("Ajouté ✅"); st.rerun()
        entries = list_journal(p["id"])
        if not entries: st.markdown('<p class="muted" style="text-align:center;padding:1rem">Aucune entrée</p>',unsafe_allow_html=True)
        for e in entries:
            ec1,ec2 = st.columns([10,1])
            ec1.markdown(f'<div class="card"><strong>{e.get("auteur","Anonyme")}</strong> <span class="muted mono">{fmt_date(e.get("date"))}</span><br/><span style="white-space:pre-wrap">{e["texte"]}</span></div>',unsafe_allow_html=True)
            if ec2.button("🗑",key=f"dj_{e['id']}"): delete_journal(e["id"]); st.rerun()


def page_form_bc():
    plan_id = st.session_state.get("bc_plan_id"); eid = st.session_state.get("edit_bc_id")
    plan = get_plan(plan_id)
    if not plan: st.error("Plan introuvable"); return
    bc = None
    if eid:
        for b in list_bc(plan_id):
            if b["id"]==eid: bc=b; break
    if not bc: bc={"id":str(uuid.uuid4()),"plan_id":plan_id,"numero":"","date_bc":None,"direction":"",
        "fournisseur_nom":"","fournisseur_rc":"","objet":"","lieu_livraison":"","articles":[],
        "total_ht":0,"remise":0,"tva":0,"total_ttc":0,"condition_paiement":"","delai_livraison":"",
        "statut":"Émis","date_creation":datetime.now().isoformat()}

    cb,ct = st.columns([1,10])
    if cb.button("←",key="bbc"): st.session_state.view="detail"; st.rerun()
    ct.markdown(f'# {"Modifier" if eid else "Nouveau"} bon de commande')
    st.markdown(f'<p class="muted">Plan : {plan["titre"]}</p>',unsafe_allow_html=True)

    c1,c2 = st.columns(2)
    numero = c1.text_input("N° BC",bc.get("numero",""),placeholder="Ex. 176/2026")
    date_bc = c2.date_input("Date",value=parse_date(bc.get("date_bc")),format="DD/MM/YYYY")
    c3,c4 = st.columns(2)
    direction = c3.text_input("Direction",bc.get("direction",""),placeholder="Ex. DIRECTION PRODUCTION")
    lieu = c4.text_input("Lieu livraison",bc.get("lieu_livraison",""))
    c5,c6 = st.columns(2)
    fn = c5.text_input("Fournisseur",bc.get("fournisseur_nom",""),placeholder="Ex. Québec Auto-Part-Sarl")
    fr = c6.text_input("RC",bc.get("fournisseur_rc",""),placeholder="Ex. RC 106659/GW 2766A578")
    objet = st.text_input("Objet",bc.get("objet",""))

    st.markdown("**Articles**")
    adf = pd.DataFrame(bc.get("articles") or [],columns=["designation","unite","qte","pu","total_ht","total_ttc"])
    if adf.empty: adf = pd.DataFrame([{"designation":"","unite":"UNITE","qte":0.0,"pu":0.0,"total_ht":0.0,"total_ttc":0.0}])
    for c in ["qte","pu","total_ht","total_ttc"]: adf[c] = pd.to_numeric(adf[c],errors="coerce").fillna(0.0)
    ed = st.data_editor(adf,num_rows="dynamic",use_container_width=True,hide_index=True,
        column_config={"designation":st.column_config.TextColumn("Désignation"),"unite":st.column_config.TextColumn("Unité"),
            "qte":st.column_config.NumberColumn("QTE",format="%g"),"pu":st.column_config.NumberColumn("PU",format="%g"),
            "total_ht":st.column_config.NumberColumn("Total HT",format="%g"),"total_ttc":st.column_config.NumberColumn("Total TTC",format="%g")},key="bce")

    c7,c8,c9,c10 = st.columns(4)
    tht = c7.number_input("Total HT",value=float(bc.get("total_ht") or ed["total_ht"].sum()),format="%g")
    rem = c8.number_input("Remise",value=float(bc.get("remise") or 0),format="%g")
    tva = c9.number_input("TVA",value=float(bc.get("tva") or 0),format="%g")
    ttc = c10.number_input("Total TTC",value=float(bc.get("total_ttc") or (tht-rem+tva)),format="%g")
    c11,c12 = st.columns(2)
    cp = c11.text_input("Condition paiement",bc.get("condition_paiement",""),placeholder="Ex. 60 jours date réception facture due")
    dl = c12.text_input("Délai livraison",bc.get("delai_livraison",""))
    si = STATUTS_BC.index(bc.get("statut","Émis")) if bc.get("statut") in STATUTS_BC else 0
    sbc = st.selectbox("Statut",STATUTS_BC,index=si)

    a1,a2,a3 = st.columns([5,1,1])
    if a2.button("Annuler",key="cbc",use_container_width=True): st.session_state.view="detail"; st.rerun()
    if a3.button("Enregistrer",type="primary",key="sbc",use_container_width=True):
        ac = [r for r in ed.to_dict("records") if (r.get("designation") or "").strip()]
        save_bc({**bc,"numero":numero,"date_bc":date_bc.isoformat() if date_bc else None,
                 "direction":direction,"fournisseur_nom":fn,"fournisseur_rc":fr,"objet":objet,
                 "lieu_livraison":lieu,"articles":ac,"total_ht":tht,"remise":rem,"tva":tva,"total_ttc":ttc,
                 "condition_paiement":cp,"delai_livraison":dl,"statut":sbc})
        st.session_state.view="detail"; st.session_state.edit_bc_id=None
        st.toast("BC enregistré ✅"); st.rerun()


def page_form_dp():
    plan_id = st.session_state.get("dp_plan_id"); eid = st.session_state.get("edit_dp_id")
    plan = get_plan(plan_id)
    if not plan: st.error("Plan introuvable"); return
    dp = None
    if eid:
        for d in list_dp(plan_id):
            if d["id"]==eid: dp=d; break
    if not dp: dp={"id":str(uuid.uuid4()),"plan_id":plan_id,"numero":"","date_dp":None,
        "magasin":"","direction":"","demandeur":"","objet":"","articles":[],"total":0,
        "signatures":{},"statut":"Brouillon","date_creation":datetime.now().isoformat()}

    cb,ct = st.columns([1,10])
    if cb.button("←",key="bdp"): st.session_state.view="detail"; st.rerun()
    ct.markdown(f'# {"Modifier" if eid else "Nouvelle"} demande de prélèvement')
    st.markdown(f'<p class="muted">Plan : {plan["titre"]}</p>',unsafe_allow_html=True)

    c1,c2,c3 = st.columns(3)
    numero = c1.text_input("N° DP",dp.get("numero",""),placeholder="Ex. 589/2025")
    date_dp = c2.date_input("Date",value=parse_date(dp.get("date_dp")),format="DD/MM/YYYY")
    magasin = c3.text_input("Magasin",dp.get("magasin",""),placeholder="Ex. 21")
    c4,c5 = st.columns(2)
    direction = c4.text_input("Direction",dp.get("direction",""),placeholder="Ex. DS02 DIRECTION DE LA DISTRIBUTION")
    demandeur = c5.text_input("Demandeur",dp.get("demandeur",""))
    objet = st.text_input("Objet",dp.get("objet",""))

    st.markdown("**Articles (avec code)**")
    adf = pd.DataFrame(dp.get("articles") or [],columns=["code","designation","quantite","total"])
    if adf.empty: adf = pd.DataFrame([{"code":"","designation":"","quantite":0.0,"total":0.0}])
    for c in ["quantite","total"]: adf[c] = pd.to_numeric(adf[c],errors="coerce").fillna(0.0)
    ed = st.data_editor(adf,num_rows="dynamic",use_container_width=True,hide_index=True,
        column_config={"code":st.column_config.TextColumn("Code article",width="medium"),
            "designation":st.column_config.TextColumn("Désignation"),
            "quantite":st.column_config.NumberColumn("Quantité",format="%g"),
            "total":st.column_config.NumberColumn("Total (MRU)",format="%g")},key="dpe")
    total_dp = st.number_input("Total",value=float(dp.get("total") or ed["total"].sum()),format="%g")

    st.markdown("**Chaîne de validation**")
    sigs = dp.get("signatures",{}); new_sigs = {}
    sc = st.columns(4)
    for i,s in enumerate(SIGNATAIRES_DP):
        with sc[i%4]:
            prev = sigs.get(s,{})
            signe = st.checkbox(s,value=prev.get("signe",False),key=f"sg_{s}")
            ds = st.text_input("Date",value=prev.get("date",""),key=f"sd_{s}",placeholder="JJ/MM/AAAA",label_visibility="collapsed")
            new_sigs[s] = {"signe":signe,"date":ds}

    si = STATUTS_DP.index(dp.get("statut","Brouillon")) if dp.get("statut") in STATUTS_DP else 0
    sdp = st.selectbox("Statut",STATUTS_DP,index=si)

    a1,a2,a3 = st.columns([5,1,1])
    if a2.button("Annuler",key="cdp",use_container_width=True): st.session_state.view="detail"; st.rerun()
    if a3.button("Enregistrer",type="primary",key="sdp",use_container_width=True):
        ac = [r for r in ed.to_dict("records") if (r.get("designation") or "").strip() or (r.get("code") or "").strip()]
        save_dp({**dp,"numero":numero,"date_dp":date_dp.isoformat() if date_dp else None,
                 "magasin":magasin,"direction":direction,"demandeur":demandeur,"objet":objet,
                 "articles":ac,"total":total_dp,"signatures":new_sigs,"statut":sdp})
        st.session_state.view="detail"; st.session_state.edit_dp_id=None
        st.toast("DP enregistrée ✅"); st.rerun()


def main():
    st.set_page_config(page_title="Suivi SNDE",page_icon="💧",layout="wide",initial_sidebar_state="expanded")
    inject_css(); init_db()
    for k,v in {"view":"dashboard","plan_id":None,"edit_plan_id":None,"bc_plan_id":None,
                 "edit_bc_id":None,"dp_plan_id":None,"edit_dp_id":None,"cdel":None}.items():
        if k not in st.session_state: st.session_state[k] = v

    with st.sidebar:
        st.markdown('<div style="font-family:Fraunces,serif;font-size:1.4rem;font-weight:600;color:#0E3B43">💧 Suivi SNDE</div>',unsafe_allow_html=True)
        st.markdown('<div style="font-family:JetBrains Mono,monospace;font-size:10px;color:#8A8270;letter-spacing:0.08em;margin-bottom:1.5rem">DIRECTION DES TRAVAUX · v2</div>',unsafe_allow_html=True)
        if st.button("Tableau de bord",use_container_width=True,type="primary" if st.session_state.view=="dashboard" else "secondary"):
            st.session_state.view="dashboard"; st.rerun()
        if st.button("📁 Plans d'action",use_container_width=True,type="primary" if st.session_state.view=="list" else "secondary"):
            st.session_state.view="list"; st.rerun()
        st.write("")
        if st.button("➕ Nouveau plan",use_container_width=True,type="primary"):
            st.session_state.edit_plan_id=None; st.session_state.view="form_plan"; st.rerun()
        st.write(""); st.write("")
        plans=list_plans(); bcs=all_bc(); dps=all_dp()
        st.markdown(f'<div style="padding:0.75rem;background:#F3EEE3;border-radius:8px;font-size:0.8rem">'
            f'<div class="muted">Base de données</div>'
            f'<div style="margin-top:4px"><strong>{len(plans)}</strong> plans · <strong>{len(bcs)}</strong> BC · <strong>{len(dps)}</strong> DP</div>'
            f'<div class="mono" style="font-size:10px;color:#8A8270;margin-top:4px">snde_v2.db</div></div>',unsafe_allow_html=True)

    v = st.session_state.view
    {"dashboard":page_dashboard,"list":page_list,"form_plan":page_form_plan,
     "detail":page_detail,"form_bc":page_form_bc,"form_dp":page_form_dp}.get(v,page_dashboard)()

if __name__ == "__main__":
    main()