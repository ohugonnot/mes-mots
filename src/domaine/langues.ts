import type { Langue } from '../textes'
import { livrerLesNouveautes } from './livraison'
import type { Configuration, Planche } from './planche'
import { CONFIGURATION_DEMO_ANGLAISE } from './plancheAnglaise'
import { CONFIGURATION_DEMO } from './plancheDemo'

const CLE_LANGUE = 'mes-mots:langue'
const CLE_LANGUE_DES_MOTS = 'mes-mots:langue-des-mots'

/** La première langue de l'appareil que l'application connaît, l'anglais s'il n'y en a aucune. */
export function langueDuNavigateur(langues: readonly string[] = navigator.languages ?? [navigator.language]): Langue {
  for (const code of langues) {
    const racine = code?.toLowerCase().split('-')[0]
    if (racine === 'fr' || racine === 'en') return racine
  }
  return 'en'
}

/** Retenues hors de la base : le jour où elle ne s'ouvre pas, l'enfant garde des mots qu'il comprend. */
export function retenirLesLangues(langue: Langue, desMots: Langue): void {
  try {
    localStorage.setItem(CLE_LANGUE, langue)
    localStorage.setItem(CLE_LANGUE_DES_MOTS, desMots)
  } catch {
    // navigation privée : la langue du navigateur servira
  }
}

function langueRetenue(cle: string): Langue | null {
  try {
    const retenue = localStorage.getItem(cle)
    return retenue === 'fr' || retenue === 'en' ? retenue : null
  } catch {
    return null
  }
}

export const langueAuDemarrage = (): Langue => langueRetenue(CLE_LANGUE) ?? langueDuNavigateur()

/**
 * Ce que l'enfant voit quand la base ne s'ouvre pas. Une tablette déjà en service qui n'a
 * rien retenu date d'avant l'anglais : elle est en français, quoi que dise son navigateur.
 */
export function graineDeSecours(dejaEnService: boolean): Configuration {
  const supposee = dejaEnService ? 'fr' : langueDuNavigateur()
  // à la visite suivante, un appareil neuf aurait l'air d'une ancienne tablette
  if (!dejaEnService && !langueRetenue(CLE_LANGUE)) retenirLesLangues(supposee, supposee)
  const graine = graineDe(langueRetenue(CLE_LANGUE_DES_MOTS) ?? supposee)
  return { ...graine, reglages: { ...graine.reglages, langue: langueRetenue(CLE_LANGUE) ?? supposee } }
}

/** Absente d'une tablette installée avant l'anglais : elle est en français. */
export const langueReglee = (configuration: Configuration): Langue => configuration.reglages.langue ?? 'fr'

/** La langue des mots de l'enfant, qui ne suit pas toujours celle de l'application. */
export const langueDePlanche = (planche: Planche): Langue =>
  planche.locale.toLowerCase().startsWith('en') ? 'en' : 'fr'
export const langueDesMotsDe = (configuration: Configuration): Langue => langueDePlanche(configuration.barre)

export const graineDe = (langue: Langue): Configuration =>
  langue === 'en' ? CONFIGURATION_DEMO_ANGLAISE : CONFIGURATION_DEMO

/** Les mots, sans l'ordre des champs ni `hidden: false` : masquer puis réafficher un mot ne l'a pas changé. */
const motsSeuls = ({ contextes, barre }: Configuration) =>
  JSON.stringify([contextes, barre], (cle, valeur: unknown) => {
    if (cle === 'hidden' && valeur === false) return undefined
    if (!valeur || typeof valeur !== 'object' || Array.isArray(valeur)) return valeur
    return Object.fromEntries(Object.entries(valeur).sort(([a], [b]) => (a < b ? -1 : 1)))
  })

/**
 * Change la langue de l'application. Les mots ne suivent que s'ils sont encore exactement
 * ceux de la livraison : traduire le travail d'une famille l'effacerait.
 */
export function changerDeLangue(configuration: Configuration, langue: Langue): Configuration {
  const avecLangue = { ...configuration, reglages: { ...configuration.reglages, langue } }
  const intacte = motsSeuls(configuration) === motsSeuls(graineDe(langueDesMotsDe(configuration)))
  if (!intacte) return avecLangue
  const graine = graineDe(langue)
  // note les mots posés comme déjà livrés : supprimés, ils ne reviendront pas
  return livrerLesNouveautes({ ...avecLangue, contextes: graine.contextes, barre: graine.barre }, graine).configuration
}
