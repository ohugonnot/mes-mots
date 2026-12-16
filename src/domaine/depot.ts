import { t } from '../textes'
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { entreesDuJour, entreesPerimees, type EntreeJournal } from './journal'
import { normaliserVolume } from './reglages'
import { REGLAGES_PAR_DEFAUT, identifiantsPersonnalises, type Configuration, type Contexte, type Planche } from './planche'
import { CONFIGURATION_DEMO } from './plancheDemo'

/**
 * Forme enregistrée avant que les contextes prennent des pages : un contexte y était une
 * planche unique, et il n'y avait pas de réglages.
 */
export interface ConfigurationV2 {
  format: 'open-board-0.1'
  planches: Planche[]
  barre: Planche
}

/**
 * Dépôt local de la configuration (exigence T1). Rien ne sort de la tablette.
 *
 * Les magasins d'images et de sons (P4, P8) sont clés par identifiant de case : une photo
 * ou un son de la famille, jamais la configuration elle-même, qui ne porte qu'une référence
 * en texte (`perso/<idCase>`, voir `identifiantPersonnalise` dans planche.ts).
 */
interface SchemaMesMots extends DBSchema {
  config: { key: string; value: Configuration | ConfigurationV2 | Planche | number }
  images: { key: string; value: Blob }
  sons: { key: string; value: Blob }
  /** Le journal de la journée, clé par horodatage. Magasin à part et non dans la
   *  configuration : un appui ne doit pas réécrire tous les mots de la tablette. */
  journal: { key: number; value: EntreeJournal }
}

type Base = IDBPDatabase<SchemaMesMots>

const NOM = 'mes-mots'
/**
 * 4 et non 3 : la forme de la configuration a changé une fois sans que la base ait besoin
 * de bouger, les contextes se reconnaissant au contenu de l'enregistrement. Le numéro suit
 * donc les magasins, pas le modèle. Il ne peut que monter, un retour en arrière ferait
 * échouer l'ouverture chez une famille déjà à jour.
 */
const VERSION = 5
const CLE = 'configuration'
/**
 * Numéro d'écriture de la configuration, monté d'un à chaque enregistrement (D15). Rangé à
 * part et non dans la configuration : il appartient au dépôt, pas au vocabulaire de
 * l'enfant, et il n'a rien à faire dans une sauvegarde `.obz`.
 */
const CLE_VERSION = 'version'
/** Clé de la version 1, quand une seule planche existait et qu'il n'y avait pas de barre. */
const CLE_V1 = 'planche'

/**
 * Connexion gardée : la rouvrir à chaque écriture allongeait la fenêtre pendant laquelle
 * un onglet fermé aussitôt après une modification la perdait sans rien dire.
 */
let connexion: Promise<Base> | null = null
let surBaseDepassee: (() => void) | null = null

function oublierLaConnexion(): void {
  const ancienne = connexion
  connexion = null
  void ancienne?.then((db) => db.close()).catch(() => undefined)
}

function ouvrir(): Promise<Base> {
  if (connexion) return connexion
  // Une promesse rejetée retenue condamnerait toute la session : on oublie la connexion dès
  // qu'elle échoue, pour que la tentative suivante reparte à neuf.
  const ouverture: Promise<Base> = openDB<SchemaMesMots>(NOM, VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('config')) db.createObjectStore('config')
      if (!db.objectStoreNames.contains('images')) db.createObjectStore('images')
      if (!db.objectStoreNames.contains('sons')) db.createObjectStore('sons')
      if (!db.objectStoreNames.contains('journal')) db.createObjectStore('journal')
    },
    // un onglet au code plus récent veut monter la base : sans s'écarter, il resterait
    // bloqué et sa page vide
    blocking() {
      oublierLaConnexion()
      surBaseDepassee?.()
    },
    // le navigateur a coupé la connexion (iOS, application passée en arrière-plan)
    terminated() {
      if (connexion === ouverture) connexion = null
    },
  }).catch((cause) => {
    if (connexion === ouverture) connexion = null
    throw cause
  })
  connexion = ouverture
  return ouverture
}

/**
 * WebKit n'envoie pas toujours `close` : un appel qui échoue oublie la connexion et repart
 * une fois. Rejouer une écriture est sûr, une transaction échouée n'a rien écrit et
 * l'écriture relit le numéro : si une autre page a écrit entre-temps, elle refuse.
 */
async function avecBase<T>(operation: (db: Base) => Promise<T>): Promise<T> {
  try {
    return await operation(await ouvrir())
  } catch (cause) {
    if (!vautUneReouverture(cause)) throw cause
    oublierLaConnexion()
    return operation(await ouvrir())
  }
}

function vautUneReouverture(cause: unknown): boolean {
  if (cause instanceof ConfigurationDepassee || cause instanceof DepotNonLu || cause instanceof MediaDejaPresent || sansReponse) return false
  const nom = (cause as { name?: string } | null)?.name
  return nom !== 'QuotaExceededError' && nom !== 'VersionError' && nom !== 'DataCloneError'
}

/** Les écritures de cet onglet passent l'une après l'autre : avec une vérification stricte du
 *  numéro, deux écritures qui se chevauchent se refuseraient mutuellement. */
let file: Promise<unknown> = Promise.resolve()
function enFile<T>(tache: () => Promise<T>): Promise<T> {
  const siEncoreVivante = async () => {
    refuserSiSansReponse()
    return tache()
  }
  const suivante = file.then(siEncoreVivante, siEncoreVivante)
  file = suivante.catch(() => undefined)
  return new Promise<T>((resolve, reject) => {
    enAttente.add(reject)
    suivante.then(resolve, reject).finally(() => enAttente.delete(reject))
    if (sansReponse) reject(new DepotSansReponse())
  })
}

/** Une planche seule devient un contexte d'une seule page, sans rien perdre au passage. */
function contexteDUnePage(planche: Planche): Contexte {
  return { id: planche.id, name: planche.name, pages: [planche] }
}

/**
 * Convertit une configuration v2 : chaque planche devient un contexte d'une seule page,
 * la barre est conservée telle quelle, les réglages prennent leur valeur par défaut.
 * Rien n'est réécrit à l'intérieur d'une planche : ni un `hidden`, ni un `sound_id`, ni
 * une position. Une perte de configuration est le seul bug vraiment grave de ce projet.
 */
export function migrerV2VersV3(ancienne: ConfigurationV2): Configuration {
  return {
    format: ancienne.format,
    contextes: ancienne.planches.map(contexteDUnePage),
    barre: ancienne.barre,
    reglages: REGLAGES_PAR_DEFAUT,
  }
}

/**
 * Une configuration enregistrée avant le lot 4 n'a pas ce réglage : on part de false,
 * comme une installation neuve, plutôt que de planter sur un champ absent.
 */
/**
 * Les réglages arrivés après coup reçoivent leur valeur par défaut, sans toucher à ceux que
 * la famille a déjà choisis. Une configuration enregistrée avant P9 n'a ni volume ni
 * fermeté : sans ce complément, l'écran de l'enfant partirait sur `undefined`.
 */
function completerReglages(configuration: Configuration): Configuration {
  // Le volume s'écrivait « normal » avant la réglette : `normaliserVolume` rend le
  // pourcentage du niveau, la famille retrouve donc exactement ce qu'elle avait réglé.
  const reglages = {
    ...REGLAGES_PAR_DEFAUT,
    ...configuration.reglages,
    volume: normaliserVolume(configuration.reglages?.volume),
  }
  const identique = (Object.keys(reglages) as (keyof typeof reglages)[]).every(
    (champ) => reglages[champ] === configuration.reglages[champ],
  )
  return identique ? configuration : { ...configuration, reglages }
}

/**
 * La forme est déduite du contenu et jamais du numéro de version de la base : monter la
 * version d'IndexedDB ne réécrit pas l'enregistrement déjà posé.
 */
function reprendre(enregistree: Configuration | ConfigurationV2): Configuration {
  return completerReglages('contextes' in enregistree ? enregistree : migrerV2VersV3(enregistree))
}

/** Ce que la lecture a rendu : la configuration de la famille, ou l'aveu qu'elle n'a pas pu la lire. */
export type Lecture =
  | { etat: 'lue'; configuration: Configuration }
  | { etat: 'illisible'; cause: unknown }

const DELAIS_AVANT_NOUVEL_ESSAI_MS = [0, 300, 1200]

/**
 * Rend la configuration enregistrée, ou sème la graine sur une base vraiment vide.
 *
 * Une configuration plus ancienne est reprise au lieu d'être écrasée : la planche unique
 * de la v1 comme les planches de la v2 deviennent des contextes d'une seule page.
 *
 * Une lecture qui échoue ne se fait JAMAIS passer pour une base vide : elle rend
 * `illisible`, et plus rien ne s'écrit tant que la base n'a pas été lue. L'appelant affiche
 * la graine pour que l'enfant garde sa voix, sans jamais la persister.
 */
export async function chargerConfiguration(graine: Configuration): Promise<Lecture> {
  let cause: unknown
  for (const delai of DELAIS_AVANT_NOUVEL_ESSAI_MS) {
    if (delai > 0) await new Promise((suite) => setTimeout(suite, delai))
    try {
      return { etat: 'lue', configuration: await lireOuSemer(graine) }
    } catch (erreur) {
      cause = erreur
      oublierLaConnexion()
      // un navigateur sans IndexedDB n'en aura pas dans 300 ms
      if (erreur instanceof ReferenceError) break
    }
  }
  versionConnue = null
  console.error('dépôt local illisible, rien ne sera écrit', cause)
  return { etat: 'illisible', cause }
}

async function lireOuSemer(graine: Configuration): Promise<Configuration> {
  const db = await ouvrir()
  // lecture et semis dans la même transaction : deux onglets ouverts sur une tablette neuve
  // ne peuvent pas semer tous les deux
  const transaction = db.transaction('config', 'readwrite')
  const demandes: Promise<unknown>[] = []
  try {
    const magasin = transaction.objectStore('config')
    const numero = ((await magasin.get(CLE_VERSION)) as number | undefined) ?? 0
    const enregistree = (await magasin.get(CLE)) as Configuration | ConfigurationV2 | undefined
    if (enregistree) {
      await transaction.done
      versionConnue = numero
      return reprendre(enregistree)
    }
    const ancienne = (await magasin.get(CLE_V1)) as Planche | undefined
    const semee = normaliser(
      // une tablette de cette époque est en français, quelle que soit la langue de l'appareil
      ancienne
        ? { ...CONFIGURATION_DEMO, contextes: [contexteDUnePage(ancienne), ...CONFIGURATION_DEMO.contextes.slice(1)] }
        : graine,
    )
    demandes.push(magasin.put(semee, CLE), magasin.put(numero + 1, CLE_VERSION))
    await Promise.all([...demandes, transaction.done])
    versionConnue = numero + 1
    return semee
  } catch (cause) {
    await abandonner(transaction, demandes)
    throw cause
  }
}

/**
 * IndexedDB refuse de cloner un proxy réactif de Vue, et l'échec part en rejet silencieux.
 * Le piège s'est refermé deux fois sur ce projet, la dernière en faisant croire à un parent
 * qu'il avait rattrapé une suppression alors que le mot était perdu. On absorbe donc ici,
 * une fois pour toutes, au lieu de demander à chaque appelant de penser à `toRaw`.
 *
 * Le passage par JSON tient tant que la configuration ne porte que des valeurs JSON, ce
 * qui est le cas : images et sons sont des chemins. Les vraies photos de P4 et les sons
 * de P8 seront des Blob et devront prendre un autre chemin, pas celui-ci.
 */
function normaliser(configuration: Configuration): Configuration {
  return JSON.parse(JSON.stringify(configuration)) as Configuration
}

/**
 * Le numéro d'écriture que cet onglet a lu la dernière fois. Deux onglets ouverts sur la
 * même tablette partaient chacun de leur copie en mémoire : le second écrasait le travail
 * du premier sans que rien ne le dise. On refuse d'écrire dès que le numéro en base n'est
 * plus le nôtre, plus petit compris : une remise à zéro dans une autre fenêtre ne doit pas
 * laisser passer une page restée sur l'ancien état.
 * `null` : la base n'a pas été lue dans cette session, toute écriture refuse.
 * Il ne change qu'une fois la transaction terminée, jamais avant.
 */
let versionConnue: number | null = null

/** La base s'est tue : plus rien ne s'écrit jusqu'au rechargement de la page. */
let sansReponse = false
/** De quoi rejeter chaque écriture en attente, pour qu'aucune ne reste derrière une requête morte. */
const enAttente = new Set<(cause: DepotSansReponse) => void>()

/**
 * Une requête qui ne se règle jamais bloque la file. Essayer d'écrire à côté d'elle laisserait
 * un vieux geste, réveillé plus tard, passer par-dessus un nouveau : tout s'arrête, et
 * « Réessayer » recharge la page, qui repart d'un état propre.
 */
export function declarerLeDepotSansReponse(): void {
  sansReponse = true
  for (const rejeter of enAttente) rejeter(new DepotSansReponse())
}

function refuserSiSansReponse(): void {
  if (sansReponse) throw new DepotSansReponse()
}

/** Levée quand un autre onglet a écrit entre-temps : le parent doit recharger, pas insister. */
export class ConfigurationDepassee extends Error {
  constructor() {
    super(
      t("Cette page n'est plus à jour : l'application est ouverte ailleurs et y a été modifiée. " +
        'Rechargez la page avant de continuer, sinon vous effaceriez ces changements.'),
    )
    this.name = 'ConfigurationDepassee'
  }
}

/** Un fichier de planches apporte une photo ou une voix sous un nom déjà pris sur la tablette. */
export class MediaDejaPresent extends Error {
  constructor() {
    // une planche supprimée garde ses photos, pour « Annuler », jusqu'à la fermeture de l'espace parents
    super(
      t("Ce fichier remplacerait une photo ou une voix de la tablette. Rien n'a été ajouté. " +
        "Si vous venez de supprimer ces planches, fermez l'espace parents, puis recommencez."),
    )
    this.name = 'MediaDejaPresent'
  }
}

/** La base n'a jamais été lue dans cette session : écrire effacerait ce qu'on n'a pas pu voir. */
export class DepotNonLu extends Error {
  constructor() {
    super(
      t("La tablette n'arrive pas à ouvrir vos mots : ce changement n'est pas enregistré. " +
        'Touchez « Réessayer » en haut de la page.'),
    )
    this.name = 'DepotNonLu'
  }
}

/** La base n'a pas répondu dans le délai : on la déclare illisible plutôt que d'attendre sans fin. */
export class DepotSansReponse extends Error {
  constructor() {
    super(
      t("La tablette ne répond plus : ce changement n'est peut-être pas enregistré. " +
        'Touchez « Réessayer » en haut de la page.'),
    )
    this.name = 'DepotSansReponse'
  }
}

/** Au bout de ce délai, une requête sans réponse est tenue pour perdue. */
export const DELAI_SANS_REPONSE_MS = 15_000

/** Rend la promesse, ou rejette `DepotSansReponse` après le délai. Une réponse tardive est ignorée. */
export function avantLeDelai<T>(promesse: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const minuteur = setTimeout(() => reject(new DepotSansReponse()), DELAI_SANS_REPONSE_MS)
    promesse.then(
      (valeur) => {
        clearTimeout(minuteur)
        resolve(valeur)
      },
      (cause) => {
        clearTimeout(minuteur)
        reject(cause)
      },
    )
  })
}

/** Les photos ou les voix à poser (`ecrire`, par identifiant de case) ou à retirer (`effacer`). */
export interface Medias {
  ecrire?: ReadonlyMap<string, Blob>
  effacer?: readonly string[]
}

export interface Ecriture {
  configuration: Configuration
  images?: Medias
  sons?: Medias
  /** Restauration seulement : toute photo et toute voix que cette écriture n'apporte pas est
   *  effacée, dans la même transaction. */
  remplacerLesMedias?: boolean
  /** Ajout de planches : le fichier vient d'ailleurs, il ne touche à aucune photo ni voix déjà posée. */
  sansEcraser?: boolean
}

/** Annule la transaction et attend que chaque requête déjà posée ait fini de rejeter : sans
 *  cela, une demande restée en l'air validerait une écriture à moitié faite. */
async function abandonner(transaction: { abort(): void; done: Promise<void> }, demandes: Promise<unknown>[]) {
  try {
    transaction.abort()
  } catch {
    // déjà terminée : rien à annuler
  }
  await Promise.allSettled([...demandes, transaction.done])
}

/**
 * Une seule transaction pour les mots, les photos et les voix : tout passe ou rien ne
 * change. Aucun `await` autre qu'une requête IndexedDB ne doit s'y glisser, il fermerait la
 * transaction : les Blob se fabriquent avant l'appel.
 */
export function enregistrer(ecriture: Ecriture): Promise<void> {
  // normaliser retire le proxy réactif de Vue : IndexedDB refuse de le cloner, et l'échec
  // partait en rejet silencieux (voir normaliser)
  const configuration = normaliser(ecriture.configuration)
  return enFile(() => {
    // avant d'ouvrir la base : une ouverture en échec ne doit pas masquer pourquoi on refuse.
    // Seul le remplacement complet passe sur une base non lue : c'est la sortie d'une famille
    // dont les données sont abîmées, il lit le numéro dans sa transaction et n'en refuse pas.
    if (versionConnue === null && !ecriture.remplacerLesMedias) throw new DepotNonLu()
    return avecBase(async (db) => {
      const transaction = db.transaction(['config', 'images', 'sons'], 'readwrite')
      const demandes: Promise<unknown>[] = []
      let suivante: number
      try {
        const config = transaction.objectStore('config')
        const enBase = (await config.get(CLE_VERSION)) as number | undefined
        // réveillée après le délai, cette écriture est déjà annoncée comme perdue
        refuserSiSansReponse()
        // numéro absent : base évincée en cours de session, la mémoire est la seule copie
        if (versionConnue !== null && enBase !== undefined && enBase !== versionConnue) {
          throw new ConfigurationDepassee()
        }
        suivante = (enBase ?? 0) + 1
        demandes.push(config.put(configuration, CLE), config.put(suivante, CLE_VERSION))
        for (const nom of ['images', 'sons'] as const) {
          const magasin = transaction.objectStore(nom)
          const medias = ecriture[nom]
          // clear puis put dans la même transaction : tout sauf ce que l'écriture apporte
          if (ecriture.remplacerLesMedias) demandes.push(magasin.clear())
          if (ecriture.sansEcraser) {
            const presents = new Set((await magasin.getAllKeys()).map(String))
            if ([...(medias?.ecrire?.keys() ?? [])].some((id) => presents.has(id))) throw new MediaDejaPresent()
          }
          for (const id of medias?.effacer ?? []) demandes.push(magasin.delete(id))
          for (const [id, blob] of medias?.ecrire ?? []) demandes.push(magasin.put(blob, id))
        }
        // une place pleine peut ne sortir que sur `done` : tout est attendu, rien ne reste non géré
        await Promise.all([...demandes, transaction.done])
      } catch (cause) {
        await abandonner(transaction, demandes)
        throw cause
      }
      versionConnue = suivante
    })
  })
}

/** Écriture des mots seuls : la forme que prennent presque tous les gestes des parents. */
export const enregistrerConfiguration = (configuration: Configuration) => enregistrer({ configuration })

/**
 * Place occupée et quota, pour que la mère puisse les lire au téléphone à le père : sans
 * cloud, c'est le seul moyen de voir l'état de la tablette à distance. Absent sur certains
 * navigateurs, d'où le `null` plutôt qu'une erreur.
 */
export async function estimerStockage(): Promise<{ utilise: number; quota: number } | null> {
  try {
    const estimation = await navigator.storage?.estimate?.()
    if (!estimation?.usage || !estimation.quota) return null
    return { utilise: estimation.usage, quota: estimation.quota }
  } catch {
    return null
  }
}

/**
 * Demande au système de ne pas purger le stockage (exigence T2). Sans ça un navigateur
 * qui manque de place peut effacer la configuration sans avertir.
 * L'affichage du verdict attend l'espace parents (E4) ; ici on le journalise.
 */
/**
 * Vrai quand l'application tourne posée sur l'écran d'accueil, faux dans un onglet. La
 * distinction n'est pas cosmétique : iPhone et iPad effacent les données des sites qu'on
 * n'ouvre pas pendant sept jours, et exemptent les applications installées. Tant que la
 * famille reste dans le navigateur, son travail peut disparaître tout seul.
 */
export function estInstallee(): boolean {
  const iOS = (navigator as Navigator & { standalone?: boolean }).standalone
  return iOS === true || window.matchMedia?.('(display-mode: standalone)').matches === true
}

export async function demanderStockagePersistant(): Promise<boolean> {
  try {
    const accorde = (await navigator.storage?.persist?.()) ?? false
    console.info(`stockage persistant : ${accorde ? 'accordé' : 'refusé'}`)
    return accorde
  } catch (cause) {
    console.error('stockage persistant indisponible', cause)
    return false
  }
}

async function lireBlob(magasin: 'images' | 'sons', idCase: string): Promise<Blob | undefined> {
  try {
    return await avecBase((db) => db.get(magasin, idCase))
  } catch (cause) {
    console.error(`${magasin} indisponible : ${idCase}`, cause)
    return undefined
  }
}

export function lireImage(idCase: string): Promise<Blob | undefined> {
  return lireBlob('images', idCase)
}

export function lireSon(idCase: string): Promise<Blob | undefined> {
  return lireBlob('sons', idCase)
}

/**
 * Efface les photos et les sons que la configuration ENREGISTRÉE ne référence plus. Elle la
 * relit dans sa propre transaction : personne ne lui passe de liste, et une configuration
 * absente ne supprime rien (une liste vide effaçait jusqu'aux photos de la famille).
 * Rend le nombre de blobs effacés, pour pouvoir le dire et le tester.
 */
export function purgerLesOrphelins(): Promise<number> {
  return enFile(() => {
    if (versionConnue === null) return Promise.resolve(0)
    return avecBase(async (db) => {
      const transaction = db.transaction(['config', 'images', 'sons'], 'readwrite')
      try {
        const config = transaction.objectStore('config')
        const enregistree = (await config.get(CLE)) as Configuration | ConfigurationV2 | undefined
        if (!enregistree) {
          await transaction.done
          return 0
        }
        const gardes = identifiantsPersonnalises(reprendre(enregistree))
        let effaces = 0
        for (const nom of ['images', 'sons'] as const) {
          const garder = new Set(gardes[nom])
          const magasin = transaction.objectStore(nom)
          for (const cle of await magasin.getAllKeys()) {
            if (garder.has(String(cle))) continue
            await magasin.delete(cle)
            effaces += 1
          }
        }
        if (effaces === 0) {
          await transaction.done
          return 0
        }
        // une autre page peut garder une annulation qui pointe un blob qu'on vient d'effacer :
        // le numéro monte, elle devra se recharger avant d'écrire
        const numero = (((await config.get(CLE_VERSION)) as number | undefined) ?? 0) + 1
        await config.put(numero, CLE_VERSION)
        await transaction.done
        if (versionConnue === numero - 1) versionConnue = numero
        return effaces
      } catch (cause) {
        await abandonner(transaction, [])
        throw cause
      }
    })
  }).catch((cause) => {
    console.error('purge des ressources orphelines impossible', cause)
    return 0
  })
}

/**
 * Ajoute un mot au journal de la journée. L'erreur est avalée : perdre une ligne de journal
 * ne vaut pas d'interrompre l'enfant qui parle, et rien d'autre n'en dépend. Une base que
 * la tablette n'a pas pu lire ne reçoit rien, pas même une ligne de journal.
 */
export async function ajouterAuJournal(mot: string, horodatage = Date.now()): Promise<void> {
  if (versionConnue === null) return
  try {
    // l'horodatage sert de clé : deux appuis dans la même milliseconde sont un double
    // enregistrement du même geste, pas deux mots
    await avecBase((db) => db.put('journal', { horodatage, mot }, horodatage))
  } catch (cause) {
    console.error('journal non écrit', cause)
  }
}

/** Le journal du jour, dans l'ordre des heures. Vide plutôt qu'en erreur si rien ne répond. */
export async function lireLeJournalDuJour(maintenant = Date.now()): Promise<EntreeJournal[]> {
  try {
    return entreesDuJour(await avecBase((db) => db.getAll('journal')), maintenant)
  } catch (cause) {
    console.error('journal illisible', cause)
    return []
  }
}

/**
 * Efface tout ce qui n'est pas du jour. C'est la condition que la mère a posée en demandant
 * ce journal : il ne se constitue aucun dossier sur l'enfant. Appelé au démarrage, faute de
 * pouvoir se réveiller à minuit sur une tablette éteinte.
 */
export async function purgerLeJournal(maintenant = Date.now()): Promise<number> {
  if (versionConnue === null) return 0
  try {
    return await avecBase(async (db) => {
      const perimees = entreesPerimees(await db.getAll('journal'), maintenant)
      for (const entree of perimees) await db.delete('journal', entree.horodatage)
      return perimees.length
    })
  } catch (cause) {
    console.error('journal non purgé', cause)
    return 0
  }
}

/**
 * Remet la tablette à neuf (P10) : les quatre magasins vidés et la graine posée dans la même
 * transaction. Le parent le demande deux fois avant d'en arriver là : c'est la seule porte de
 * sortie quand une tablette part à quelqu'un d'autre, ou quand une configuration devient
 * trop embrouillée pour être démêlée mot par mot. Le numéro monte au lieu de retomber à 1 :
 * une autre fenêtre ouverte avant doit se faire refuser, pas écraser la restauration qui suit.
 */
export function reinitialiserLeDepot(graine: Configuration): Promise<void> {
  const semee = normaliser(graine)
  return enFile(() =>
    avecBase(async (db) => {
      try {
        await viderEtSemer(db, semee)
      } catch (cause) {
        if ((cause as { name?: string } | null)?.name !== 'QuotaExceededError') throw cause
        // place pleine : vider libère de la place que la graine pourra prendre ensuite
        await viderEtSemer(db, null)
        // le navigateur tarde parfois à rendre la place. Tout est bien effacé : le geste a
        // réussi, la graine sera posée par le geste suivant ou au prochain démarrage.
        await viderEtSemer(db, semee).catch((echec) => console.error('démo pas encore posée', echec))
      }
    }),
  )
}

/** Les quatre magasins vidés, puis la graine posée (absente : on ne pose que le numéro). */
async function viderEtSemer(db: Base, graine: Configuration | null): Promise<void> {
  const transaction = db.transaction(['config', 'images', 'sons', 'journal'], 'readwrite')
  const demandes: Promise<unknown>[] = []
  let suivante: number
  try {
    const config = transaction.objectStore('config')
    suivante = (((await config.get(CLE_VERSION)) as number | undefined) ?? 0) + 1
    refuserSiSansReponse()
    for (const nom of ['config', 'images', 'sons', 'journal'] as const) {
      demandes.push(transaction.objectStore(nom).clear())
    }
    if (graine) demandes.push(config.put(graine, CLE))
    demandes.push(config.put(suivante, CLE_VERSION))
    await Promise.all([...demandes, transaction.done])
  } catch (cause) {
    await abandonner(transaction, demandes)
    throw cause
  }
  versionConnue = suivante
}

/** Un autre onglet, au code plus récent, veut une version plus haute de la base : l'application
 *  doit se recharger dès que la tablette est au repos. */
export function ecouterBaseDepassee(rappel: () => void): void {
  surBaseDepassee = rappel
}
