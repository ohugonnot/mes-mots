import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { openDBFactice, type EtatBaseFactice } from './idbFactice'
import { CONFIGURATION_DEMO } from '../../src/domaine/plancheDemo'
import { AudioFactice } from './audioFactice'

/** Une mise à jour recharge la page : jamais devant quelqu'un qui s'en sert, au doigt ou au contacteur. */
const etatBase = vi.hoisted(() => ({ version: 0, stores: new Map<string, Map<string, unknown>>(), panne: false })) as EtatBaseFactice
vi.mock('idb', () => ({ openDB: openDBFactice(etatBase) }))


/** Modules neufs à chaque test : le dépôt garde sa connexion et son numéro d'écriture. */
let App: typeof import('../../src/App.vue').default
let VerrouParents: typeof import('../../src/composants/VerrouParents.vue').default
let EspaceParents: typeof import('../../src/composants/EspaceParents.vue').default
let recharger: ReturnType<typeof vi.fn>
let ecran: VueWrapper
let bus: EventTarget

beforeEach(async () => {
  vi.resetModules()
  App = (await import('../../src/App.vue')).default
  VerrouParents = (await import('../../src/composants/VerrouParents.vue')).default
  EspaceParents = (await import('../../src/composants/EspaceParents.vue')).default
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
  sessionStorage.clear()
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

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Chez l'enfant, appli démarrée sur la base de la famille. */
async function enfant(prep?: (c: any) => void, avant?: () => void) {
  const c: any = structuredClone(CONFIGURATION_DEMO); prep?.(c)
  etatBase.version = 5
  etatBase.stores = new Map([['config', new Map<string, unknown>([['configuration', c], ['version', 3]])], ['images', new Map()], ['sons', new Map()], ['journal', new Map()]]) as any
  avant?.()
  ecran = mount(App, { attachTo: document.body })
  await vi.waitFor(() => expect(ecran.find('[data-case]').exists()).toBe(true))
  await pause(20)
  return c
}
const clavier = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }))
const finir = () => AudioFactice.creees.forEach((a: any) => a.onended?.())
const maj = () => bus.dispatchEvent(new Event('controllerchange'))


const doigt = (el: Element) => ['pointerdown', 'pointerup'].forEach((t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1 })))
const CONTEXTES = CONFIGURATION_DEMO.contextes

it('entre deux demandes, la mise à jour attend trente secondes sans geste', async () => {
  await enfant()
  vi.useFakeTimers()
  doigt(ecran.findAll('[data-case]')[0]!.element)
  finir()
  maj()
  await vi.advanceTimersByTimeAsync(29_000)
  expect(recharger, 'la page recharge dès la fin du mot, sous les doigts de l enfant').not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(2_000)
  expect(recharger).toHaveBeenCalledTimes(1)
})

it('tant que personne n a rien touché, la mise à jour passe tout de suite', async () => {
  await enfant()
  maj()
  await vi.waitFor(() => expect(recharger).toHaveBeenCalledTimes(1))
})

it('au contacteur, chaque appui compte comme un geste : la phrase en cours n est pas coupée', async () => {
  await enfant((c) => (c.reglages.enchainement = true))
  ecran.unmount()
  vi.useFakeTimers()
  ecran = mount(App, { attachTo: document.body })
  await vi.advanceTimersByTimeAsync(50)
  const cases = ecran.findAll('[data-case]')
  for (let appui = 0; appui < 7; appui++) {
    await vi.advanceTimersByTimeAsync(30_000)
    clavier(cases[appui % 4]!.element)
    await vi.advanceTimersByTimeAsync(10)
    finir()
  }
  maj()
  await vi.advanceTimersByTimeAsync(10)
  expect(recharger).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(3 * 60_000)
  expect(recharger).toHaveBeenCalledTimes(1)
})

it('Entrée maintenue ne redit pas le mot en boucle', async () => {
  await enfant()
  const touche = (repeat: boolean) => {
    const evenement = new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true })
    ecran.findAll('[data-case]')[0]!.element.dispatchEvent(evenement)
    return evenement.defaultPrevented
  }
  expect(touche(false), 'le premier appui doit parler').toBe(false)
  expect(touche(true)).toBe(true)
})

it('après une mise à jour, le retour automatique ramène l enfant à sa planche de départ', async () => {
  await enfant((c) => {
    c.reglages.retourAutomatique = true
    for (const contexte of c.contextes) for (const page of contexte.pages) for (const b of page.buttons) b.hidden = false
  })
  const actif = () => ecran.findAllComponents({ name: 'BoutonContexte' }).find((b) => b.props('actif'))?.props('contexte').id
  ecran.unmount()
  vi.useFakeTimers()
  sessionStorage.setItem('mes-mots:reprise', JSON.stringify({ phrase: [], idContexte: CONTEXTES[1]!.id, idPage: null }))
  ecran = mount(App, { attachTo: document.body })
  await vi.advanceTimersByTimeAsync(100)
  expect(actif()).toBe(CONTEXTES[1]!.id)
  await vi.advanceTimersByTimeAsync(10 * 60_000)
  expect(actif()).toBe(CONTEXTES[0]!.id)
})

describe('une voix de la famille lente à venir de la base', () => {
  const dites: string[] = []
  const avecVoix = () =>
    enfant(
      (c) => (c.contextes[0].pages[0].buttons.find((b: any) => b.id === 'boire').sound_id = 'perso/boire'),
      () => etatBase.stores.get('sons')!.set('boire', new Blob(['v'])),
    )
  beforeEach(() => {
    // page pas encore servie hors ligne : la voix n'est pas gardée prête, elle se lit à l'appui
    Object.defineProperty(navigator.serviceWorker, 'controller', { value: null, configurable: true })
    dites.length = 0
    vi.stubGlobal('speechSynthesis', { speak: (u: any) => dites.push(u.text), cancel: () => undefined, getVoices: () => [] })
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} })
  })

  it('base muette : la tablette dit le mot elle-même après deux secondes', async () => {
    await avecVoix()
    vi.useFakeTimers()
    etatBase.retenirSur = () => new Promise<void>(() => undefined)
    clavier(ecran.get('[data-case="boire"]').element)
    await vi.advanceTimersByTimeAsync(2100)
    expect(dites).toHaveLength(1)
  })

  it('le mot d avant, encore en train de parler, ne remplit pas le texte du suivant', async () => {
    await avecVoix()
    clavier(ecran.get('[data-case="maman"]').element)
    const maman = AudioFactice.creees.at(-1)!
    etatBase.retenirSur = () => new Promise<void>(() => undefined)
    clavier(ecran.get('[data-case="boire"]').element)
    maman.onplaying?.()
    await pause(20)
    expect(ecran.get('[data-phrase-dite]').classes()).toEqual(['dite'])
  })

  it('le dernier mot touché parle, même si la voix du premier arrive ensuite', async () => {
    await avecVoix()
    clavier(ecran.get('[data-case="boire"]').element)
    clavier(ecran.get('[data-case="maman"]').element)
    await pause(50)
    expect(AudioFactice.lectures, 'BOIRE a coupé MAMAN').toEqual(['/sons/maman.mp3'])
  })
})

it('une restauration que la base n achève jamais finit par proposer de recharger', async () => {
  const emettre = await monterChezLesParents()
  vi.useFakeTimers()
  etatBase.retenirSur = () => new Promise<void>(() => undefined)
  emettre('restaurerSauvegarde', CONFIGURATION_DEMO, new Map())
  await vi.advanceTimersByTimeAsync(60_000)
  expect(ecran.find('[data-recharger-bloque]').exists(), 'une longue restauration normale ne doit pas inviter à l interrompre').toBe(false)
  await vi.advanceTimersByTimeAsync(61_000)
  await ecran.get('[data-recharger-bloque]').trigger('click')
  expect(recharger).toHaveBeenCalledTimes(1)
})
