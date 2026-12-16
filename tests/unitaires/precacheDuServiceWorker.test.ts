import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'

const racine = resolve(__dirname, '../..')

function extensionsLivrees(dossier: string): Set<string> {
  const extensions = new Set<string>()
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = resolve(dossier, entree.name)
    if (entree.isDirectory()) extensionsLivrees(chemin).forEach((extension) => extensions.add(extension))
    else extensions.add(extname(entree.name).slice(1))
  }
  return extensions
}

/**
 * Un fichier livré dont l'extension manque au motif de précache n'entre pas dans le cache, et
 * rien ne le dit : l'application s'installe, s'ouvre en mode avion, affiche ses cases, et
 * reste muette ou sans image. Ni exception ni écran d'erreur, le parent le découvre au pire
 * moment. Le motif se lit dans `vite.config.ts` et non dans le manifeste construit, pour ne
 * pas dépendre d'un `dist/` à jour.
 */
describe('tout ce qui est livré sous public/ entre dans le cache hors ligne', () => {
  it('chaque extension présente sous public/ figure dans le motif de précache', () => {
    const config = readFileSync(resolve(racine, 'vite.config.ts'), 'utf8')
    const motif = /globPatterns:\s*\['\*\*\/\*\.\{([^}]+)\}'\]/.exec(config)
    expect(motif, 'le motif de précache de vite.config.ts a changé de forme').not.toBeNull()
    const precachees = new Set(motif![1]!.split(','))
    const oubliees = [...extensionsLivrees(resolve(racine, 'public'))].filter(
      (extension) => !precachees.has(extension),
    )
    expect(oubliees).toEqual([])
  })
})
