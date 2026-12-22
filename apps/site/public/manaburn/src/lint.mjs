// CI companion to Oxlint. Inspect text only; never load the app or its tests.

const testFile = /(?:^|[/.])(?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)(?:__tests__|tests?)\/.*\.[cm]?[jt]sx?$/i

// Keep offsets and newlines intact for diagnostics, even across block comments.
const blank = text => text.replace(/[^\n]/g, ' ')
// Match comments before literals; a regex opener cannot start a comment.
const jsLiteral = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|`(?:\\[\s\S]|[^`\\])*`|(?<=[=(:,!;?{}[\n]|^)[ \t]*\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[dgimsuvy]*/g
const focus = /(?<![\w$])(?:(?:it|test|describe|suite|context|specify|bench|t)(?:\s*\.\s*\w+)*?\s*\.\s*only(?:\s*\.\s*each)?|fit|fdescribe)(?=\s*\()/g

function tests(source, report) {
  const code = source.replace(jsLiteral, blank)
  for (const match of code.matchAll(focus)) {
    if (match[0].startsWith('f')) {
      if (/(?:\bfunction|\.)\s*$/.test(code.slice(0, match.index))) continue
      if (/^\s*\([^()]*\)\s*\{/.test(code.slice(match.index + match[0].length))) continue
    }
    report(match.index, 'focused-test', 'Remove test focus so the full suite runs.')
  }
}

const cssLiteral = /\/\*[\s\S]*?\*\/|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|\burl\(\s*(?![\s"'])(?:\\[\s\S]|[^)\\])*\)/gi
const hex = /(?<!\\)#(?:[\da-f]{6}|[\da-f]{3})(?![\w\\-]|[^\x00-\x7f])/gi

function styles(source, report) {
  const allowed = new Set() // offset of the newline preceding each opt-in
  const css = source.replace(cssLiteral, (text, index) => {
    if (/^\/\*[ \t]*manaburn-allow-hex[ \t]*\*\/$/.test(text)) allowed.add(source.lastIndexOf('\n', index))
    return blank(text)
  })
  // Only declaration values: a selector or at-rule ends in "{", not ";" or "}".
  for (const part of css.matchAll(/[^{};]+(?:[;{}]|$)/g)) {
    if (part[0].endsWith('{')) continue
    const declaration = /^\s*([\w-]+)\s*:/.exec(part[0])
    if (!declaration || declaration[1].startsWith('--mb-')) continue
    for (const color of part[0].matchAll(hex)) {
      const index = part.index + color.index
      if (!allowed.has(source.lastIndexOf('\n', index))) {
        report(index, 'raw-color', `Replace ${color[0]} with a color token.`)
      }
    }
  }
}

function checker(file) {
  const path = file.replaceAll('\\', '/')
  if (testFile.test(path)) return tests
  if (/\.css$/i.test(file) && !/^(?:manaburn|tokens)\.css$/i.test(path.split('/').pop())) return styles
}

export function supports(file) {
  return Boolean(checker(file))
}

export function check(file, source) {
  const findings = []
  // The checks report in source order. Count each newline just once.
  let line = 1
  let start = 0
  let newline = source.indexOf('\n')
  checker(file)?.(source, (index, rule, message) => {
    while (newline !== -1 && newline < index) {
      line++
      start = newline + 1
      newline = source.indexOf('\n', start)
    }
    findings.push({ file, line, column: index - start + 1, rule, message })
  })
  return findings
}
