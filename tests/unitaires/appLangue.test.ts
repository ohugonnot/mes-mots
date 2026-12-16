import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { openDBFactice, type EtatBaseFactice } from './idbFactice'
import { graineDe } from '../../src/domaine/langues'
import type { Configuration } from '../../src/domaine/planche'
import { AudioFactice } from './audioFactice'

const etatBase = vi.hoisted(() => ({ version: 0, stores: new Map<string, Map<string, unknown>>(), panne: false })) as EtatBaseFactice
vi.mock('idb', () => ({ openDB: openDBFactice(etatBase) }))

let App: typeof import('../../src/App.vue').default
let VerrouParents: typeof import('../../src/composants/VerrouParents.vue').default
let EspaceParents: typeof import('../../src/composants/EspaceParents.vue').default
let ecran: VueWrapper
let dites: { lang: string; text: string; onend?: () => void }[]

beforeEach(async () => {
  vi.resetModules()
  App = (await import('../../src/App.vue')).default
  VerrouParents = (await import('../../src/composants/VerrouParents.vue')).default
  EspaceParents = (await import('../../src/composants/EspaceParents.vue')).default
  vi.stubGlobal('Audio', AudioFactice)
  dites = []
  vi.stubGlobal('speechSynthesis', { speak: (p: { lang: string; text: string }) => dites.push(p), cancel: () => {}, getVoices: () => [{ lang: 'fr-FR' }] })
  vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; constructor(public text: string) {} })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  etatBase.version = 0
  etatBase.stores = new Map()
  etatBase.panneSur = undefined
  etatBase.retenirSur = undefined
})
afterEach(() => {
  ecran?.unmount()
  Reflect.deleteProperty(navigator, 'serviceWorker')
  Object.defineProperty(navigator, 'languages', { value: ['fr-FR', 'fr'], configurable: true })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const enregistree = () => etatBase.stores.get('config')?.get('configuration') as Configuration

async function ouvrir(): Promise<void> {
  ecran = mount(App, { attachTo: document.body })
  await vi.waitFor(() => expect(ecran.find('[data-case="boire"]').exists()).toBe(true), { timeout: 4000 })
}
async function chezLesParents(): Promise<(nom: string, ...valeurs: unknown[]) => void> {
  ecran.findComponent(VerrouParents).vm.$emit('ouvrir')
  await vi.waitFor(() => expect(ecran.find('[data-espace-parents]').exists()).toBe(true))
  const espace = ecran.findComponent(EspaceParents)
  return (nom, ...valeurs) => espace.vm.$emit(nom, ...valeurs)
}

describe('sur un appareil en anglais', () => {
  beforeEach(() => Object.defineProperty(navigator, 'languages', { value: ['en-GB'], configurable: true }))

  it('le premier lancement pose les mots anglais, et la voix est demandée en anglais', async () => {
    await ouvrir()
    expect(enregistree().barre.locale).toBe('en')
    await ecran.find('[data-case="boire"]').trigger('click')
    expect(dites.map(({ lang, text }) => [lang, text])).toEqual([['en-US', 'Drink']])
  })

  it('restaurer un fichier français ramène ses mots, pas sa langue', async () => {
    await ouvrir()
    const dire = await chezLesParents()
    dire('restaurerSauvegarde', structuredClone(graineDe('fr')), new Map())
    await vi.waitFor(() => expect(enregistree().barre.locale).toBe('fr'))
    expect(enregistree().reglages.langue).toBe('en')
  })

  it('tout effacer repart des mots anglais', async () => {
    await ouvrir()
    const dire = await chezLesParents()
    dire('basculer', 'maison', 'boire')
    await vi.waitFor(() => expect(JSON.stringify(enregistree())).toContain('"modifieDepuisSauvegarde":true'))
    dire('toutEffacer')
    await vi.waitFor(() => expect(enregistree()).toEqual(graineDe('en')))
  })
})

it('une tablette déjà en service garde ses mots français, même si son navigateur est en anglais', async () => {
  await ouvrir()
  const avant = structuredClone(enregistree())
  expect(avant.reglages.langue).toBeUndefined()
  ecran.unmount()
  localStorage.clear()
  Object.defineProperty(navigator, 'languages', { value: ['en-GB'], configurable: true })

  ecran = mount(App)
  await vi.waitFor(() => expect(ecran.find('[data-case="boire"]').text()).toContain('BOIRE'))
  expect(document.documentElement.lang).toBe('fr')
  expect(enregistree()).toEqual(avant)
})

it('une planche nouvelle arrive dans la langue des mots, même si les parents lisent l anglais', async () => {
  await ouvrir()
  const { ext_mesmots_livraisons: _jamaisNotees, ...depart } = structuredClone(enregistree())
  etatBase.stores.get('config')!.set('configuration', {
    ...depart,
    contextes: depart.contextes.filter((contexte) => contexte.id !== 'douleur'),
    reglages: { ...depart.reglages, langue: 'en' },
  })
  ecran.unmount()

  await ouvrir()
  await vi.waitFor(() => expect(enregistree().contextes.map((c) => c.name)).toEqual(['Maison', 'Extérieur', "J'ai mal"]))
})

it('changer de langue relit la voix de la tablette, et vide la phrase de l enfant', async () => {
  await ouvrir()
  await ecran.find('[data-case="boire"]').trigger('click')
  expect(ecran.find('[data-phrase-dite]').text()).toBe('Boire')
  const dire = await chezLesParents()
  await vi.waitFor(() => expect(ecran.find('[data-voix-francaise]').text()).toContain('la voix française de cette tablette'))

  dire('reglerLangue', 'en')

  await vi.waitFor(() => expect(ecran.find('[data-voix-francaise]').text()).toContain('This tablet has no English voice'))
  dire('fermer')
  await vi.waitFor(() => expect(ecran.find('[data-rappel-sauvegarde], [data-ecran]').exists()).toBe(true))
  if (ecran.find('[data-plus-tard]').exists()) await ecran.find('[data-plus-tard]').trigger('click')
  expect(ecran.find('[data-case="boire"]').text()).toContain('DRINK')
  expect(ecran.find('[data-phrase-dite]').text()).toBe('')
})

it('une base qui ne s ouvre plus laisse à l enfant ses mots français sous des parents anglais', async () => {
  await ouvrir()
  ;(await chezLesParents())('basculer', 'maison', 'papa')
  await vi.waitFor(() => expect(ecran.find('[data-case-parent="papa"]').attributes('data-etat')).toBe('masqué'))
  ecran.findComponent(EspaceParents).vm.$emit('reglerLangue', 'en')
  await vi.waitFor(() => expect(enregistree().reglages.langue).toBe('en'))
  ecran.unmount()
  etatBase.panneSur = (magasin, operation) => (magasin === 'config' && operation === 'get' ? new Error('illisible') : undefined)

  await ouvrir()
  expect(ecran.find('[data-case="boire"]').text()).toContain('BOIRE')
  expect(document.documentElement.lang).toBe('en')
})

it('un mot touché pendant la relecture de la phrase la coupe et se dit', async () => {
  await ouvrir()
  const avec = structuredClone(enregistree())
  avec.reglages.enchainement = true
  for (const bouton of avec.contextes[0]!.pages[0]!.buttons) delete bouton.sound_id
  avec.contextes[0]!.pages[0]!.buttons.find((b) => b.id === 'boire')!.sound_id = 'perso/boire'
  etatBase.stores.get('config')!.set('configuration', avec)
  ecran.unmount()
  let rendreLaVoix: (() => void) | undefined
  etatBase.retenirSur = (magasin, operation) => (magasin === 'sons' && operation === 'get' ? new Promise<void>((ok) => (rendreLaVoix = ok)) : undefined)

  await ouvrir()
  for (const id of ['maman', 'papa', 'moi']) await ecran.find(`[data-case="${id}"]`).trigger('click')
  dites = []
  await ecran.find('[data-mots-poses]').trigger('click')
  expect(dites.map((d) => d.text)).toEqual(['Maman'])
  await ecran.find('[data-case="boire"]').trigger('click')
  await vi.waitFor(() => expect(rendreLaVoix).toBeDefined())
  dites[0]!.onend?.()
  rendreLaVoix!()

  await vi.waitFor(() => expect(dites.map((d) => d.text)).toEqual(['Maman', 'Boire']))
})

function serviceWorkerAuxCommandes(controller: object | null) {
  const value = { controller, addEventListener: () => {}, getRegistration: async () => null }
  Object.defineProperty(navigator, 'serviceWorker', { value, configurable: true })
  return value
}
const enPanne = (magasin: string, operation: string) =>
  magasin === 'config' && operation === 'get' ? new Error('illisible') : undefined
const retenues = () => ['mes-mots:langue', 'mes-mots:langue-des-mots'].map((cle) => localStorage.getItem(cle))

it('une base non lue ne fait rien retenir, la restauration qui la répare retient les deux langues', async () => {
  serviceWorkerAuxCommandes({})
  etatBase.panneSur = enPanne
  await ouvrir()
  expect(ecran.find('[data-case="boire"]').text()).toContain('BOIRE')
  expect(retenues()).toEqual([null, null])

  const dire = await chezLesParents()
  etatBase.panneSur = undefined
  dire('restaurerSauvegarde', structuredClone(graineDe('en')), new Map())
  await vi.waitFor(() => expect(enregistree()?.barre.locale).toBe('en'))
  await vi.waitFor(() => expect(retenues()).toEqual(['fr', 'en']))
})

it('un appareil anglais neuf garde ses mots anglais quand le service worker arrive pendant la panne', async () => {
  Object.defineProperty(navigator, 'languages', { value: ['en-GB'], configurable: true })
  const serviceWorker = serviceWorkerAuxCommandes(null)
  etatBase.panneSur = (magasin, operation) => {
    serviceWorker.controller = {}
    return enPanne(magasin, operation)
  }
  await ouvrir()
  expect(ecran.find('[data-case="boire"]').text()).toContain('DRINK')
  expect(retenues()).toEqual(['en', 'en'])
})

it('une page anglaise ajoutée à une tablette française se lit en anglais', async () => {
  await ouvrir()
  const avec = structuredClone(enregistree())
  const page = avec.contextes[0]!.pages[0]!
  page.locale = 'en'
  for (const bouton of page.buttons) delete bouton.sound_id
  etatBase.stores.get('config')!.set('configuration', avec)
  ecran.unmount()

  await ouvrir()
  await ecran.find('[data-case="boire"]').trigger('click')
  expect(dites.map((d) => d.lang)).toEqual(['en-US'])
})

it('la relecture passe d une voix de la famille au mot suivant', async () => {
  await ouvrir()
  const avec = structuredClone(enregistree())
  avec.reglages.enchainement = true
  const boutons = avec.contextes[0]!.pages[0]!.buttons
  for (const bouton of boutons) delete bouton.sound_id
  boutons.find((b) => b.id === 'maman')!.sound_id = 'perso/maman'
  etatBase.stores.get('config')!.set('configuration', avec)
  etatBase.stores.get('sons')!.set('maman', new Blob(['voix']))
  ecran.unmount()

  await ouvrir()
  for (const id of ['maman', 'papa']) await ecran.find(`[data-case="${id}"]`).trigger('click')
  dites = []
  AudioFactice.reinitialiser()
  await ecran.find('[data-mots-poses]').trigger('click')
  await vi.waitFor(() => expect(AudioFactice.lectures).toHaveLength(1))
  AudioFactice.creees.at(-1)!.onended?.()
  expect(dites.map((d) => d.text)).toEqual(['Papa'])
})
