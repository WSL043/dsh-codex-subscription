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

### Sous-tâches et connexion directe

- Consultez le nombre de tâches, l’étape, la durée, la consommation et les résultats dans l’activité, ou annulez une tâche. Badges Better Sidebar disponibles. Le cumul, la dernière entrée et la fenêtre sont distincts. (#332 · @Glacierelk)
- Les sous-tâches proposent l’adaptateur DSH compatible (téléchargé depuis npm dans un cache privé) et la priorité au Codex CLI global. Un chemin vide active la détection automatique.
- La connexion directe expérimentale de Skydive sous Windows est désactivée par défaut. Le protocole non documenté peut évoluer. Demandez à Skydive de lire un nombre. Autorisez une fois puis choisissez la fenêtre dans la zone de saisie. OpenAI reçoit la tâche et la fenêtre en lecture seule avec le quota de la conversation. Sans micro, contrôle ni nouvel essai. Si besoin, utilisez DSH Web en local. Arrêt à tout moment. (#333)

### OpenAI Sound

- Écoutez ou téléchargez le WAV depuis la carte `codex_sound`. Dépliez le nom pour voir le chemin. Les résultats de la v3.6.8 sont compatibles si le fichier reste dans l’espace de travail initial. (#331)
- Le bouton d’activité disparaît au repos. Consultez l’historique dans les détails du quota.

- Dans Connecteurs ChatGPT, choisissez Écriture après confirmation et demandez « Génère 10 secondes de pluie douce avec Sound ». Pour les morceaux instrumentaux originaux, ambiances et effets (0,1 à 180 s), `codex_sound` renvoie le chemin local du WAV. (#331)
- Le compte d’inférence de la conversation est indépendant du connecteur habituel. Il faut un accès à Sound, l’écriture binaire et un espace accessible en écriture. Le quota est utilisé sans renvoi automatique ni autre service payant.

[Journal des modifications · v3.7.2](https://github.com/WSL043/dsh-codex-subscription/blob/main/CHANGELOG.md#v372-fr)
