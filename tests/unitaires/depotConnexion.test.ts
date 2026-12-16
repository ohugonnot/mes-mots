import { describe, it, expect, vi, beforeEach } from 'vitest'
import { openDBFactice, type EtatBaseFactice } from './idbFactice'

/**
 * La connexion à IndexedDB est gardée en mémoire pour raccourcir la fenêtre pendant
 * laquelle un onglet fermé aussitôt perd une modification. Le prix de cette optimisation,
 * signalé par le radar : une promesse rejetée retenue condamnerait toute la session, alors
 * qu'avant, chaque écriture rouvrant, un échec passager ne coûtait qu'une écriture.
 * Ces tests vivent à part parce qu'ils remplacent le module `idb` en entier.
 */
const ouvertures = vi.hoisted(() => ({ appels: 0, echecsRestants: 0 }))
const etatBase = vi.hoisted(() => ({ version: 5, stores: new Map<string, Map<string, unknown>>(), panne: false })) as EtatBaseFactice

vi.mock('idb', () => ({
  openDB: (...arguments_: Parameters<ReturnType<typeof openDBFactice>>) => {
    ouvertures.appels += 1
    if (ouvertures.echecsRestants > 0) {
      ouvertures.echecsRestants -= 1
      return Promise.reject(new Error('stockage indisponible'))
    }
    return openDBFactice(etatBase)(...arguments_)
  },
}))

describe('connexion au dépôt', () => {
  beforeEach(async () => {
    ouvertures.appels = 0
    ouvertures.echecsRestants = 0
    etatBase.stores = new Map([['config', new Map()]])
    vi.resetModules()
  })

  async function depotLu() {
    const depot = await import('../../src/domaine/depot')
    const { CONFIGURATION_DEMO } = await import('../../src/domaine/plancheDemo')
    await depot.chargerConfiguration(CONFIGURATION_DEMO)
    return { ...depot, CONFIGURATION_DEMO }
  }

  it('ne rouvre pas la base à chaque écriture', async () => {
    const { enregistrerConfiguration, CONFIGURATION_DEMO } = await depotLu()

    await enregistrerConfiguration(CONFIGURATION_DEMO)
    await enregistrerConfiguration(CONFIGURATION_DEMO)
    await enregistrerConfiguration(CONFIGURATION_DEMO)

    expect(ouvertures.appels).toBe(1)
  })

  it('repart à neuf après une ouverture ratée, au lieu de condamner la session', async () => {
    const { enregistrerConfiguration, CONFIGURATION_DEMO } = await depotLu()
    // le navigateur coupe la connexion ; l'écriture qui suit ouvre deux fois (la reprise
    // comprise) : on fait échouer les deux, puis une troisième ouverture, celle de la
    // tentative suivante, avant que la reprise de celle-ci ne réussisse
    etatBase.rappels!.terminated!()
    ouvertures.echecsRestants = 3

    await expect(enregistrerConfiguration(CONFIGURATION_DEMO)).rejects.toThrow()
    // la tentative suivante doit rouvrir elle-même : resservir la promesse rejetée
    // consommerait sa reprise sans ouvrir à neuf, et l'échec se répéterait
    await expect(enregistrerConfiguration(CONFIGURATION_DEMO)).resolves.toBeUndefined()
    expect(ouvertures.appels).toBe(5)
  })
})
