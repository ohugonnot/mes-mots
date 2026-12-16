import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { openDBFactice, type EtatBaseFactice } from './idbFactice'
import { CONFIGURATION_DEMO } from '../../src/domaine/plancheDemo'
import type { Configuration } from '../../src/domaine/planche'
import { AudioFactice } from './audioFactice'

/**
 * Les gestes des parents passent l'un après l'autre : un geste fait pendant qu'une photo ou
 * une restauration s'écrit ne doit pas l'écraser. L'écriture est retenue à la main (une porte
 * qu'on ouvre), jamais attendue par une durée. Fichier à part : le dépôt garde sa connexion
 * et son numéro pour toute la durée du module.
 */
const etatBase = vi.hoisted(() => ({ version: 0, stores: new Map<string, Map<string, unknown>>(), panne: false })) as EtatBaseFactice
vi.mock('idb', () => ({ openDB: openDBFactice(etatBase) }))

const PLANCHE = CONFIGURATION_DEMO.contextes[0]!.pages[0]!.id
const photo = { statut: 'nouveau', blob: new Blob(['x'], { type: 'image/png' }) } as const
const sansMedia = { statut: 'inchange' } as const
const champs = { label: 'maman', vocalization: 'maman', ext_mesmots_enchaine: '', background_color: '', border_color: '' }

/** Modules neufs à chaque test : le dépôt garde sa connexion et son numéro d'écriture. */
let App: typeof import('../../src/App.vue').default
let VerrouParents: typeof import('../../src/composants/VerrouParents.vue').default
let EspaceParents: typeof import('../../src/composants/EspaceParents.vue').default
let RappelSauvegarde: typeof import('../../src/composants/RappelSauvegarde.vue').default
let recharger: ReturnType<typeof vi.fn>
let ecran: VueWrapper
let bus: EventTarget

const enBase = (): Configuration => etatBase.stores.get('config')!.get('configuration') as Configuration
const mot = (c: Configuration, id: string) => c.contextes.flatMap((x) => x.pages).flatMap((p) => p.buttons).find((b) => b.id === id)!

/** Une porte : l'écriture reste en l'air jusqu'à `ouvrir()`. */
function porte() {
  let ouvrir!: () => void
  const attente = new Promise<void>((suite) => (ouvrir = suite))
  return { attente, ouvrir }
}

beforeEach(async () => {
  vi.resetModules()
  App = (await import('../../src/App.vue')).default
  VerrouParents = (await import('../../src/composants/VerrouParents.vue')).default
  EspaceParents = (await import('../../src/composants/EspaceParents.vue')).default
  RappelSauvegarde = (await import('../../src/composants/RappelSauvegarde.vue')).default
  AudioFactice.reinitialiser()
  vi.stubGlobal('Audio', AudioFactice)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  Object.defineProperty(navigator, 'wakeLock', { value: { request: vi.fn().mockResolvedValue({ release: vi.fn() }) }, configurable: true })
  bus = new EventTarget()
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { controller: {}, addEventListener: (n: string, e: EventListener) => bus.addEventListener(n, e), getRegistration: async () => null },
    configurable: true,
  })
  recharger = vi.fn()
  Object.defineProperty(window, 'location', { value: { ...window.location, reload: recharger }, configurable: true })
  etatBase.version = 0
  etatBase.stores = new Map()
  etatBase.panne = false
  etatBase.panneSur = undefined
  etatBase.retenirSur = undefined
})

afterEach(() => {
  ecran?.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function monterChezLesParents(): Promise<EspaceParentsEmetteur> {
  ecran = mount(App)
  await vi.waitFor(() => expect(ecran.find('[data-case]').exists()).toBe(true))
  ecran.findComponent(VerrouParents).vm.$emit('ouvrir')
  await vi.waitFor(() => expect(ecran.find('[data-espace-parents]').exists()).toBe(true))
  const espace = ecran.findComponent(EspaceParents)
  return (nom, ...arguments_) => espace.vm.$emit(nom, ...arguments_)
}
type EspaceParentsEmetteur = (nom: string, ...arguments_: unknown[]) => void

async function jusquAuBout() {
  await vi.waitFor(() => expect(etatBase.transactionsOuvertes ?? 0).toBe(0))
  await new Promise((suite) => setTimeout(suite, 0))
}

describe('un geste fait pendant une écriture avec médias', () => {
  it('une photo puis une bascule : la dernière configuration écrite porte les deux', async () => {
    const emettre = await monterChezLesParents()
    const lokiAvant = mot(enBase(), 'loki').hidden
    const verrou = porte()
    etatBase.retenirSur = (magasin, operation) => (magasin === 'images' && operation === 'put' ? verrou.attente : undefined)

    emettre('modifier', PLANCHE, 'maman', champs, photo, sansMedia)
    emettre('basculer', PLANCHE, 'loki')
    await new Promise((suite) => setTimeout(suite, 20))
    etatBase.retenirSur = undefined
    verrou.ouvrir()
    await vi.waitFor(() => expect(mot(enBase(), 'loki').hidden, 'la bascule a été perdue').toBe(!lokiAvant))
    await jusquAuBout()

    expect(mot(enBase(), 'maman').image_id, 'la photo de maman a été écrasée par la bascule').toBe('perso/maman')
    expect(mot(enBase(), 'loki').hidden).toBe(!lokiAvant)
    expect([...etatBase.stores.get('images')!.keys()]).toEqual(['maman'])
  })

  it('deux photos à la suite : les deux restent, chacune dans la configuration écrite en dernier', async () => {
    const emettre = await monterChezLesParents()
    const verrou = porte()
    etatBase.retenirSur = (magasin, operation) => (magasin === 'images' && operation === 'put' ? verrou.attente : undefined)

    emettre('modifier', PLANCHE, 'maman', champs, photo, sansMedia)
    emettre('modifier', PLANCHE, 'loki', { ...champs, label: 'loki', vocalization: 'loki' }, photo, sansMedia)
    await new Promise((suite) => setTimeout(suite, 20))
    etatBase.retenirSur = undefined
    verrou.ouvrir()
    await vi.waitFor(() => expect(mot(enBase(), 'loki').image_id).toBe('perso/loki'))
    await jusquAuBout()

    expect(mot(enBase(), 'maman').image_id, 'la première photo a été écrasée par la seconde').toBe('perso/maman')
    expect([...etatBase.stores.get('images')!.keys()].sort()).toEqual(['loki', 'maman'])
  })

  it('une restauration puis une bascule : la configuration restaurée porte la bascule', async () => {
    const emettre = await monterChezLesParents()
    const fichier = structuredClone(CONFIGURATION_DEMO)
    fichier.contextes[0]!.name = 'Chez nous'
    const lokiRestauree = mot(fichier, 'loki').hidden
    const verrou = porte()
    etatBase.retenirSur = (magasin, operation) => (magasin === 'images' && operation === 'clear' ? verrou.attente : undefined)

    emettre('restaurerSauvegarde', fichier, new Map())
    emettre('basculer', PLANCHE, 'loki')
    await new Promise((suite) => setTimeout(suite, 20))
    etatBase.retenirSur = undefined
    verrou.ouvrir()
    await vi.waitFor(() => expect(mot(enBase(), 'loki').hidden, 'la bascule a été perdue').toBe(!lokiRestauree))
    await jusquAuBout()

    expect(enBase().contextes[0]!.name, 'la restauration a été écrasée par la bascule').toBe('Chez nous')
  })

  it('un mot changé pendant la fabrication du fichier : le rappel de sauvegarde reste dû', async () => {
    const emettre = await monterChezLesParents()
    const espace = ecran.findComponent(EspaceParents)
    emettre('basculer', PLANCHE, 'loki')
    await jusquAuBout()
    const dansLeFichier = espace.props('configuration')
    emettre('basculer', PLANCHE, 'venum')
    emettre('sauvegarder', dansLeFichier)
    await jusquAuBout()
    expect(enBase().reglages.modifieDepuisSauvegarde, 'un changement absent du fichier passe pour sauvegardé').toBe(true)

    emettre('sauvegarder', espace.props('configuration'))
    await jusquAuBout()
    expect(enBase().reglages.modifieDepuisSauvegarde).toBe(false)
  })

  it('un geste simple part tout de suite quand rien n attend : l écran change avant l écriture', async () => {
    const emettre = await monterChezLesParents()
    const lokiAvant = mot(enBase(), 'loki').hidden
    const verrou = porte()
    etatBase.retenirSur = (magasin, operation) => (magasin === 'config' && operation === 'get' ? verrou.attente : undefined)

    emettre('basculer', PLANCHE, 'loki')
    await ecran.vm.$nextTick()

    const affichee = ecran.findComponent(EspaceParents).props('configuration') as Configuration
    expect(mot(affichee, 'loki').hidden, 'la bascule a attendu le dépôt avant de se voir').toBe(!lokiAvant)
    await new Promise((suite) => setTimeout(suite, 20))
    etatBase.retenirSur = undefined
    verrou.ouvrir()
    await jusquAuBout()
  })

  it('une place pleine se dit avec ses mots, pas avec le message général', async () => {
    const emettre = await monterChezLesParents()
    etatBase.panneSur = (magasin, operation) =>
      magasin === 'config' && operation === 'put' ? Object.assign(new Error('plein'), { name: 'QuotaExceededError' }) : undefined

    emettre('basculer', PLANCHE, 'loki')

    await vi.waitFor(() => expect(ecran.find('[data-erreur-enregistrement]').exists()).toBe(true))
    expect(ecran.get('[data-erreur-enregistrement]').text()).toBe(
      "La tablette n'a plus de place : ce changement n'est pas enregistré. Supprimez des photos ou des applications de la tablette, puis refaites-le.",
    )
  })

  it('une photo refusée reste dite quand le geste qui attendait derrière réussit', async () => {
    const emettre = await monterChezLesParents()
    etatBase.panneSur = (magasin, operation) =>
      magasin === 'images' && operation === 'put' ? new DOMException('plein', 'QuotaExceededError') : undefined
    emettre('modifier', PLANCHE, 'maman', champs, photo, sansMedia)
    emettre('basculer', PLANCHE, 'loki')
    await jusquAuBout()
    expect(ecran.find('[data-erreur-enregistrement]').exists(), 'la photo perdue n est plus annoncée').toBe(true)

    emettre('basculer', PLANCHE, 'loki')
    await jusquAuBout()
    expect(ecran.find('[data-erreur-enregistrement]').exists(), 'un message déjà lu reste après un succès').toBe(false)
  })

  it('un geste qui échoue ne casse pas la chaîne', async () => {
    const emettre = await monterChezLesParents()
    const lokiAvant = mot(enBase(), 'loki').hidden
    let refus = 2
    etatBase.panneSur = (magasin, operation) =>
      magasin === 'config' && operation === 'put' && refus-- > 0 ? new Error('refusé') : undefined

    emettre('modifier', PLANCHE, 'maman', champs, photo, sansMedia)
    emettre('basculer', PLANCHE, 'loki')

    await vi.waitFor(() => expect(mot(enBase(), 'loki').hidden, 'le geste suivant a été perdu avec le premier').toBe(!lokiAvant))
    expect(mot(enBase(), 'maman').image_id, 'la photo refusée est restée dans la configuration').not.toBe('perso/maman')
  })

  it('pendant une restauration, l espace parents est inerte et un message le dit hors de la zone inerte', async () => {
    const emettre = await monterChezLesParents()
    const verrou = porte()
    etatBase.retenirSur = (magasin, operation) => (magasin === 'images' && operation === 'clear' ? verrou.attente : undefined)

    emettre('restaurerSauvegarde', CONFIGURATION_DEMO, new Map())
    await ecran.vm.$nextTick()

    expect(ecran.get('[data-espace-parents]').attributes('inert'), 'l espace parents reste utilisable pendant la restauration').toBeDefined()
    const message = ecran.get('[data-remplacement-en-cours]')
    expect(message.attributes('role')).toBe('status')
    expect(message.text()).toBe("Enregistrement en cours. Ne fermez pas l'application.")
    expect(message.element.closest('[inert]'), 'le message est dans la zone inerte').toBeNull()
    await new Promise((suite) => setTimeout(suite, 20))
    etatBase.retenirSur = undefined
    verrou.ouvrir()
    await vi.waitFor(() => expect(ecran.find('[data-remplacement-en-cours]').exists()).toBe(false))
  })
})

describe('le rechargement attend les écritures', () => {
  it('une version prête et le retour chez l enfant pendant une écriture : aucun rechargement avant sa fin', async () => {
    const emettre = await monterChezLesParents()
    const verrou = porte()
    etatBase.retenirSur = (magasin, operation) => (magasin === 'images' && operation === 'put' ? verrou.attente : undefined)

    emettre('modifier', PLANCHE, 'maman', champs, photo, sansMedia)
    bus.dispatchEvent(new Event('controllerchange'))
    emettre('fermer')
    await ecran.vm.$nextTick()

    expect(ecran.find('[data-ecran]').exists(), 'le parent est resté chez les parents').toBe(true)
    expect(recharger, 'la page s est rechargée au milieu de l écriture').not.toHaveBeenCalled()
    await new Promise((suite) => setTimeout(suite, 20))
    etatBase.retenirSur = undefined
    verrou.ouvrir()
    await vi.waitFor(() => expect(recharger).toHaveBeenCalledTimes(1))
    expect(enBase().contextes[0]!.pages[0]!.buttons.find((b) => b.id === 'maman')!.image_id).toBe('perso/maman')
  })

  it('une autre page qui veut la version suivante : cette page se recharge dès qu elle est au repos', async () => {
    ecran = mount(App)
    await vi.waitFor(() => expect(ecran.find('[data-case]').exists()).toBe(true))

    etatBase.rappels!.blocking!()

    await vi.waitFor(() => expect(recharger).toHaveBeenCalledTimes(1))
  })
})

describe('tout effacer qui échoue', () => {
  it('l écran ne montre pas la démo et le parent lit l erreur', async () => {
    etatBase.version = 5
    const famille = structuredClone(CONFIGURATION_DEMO)
    famille.contextes[0]!.name = 'Chez nous'
    etatBase.stores = new Map([
      ['config', new Map<string, unknown>([['configuration', famille], ['version', 1]])],
      ['images', new Map()], ['sons', new Map()], ['journal', new Map()],
    ])
    const emettre = await monterChezLesParents()
    etatBase.panneSur = (magasin, operation) => (magasin === 'images' && operation === 'clear' ? new Error('refusé') : undefined)

    emettre('toutEffacer')

    await vi.waitFor(() => expect(ecran.find('[data-erreur-enregistrement]').exists(), 'l échec n est pas dit').toBe(true))
    const affichee = ecran.findComponent(EspaceParents).props('configuration') as Configuration
    expect(affichee.contextes[0]!.name, 'l écran montre la démo alors que rien n a été effacé').toBe('Chez nous')
  })
})

describe('une base qui ne répond plus', () => {
  it('un geste sans réponse au bout du délai : bandeau, gestes suivants refusés, et la page peut se recharger', async () => {
    const emettre = await monterChezLesParents()
    vi.useFakeTimers()
    const jamais = new Promise<void>(() => undefined)
    etatBase.retenirSur = (magasin, operation) => (magasin === 'config' && operation === 'get' ? jamais : undefined)

    emettre('basculer', PLANCHE, 'loki')
    await vi.advanceTimersByTimeAsync(14_999)
    expect(ecran.find('[data-depot-illisible]').exists(), 'déclaré sans réponse trop tôt').toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await ecran.vm.$nextTick()

    expect(ecran.find('[data-depot-illisible]').exists()).toBe(true)
    expect(ecran.get('[data-erreur-enregistrement]').text()).toContain('ne répond plus')
    const avant = ecran.findComponent(EspaceParents).props('configuration')
    emettre('basculer', PLANCHE, 'venum')
    await ecran.vm.$nextTick()
    expect(ecran.findComponent(EspaceParents).props('configuration'), 'un geste a été affiché sur une base sans réponse').toBe(avant)
    expect(ecran.get('[data-erreur-enregistrement]').text()).toContain('pas à ouvrir')
    // plus rien ne compte comme écriture en cours : la page se recharge au réveil
    emettre('fermer')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(recharger).toHaveBeenCalledTimes(1)
    expect(ecran.findComponent(RappelSauvegarde).exists(), 'le rappel de sauvegarde s est ouvert sur une base illisible').toBe(false)
  })

  it('une réponse tardive ne rétablit rien et ne lève rien', async () => {
    const emettre = await monterChezLesParents()
    vi.useFakeTimers()
    const verrou = porte()
    etatBase.retenirSur = (magasin, operation) => (magasin === 'config' && operation === 'get' ? verrou.attente : undefined)
    emettre('basculer', PLANCHE, 'loki')
    await vi.advanceTimersByTimeAsync(15_000)
    etatBase.retenirSur = undefined
    const avant = structuredClone(enBase())

    verrou.ouvrir()
    await vi.advanceTimersByTimeAsync(10)
    expect(enBase(), 'le geste annoncé perdu a été écrit').toEqual(avant)

    expect(ecran.find('[data-depot-illisible]').exists(), 'la réponse tardive a effacé le bandeau').toBe(true)
  })

  it('une restauration demandée derrière un geste muet rend la main au parent', async () => {
    const emettre = await monterChezLesParents()
    vi.useFakeTimers()
    etatBase.retenirSur = (magasin, operation) => (magasin === 'config' && operation === 'get' ? new Promise<void>(() => undefined) : undefined)
    emettre('basculer', PLANCHE, 'loki')
    emettre('toutEffacer')
    await vi.advanceTimersByTimeAsync(15_000)
    await ecran.vm.$nextTick()

    expect(ecran.get('[data-espace-parents]').attributes('inert'), 'l espace parents reste figé').toBeUndefined()
    expect(ecran.find('[data-depot-illisible]').exists()).toBe(true)
  })

  it('au démarrage, une première lecture sans réponse montre la démo et le bandeau', async () => {
    vi.useFakeTimers()
    etatBase.retenirSur = (magasin, operation) => (magasin === 'config' && operation === 'get' ? new Promise<void>(() => undefined) : undefined)
    ecran = mount(App)

    await vi.advanceTimersByTimeAsync(15_000)
    await ecran.vm.$nextTick()

    expect(ecran.find('[data-case]').exists(), 'l écran reste vide').toBe(true)
    ecran.findComponent(VerrouParents).vm.$emit('ouvrir')
    await ecran.vm.$nextTick()
    expect(ecran.find('[data-depot-illisible]').exists()).toBe(true)
  })
})

it('une voix de la famille réenregistrée remplace celle qui était gardée prête', async () => {
  const adresses = new Map<Blob, string>()
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
    const adresse = `blob:${adresses.size}`
    adresses.set(b as Blob, adresse)
    return adresse
  })
  const prete = (blob: Blob) => AudioFactice.creees.find((a) => a.src === adresses.get(blob))
  const voix = (texte: string) => ({ statut: 'nouveau', blob: new Blob([texte]) }) as const
  const [premiere, seconde] = [voix('premiere'), voix('seconde !')]

  const emettre = await monterChezLesParents()
  for (const choix of [premiere, seconde]) {
    emettre('modifier', PLANCHE, 'maman', champs, sansMedia, choix)
    await vi.waitFor(() => expect(prete(choix.blob), 'la voix enregistrée n est pas gardée prête').toBeDefined())
  }
  expect(prete(premiere.blob), 'l ancienne voix reste prête à parler').toBeUndefined()
})

it('au lancement, la voix de la famille est prête et part sans relire la base', async () => {
  const emettre = await monterChezLesParents()
  emettre('modifier', PLANCHE, 'maman', champs, sansMedia, { statut: 'nouveau', blob: new Blob(['voix']) })
  await vi.waitFor(() => expect(mot(enBase(), 'maman').sound_id).toContain('perso/'))
  ecran.unmount()
  AudioFactice.reinitialiser()
  ecran = mount(App, { attachTo: document.body })
  await vi.waitFor(() => expect(AudioFactice.creees.some((a) => a.src.startsWith('blob:'))).toBe(true))
  await vi.waitFor(() => expect(ecran.find('[data-case="maman"]').exists()).toBe(true))
  etatBase.panneSur = (magasin) => (magasin === 'sons' ? new Error('base relue') : undefined)
  await ecran.find('[data-case="maman"]').trigger('click')
  expect(AudioFactice.creees.filter((a) => !a.paused).map((a) => a.src.slice(0, 5))).toEqual(['blob:'])
  etatBase.panneSur = undefined
})
