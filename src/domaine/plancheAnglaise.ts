import type { CaseCommunication, Configuration, Planche } from './planche'
import { CONFIGURATION_DEMO } from './plancheDemo'

/** Le mot écrit, ce que la tablette dit, et le mot quand plusieurs cases se suivent. */
type MotAnglais = [label: string, vocalization: string, enchaine: string]

const MOTS: Record<string, MotAnglais> = {
  maman: ['MUM', 'Mum', 'mum'],
  papa: ['DAD', 'Dad', 'dad'],
  moi: ['ME', 'Me', 'me'],
  doudou: ['BLANKET', 'My blanket', 'blanket'],
  boire: ['DRINK', 'Drink', 'drink'],
  manger: ['EAT', 'Eat', 'eat'],
  douche: ['SHOWER', 'The shower', 'shower'],
  chambre: ['BEDROOM', 'My bedroom', 'bedroom'],
  voiture: ['CAR', 'The car', 'car'],
  tablette: ['TABLET', 'The tablet', 'tablet'],
  promenade: ['WALK', 'A walk', 'walk'],
  oui: ['YES', 'Yes', 'yes'],
  non: ['NO', 'No', 'no'],
  pipi: ['TOILET', 'I need the toilet', 'toilet'],
  magasin: ['SHOP', 'The shop', 'shop'],
  frere: ['BROTHER', 'My brother', 'brother'],
  aide: ['HELP ME', 'Help me', 'help'],
  encore: ['MORE', 'More', 'more'],
  fini: ['FINISHED', 'Finished', 'finished'],
  'mal-tete': ['HEAD', 'My head hurts', 'my head'],
  'mal-ventre': ['TUMMY', 'My tummy hurts', 'my tummy'],
  'mal-dos': ['BACK', 'My back hurts', 'my back'],
  'mal-main': ['HAND', 'My hand hurts', 'my hand'],
  'mal-jambe': ['LEG', 'My leg hurts', 'my leg'],
  'mal-pied': ['FOOT', 'My foot hurts', 'my foot'],
  'mal-cou': ['NECK', 'My neck hurts', 'my neck'],
  'mal-bras': ['ARM', 'My arm hurts', 'my arm'],
  'mal-fesses': ['BOTTOM', 'My bottom hurts', 'my bottom'],
  'mal-zizi': ['PRIVATES', 'My private parts hurt', 'my private parts'],
  'mal-yeux': ['EYES', 'My eyes hurt', 'my eyes'],
  'mal-oreille': ['EAR', 'My ear hurts', 'my ear'],
  'mal-bouche': ['MOUTH', 'My mouth hurts', 'my mouth'],
  'mal-dents': ['TEETH', 'My teeth hurt', 'my teeth'],
  'mal-doigt': ['FINGER', 'My finger hurts', 'my finger'],
  'mal-cogne': ['BUMP', 'I bumped my head', 'bumped'],
  'mal-aide': ['HELP ME', 'Help me', 'help'],
  'mal-calin': ['HUG', 'I want a hug', 'hug'],
  'mal-docteur': ['DOCTOR', 'I want to see the doctor', 'doctor'],
}

const NOMS: Record<string, string> = {
  maison: 'Home',
  exterieur: 'Outside',
  douleur: 'It hurts',
  'douleur-p2': 'It hurts',
  barre: 'Key words',
}

/**
 * Même case, autre langue. Sans `sound_id` : les voix livrées parlent français, la tablette
 * lira le mot. Un mot sans traduction est un prénom, sa place reste vide.
 */
function caseAnglaise(contenu: CaseCommunication): CaseCommunication[] {
  const mot = MOTS[contenu.id]
  if (!mot) return []
  const { sound_id: _voixFrancaise, ...reste } = contenu
  return [{ ...reste, label: mot[0], vocalization: mot[1], ext_mesmots_enchaine: mot[2] }]
}

function plancheAnglaise(planche: Planche): Planche {
  return {
    ...planche,
    locale: 'en',
    name: NOMS[planche.id]!,
    grid: {
      ...planche.grid,
      order: planche.grid.order.map((rangee) => rangee.map((id) => (id && MOTS[id] ? id : null))),
    },
    buttons: planche.buttons.flatMap(caseAnglaise),
  }
}

/** Déduite de la graine française : un mot déplacé ou recoloré là-bas l'est ici aussi. */
export const CONFIGURATION_DEMO_ANGLAISE: Configuration = {
  ...CONFIGURATION_DEMO,
  contextes: CONFIGURATION_DEMO.contextes.map((contexte) => ({
    ...contexte,
    name: NOMS[contexte.id]!,
    pages: contexte.pages.map(plancheAnglaise),
  })),
  barre: plancheAnglaise(CONFIGURATION_DEMO.barre),
  reglages: { ...CONFIGURATION_DEMO.reglages, langue: 'en' },
}
