import { describe, it, expect, vi, beforeEach } from 'vitest'
import { openDBFactice, type EtatBaseFactice } from './idbFactice'

/**
 * Photos et sons ajoutés par la famille (P4, P8). Vit à part de depot.test.ts pour la même
 * raison que depotConnexion.test.ts : il faut remplacer `idb` en entier.
 */
const etatBase = vi.hoisted(() => ({ version: 0, stores: new Map<string, Map<string, unknown>>(), panne: false })) as EtatBaseFactice

vi.mock('idb', () => ({ openDB: openDBFactice(etatBase) }))

async function depotLu() {
  const depot = await import('../../src/domaine/depot')
  const { CONFIGURATION_DEMO } = await import('../../src/domaine/plancheDemo')
  await depot.chargerConfiguration(CONFIGURATION_DEMO)
  return { ...depot, CONFIGURATION_DEMO }
}

describe('images et sons ajoutés par la famille', () => {
  beforeEach(() => {
    vi.resetModules()
    etatBase.version = 0
    etatBase.stores = new Map()
    etatBase.panne = false
  })

  it('enregistre puis relit une image par identifiant de case', async () => {
    const { enregistrer, lireImage, CONFIGURATION_DEMO } = await depotLu()
    const image = new Blob(['une photo'], { type: 'image/png' })

    await enregistrer({ configuration: CONFIGURATION_DEMO, images: { ecrire: new Map([['maman', image]]) } })

    expect(await lireImage('maman')).toBe(image)
  })

  it('rend undefined pour une image jamais enregistrée', async () => {
    const { lireImage } = await import('../../src/domaine/depot')

    expect(await lireImage('jamais-enregistree')).toBeUndefined()
  })

  it('efface une image enregistrée', async () => {
    const { enregistrer, lireImage, CONFIGURATION_DEMO } = await depotLu()
    await enregistrer({ configuration: CONFIGURATION_DEMO, images: { ecrire: new Map([['papa', new Blob(['a'])]]) } })

    await enregistrer({ configuration: CONFIGURATION_DEMO, images: { effacer: ['papa'] } })

    expect(await lireImage('papa')).toBeUndefined()
  })

  it('enregistre puis relit un son par identifiant de case', async () => {
    const { enregistrer, lireSon, CONFIGURATION_DEMO } = await depotLu()
    const son = new Blob(['un son'], { type: 'audio/webm' })

    await enregistrer({ configuration: CONFIGURATION_DEMO, sons: { ecrire: new Map([['manger', son]]) } })

    expect(await lireSon('manger')).toBe(son)
  })

  it('rend undefined pour un son jamais enregistré', async () => {
    const { lireSon } = await import('../../src/domaine/depot')

    expect(await lireSon('jamais-enregistre')).toBeUndefined()
  })

  it('efface un son enregistré', async () => {
    const { enregistrer, lireSon, CONFIGURATION_DEMO } = await depotLu()
    await enregistrer({ configuration: CONFIGURATION_DEMO, sons: { ecrire: new Map([['manger', new Blob(['a'])]]) } })

    await enregistrer({ configuration: CONFIGURATION_DEMO, sons: { effacer: ['manger'] } })

    expect(await lireSon('manger')).toBeUndefined()
  })

  it('image et son du même identifiant de case vivent dans deux magasins distincts', async () => {
    const { enregistrer, lireImage, lireSon, CONFIGURATION_DEMO } = await depotLu()
    const image = new Blob(['photo doudou'])
    const son = new Blob(['son doudou'])

    await enregistrer({
      configuration: CONFIGURATION_DEMO,
      images: { ecrire: new Map([['doudou', image]]) },
      sons: { ecrire: new Map([['doudou', son]]) },
    })

    expect(await lireImage('doudou')).toBe(image)
    expect(await lireSon('doudou')).toBe(son)
  })

  it("un dépôt indisponible prive l enfant de sa photo sans faire planter l'écran", async () => {
    etatBase.panne = true
    const { lireImage } = await import('../../src/domaine/depot')
    const trace = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    expect(await lireImage('maman')).toBeUndefined()
    expect(trace).toHaveBeenCalledTimes(1)
  })

  it("refuse d'affirmer qu'une photo est gardée quand le dépôt la rejette", async () => {
    // La lecture reste tolérante, l'écriture non : elle avalait son erreur, et le parent
    // repartait en croyant la voix de son enfant enregistrée alors qu'elle n'existait pas.
    const { enregistrer, CONFIGURATION_DEMO } = await depotLu()
    etatBase.panne = true
    // la connexion gardée ne s'oublie qu'à la coupure : on la fait tomber comme le navigateur
    etatBase.rappels!.terminated!()

    await expect(
      enregistrer({ configuration: CONFIGURATION_DEMO, images: { ecrire: new Map([['maman', new Blob(['photo'])]]) } }),
    ).rejects.toThrow()
    await expect(
      enregistrer({ configuration: CONFIGURATION_DEMO, sons: { ecrire: new Map([['maman', new Blob(['voix'])]]) } }),
    ).rejects.toThrow()
  })
})

describe('purgerLesOrphelins, le seul rempart contre l accumulation après restauration', () => {
  // même remise à neuf que la section du dessus : sans elle, la panne simulée par un test
  // précédent rendait la purge muette, et zéro effacé se lisait comme un échec de la purge
  beforeEach(() => {
    vi.resetModules()
    etatBase.version = 0
    etatBase.stores = new Map()
    etatBase.panne = false
  })

  it('efface ce que la configuration enregistrée ne garde pas et compte ce qu il efface', async () => {
    const { enregistrer, lireImage, lireSon, purgerLesOrphelins, CONFIGURATION_DEMO } = await depotLu()
    const famille = structuredClone(CONFIGURATION_DEMO)
    const boutons = famille.contextes[0]!.pages[0]!.buttons
    boutons.find((b) => b.id === 'maman')!.image_id = 'perso/maman'
    boutons.find((b) => b.id === 'loki')!.sound_id = 'perso/loki'
    await enregistrer({
      configuration: famille,
      images: { ecrire: new Map([['maman', new Blob(['a'])], ['papa', new Blob(['b'])]]) },
      sons: { ecrire: new Map([['maman', new Blob(['c'])], ['loki', new Blob(['d'])]]) },
    })

    const effaces = await purgerLesOrphelins()

    expect(effaces).toBe(2)
    expect(await lireImage('maman')).toBeDefined()
    expect(await lireImage('papa')).toBeUndefined()
    expect(await lireSon('loki')).toBeDefined()
    expect(await lireSon('maman')).toBeUndefined()
  })
})
