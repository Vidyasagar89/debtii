# Debtii

Offline-first PWA to track debts per person. Data lives on-device (IndexedDB); nothing is stored in this repo.

- People list with balances, per-person transactions (credit/debit + description)
- Import Debty `.xlsx` export, JSON backup/restore
- Installable on Android via Chrome, works offline

`npm install && npm run dev`. Deploys to GitHub Pages from `main` (Settings → Pages → Source: GitHub Actions).
