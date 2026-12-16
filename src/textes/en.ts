/**
 * L'anglais, rangé par la phrase française telle qu'elle est écrite dans le code. « board » est
 * le contexte, « cell » la case : les mots des applications de CAA anglophones. L'enfant n'est
 * jamais nommé ici, et son genre non plus.
 */
export const en: Record<string, string> = {
  // App.vue
  "La tablette n'a plus de place : ce changement n'est pas enregistré. Supprimez des photos ou des applications de la tablette, puis refaites-le.":
    'The tablet is full: this change was not saved. Delete some photos or apps from the tablet, then try again.',
  "Le dernier changement n'a pas pu être enregistré. Refaites-le. S'il échoue encore, redémarrez la tablette.":
    'The last change could not be saved. Please try again. If it still fails, restart the tablet.',
  "Enregistrement en cours. Ne fermez pas l'application.": 'Saving. Do not close the app.',
  "La tablette ne répond plus. Vous pouvez recharger : tout sera en place, ou rien n'aura changé.":
    'The tablet is not responding. You can reload: either everything will be there, or nothing will have changed.',
  Recharger: 'Reload',
  'Relire toute la phrase': 'Read the whole sentence again',
  'Retirer le dernier mot': 'Remove the last word',
  'Effacer toute la phrase': 'Clear the whole sentence',
  'Page précédente': 'Previous page',
  'Page suivante': 'Next page',

  // EditeurCase.vue
  "Cette photo n'a pas pu être lue. Choisissez-en une autre.": 'This photo could not be read. Please choose another one.',
  "Ce fichier pèse {0}, c'est trop pour un mot. Raccourcissez-le, ou exportez-le plus léger.":
    'This file is {0}, too large for one word. Make it shorter, or export a smaller version.',
  "Ce fichier n'est pas un son que la tablette sait lire. Choisissez un MP3, un M4A ou un WebM.":
    'The tablet cannot play this file. Choose an MP3, M4A or WebM file.',
  "L'enregistrement d'un son n'est pas possible sur cet appareil.": 'This device cannot record sound.',
  "Aucun format d'enregistrement compatible n'a été trouvé sur cet appareil.":
    'No compatible recording format was found on this device.',
  "Aucun micro n'a été trouvé sur cet appareil.": 'No microphone was found on this device.',
  'Le micro est déjà utilisé par une autre application. Fermez-la, puis réessayez.':
    'Another app is using the microphone. Close it, then try again.',
  "L'accès au micro a été refusé. Autorisez le micro dans les réglages du navigateur pour enregistrer un son.":
    'Microphone access was denied. Allow the microphone in the browser settings to record a sound.',
  "Arrêtez d'abord l'enregistrement de la voix.": 'Stop recording the voice first.',
  'La photo se prépare, un instant.': 'Preparing the photo, one moment.',
  'Le mot écrit sur la case est obligatoire.': 'The word on the cell is required.',
  'Le mot ne peut pas dépasser {0} caractères.': 'The word cannot be longer than {0} characters.',
  'Le texte affiché est obligatoire.': 'The text shown on screen is required.',
  'Modifier ce mot': 'Edit this word',
  'Ajouter un mot': 'Add a word',
  Fermer: 'Close',
  'Vos changements ne seront pas gardés si vous fermez maintenant.': 'Your changes will be lost if you close now.',
  'Fermer sans garder': 'Close without saving',
  'Continuer à modifier': 'Keep editing',
  "Ce que l'enfant voit": 'What your child sees',
  'Le mot écrit sur la case': 'The word on the cell',
  'Que montre cette case ?': 'What does this cell show?',
  'Une image': 'A picture',
  'Prendre une photo': 'Take a photo',
  'Choisir une photo': 'Choose a photo',
  'Le mot en grand, sans image': 'The word in large letters, no picture',
  'Couleur de la case': 'Cell colour',
  "Ce que l'enfant entend": 'What your child hears',
  "Le texte affiché en haut de l'écran": 'The text shown at the top of the screen',
  'Qui parle pour ce mot ?': 'Who speaks this word?',
  'Une voix enregistrée': 'A recorded voice',
  Recommencer: 'Record again',
  'Choisir un fichier': 'Choose a file',
  'La tablette lit le texte': 'The tablet reads the text',
  Écouter: 'Listen',
  'Cet appareil ne sait pas lire un texte. Enregistrez votre voix pour ce mot.':
    'This device cannot read text aloud. Record your voice for this word.',
  'La tablette lira le texte avec sa propre voix.': 'The tablet will read the text in its own voice.',
  "Vous avez changé le texte, mais c'est toujours cet enregistrement que la tablette dira. Enregistrez votre voix, ou faites-lui lire le texte.":
    'You changed the text, but the tablet will still play this recording. Record your voice, or let the tablet read the text.',
  'Enchaîner ce mot avec un autre': 'Combine this word with another one',
  'Le mot utilisé pour enchaîner deux cases': 'The word used when two cells are combined',
  "Sert à empiler plusieurs mots dans une phrase plus tard, sans avoir à tout ressaisir.":
    'Used to build sentences from several words later on, without typing everything again.',
  Enregistrer: 'Save',
  'Supprimer cette case': 'Delete this cell',
  '{0} sera supprimée. Son emplacement restera vide et aucune autre case ne bougera.':
    '{0} will be deleted. Its place will stay empty and no other cell will move.',
  Annuler: 'Cancel',
  'Confirmer la suppression': 'Confirm deletion',

  // EspaceParents.vue
  'Nouvelle version prête.': 'New version ready.',
  'Pas de connexion : la tablette se mettra à jour toute seule au prochain lancement connecté.':
    'No connection: the tablet will update by itself the next time it is online.',
  'Recherche…': 'Checking…',
  "L'application n'est pas installée sur cet appareil : la page se recharge simplement.":
    'The app is not installed on this device: just reload the page.',
  "Nouvelle version trouvée, elle s'installe.": 'New version found, installing it.',
  'Cette tablette a déjà la dernière version.': 'This tablet already has the latest version.',
  'La vérification a échoué. Réessayez quand la connexion sera meilleure.':
    'The check failed. Try again when the connection is better.',
  'Cette page était pleine. Voici la page {0}, touchez la place du nouveau mot.':
    'That page was full. This is page {0}: tap the place for the new word.',
  'Touchez la place du nouveau mot, sur cette page ou sur une autre.':
    'Tap the place for the new word, on this page or another one.',
  "Cette image n'a pas pu être lue. Choisissez-en une autre.": 'This picture could not be read. Please choose another one.',
  'Donnez un nom à ce contexte.': 'Give this board a name.',
  "« {0} » existe déjà. Donnez un autre nom, sinon les deux boutons se ressemblent et l'enfant ne les distingue pas.":
    '"{0}" already exists. Choose another name, or the two buttons will look alike and your child will not tell them apart.',
  "Le système peut effacer vos réglages s'il manque de place. Enregistrez une sauvegarde et gardez le fichier ailleurs que sur la tablette.":
    'The system may erase your settings if it runs out of space. Save a backup and keep the file somewhere other than on the tablet.',
  "L'application n'est pas installée sur cet appareil. Posez-la sur l'écran d'accueil : tant qu'elle reste dans le navigateur, iPhone et iPad effacent les données des sites qu'on n'ouvre pas pendant une semaine. Faites d'abord une sauvegarde, installez l'application, puis restaurez la sauvegarde : l'application installée s'ouvre vide.":
    'The app is not installed on this device. Add it to the home screen: while it stays in the browser, iPhone and iPad erase the data of sites that are not opened for a week. Save a backup first, install the app, then restore the backup: the installed app opens empty.',
  "Des changements n'ont pas encore été mis dans un fichier de sauvegarde.": 'Some changes are not in a backup file yet.',
  "Rien n'a changé depuis votre dernière sauvegarde.": 'Nothing has changed since your last backup.',
  'Le système garde vos réglages.': 'The system keeps your settings.',
  'Le système vérifie encore si vos réglages seront gardés.': 'The system is still checking whether your settings will be kept.',
  "{0} est posé sur la page {1} : l'enfant le trouvera en tournant la page.":
    '{0} is now on page {1}: your child will find it by turning the page.',
  'Dans les réglages de la tablette, cherchez « synthèse vocale » (Android) ou « contenu énoncé » (iPad), et téléchargez la voix {0}.':
    'In the tablet settings, look for "text-to-speech" (Android) or "spoken content" (iPad), and download the {0} voice.',
  'Les mots sans enregistrement sont lus par la voix {0} de cette tablette.':
    "Words without a recording are read by this tablet's {0} voice.",
  "Les mots sans enregistrement sont lus par la voix de la tablette. Essayez-la : si vous n'entendez rien, dans les réglages de la tablette, cherchez « synthèse vocale » (Android) ou « contenu énoncé » (iPad), et téléchargez la voix {0}.":
    'Words without a recording are read by the tablet voice. Try it: if you hear nothing, look for "text-to-speech" (Android) or "spoken content" (iPad) in the tablet settings, and download the {0} voice.',
  "Cette tablette n'a pas de voix {0} : les mots sans enregistrement risquent de rester muets.":
    'This tablet has no {0} voice: words without a recording may stay silent.',
  'Cette tablette ne sait pas lire un texte : les mots sans enregistrement restent muets. Enregistrez votre voix sur ces mots.':
    'This tablet cannot read text aloud: words without a recording stay silent. Record your voice for those words.',
  'Espace parents': 'Parent area',
  Terminé: 'Done',
  'Les mots': 'Words',
  Sauvegarde: 'Backup',
  Réglages: 'Settings',
  'Les mots de la planche du corps ne changent pas de page : chacun tient à un endroit du corps. Revenez à la page de {0}, ou annulez.':
    'Words on the body board cannot change page: each one belongs to a part of the body. Go back to the page with {0}, or cancel.',
  "Touchez la place de {0}, sur cette page ou sur une autre. Sur un mot déjà posé, les deux échangent leur place ; personne d'autre ne bouge.":
    'Tap the new place for {0}, on this page or another one. If a word is already there, the two swap places and nothing else moves.',
  "Ce mot est déjà affiché : l'enfant le cherchera à son ancienne place.":
    'This word is already visible: your child will look for it in its old place.',
  "Il n'y a plus de place ici. Supprimez un mot pour en libérer une, ou choisissez un autre contexte.":
    'There is no room left here. Delete a word to free a place, or choose another board.',
  "La tablette n'arrive pas à ouvrir vos mots. Ils sont sans doute toujours là : touchez « Réessayer ». Rien ne s'enregistre tant que ce message est affiché.":
    'The tablet cannot open your words. They are most likely still there: tap "Try again". Nothing is saved while this message is shown.',
  Réessayer: 'Try again',
  "Ce qu'il a dit aujourd'hui": 'What your child said today',
  "Rien encore aujourd'hui. La liste se vide toute seule chaque nuit.":
    'Nothing yet today. This list empties itself every night.',
  'Contexte à modifier': 'Board to edit',
  'Gérer les contextes': 'Manage boards',
  'Nouveau contexte': 'New board',
  Renommer: 'Rename',
  'Supprimer ce contexte': 'Delete this board',
  "{0} contextes au maximum : au-delà, leurs boutons ne tiennent plus en haut de l'écran de l'enfant.":
    "{0} boards at most: any more and their buttons no longer fit at the top of your child's screen.",
  'Nom du nouveau contexte': 'Name of the new board',
  'Nouveau nom': 'New name',
  "{0} et ses {1} seront supprimés, avec leurs photos et leurs voix. Les contextes suivants avanceront d'une place en haut de l'écran de l'enfant, qui devra réapprendre où ils sont.":
    "{0} and its {1} will be deleted, with their photos and voices. The boards after it will move up one place at the top of your child's screen, and your child will have to learn where they are again.",
  'Garder ce contexte': 'Keep this board',
  'Supprimer quand même': 'Delete anyway',
  "Cette page n'est pas encore visible pour l'enfant.": 'Your child cannot see this page yet.',
  masqué: 'hidden',
  Modifier: 'Edit',
  Déplacer: 'Move',
  'Poser ici': 'Place here',
  'Changer la grille pour {0} colonnes et {1} lignes ?': 'Change the grid to {0} columns and {1} rows?',
  "{0} Aucun mot ne sera perdu. Faites d'abord une sauvegarde si vous voulez pouvoir revenir en arrière.":
    '{0} No word will be lost. Save a backup first if you want to be able to go back.',
  'Garder la grille actuelle': 'Keep the current grid',
  'Changer la grille': 'Change the grid',
  "L'application": 'The app',
  "La dernière mise à jour a ajouté {0}. Rien de ce que vous aviez n'a été touché.":
    'The latest update added {0}. Nothing you had was changed.',
  'Version du {0}': 'Version of {0}',
  'Essayer la voix de la tablette': 'Try the tablet voice',
  'Prête sans connexion : {0}.': 'Ready offline: {0}.',
  oui: 'yes',
  française: 'French',
  anglaise: 'English',
  'Poser {0} ici': 'Place {0} here',
  'Ajouter un mot ici': 'Add a word here',
  "Changer l'image": 'Change the picture',
  'Ajouter une image': 'Add a picture',
  "Arrêter l'enregistrement": 'Stop recording',
  'Enregistrer au micro': 'Record with the microphone',
  "pas encore, laissez l'application ouverte et connectée une minute": 'not yet, keep the app open and online for a minute',
  'Vérifier les mises à jour': 'Check for updates',
  'Redémarrer maintenant': 'Restart now',
  "Ce qu'il y a sur la tablette": 'What is on the tablet',
  'Sur cette tablette :': 'On this tablet:',
  ', dont': ', with',
  et: 'and',
  '{0} voix': '{0} voice recordings',
  'de la famille': 'from the family',
  '{0} utilisés sur {1}': '{0} used of {1}',
  "Mettre à l'abri": 'Keep it safe',
  'Imprimer les planches': 'Print the boards',
  'Une feuille par page de mots, à plastifier pour le sac.': 'One sheet per page of words, to laminate and keep in the bag.',
  'Effacer toute la configuration': 'Erase everything',
  'Effacer toute la configuration ?': 'Erase everything?',
  "Tout sera effacé : les mots ajoutés, les photos, les voix enregistrées et les réglages. La tablette repartira de la configuration d'origine, et rien ne pourra être récupéré. Faites d'abord une sauvegarde si vous voulez pouvoir revenir en arrière.":
    'Everything will be erased: the words you added, the photos, the recorded voices and the settings. The tablet will start again from the original boards, and nothing can be recovered. Save a backup first if you want to be able to go back.',
  "Essayez d'abord « Réessayer ». Les mots que la tablette n'arrive pas à ouvrir seront effacés.":
    'Use "Try again" first. The words the tablet cannot open will be erased.',
  'Effacer définitivement': 'Erase for good',
  '{0} a été supprimé.': '{0} was deleted.',
  "{0} suppressions peuvent encore être annulées, la plus récente d'abord.":
    '{0} deletions can still be undone, most recent first.',
  mot: 'word',
  mots: 'words',
  visible: 'visible',
  visibles: 'visible',

  // PlanchesAImprimer.vue, RappelSauvegarde.vue
  'Page {0} sur {1}': 'Page {0} of {1}',
  '{0} — page {1}': '{0}, page {1}',
  'Mots essentiels': 'Key words',
  'Pensez à sauvegarder': 'Remember to save a backup',
  "La tablette contient {0} mots, et rien n'a été sauvegardé depuis les derniers changements. Sans fichier de sauvegarde, ils peuvent être perdus.":
    'The tablet holds {0} words, and nothing has been backed up since the last changes. Without a backup file, they could be lost.',
  'Le fichier est enregistré, mais il y manque {0} image(s) ou son(s). Réessayez, ou touchez « Plus tard ».':
    'The file is saved, but {0} picture(s) or sound(s) are missing from it. Try again, or tap "Later".',
  'Plus tard': 'Later',
  'Sauvegarde en cours…': 'Saving the backup…',
  'Enregistrer une sauvegarde': 'Save a backup',

  // ReglagesParents.vue, reglages.ts, palette.ts
  Colonnes: 'Columns',
  'Une colonne de moins': 'One column fewer',
  'Une colonne de plus': 'One more column',
  Lignes: 'Rows',
  'Une ligne de moins': 'One row fewer',
  'Une ligne de plus': 'One more row',
  "Aujourd'hui, chaque case fait environ {0}.": 'Each cell is now about {0}.',
  'Avec {0} colonnes et {1} lignes, chaque case fera environ {2}.': 'With {0} columns and {1} rows, each cell will be about {2}.',
  'Le volume': 'Volume',
  'Réglage fin': 'Fine adjustment',
  "L'appui": 'Touch',
  "L'écran de l'enfant": "Your child's screen",
  "Revenir à l'écran de départ après 30 secondes sans appui": 'Go back to the first screen after 30 seconds without a tap',
  'Animer la case pendant que son mot est dit': 'Animate the cell while its word is spoken',
  'Garder les mots les uns après les autres': 'Keep words one after another',
  "L'enfant touche plusieurs cases, elles s'affichent en haut, et il peut se faire relire toute la phrase.":
    'Your child taps several cells, they appear at the top, and the whole sentence can be read again.',
  'Montrer la douleur sur un corps': 'Show pain on a body',
  "Coché, « J'ai mal » montre deux corps dessinés, de face et de dos, et le doigt se pose sur l'endroit. Décoché, ce sont des cases comme partout ailleurs, une par partie du corps. Les mêmes mots, les mêmes voix : seule la forme change.":
    'When ticked, "It hurts" shows two drawn bodies, front and back, and your child points to the place. When unticked, it shows cells like everywhere else, one per part of the body. Same words, same voices: only the shape changes.',
  'La forme de la grille': 'Grid shape',
  "En dessous de 2,5 cm, une case devient difficile à viser pour un doigt d'enfant.":
    "Below 2.5 cm (1 inch), a cell becomes hard to hit for a child's finger.",
  'Changez les chiffres pour voir ce que donnerait une autre forme. Rien ne bouge sur la tablette avant votre confirmation.':
    'Change the numbers to see another shape. Nothing moves on the tablet until you confirm.',
  'Changer la forme de la grille': 'Change the grid shape',
  Bas: 'Low',
  Normal: 'Normal',
  Fort: 'Loud',
  'Le mot part dès que le doigt quitte la case, sans attente.': 'The word is spoken as soon as the finger leaves the cell.',
  'Appuis assurés': 'Firm taps',
  "Il faut poser le doigt un court instant. Pour une main qui frôle l'écran en passant.":
    'The finger must rest for a moment. For a hand that brushes the screen.',
  'Appuis très assurés': 'Very firm taps',
  'Il faut vraiment appuyer. Pour des gestes involontaires marqués.':
    'A real press is needed. For strong involuntary movements.',
  Personnes: 'People',
  'Boissons et nourriture': 'Food and drink',
  Hygiène: 'Hygiene',
  Déplacements: 'Going places',
  Actions: 'Actions',
  'Objets doux': 'Comfort objects',
  Oui: 'Yes',
  Non: 'No',
  '{0} cm de large et {1} cm de haut': '{0} cm wide and {1} cm high',

  // RestaurationParents.vue, SauvegardeParents.vue
  photo: 'photo',
  photos: 'photos',
  'voix enregistrée': 'recorded voice',
  'voix enregistrées': 'recorded voices',
  ' et ': ' and ',
  'date inconnue': 'unknown date',
  "Ce fichier n'a pas pu être lu.": 'This file could not be read.',
  'Restaurer une sauvegarde': 'Restore a backup',
  'Remplacer la configuration de la tablette ?': 'Replace what is on the tablet?',
  'Cette sauvegarde': 'This backup',
  '{0} contextes': '{0} boards',
  '{0} pages': '{0} pages',
  'mots visibles sur': 'visible words out of',
  '{0} images': '{0} pictures',
  '{0} sons': '{0} sounds',
  'Sur la tablette maintenant': 'On the tablet now',
  "Ce fichier ne contient pas {0} que la sauvegarde réclame. Les mots concernés retrouveront le dessin et la voix livrés avec l'application.":
    'This file is missing {0} that the backup refers to. Those words will go back to the picture and voice that come with the app.',
  "Ajouter posera {0} à la suite de vos contextes, sans rien changer d'autre.":
    'Adding will put {0} after your boards, and change nothing else.',
  'En revanche, {0} ne sera pas ajouté : vous avez déjà un contexte ou un mot du même nom, ou vous êtes au maximum de cinq contextes.':
    'However, {0} will not be added: you already have a board or a word with the same name, or you have reached the limit of five boards.',
  'Remplacer effacera la configuration actuelle et la remplacera par celle-ci.':
    'Replacing will erase what is on the tablet now and put this in its place.',
  "Essayez d'abord « Réessayer ». Les mots que la tablette n'arrive pas à ouvrir seront remplacés.":
    'Use "Try again" first. The words the tablet cannot open will be replaced.',
  'Ajouter sans rien effacer': 'Add without erasing anything',
  'Remplacer tout': 'Replace everything',
  "La tablette n'arrive pas à ouvrir vos mots : une sauvegarde faite maintenant ne les contiendrait pas.":
    'The tablet cannot open your words: a backup made now would not contain them.',
  'Sauvegarde enregistrée': 'Backup saved',
  'Téléchargé le {0}.': 'Downloaded on {0}.',
  "Mettez ce fichier ailleurs que sur la tablette : envoyez-le-vous par courriel, ou copiez-le sur un ordinateur ou une clé. Une sauvegarde restée sur l'appareil disparaît avec lui.":
    'Keep this file somewhere other than on the tablet: email it to yourself, or copy it to a computer or a USB stick. A backup left on the device is lost with it.',
  'au total': 'in total',
  "{0} image(s) ou son(s) n'ont pas pu être inclus : la sauvegarde est partielle.":
    '{0} picture(s) or sound(s) could not be included: the backup is incomplete.',

  // VerrouParents.vue
  'Encore {0} secondes avant de réessayer.': '{0} more seconds before you can try again.',
  'Encore 1 seconde avant de réessayer.': '1 more second before you can try again.',
  "Ce n'est pas le bon compte. Réessayez dans 20 secondes.": 'That is not the right answer. Try again in 20 seconds.',
  'Combien font {0} + {1} ?': 'What is {0} + {1}?',

  // archive.ts
  "Cette sauvegarde est bien trop volumineuse pour être une sauvegarde de mots. Elle n'a pas été ouverte, pour ne pas bloquer la tablette.":
    'This file is far too large to be a backup of words. It was not opened, so that the tablet does not freeze.',
  "Ce fichier n'est pas reconnu comme une sauvegarde : ce n'est pas une archive zip.":
    'This file is not a backup: it is not a zip archive.',
  "Ce fichier n'est pas reconnu comme une sauvegarde : il manque le manifeste.": 'This file is not a backup: its manifest is missing.',
  "Ce fichier n'est pas reconnu comme une sauvegarde : son manifeste est illisible.":
    'This file is not a backup: its manifest cannot be read.',
  "Ce fichier n'est pas une sauvegarde de Mes mots : il lui manque les informations attendues.":
    'This file is not a Mes mots backup: the expected information is missing.',
  "Cette sauvegarde vient d'une version de l'application que celle-ci ne connaît pas. Mettez l'application à jour, puis réessayez.":
    'This backup comes from a version of the app that this one does not know. Update the app, then try again.',
  'Cette sauvegarde est abîmée : elle ne contient aucune page de mots lisible.':
    'This backup is damaged: it contains no readable page of words.',
  "Cette sauvegarde est incomplète : la page « {0} » est absente de l'archive.":
    'This backup is incomplete: page "{0}" is missing from the archive.',
  "Cette sauvegarde est abîmée : la page « {0} » n'est pas lisible.": 'This backup is damaged: page "{0}" cannot be read.',
  "Cette sauvegarde est abîmée : la page « {0} » n'a pas la forme d'une planche.":
    'This backup is damaged: page "{0}" is not shaped like a board.',

  // depot.ts
  "Cette page n'est plus à jour : l'application est ouverte ailleurs et y a été modifiée. Rechargez la page avant de continuer, sinon vous effaceriez ces changements.":
    'This page is out of date: the app is open somewhere else and was changed there. Reload the page before going on, or you would erase those changes.',
  "Ce fichier remplacerait une photo ou une voix de la tablette. Rien n'a été ajouté. Si vous venez de supprimer ces planches, fermez l'espace parents, puis recommencez.":
    'This file would replace a photo or a voice on the tablet. Nothing was added. If you have just deleted these boards, close the parent area, then try again.',
  "La tablette n'arrive pas à ouvrir vos mots : ce changement n'est pas enregistré. Touchez « Réessayer » en haut de la page.":
    'The tablet cannot open your words: this change was not saved. Tap "Try again" at the top of the page.',
  "La tablette ne répond plus : ce changement n'est peut-être pas enregistré. Touchez « Réessayer » en haut de la page.":
    'The tablet is not responding: this change may not have been saved. Tap "Try again" at the top of the page.',

  // journal.ts, planche.ts
  'Vers minuit': 'Around midnight',
  'Vers midi': 'Around noon',
  'Vers {0} h': 'Around {0}:00',
  'Aucun mot ne changera de place.': 'No word will move.',
  'Aucun mot ne gardera sa place.': 'No word will keep its place.',
  '1 mot gardera sa place.': '1 word will keep its place.',
  '{0} mots garderont leur place.': '{0} words will keep their place.',
  'une page nouvelle': 'a new page',
  '{0} pages nouvelles': '{0} new pages',
  '1 mot passera sur {0}, à la fin de son contexte': '1 word will move to {0}, at the end of its board',
  '{0} mots passeront sur {1}, à la fin de leur contexte': '{0} words will move to {1}, at the end of their board',
  ", et l'enfant devra en réapprendre l'emplacement": ', and your child will have to learn its new place',
  ", et l'enfant devra en réapprendre les emplacements": ', and your child will have to learn their new places',

  // la langue
  'Vos mots restent comme vous les avez faits : seuls les textes des parents changent de langue.':
    'Your words stay as you made them: only the parent screens change language.',
}
