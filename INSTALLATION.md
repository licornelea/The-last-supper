# La Dernière Cène — démarrage du projet

Ce dépôt contient la première base du site : accueil à Jérusalem, choix de version, création/rejoindre une room en ligne, lobby synchronisé, attribution privée des rôles, introduction avec bouton Skip et écran de rôle.

**Important :** les phases complètes de jeu (actions nocturnes, votes, pouvoirs, victoire et mode meneur) restent à développer. Cette version est une première fondation fonctionnelle, pas encore le jeu final.

## 1. Prérequis
- Node.js 20 ou plus récent
- Un compte Supabase
- Un projet Supabase

## 2. Configurer Supabase
1. Crée un projet sur https://supabase.com
2. Dans Authentication > Providers, active **Anonymous Sign-Ins**.
3. Ouvre SQL Editor et exécute tout le fichier `supabase/schema.sql`.
4. Dans Database > Replication, active Realtime pour `rooms` et `room_players`.
5. Dans Project Settings > API, copie l'URL du projet et la clé `anon` / publishable.

## 3. Lancer le site
Dans le dossier du projet :

```bash
npm install
cp .env.example .env
```

Remplace ensuite les valeurs dans `.env` :

```env
VITE_SUPABASE_URL=https://TON-PROJET.supabase.co
VITE_SUPABASE_ANON_KEY=TA_CLE_ANON
```

Puis :

```bash
npm run dev
```

Vite affiche une adresse locale, généralement `http://localhost:5173`.

## 4. Mettre le site en ligne
1. Envoie le dossier dans un dépôt GitHub privé ou public.
2. Connecte ce dépôt à https://vercel.com.
3. Ajoute les deux variables d'environnement Supabase dans les paramètres Vercel.
4. Déploie le site.
5. Dans Supabase Authentication > URL Configuration, ajoute le domaine Vercel dans les URL autorisées.

Les joueurs pourront alors utiliser le même lien depuis leurs téléphones et ordinateurs.

## 5. Notes de sécurité et prochaines étapes
- Les rôles sont stockés dans `private_roles`; la politique RLS limite la lecture au joueur concerné.
- L'attribution des rôles est effectuée dans une fonction SQL côté serveur.
- Avant une mise en production, il faudra renforcer les règles RLS, gérer les déconnexions/reconnexions, empêcher les doubles sessions, et déplacer toute la logique de partie dans des fonctions serveur.
- La synchronisation de l'introduction attend que tous les joueurs aient cliqué sur Skip.
- Les textes exacts de Jésus ne sont pas inclus : ils seront ajoutés après réception des passages bibliques choisis.
