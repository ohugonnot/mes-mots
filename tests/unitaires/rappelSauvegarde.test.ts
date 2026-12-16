import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import RappelSauvegarde from '../../src/composants/RappelSauvegarde.vue'
import { CONFIGURATION_DEMO } from '../../src/domaine/plancheDemo'
import { toutesLesPlanches } from '../../src/domaine/planche'

describe('RappelSauvegarde', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('dit combien de mots contient la configuration actuelle', () => {
    const total = toutesLesPlanches(CONFIGURATION_DEMO).flatMap((p) => p.buttons).length
    const ecran = mount(RappelSauvegarde, { props: { configuration: CONFIGURATION_DEMO } })

    expect(ecran.get('[data-rappel-texte]').text()).toContain(String(total))
  })

  it('Plus tard émet plusTard sans avoir rien téléchargé', async () => {
    const ecran = mount(RappelSauvegarde, { props: { configuration: CONFIGURATION_DEMO } })

    await ecran.get('[data-plus-tard]').trigger('click')

    expect(ecran.emitted('plusTard')).toHaveLength(1)
    expect(ecran.emitted('sauvegarder')).toBeUndefined()
  })

  it('un fichier partiel se dit et n émet rien : le rappel doit revenir', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })))
    const ecran = mount(RappelSauvegarde, { props: { configuration: CONFIGURATION_DEMO } })

    await ecran.get('[data-sauvegarder-rappel]').trigger('click')
    await flushPromises()

    expect(ecran.find('[data-rappel-partielle]').exists()).toBe(true)
    expect(ecran.emitted('sauvegarder')).toBeUndefined()
  })

  it('Enregistrer une sauvegarde émet la configuration mise dans le fichier', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => ({
        ok: true,
        status: 200,
        headers: { get: () => (url.includes('/sons/') ? 'audio/mpeg' : 'image/svg+xml') },
        arrayBuffer: async () => new ArrayBuffer(2),
      })),
    )
    const ecran = mount(RappelSauvegarde, { props: { configuration: CONFIGURATION_DEMO } })

    await ecran.get('[data-sauvegarder-rappel]').trigger('click')
    await flushPromises()

    expect(ecran.emitted('sauvegarder')![0]![0]).toEqual(CONFIGURATION_DEMO)
  })
})
