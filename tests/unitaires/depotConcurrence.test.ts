import { describe, it, expect, vi, beforeEach } from 'vitest'
import { openDBFactice } from './idbFactice'

/**
 * D15 : deux onglets ouverts sur la même tablette partaient chacun de leur copie en
 * mémoire, et le second écrasait le travail du premier sans que rien ne le dise. Le numéro
 * d'écriture est lu et reposé dans la même transaction : c'est elle qui garantit qu'aucun
 * autre onglet ne se glisse entre les deux.
 */
const etatBase = vi.hoisted(() => ({ version: 5, stores: new Map<string, Map<string, unknown>>(), panne: false }))

vi.mock('idb', () => ({ openDB: openDBFactice(etatBase) }))

const config = () => etatBase.stores.get('config')!

async function chargerEtDepot() {
  const depot = await import('../../src/domaine/depot')
  const { CONFIGURATION_DEMO } = await import('../../src/domaine/plancheDemo')
  const lecture = await depot.chargerConfiguration(CONFIGURATION_DEMO)
  if (lecture.etat !== 'lue') throw new Error('la base factice doit se lire')
  return { ...depot, CONFIGURATION_DEMO, configuration: lecture.configuration }
}

describe('deux onglets qui écrivent la même configuration', () => {
  beforeEach(() => {
    etatBase.stores = new Map([['config', new Map()]])
    vi.resetModules()
  })

  it('laisse écrire tant que personne d autre n a touché au dépôt', async () => {
    const { enregistrerConfiguration, configuration } = await chargerEtDepot()

    await enregistrerConfiguration(configuration)
    await enregistrerConfiguration(configuration)

    expect(config().get('version')).toBe(3)
  })

  it('refuse d écrire par-dessus un onglet plus récent, au lieu de l effacer', async () => {
    const { enregistrerConfiguration, ConfigurationDepassee, configuration } = await chargerEtDepot()
    // l'autre onglet a enregistré entre-temps : le numéro en base a dépassé celui d'ici
    config().set('version', 7)

    await expect(enregistrerConfiguration(configuration)).rejects.toBeInstanceOf(ConfigurationDepassee)
    // et rien n'a été écrit : le travail de l'autre onglet est intact
    expect(config().get('version')).toBe(7)
  })

  it('dit au parent quoi faire, sans jargon', async () => {
    const { ConfigurationDepassee } = await import('../../src/domaine/depot')

    const message = new ConfigurationDepassee().message
    expect(message).toContain('Rechargez la page')
    expect(message).toContain('ouverte ailleurs')
  })

  it('repart proprement après un rechargement, qui relit le numéro en base', async () => {
    const { chargerConfiguration, enregistrerConfiguration, CONFIGURATION_DEMO } = await chargerEtDepot()
    config().set('version', 7)
    // le parent recharge : la page relit le numéro et se remet au niveau
    const lecture = await chargerConfiguration(CONFIGURATION_DEMO)
    if (lecture.etat !== 'lue') throw new Error('la base factice doit se lire')

    await expect(enregistrerConfiguration(lecture.configuration)).resolves.toBeUndefined()
    expect(config().get('version')).toBe(8)
  })
})
