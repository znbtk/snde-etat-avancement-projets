# Suivi SNDE v2 — Plans d'action · BC · DP

Application Streamlit pour le suivi des plans d'action SNDE avec bons de commande et demandes de prélèvement.

## Lancement

```bash
pip install -r requirements.txt
streamlit run app.py
```

Ouvre http://localhost:8501 dans le navigateur.

## Fonctionnalités

### Plans d'action (entité centrale)
- Titre, wilaya, moughataa, statut, avancement
- **Responsable** : champ libre à remplir manuellement (indépendant du document papier)
- **Date d'émission du chèque** : champ libre à remplir manuellement
- Articles & montants avec totaux calculés automatiquement
- Consistance des travaux par quartier
- **Commentaire du directeur** : zone dédiée pour obstacles, justificatifs, suggestions

### Bons de commande (rattachés à un plan)
- N° BC, date, direction, fournisseur (nom + RC), objet, lieu de livraison
- Articles (désignation × qté × PU × total HT/TTC)
- Total HT / Remise / TVA / Total TTC
- Conditions de paiement et délai de livraison
- Statut : émis → livré partiellement → livré → payé → annulé

### Demandes de prélèvement (rattachées à un plan)
- N° DP, date, magasin, direction, demandeur, objet
- Articles avec codes article (code × désignation × quantité × total)
- Chaîne de validation : 8 signataires avec case à cocher + date
- Statut : brouillon → soumise → validée → exécutée → rejetée

### Tableau de bord DG
- Statistiques globales : total plans, en cours, terminés, en retard
- Budget consolidé : budget plan vs commandé (BC) vs prélevé (DP)
- Avancement par wilaya (tableau récapitulatif)
- Détail par moughataa avec filtrage
- Alertes pour les plans en retard

## Base de données

Fichier SQLite `snde_v2.db` créé automatiquement au premier lancement.

Sauvegarde : `cp snde_v2.db snde_v2_backup_$(date +%Y%m%d).db`

## Déploiement réseau

```bash
streamlit run app.py --server.address=0.0.0.0 --server.port=8501
```

Tous les postes accèdent via http://<ip-serveur>:8501