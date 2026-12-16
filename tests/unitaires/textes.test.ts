import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript'
import { parse } from 'vue/compiler-sfc'
import { describe, expect, it } from 'vitest'
import { PALETTE } from '../../src/domaine/palette'
import { FERMETES, VOLUMES } from '../../src/domaine/reglages'
import { langue, t } from '../../src/textes'
import { en } from '../../src/textes/en'

const SOURCES = resolve(__dirname, '../../src')

/** Les textes français passés à `t('…')`, gabarits Vue compris ; une chaîne en plusieurs morceaux est recollée. */
function textesDuCode(source: string): string[] {
  const valeur = (n: ts.Expression): string[] => {
    if (ts.isStringLiteralLike(n)) return [n.text]
    if (ts.isConditionalExpression(n)) return [...valeur(n.whenTrue), ...valeur(n.whenFalse)]
    if (ts.isBinaryExpression(n)) return valeur(n.left).flatMap((a) => valeur(n.right).map((b) => a + b))
    return []
  }
  return [...source.matchAll(/(?<![\w.$])t\(/g)].flatMap((appel) => {
    const bout = ts.createSourceFile('x.ts', source.slice(appel.index, appel.index + 3000), ts.ScriptTarget.Latest, true)
    const premiere = bout.statements[0]
    if (!premiere || !ts.isExpressionStatement(premiere)) return []
    let expression: ts.Node = premiere.expression
    while (!ts.isCallExpression(expression) || expression.expression.getText() !== 't') {
      const suivante: ts.Node | undefined = expression.getChildren()[0]
      if (!suivante) return []
      expression = suivante
    }
    return expression.arguments[0] ? valeur(expression.arguments[0]) : []
  })
}

const fichiers = readdirSync(SOURCES, { recursive: true, encoding: 'utf8' })
  .filter((nom) => /\.(vue|ts)$/.test(nom) && !nom.startsWith('textes'))
  .map((nom) => readFileSync(resolve(SOURCES, nom), 'utf8'))

/** Ce qui arrive à `t()` par une variable. */
const parVariable = [
  ...VOLUMES.map((v) => v.libelle),
  ...FERMETES.flatMap((f) => [f.libelle, f.aide]),
  ...PALETTE.map((f) => f.nom),
  'mot', 'mots', 'visible', 'visibles', 'photo', 'photos',
]
const utilises = new Set([...fichiers.flatMap(textesDuCode), ...parVariable])

describe('les textes de l application', () => {
  it('tout ce que le code affiche a une traduction anglaise', () => {
    expect(utilises.size).toBeGreaterThan(200)
    expect([...utilises].filter((texte) => !(texte in en))).toEqual([])
  })

  it('aucune traduction ne sert plus à rien', () => {
    expect(Object.keys(en).filter((texte) => !utilises.has(texte))).toEqual([])
  })

  it('une traduction reprend les mêmes valeurs que le français', () => {
    const valeurs = (texte: string) => (texte.match(/\{\d\}/g) ?? []).sort().join()
    expect(Object.entries(en).filter(([fr, anglais]) => valeurs(fr) !== valeurs(anglais))).toEqual([])
  })

  it('aucun mot français ni aucun prénom dans l anglais', () => {
    const suspects = Object.values(en).filter(
      (texte) => texte.includes("l'enfant") || /[éèêàùçœ«»]|\b(le|la|les|vous)\b/i.test(texte),
    )
    expect(suspects).toEqual([])
  })

  it('le français sort tel qu il est écrit, l anglais à la demande', () => {
    expect(t('Version du {0}', 'mardi')).toBe('Version du mardi')
    langue.value = 'en'
    expect(t('Version du {0}', 'mardi')).toBe('Version of mardi')
  })
})

describe('les gabarits', () => {
  const ATTRIBUTS_LUS = ['aria-label', 'title', 'placeholder', 'alt']
  /** Les textes écrits en dur : dans une balise, dans un attribut lu à voix haute, ou entre accents graves. */
  const enDur = (nom: string, source: string): string[] => {
    const trouves: string[] = []
    const visiter = (noeud: any) => {
      if (noeud.type === 2 && /\p{L}{2}/u.test(noeud.content)) trouves.push(noeud.content.trim())
      for (const attribut of noeud.props ?? []) {
        if (attribut.type === 6 && ATTRIBUTS_LUS.includes(attribut.name) && /\p{L}/u.test(attribut.value?.content ?? '')) {
          trouves.push(attribut.value.content)
        }
      }
      noeud.children?.forEach(visiter)
    }
    const { descriptor } = parse(source, { filename: nom })
    visiter(descriptor.template!.ast)
    const script = (descriptor.scriptSetup?.content ?? '').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
    for (const [gabarit] of script.matchAll(/`[^`]*`/g)) if (/^`\p{Lu}\p{Ll}+ /u.test(gabarit)) trouves.push(gabarit)
    return trouves
  }

  it('aucun texte en dur hors de t(), sauf le titre du choix de la langue', () => {
    const vues = readdirSync(SOURCES, { recursive: true, encoding: 'utf8' }).filter((nom) => nom.endsWith('.vue'))
    expect(vues.flatMap((nom) => enDur(nom, readFileSync(resolve(SOURCES, nom), 'utf8')))).toEqual(['Langue / Language'])
  })
})
