Connectez-vous à ChatGPT dans **Démarrage**, puis choisissez un modèle Codex dans la conversation. Cette page partage sa configuration avec **Paramètres → Abonnement Codex**.

### Fonctions et emplacement des réglages

- **Démarrage** — Comptes (avec lecture parallèle du quota et basculement facultatif), quota restant, plafonds en crédits ou USD, réinitialisation, prévisions et quota dans la zone de saisie.
- **Modèles** — Modèles visibles, effort de raisonnement (y compris Ultra et Persistant), vitesse, détail des réponses, instructions personnalisées et extensions natives du menu.
- **Web et outils** — Fournisseurs de recherche et de lecture ordonnée de pages, connecteurs ChatGPT (avec compte épinglé facultatif), Skydive sur Mac et Windows et exécution des sous-tâches.
- **Créer** — Génération et retouche avec pièces jointes ou fichiers locaux de référence, actions de la visionneuse (supprimer le fond, masque effacer, redimensionner, commentaires) et canevas de croquis.
- **Téléphone et plus** — Conversations vocales (y compris appels natifs sur bureau Linux), accès distant depuis l’App ChatGPT, état de connexion et diagnostic.

### Coûts et conditions

- Les conversations Codex utilisent votre abonnement ChatGPT sans clé API OpenAI. La recherche et la lecture ordonnée de pages ont des fournisseurs distincts. Codex utilise l’abonnement ; DeepSeek Search / Fetch API applique sa tarification API ; HTTP utilise la lecture habituelle de DSH.
- Le backend officiel des sous-agents Codex nécessite son composant CLI, installé depuis les Plugins de DSH et préparé sous **Web et outils → Sous-tâches indépendantes** si demandé. Le chat, la recherche, les images et Skydive sur Mac et Windows fonctionnent sans Codex CLI supplémentaire.
- Le modèle peut lire les images locales autorisées (ainsi que l’audio `.wav` / `.mp3` / `.m4a` / `.ogg` / `.opus` / `.webm` natif sur les modèles compatibles). Fermer la visionneuse enregistre les commentaires. **Ajouter au champ de saisie** insère l’image, le masque ou les instructions dans un brouillon.
- Les prévisions reposent sur l’historique enregistré et varient selon votre rythme et les autres appareils. Les options Beta doivent être activées et dépendent du compte et de la plateforme.

[Guide d’utilisation](https://github.com/WSL043/dsh-codex-subscription/blob/main/README.fr.md) · [Signaler un problème](https://github.com/WSL043/dsh-codex-subscription/issues)

### Quota par conversation et tests manuels

- Dans Accueil, ouvrez Tester le quota dans la liste des comptes et confirmez 1 à 4 comptes. Chaque requête réelle peut consommer du quota et ne peut plus être annulée après envoi. Comparez le solde et les réinitialisations. Le succès ne garantit pas une nouvelle période. L’actualisation normale ne lance aucun test. (#323)
- `codex_quota` permet à l’IA de lire le solde et les réinitialisations du compte épinglé sans révéler son identité. Les autres modèles y ont accès si leurs fonctions d’abonnement sont activées. (#329)
- Changer de compte d’inférence réveille uniquement la conversation en attente. Épingler le même compte ne relance pas la requête et ne touche pas les autres conversations épinglées. (#330)

[Journal des modifications · v3.6.7](https://github.com/WSL043/dsh-codex-subscription/blob/main/CHANGELOG.md#v367-fr)
