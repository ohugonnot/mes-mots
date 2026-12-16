import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { openDBFactice, type EtatBaseFactice } from './idbFactice'
import { graineDe } from '../../src/domaine/langues'
import { CONFIGURATION_DEMO } from '../../src/domaine/plancheDemo'
import type { Configuration } from '../../src/domaine/planche'

/**
 * Le dépôt ne doit jamais rien perdre : une lecture ratée ne se prend pas pour une base
 * vide, une écriture refusée ne laisse rien derrière elle, et une page en retard n'écrase
 * pas une page à jour. La preuve dans un vrai navigateur est tests/recette/p-pertes.spec.ts.
 */
const etat = vi.hoisted(() => ({
  version: 0,
  stores: new Map<string, Map<string, unknown>>(),
  panne: false,
})) as EtatBaseFactice

vi.mock('idb', () => ({ openDB: openDBFactice(etat) }))

const photo = (nom: string) => new Blob([nom], { type: 'image/png' })

/** La configuration d'une famille : un contexte renommé et la photo et la voix de maman. */
function familleAvecMaman(): Configuration {
  const famille = structuredClone(CONFIGURATION_DEMO)
  famille.contextes[0]!.name = 'Chez nous'
  const maman = famille.contextes[0]!.pages[0]!.buttons.find((b) => b.id === 'maman')!
  maman.image_id = 'perso/maman'
  maman.sound_id = 'perso/maman'
  return famille
}

function poserLaBase(configuration: Configuration | null, numero: number | null, medias: [string, string][] = []) {
  etat.version = 5
  etat.stores = new Map([
    ['config', new Map<string, unknown>()],
    ['images', new Map()],
    ['sons', new Map()],
    ['journal', new Map()],
  ])
  if (configuration) etat.stores.get('config')!.set('configuration', configuration)
  if (numero !== null) etat.stores.get('config')!.set('version', numero)
  for (const [magasin, id] of medias) etat.stores.get(magasin)!.set(id, photo(`${magasin}/${id}`))
}

const enBase = (magasin: string, cle: string) => etat.stores.get(magasin)?.get(cle)
const clesEnBase = (magasin: string) => [...(etat.stores.get(magasin)?.keys() ?? [])].sort()

async function depot() {
  return import('../../src/domaine/depot')
}

function erreur(nom: string): Error {
  const e = new Error(nom)
  e.name = nom
  return e
}

describe('lire le dépôt', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    poserLaBase(familleAvecMaman(), 3, [['images', 'maman'], ['sons', 'maman']])
    etat.panne = false
    etat.panneSur = undefined
    etat.ouvertures = 0
    etat.fermetures = 0
    etat.maxSimultanees = 0
    etat.transactionsOuvertes = 0
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  async function lireEnLaissantPasserLesAttentes() {
    const { chargerConfiguration } = await depot()
    const lecture = chargerConfiguration(CONFIGURATION_DEMO)
    await vi.advanceTimersByTimeAsync(3000)
    return lecture
  }

  it('une lecture en panne trois fois se dit illisible et ne touche à rien', async () => {
    etat.panneSur = (magasin, operation) => (magasin === 'config' && operation === 'get' ? erreur('UnknownError') : undefined)

    const lecture = await lireEnLaissantPasserLesAttentes()

    expect(lecture.etat, 'la lecture ratée a été prise pour une base vide').toBe('illisible')
    expect(enBase('config', 'configuration'), 'la configuration de la famille a été remplacée').toEqual(familleAvecMaman())
    expect(clesEnBase('images'), 'la photo de maman a disparu').toEqual(['maman'])
  })

  it('une lecture qui échoue une fois puis réussit rend la configuration de la famille', async () => {
    let appels = 0
    etat.panneSur = (magasin, operation) =>
      magasin === 'config' && operation === 'get' && appels++ === 0 ? erreur('UnknownError') : undefined

    const lecture = await lireEnLaissantPasserLesAttentes()

    expect(lecture.etat).toBe('lue')
    expect(lecture.etat === 'lue' && lecture.configuration.contextes[0]!.name, 'le contexte de la famille a disparu').toBe('Chez nous')
  })

  it('une base vide reçoit la démo et compte cette graine comme une écriture', async () => {
    poserLaBase(null, null)

    const lecture = await lireEnLaissantPasserLesAttentes()

    expect(lecture.etat).toBe('lue')
    expect(enBase('config', 'configuration')).toEqual(CONFIGURATION_DEMO)
    expect(enBase('config', 'version')).toBe(1)
  })

  it('un navigateur sans IndexedDB ne fait pas attendre trois essais', async () => {
    etat.panneSur = () => new ReferenceError('indexedDB is not defined')

    const { chargerConfiguration } = await depot()
    const lecture = await chargerConfiguration(CONFIGURATION_DEMO)

    expect(lecture.etat).toBe('illisible')
    expect(etat.ouvertures, 'un essai suffit quand le navigateur n a pas de base').toBe(1)
  })

  it('un dépôt qui ne s ouvre pas du tout se dit illisible', async () => {
    etat.panne = true

    const lecture = await lireEnLaissantPasserLesAttentes()

    expect(lecture.etat).toBe('illisible')
  })
})

describe('écrire dans le dépôt', () => {
  beforeEach(async () => {
    vi.resetModules()
    poserLaBase(familleAvecMaman(), 3, [['images', 'maman'], ['sons', 'maman'], ['images', 'papa']])
    etat.panne = false
    etat.panneSur = undefined
    etat.ouvertures = 0
    etat.fermetures = 0
    etat.maxSimultanees = 0
    etat.transactionsOuvertes = 0
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(() => vi.restoreAllMocks())

  async function depotLu() {
    const d = await depot()
    await d.chargerConfiguration(CONFIGURATION_DEMO)
    return d
  }

  it('enregistrer après une lecture illisible refuse, au lieu d écraser ce qu il ne voit pas', async () => {
    etat.panneSur = (magasin, operation) => (magasin === 'config' && operation === 'get' ? erreur('UnknownError') : undefined)
    vi.useFakeTimers()
    const d = await depot()
    const lecture = d.chargerConfiguration(CONFIGURATION_DEMO)
    await vi.advanceTimersByTimeAsync(3000)
    await lecture
    vi.useRealTimers()
    etat.panneSur = undefined

    await expect(d.enregistrer({ configuration: CONFIGURATION_DEMO })).rejects.toBeInstanceOf(d.DepotNonLu)

    expect(enBase('config', 'configuration'), 'la démo a remplacé les mots de la famille').toEqual(familleAvecMaman())
    expect(enBase('config', 'version')).toBe(3)
  })

  it('un numéro d écriture différent du nôtre, même plus petit, refuse tout', async () => {
    const d = await depotLu()
    etat.stores.get('config')!.set('version', 1)

    await expect(
      d.enregistrer({ configuration: CONFIGURATION_DEMO, images: { ecrire: new Map([['maman', photo('autre')]]) } }),
    ).rejects.toBeInstanceOf(d.ConfigurationDepassee)

    expect(enBase('config', 'configuration')).toEqual(familleAvecMaman())
    expect(enBase('images', 'maman'), 'la photo de maman a été remplacée par une page en retard').toEqual(photo('images/maman'))
  })

  it('un numéro absent de la base se laisse écrire : la mémoire est alors la seule copie', async () => {
    const d = await depotLu()
    etat.stores.get('config')!.delete('version')

    await d.enregistrer({ configuration: CONFIGURATION_DEMO })

    expect(enBase('config', 'configuration')).toEqual(CONFIGURATION_DEMO)
    expect(enBase('config', 'version')).toBe(1)
  })

  it('écrit les mots, les photos et les voix ensemble, et monte le numéro de un', async () => {
    const d = await depotLu()
    const suivante = familleAvecMaman()
    suivante.contextes[0]!.name = 'Autre nom'

    await d.enregistrer({
      configuration: suivante,
      images: { ecrire: new Map([['loki', photo('loki')]]), effacer: ['papa'] },
      sons: { ecrire: new Map([['loki', photo('voix')]]) },
    })

    expect((enBase('config', 'configuration') as Configuration).contextes[0]!.name).toBe('Autre nom')
    expect(clesEnBase('images')).toEqual(['loki', 'maman'])
    expect(clesEnBase('sons')).toEqual(['loki', 'maman'])
    expect(enBase('config', 'version')).toBe(4)
  })

  it('remplacerLesMedias efface tout ce que l écriture n apporte pas', async () => {
    const d = await depotLu()

    await d.enregistrer({
      configuration: CONFIGURATION_DEMO,
      images: { ecrire: new Map([['loki', photo('loki')]]) },
      remplacerLesMedias: true,
    })

    expect(clesEnBase('images'), 'la restauration a laissé les anciennes photos').toEqual(['loki'])
    expect(clesEnBase('sons'), 'la restauration a laissé les anciennes voix').toEqual([])
  })

  it('un refus au milieu de l écriture n en laisse aucune trace', async () => {
    const d = await depotLu()
    etat.panneSur = (magasin, operation) => (magasin === 'sons' && operation === 'put' ? erreur('QuotaExceededError') : undefined)

    const ecriture = d.enregistrer({
      configuration: CONFIGURATION_DEMO,
      images: { ecrire: new Map([['maman', photo('nouvelle')]]) },
      sons: { ecrire: new Map([['maman', photo('nouvelle voix')]]) },
    })

    await expect(ecriture).rejects.toMatchObject({ name: 'QuotaExceededError' })
    expect(enBase('images', 'maman'), 'la photo de maman a été remplacée malgré le refus').toEqual(photo('images/maman'))
    expect(enBase('config', 'configuration'), 'les mots ont été remplacés malgré le refus').toEqual(familleAvecMaman())
    expect(enBase('config', 'version')).toBe(3)
    expect(etat.ouvertures, 'une place pleine ne s arrange pas en rouvrant la base').toBe(1)
  })

  it('deux écritures lancées sans attendre passent toutes les deux, l une après l autre', async () => {
    const d = await depotLu()

    const premiere = d.enregistrer({ configuration: CONFIGURATION_DEMO })
    const seconde = d.enregistrer({ configuration: familleAvecMaman() })
    await Promise.all([premiere, seconde])

    expect(enBase('config', 'version')).toBe(5)
    expect(etat.maxSimultanees, 'deux transactions ont tourné en même temps').toBe(1)
  })

  it('une écriture qui échoue sur une connexion fermée repart une fois et ne s applique qu une fois', async () => {
    const d = await depotLu()
    let appels = 0
    etat.panneSur = (magasin, operation) =>
      magasin === 'config' && operation === 'get' && appels++ === 0 ? erreur('InvalidStateError') : undefined

    await d.enregistrer({ configuration: CONFIGURATION_DEMO })

    expect(enBase('config', 'version'), 'l écriture rejouée a été appliquée deux fois').toBe(4)
    expect(etat.ouvertures, 'la connexion n a pas été rouverte').toBe(2)
  })

  it('une écriture rejouée ne passe pas par-dessus une autre fenêtre', async () => {
    const d = await depotLu()
    let appels = 0
    etat.panneSur = (magasin, operation) => {
      if (magasin !== 'config' || operation !== 'get' || appels++ !== 0) return undefined
      // pendant que la première tentative échoue, une autre fenêtre écrit
      etat.stores.get('config')!.set('version', 9)
      etat.stores.get('config')!.set('configuration', familleAvecMaman())
      return erreur('InvalidStateError')
    }

    await expect(d.enregistrer({ configuration: CONFIGURATION_DEMO })).rejects.toBeInstanceOf(d.ConfigurationDepassee)

    expect(enBase('config', 'configuration'), 'la reprise a écrasé l autre fenêtre').toEqual(familleAvecMaman())
    expect(enBase('config', 'version')).toBe(9)
  })

  it('le numéro retenu ne bouge qu une fois l écriture terminée : un refus ne le fait pas avancer', async () => {
    const d = await depotLu()
    etat.panneSur = (magasin, operation) => (magasin === 'sons' && operation === 'put' ? erreur('QuotaExceededError') : undefined)
    await expect(
      d.enregistrer({ configuration: CONFIGURATION_DEMO, sons: { ecrire: new Map([['x', photo('x')]]) } }),
    ).rejects.toThrow()
    etat.panneSur = undefined

    await d.enregistrer({ configuration: CONFIGURATION_DEMO })

    expect(enBase('config', 'version'), 'le refus précédent a fait croire à une page en retard').toBe(4)
  })
})

describe('le ménage et la remise à zéro', () => {
  beforeEach(() => {
    vi.resetModules()
    poserLaBase(familleAvecMaman(), 3, [['images', 'maman'], ['sons', 'maman'], ['images', 'orpheline'], ['sons', 'orpheline']])
    etat.panne = false
    etat.panneSur = undefined
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(() => vi.restoreAllMocks())

  it('efface ce que la configuration enregistrée ne référence plus, et seulement cela', async () => {
    const { chargerConfiguration, purgerLesOrphelins } = await depot()
    await chargerConfiguration(CONFIGURATION_DEMO)

    const effaces = await purgerLesOrphelins()

    expect(effaces).toBe(2)
    expect(clesEnBase('images')).toEqual(['maman'])
    expect(clesEnBase('sons')).toEqual(['maman'])
    expect(enBase('config', 'version'), 'des effacements doivent prévenir les autres pages').toBe(4)
  })

  it('ne supprime rien quand la configuration est absente de la base', async () => {
    const { chargerConfiguration, purgerLesOrphelins } = await depot()
    await chargerConfiguration(CONFIGURATION_DEMO)
    etat.stores.get('config')!.delete('configuration')

    const effaces = await purgerLesOrphelins()

    expect(effaces).toBe(0)
    expect(clesEnBase('images'), 'les photos de la famille ont été effacées faute de configuration').toEqual(['maman', 'orpheline'])
    expect(clesEnBase('sons')).toEqual(['maman', 'orpheline'])
  })

  it('ne supprime rien tant que la base n a pas été lue', async () => {
    const { purgerLesOrphelins } = await depot()

    expect(await purgerLesOrphelins()).toBe(0)

    expect(clesEnBase('images'), 'une base jamais lue a été purgée').toEqual(['maman', 'orpheline'])
  })

  it('tout effacer repart de la démo avec un numéro plus grand que l ancien', async () => {
    const { chargerConfiguration, reinitialiserLeDepot } = await depot()
    await chargerConfiguration(CONFIGURATION_DEMO)
    etat.stores.get('journal')!.set('1', { horodatage: 1, mot: 'maman' })

    await reinitialiserLeDepot(CONFIGURATION_DEMO)

    expect(enBase('config', 'configuration')).toEqual(CONFIGURATION_DEMO)
    expect(enBase('config', 'version'), 'le numéro est retombé : une autre fenêtre pourrait écraser la restauration').toBe(4)
    expect(clesEnBase('images')).toEqual([])
    expect(clesEnBase('sons')).toEqual([])
    expect(clesEnBase('journal')).toEqual([])
  })

  it('tout effacer passe sur une base non lue : le numéro se lit dans la transaction, sans refus', async () => {
    const { reinitialiserLeDepot } = await depot()

    await reinitialiserLeDepot(CONFIGURATION_DEMO)

    expect(clesEnBase('images'), 'les photos de l ancienne base sont restées').toEqual([])
    expect(enBase('config', 'version'), 'le numéro doit monter, pas retomber').toBe(4)
  })

  it('un remplacement complet passe sur une base non lue, un geste ordinaire est refusé', async () => {
    const { enregistrer, enregistrerConfiguration, DepotNonLu } = await depot()

    await expect(enregistrerConfiguration(CONFIGURATION_DEMO), 'un geste ordinaire a écrit sur une base non lue').rejects.toBeInstanceOf(DepotNonLu)
    await enregistrer({ configuration: CONFIGURATION_DEMO, remplacerLesMedias: true })

    expect(clesEnBase('images'), 'le remplacement n a pas vidé les photos').toEqual([])
    expect(enBase('config', 'version')).toBe(4)
    // la base est de nouveau connue : un geste ordinaire repasse
    await expect(enregistrerConfiguration(CONFIGURATION_DEMO)).resolves.toBeUndefined()
  })

  it('la garde « non lu » passe avant l ouverture : une ouverture en échec ne masque pas la raison du refus', async () => {
    const { enregistrerConfiguration, DepotNonLu } = await depot()
    etat.panne = true

    await expect(enregistrerConfiguration(CONFIGURATION_DEMO)).rejects.toBeInstanceOf(DepotNonLu)
  })
})

describe('tout effacer quand la place est pleine', () => {
  let puts = 0
  const pleine = (quand: number[]) => (magasin: string, operation: string) => {
    if (magasin !== 'config' || operation !== 'put') return undefined
    puts += 1
    return quand.includes(puts) ? erreur('QuotaExceededError') : undefined
  }

  beforeEach(async () => {
    vi.resetModules()
    puts = 0
    poserLaBase(familleAvecMaman(), 3, [['images', 'maman'], ['sons', 'maman']])
    etat.stores.get('journal')!.set('1', { mot: 'maman' })
    etat.panne = false
    const { chargerConfiguration } = await depot()
    await chargerConfiguration(CONFIGURATION_DEMO)
  })

  afterEach(() => {
    etat.panneSur = undefined
  })

  it('vide d abord, ce qui libère la place, puis pose la démo dans une seconde transaction', async () => {
    const { reinitialiserLeDepot } = await depot()
    etat.panneSur = pleine([1])

    await reinitialiserLeDepot(CONFIGURATION_DEMO)

    expect(enBase('config', 'configuration')).toEqual(CONFIGURATION_DEMO)
    expect(clesEnBase('images')).toEqual([])
    expect(clesEnBase('sons')).toEqual([])
    expect(clesEnBase('journal')).toEqual([])
    expect(enBase('config', 'version'), 'le numéro doit monter à chaque étape').toBe(5)
  })

  it('si la démo ne passe pas non plus, la base reste vide et le démarrage suivant sème la démo', async () => {
    const { reinitialiserLeDepot } = await depot()
    etat.panneSur = pleine([1, 3])

    await expect(reinitialiserLeDepot(CONFIGURATION_DEMO), 'tout est effacé : le geste a réussi').resolves.toBeUndefined()
    etat.panneSur = undefined

    expect(enBase('config', 'configuration'), 'une configuration à moitié écrite est restée').toBeUndefined()
    expect(clesEnBase('images')).toEqual([])
    vi.resetModules()
    const { chargerConfiguration } = await depot()
    expect(await chargerConfiguration(CONFIGURATION_DEMO)).toEqual({ etat: 'lue', configuration: CONFIGURATION_DEMO })
  })
})

describe('ajouter des planches venues d un fichier', () => {
  it('ne remplace jamais une photo de la tablette, et n ajoute alors rien', async () => {
    vi.resetModules()
    poserLaBase(familleAvecMaman(), 3, [['images', 'maman']])
    etat.panne = false
    const { chargerConfiguration, enregistrer } = await depot()
    await chargerConfiguration(CONFIGURATION_DEMO)
    const avant = enBase('images', 'maman')

    const ajout = (id: string) => enregistrer({ configuration: CONFIGURATION_DEMO, images: { ecrire: new Map([[id, photo('autre')]]) }, sansEcraser: true })
    await expect(ajout('maman')).rejects.toMatchObject({ name: 'MediaDejaPresent' })
    expect(enBase('images', 'maman'), 'la photo de maman a été remplacée').toBe(avant)
    expect(enBase('config', 'version'), 'les mots ont changé malgré le refus').toBe(3)

    await ajout('chien')
    expect(clesEnBase('images')).toEqual(['chien', 'maman'])
  })
})

describe('une base qui ne répond plus', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    poserLaBase(familleAvecMaman(), 3, [['images', 'maman']])
    etat.panne = false
  })

  afterEach(() => {
    etat.retenirSur = undefined
    vi.useRealTimers()
  })

  it('une promesse qui ne se règle pas est déclarée sans réponse après le délai, pas avant', async () => {
    const { avantLeDelai, DepotSansReponse, DELAI_SANS_REPONSE_MS } = await depot()
    const attente = avantLeDelai(new Promise<void>(() => undefined))
    const verdict = attente.then(() => 'réponse', (cause) => cause)

    await vi.advanceTimersByTimeAsync(DELAI_SANS_REPONSE_MS - 1)
    expect(await Promise.race([verdict, Promise.resolve('encore en attente')])).toBe('encore en attente')
    await vi.advanceTimersByTimeAsync(1)

    expect(await verdict).toBeInstanceOf(DepotSansReponse)
  })

  it('une réponse arrivée à temps passe telle quelle, et une réponse tardive ne lève rien', async () => {
    const { avantLeDelai, DELAI_SANS_REPONSE_MS } = await depot()
    expect(await avantLeDelai(Promise.resolve(7))).toBe(7)
    let tardive!: (valeur: number) => void
    const lente = avantLeDelai(new Promise<number>((suite) => (tardive = suite)))
    const verdict = lente.catch(() => 'sans réponse')
    await vi.advanceTimersByTimeAsync(DELAI_SANS_REPONSE_MS)
    expect(await verdict).toBe('sans réponse')

    expect(() => tardive(3)).not.toThrow()
  })

  /** Une écriture muette, puis la base déclarée sans réponse. Rend de quoi la réveiller. */
  async function ecritureMuette() {
    const module = await depot()
    await module.chargerConfiguration(CONFIGURATION_DEMO)
    let reveiller!: () => void
    const verrou = new Promise<void>((suite) => (reveiller = suite))
    etat.retenirSur = (magasin, operation) => (magasin === 'config' && operation === 'get' ? verrou : undefined)
    const muette = module.enregistrerConfiguration(CONFIGURATION_DEMO).catch((cause) => cause)
    await vi.advanceTimersByTimeAsync(0)
    return { ...module, muette, reveiller: () => { etat.retenirSur = undefined; reveiller() } }
  }

  it('une écriture réveillée après coup ne touche pas la base', async () => {
    const { declarerLeDepotSansReponse, DepotSansReponse, reveiller, muette } = await ecritureMuette()
    const avant = structuredClone(enBase('config', 'configuration'))
    declarerLeDepotSansReponse()
    expect(await muette).toBeInstanceOf(DepotSansReponse)

    reveiller()
    await vi.advanceTimersByTimeAsync(50)

    expect(enBase('config', 'configuration'), 'le vieux geste a écrasé la base').toEqual(avant)
    expect(enBase('config', 'version')).toBe(3)
  })

  it('une restauration et un effacement coincés derrière elle sont rejetés, pas bloqués', async () => {
    const { declarerLeDepotSansReponse, DepotSansReponse, enregistrer, reinitialiserLeDepot } = await ecritureMuette()
    const restauration = enregistrer({ configuration: CONFIGURATION_DEMO, remplacerLesMedias: true }).catch((cause) => cause)
    const effacement = reinitialiserLeDepot(CONFIGURATION_DEMO).catch((cause) => cause)
    declarerLeDepotSansReponse()

    expect(await restauration).toBeInstanceOf(DepotSansReponse)
    expect(await effacement).toBeInstanceOf(DepotSansReponse)
  })

  it('après coup, tout est refusé jusqu au rechargement, qui relit la famille', async () => {
    const { declarerLeDepotSansReponse, DepotSansReponse, enregistrer, reveiller } = await ecritureMuette()
    declarerLeDepotSansReponse()
    reveiller()
    await vi.advanceTimersByTimeAsync(50)
    await expect(enregistrer({ configuration: CONFIGURATION_DEMO, remplacerLesMedias: true })).rejects.toBeInstanceOf(DepotSansReponse)

    vi.resetModules()
    const { chargerConfiguration } = await depot()
    expect(await chargerConfiguration(CONFIGURATION_DEMO)).toMatchObject({ etat: 'lue', configuration: { contextes: familleAvecMaman().contextes } })
  })
})

describe('le ménage d une page en retard', () => {
  beforeEach(() => {
    vi.resetModules()
    poserLaBase(familleAvecMaman(), 3, [['images', 'maman']])
    etat.panne = false
  })

  it('ne rend pas à cette page un numéro qu elle n a pas lu : son écriture suivante est refusée', async () => {
    const { chargerConfiguration, purgerLesOrphelins, enregistrerConfiguration, ConfigurationDepassee } = await depot()
    await chargerConfiguration(CONFIGURATION_DEMO)
    // une autre fenêtre a écrit (numéro 4), et un orphelin traîne
    etat.stores.get('config')!.set('version', 4)
    etat.stores.get('images')!.set('orpheline', photo('orpheline'))

    expect(await purgerLesOrphelins()).toBe(1)

    await expect(enregistrerConfiguration(CONFIGURATION_DEMO), 'la page en retard a écrasé la fenêtre à jour').rejects.toBeInstanceOf(ConfigurationDepassee)
  })
})

describe('la connexion', () => {
  beforeEach(async () => {
    vi.resetModules()
    poserLaBase(familleAvecMaman(), 3)
    etat.panne = false
    etat.panneSur = undefined
    etat.ouvertures = 0
    etat.fermetures = 0
  })

  it('rouvre la base quand le navigateur la coupe', async () => {
    const { chargerConfiguration, enregistrer } = await depot()
    await chargerConfiguration(CONFIGURATION_DEMO)

    expect(etat.rappels?.terminated, 'le dépôt n écoute pas la coupure du navigateur').toBeTypeOf('function')
    etat.rappels!.terminated!()
    await enregistrer({ configuration: CONFIGURATION_DEMO })

    expect(etat.ouvertures, 'la connexion coupée a été réutilisée').toBe(2)
  })

  it('s écarte quand un onglet plus récent veut une version plus haute, et le dit', async () => {
    const { chargerConfiguration, enregistrer, ecouterBaseDepassee } = await depot()
    const rappel = vi.fn()
    ecouterBaseDepassee(rappel)
    await chargerConfiguration(CONFIGURATION_DEMO)

    expect(etat.rappels?.blocking, 'le dépôt ne s écarte pas devant un onglet plus récent').toBeTypeOf('function')
    etat.rappels!.blocking!()
    await Promise.resolve()
    await Promise.resolve()

    expect(rappel, 'la page n a pas prévenu l application').toHaveBeenCalledTimes(1)
    expect(etat.fermetures, 'la connexion est restée ouverte et bloque l autre onglet').toBe(1)
    await enregistrer({ configuration: CONFIGURATION_DEMO })
    expect(etat.ouvertures).toBe(2)
  })
})

describe('compatibilité avec ce que l ancien code écrivait', () => {
  beforeEach(() => {
    vi.resetModules()
    etat.panne = false
    etat.panneSur = undefined
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(() => vi.restoreAllMocks())

  it('relit une configuration de la version 5 et la réécrit sous la même forme, sans monter la base', async () => {
    // telle que l'ancien code l'écrivait : volume « normal », pas de réglages récents
    const ancienne: Record<string, unknown> = JSON.parse(JSON.stringify(familleAvecMaman()))
    ancienne.reglages = { volume: 'normal' }
    poserLaBase(ancienne as unknown as Configuration, 7, [['images', 'maman'], ['sons', 'maman']])
    const { chargerConfiguration, enregistrer } = await depot()

    const lecture = await chargerConfiguration(CONFIGURATION_DEMO)
    expect(lecture.etat).toBe('lue')
    if (lecture.etat !== 'lue') return
    expect(lecture.configuration.contextes[0]!.name).toBe('Chez nous')
    expect(lecture.configuration.reglages.volume).toBeTypeOf('number')

    await enregistrer({ configuration: lecture.configuration })

    const ecrite = enBase('config', 'configuration') as Record<string, unknown>
    expect(Object.keys(ecrite).sort()).toEqual(['barre', 'contextes', 'format', 'reglages'])
    expect(enBase('config', 'version')).toBe(8)
    expect(etat.version, 'la version de la base ne doit pas monter dans ce chantier').toBe(5)
    expect(clesEnBase('images')).toEqual(['maman'])
  })
})

describe('le journal quand la base n a pas été lue', () => {
  beforeEach(() => {
    vi.resetModules()
    poserLaBase(familleAvecMaman(), 3)
    etat.panne = false
    etat.panneSur = undefined
  })

  it('n écrit rien dans une base jamais lue', async () => {
    const { ajouterAuJournal } = await depot()

    await ajouterAuJournal('maman', 1000)

    expect(clesEnBase('journal'), 'le journal a écrit dans une base que la tablette n a pas pu lire').toEqual([])
  })

  it('écrit normalement une fois la base lue', async () => {
    const { chargerConfiguration, ajouterAuJournal } = await depot()
    await chargerConfiguration(CONFIGURATION_DEMO)

    await ajouterAuJournal('maman', 1000)

    expect(clesEnBase('journal')).toEqual([1000])
  })
})

describe('une planche unique de la première version', () => {
  beforeEach(() => {
    vi.resetModules()
    poserLaBase(null, null)
    etat.panne = false
  })

  it('devient le premier contexte au lieu d être écrasée par la démo', async () => {
    const ancienne = structuredClone(CONFIGURATION_DEMO.contextes[0]!.pages[0]!)
    ancienne.name = 'Ma planche'
    etat.stores.get('config')!.set('planche', ancienne)
    const { chargerConfiguration } = await depot()

    const lecture = await chargerConfiguration(graineDe('en'))

    expect(lecture.etat).toBe('lue')
    if (lecture.etat !== 'lue') return
    expect(lecture.configuration.contextes[1]!.name, 'ses mots français seraient lus avec une voix anglaise').toBe('Extérieur')
    expect(lecture.configuration.contextes[0]!.pages[0]!.name, 'la planche de la famille a été remplacée par la démo').toBe('Ma planche')
    expect(lecture.configuration.contextes).toHaveLength(CONFIGURATION_DEMO.contextes.length)
  })
})
