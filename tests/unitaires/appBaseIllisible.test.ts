import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { openDBFactice, type EtatBaseFactice } from './idbFactice'
import { CONFIGURATION_DEMO } from '../../src/domaine/plancheDemo'
import type { Configuration } from '../../src/domaine/planche'
import { AudioFactice } from './audioFactice'

/**
 * Fichier à part : le dépôt garde sa connexion et son numéro d'écriture pour toute la durée
 * du module, un écran monté après un autre qui l'a lu ne verrait jamais une base illisible.
 */
const etatBase = vi.hoisted(() => ({ version: 0, stores: new Map<string, Map<string, unknown>>(), panne: true })) as EtatBaseFactice
vi.mock('idb', () => ({ openDB: openDBFactice(etatBase) }))

const demanderVerrou = vi.fn()
/** Modules neufs à chaque test : le dépôt garde sa connexion, et une connexion ouverte par un test
 *  précédent ferait lire la base à celui-ci. */
let App: typeof import('../../src/App.vue').default
let VerrouParents: typeof import('../../src/composants/VerrouParents.vue').default
let EspaceParents: typeof import('../../src/composants/EspaceParents.vue').default
let recharger: ReturnType<typeof vi.fn>
let ecran: VueWrapper

beforeEach(async () => {
  vi.resetModules()
  App = (await import('../../src/App.vue')).default
  VerrouParents = (await import('../../src/composants/VerrouParents.vue')).default
  EspaceParents = (await import('../../src/composants/EspaceParents.vue')).default
  AudioFactice.reinitialiser()
  vi.stubGlobal('Audio', AudioFactice)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  demanderVerrou.mockReset().mockResolvedValue({ release: vi.fn() })
  Object.defineProperty(navigator, 'wakeLock', { value: { request: demanderVerrou }, configurable: true })
  recharger = vi.fn()
  Object.defineProperty(window, 'location', { value: { ...window.location, reload: recharger }, configurable: true })
  etatBase.version = 0
  etatBase.stores = new Map()
  etatBase.panne = true
})

afterEach(() => {
  ecran?.unmount()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function monterSansBase() {
  ecran = mount(App)
  // trois essais espacés avant de renoncer : l'attente est celle du dépôt, pas du test
  await vi.waitFor(() => expect(ecran.find('[data-case]').exists()).toBe(true), { timeout: 5000 })
}

describe('quand la tablette n a pas pu lire la base', () => {
  it('montre la démo et l enfant garde sa voix, sans rien écrire', async () => {
    await monterSansBase()
    // la base redevient lisible, mais cette session ne l'a pas lue : elle ne doit rien y poser
    etatBase.panne = false

    const carte = ecran.get('[data-case="maman"]')
    await carte.trigger('pointerdown')
    await carte.trigger('pointerup')

    expect(AudioFactice.lectures).toEqual(['/sons/maman.mp3'])
    const ecrit = [...etatBase.stores.values()].some((magasin) => magasin.size > 0)
    expect(ecrit, 'la démo ou le journal ont été écrits dans une base que la tablette n a pas lue').toBe(false)
  })

  it('relit la base au réveil de la tablette, quand elle est au repos', async () => {
    await monterSansBase()

    document.dispatchEvent(new Event('visibilitychange'))

    expect(recharger).toHaveBeenCalledTimes(1)
  })

  it('ne recharge pas au réveil quand la base s est lue', async () => {
    etatBase.panne = false
    ecran = mount(App)
    await vi.waitFor(() => expect(ecran.find('[data-case]').exists()).toBe(true))

    document.dispatchEvent(new Event('visibilitychange'))

    expect(recharger).not.toHaveBeenCalled()
  })
})

describe('chez les parents, base illisible', () => {
  const PLANCHE = CONFIGURATION_DEMO.contextes[0]!.pages[0]!.id
  const enBase = () => etatBase.stores.get('config')?.get('configuration') as Configuration | undefined
  const mot = (c: Configuration, id: string) => c.contextes.flatMap((x) => x.pages).flatMap((p) => p.buttons).find((b) => b.id === id)!
  const famille = () => {
    const f = structuredClone(CONFIGURATION_DEMO)
    f.contextes[0]!.name = 'Chez nous'
    return f
  }

  async function chezLesParents() {
    await monterSansBase()
    ecran.findComponent(VerrouParents).vm.$emit('ouvrir')
    await vi.waitFor(() => expect(ecran.find('[data-espace-parents]').exists()).toBe(true))
    return (nom: string, ...arguments_: unknown[]) => ecran.findComponent(EspaceParents).vm.$emit(nom, ...arguments_)
  }

  it('un geste ordinaire est refusé avant de changer l écran, avec le message de la base non lue', async () => {
    const emettre = await chezLesParents()
    const avant = ecran.findComponent(EspaceParents).props('configuration')

    emettre('basculer', PLANCHE, 'loki')
    await ecran.vm.$nextTick()

    expect(ecran.findComponent(EspaceParents).props('configuration'), 'l écran a montré un changement qui ne sera pas gardé').toBe(avant)
    expect(ecran.get('[data-erreur-enregistrement]').text()).toContain("n'arrive pas à ouvrir vos mots")
  })

  it('« Restaurer » reste possible si la base s ouvre : le bandeau disparaît et les gestes suivants s enregistrent', async () => {
    const emettre = await chezLesParents()
    etatBase.panne = false
    const fichier = famille()

    emettre('restaurerSauvegarde', fichier, new Map())
    await vi.waitFor(() => expect(ecran.find('[data-ecran]').exists()).toBe(true))

    expect(enBase()?.contextes[0]!.name, 'la restauration n est pas en base').toBe('Chez nous')
    expect(recharger).not.toHaveBeenCalled()
    ecran.findComponent(VerrouParents).vm.$emit('ouvrir')
    await vi.waitFor(() => expect(ecran.find('[data-espace-parents]').exists()).toBe(true))
    expect(ecran.find('[data-depot-illisible]').exists(), 'le bandeau est resté après une restauration réussie').toBe(false)
    const lokiAvant = mot(enBase()!, 'loki').hidden
    ecran.findComponent(EspaceParents).vm.$emit('basculer', PLANCHE, 'loki')
    await vi.waitFor(() => expect(mot(enBase()!, 'loki').hidden).toBe(!lokiAvant))
  })

  it('« Tout effacer » reste possible si la base s ouvre, « Ajouter des planches » reste refusé', async () => {
    const emettre = await chezLesParents()
    etatBase.panne = false
    etatBase.stores = new Map([['config', new Map<string, unknown>([['configuration', famille()], ['version', 4]])]])

    emettre('ajouterPlanches', famille(), new Map())
    await vi.waitFor(() => expect(ecran.get('[data-erreur-enregistrement]').text()).toContain("n'arrive pas à ouvrir"))
    expect(enBase()?.contextes[0]!.name, 'un ajout a écrit sur une base non lue').toBe('Chez nous')

    emettre('toutEffacer')
    await vi.waitFor(() => expect(ecran.find('[data-depot-illisible]').exists()).toBe(false))
    expect(enBase()).toEqual(CONFIGURATION_DEMO)
    expect(etatBase.stores.get('config')!.get('version')).toBe(5)
  })

  it('« Réessayer » recharge la page', async () => {
    await chezLesParents()

    await ecran.get('[data-relire-depot]').trigger('click')

    expect(recharger).toHaveBeenCalledTimes(1)
  })

  it('le réveil ne recharge pas une page cachée, ni pendant qu une phrase se compose', async () => {
    await monterSansBase()
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    expect(recharger, 'rechargée alors que la page est cachée').not.toHaveBeenCalled()

    const carte = ecran.get('[data-case="maman"]')
    await carte.trigger('pointerdown')
    await carte.trigger('pointerup')
    document.dispatchEvent(new Event('visibilitychange'))

    expect(recharger, 'rechargée au milieu d une phrase').not.toHaveBeenCalled()
  })
})
