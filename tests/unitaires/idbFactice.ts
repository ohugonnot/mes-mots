/**
 * Fausse implémentation d'`idb`, magasins et montée de version compris. happy-dom, utilisé
 * par ce projet pour les tests unitaires, n'implémente pas IndexedDB : impossible d'y tester
 * le dépôt contre une vraie base, comme le font déjà depotConnexion.test.ts et
 * depotMigrationDrapeau.test.ts en remplaçant `idb` entièrement.
 *
 * Les transactions ne sont pas isolées : l'atomicité et l'isolation se prouvent dans un vrai
 * navigateur (tests/recette/p-pertes.spec.ts). Ici elles savent annuler ce qu'elles ont écrit
 * et compter combien tournent en même temps.
 */
export interface EtatBaseFactice {
  version: number
  stores: Map<string, Map<string, unknown>>
  /** Simule un dépôt indisponible : la prochaine ouverture échoue au lieu de réussir. */
  panne: boolean
  /** Rend l'erreur à lever pour cette opération, ou rien. Appelé avant chaque lecture, écriture ou suppression. */
  panneSur?: (magasin: string, operation: OperationFactice) => unknown
  /** Retient une requête jusqu'à ce que la promesse rendue se règle : une base qui répond lentement, ou jamais. */
  retenirSur?: (magasin: string, operation: OperationFactice) => Promise<void> | undefined
  ouvertures?: number
  fermetures?: number
  /** Derniers `blocking` et `terminated` reçus à l'ouverture : le test les déclenche à la main. */
  rappels?: { blocking?: () => void; terminated?: () => void }
  transactionsOuvertes?: number
  /** Le plus grand nombre de transactions de lecture-écriture vues en même temps. */
  maxSimultanees?: number
}

export type OperationFactice = 'get' | 'put' | 'delete' | 'clear' | 'getAllKeys'

interface DBFactice {
  objectStoreNames: { contains: (nom: string) => boolean }
  createObjectStore: (nom: string) => void
  deleteObjectStore: (nom: string) => void
}

function magasin(etat: EtatBaseFactice, nom: string): Map<string, unknown> {
  let contenu = etat.stores.get(nom)
  if (!contenu) {
    contenu = new Map()
    etat.stores.set(nom, contenu)
  }
  return contenu
}

function erreurDeConnexionFermee(): Error {
  const erreur = new Error('The database connection is closing.')
  erreur.name = 'InvalidStateError'
  return erreur
}

function transactionFactice(etat: EtatBaseFactice, mode: string | undefined) {
  const retours: (() => void)[] = []
  const demandes: Promise<unknown>[] = []
  let annulee = false
  const enEcriture = mode === 'readwrite'
  if (enEcriture) {
    etat.transactionsOuvertes = (etat.transactionsOuvertes ?? 0) + 1
    etat.maxSimultanees = Math.max(etat.maxSimultanees ?? 0, etat.transactionsOuvertes)
  }

  const demander = <T>(nom: string, operation: OperationFactice, effet: (m: Map<string, unknown>) => T): Promise<T> => {
    // comme IndexedDB : une requête sur une transaction annulée échoue, et une erreur levée
    // avant la mise en file laisse la transaction ouverte, avec ce qui était déjà demandé
    if (annulee) return Promise.reject(new DOMException('transaction annulée', 'AbortError'))
    const panne = etat.panneSur?.(nom, operation)
    if (panne) throw panne
    const retenue = etat.retenirSur?.(nom, operation)
    const demande = Promise.resolve(retenue).then(() => (annulee ? undefined : effet(magasin(etat, nom)))) as Promise<T>
    demandes.push(demande)
    return demande
  }

  let fin: Promise<void> | undefined
  const terminer = async () => {
    let vues = -1
    while (vues !== demandes.length) {
      vues = demandes.length
      await Promise.allSettled(demandes)
    }
    if (enEcriture) etat.transactionsOuvertes = (etat.transactionsOuvertes ?? 1) - 1
    if (annulee) throw new DOMException('transaction annulée', 'AbortError')
  }

  return {
    objectStore: (nom: string) => ({
      get: (cle: string) => demander(nom, 'get', (m) => m.get(cle)),
      put: (valeur: unknown, cle: string) =>
        demander(nom, 'put', (m) => {
          const [existait, ancienne] = [m.has(cle), m.get(cle)]
          retours.push(() => (existait ? m.set(cle, ancienne) : m.delete(cle)))
          m.set(cle, valeur)
        }),
      delete: (cle: string) =>
        demander(nom, 'delete', (m) => {
          const [existait, ancienne] = [m.has(cle), m.get(cle)]
          retours.push(() => existait && m.set(cle, ancienne))
          m.delete(cle)
        }),
      clear: () =>
        demander(nom, 'clear', (m) => {
          const copie = new Map(m)
          retours.push(() => copie.forEach((valeur, cle) => m.set(cle, valeur)))
          m.clear()
        }),
      getAllKeys: () => demander(nom, 'getAllKeys', (m) => [...m.keys()]),
    }),
    abort: () => {
      if (annulee) return
      annulee = true
      // seulement ce que cette transaction a écrit : une autre fenêtre a pu écrire entre-temps
      while (retours.length) retours.pop()!()
    },
    get done(): Promise<void> {
      fin ??= terminer()
      return fin
    },
  }
}

/**
 * `upgrade` n'est rejoué que si la version demandée dépasse celle déjà connue de l'état
 * factice : comme la vraie IndexedDB, une base déjà à jour ne repasse jamais par `upgrade`.
 */
export function openDBFactice(etat: EtatBaseFactice) {
  return (
    _nom: string,
    version: number,
    options?: { upgrade?: (db: DBFactice) => void; blocking?: () => void; terminated?: () => void },
  ) => {
    etat.ouvertures = (etat.ouvertures ?? 0) + 1
    if (etat.panne) return Promise.reject(new Error('stockage indisponible'))
    if (etat.version < version) {
      options?.upgrade?.({
        objectStoreNames: { contains: (nom) => etat.stores.has(nom) },
        createObjectStore: (nom) => void magasin(etat, nom),
        deleteObjectStore: (nom) => etat.stores.delete(nom),
      })
      etat.version = version
    }
    etat.rappels = { blocking: options?.blocking, terminated: options?.terminated }
    let fermee = false
    const ouverte = () => {
      if (fermee) throw erreurDeConnexionFermee()
    }
    return Promise.resolve({
      get: (nomMagasin: string, cle: string) => {
        ouverte()
        return Promise.resolve(etat.retenirSur?.(nomMagasin, 'get')).then(() => magasin(etat, nomMagasin).get(cle))
      },
      put: (nomMagasin: string, valeur: unknown, cle: string) => {
        ouverte()
        magasin(etat, nomMagasin).set(cle, valeur)
        return Promise.resolve()
      },
      delete: (nomMagasin: string, cle: string) => {
        ouverte()
        magasin(etat, nomMagasin).delete(cle)
        return Promise.resolve()
      },
      clear: (nomMagasin: string) => {
        ouverte()
        magasin(etat, nomMagasin).clear()
        return Promise.resolve()
      },
      getAll: (nomMagasin: string) => {
        ouverte()
        return Promise.resolve([...magasin(etat, nomMagasin).values()])
      },
      getAllKeys: (nomMagasin: string) => {
        ouverte()
        return Promise.resolve([...magasin(etat, nomMagasin).keys()])
      },
      transaction: (_noms: string | string[], mode?: string) => {
        ouverte()
        return transactionFactice(etat, mode)
      },
      close: () => {
        fermee = true
        etat.fermetures = (etat.fermetures ?? 0) + 1
      },
    })
  }
}
