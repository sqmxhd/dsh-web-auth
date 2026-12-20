import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The `@deepseek-ai/dsh` peer range is this plugin's version gate: dsh's
 * plugin loader (`plugin-compatibility.ts`) evaluates exactly these fields and
 * SKIPS the bundle (with a loud diagnostic) when the running dsh falls outside
 * the range. The spellings below are load-bearing — see the assertions.
 */
describe('package manifest version gate', () => {
  const manifest = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>
    peerDependencies?: Record<string, string>
    peerDependenciesMeta?: Record<string, { optional?: boolean }>
  }

  it('accepts any dsh host version', () => {
    expect(manifest.peerDependencies?.['@deepseek-ai/dsh']).toBe('*')
  })

  it.each(['credentials', 'cmdline', 'host-webserver'])('leaves dsh-%s unrestricted', name => {
    expect(manifest.dependencies[`@deepseek-ai/dsh-${name}`]).toBe('*')
  })

  it('marks the dsh peer optional (no package manager may auto-install the CLI)', () => {
    // Without `optional: true`, npm 7+/pnpm 8+ auto-install peer dependencies
    // and would drag the whole `@deepseek-ai/dsh` CLI (500+ packages) into
    // every profile that installs this plugin. The loader reads only
    // `peerDependencies`, so the meta flag does not weaken the gate.
    expect(manifest.peerDependenciesMeta?.['@deepseek-ai/dsh']?.optional).toBe(true)
  })
})

/**
 * Provenance signing (trusted publishing) REFUSES the publish when
 * `repository.url` does not match the repository the OIDC claim names:
 * `E422 … Failed to validate repository information: package.json:
 * "repository.url" is "", expected to match "https://github.com/<owner>/<repo>"
 * from provenance`. That check only runs at publish time — `npm pack`,
 * typecheck and every test pass without it, so a missing field costs a full
 * release cycle to discover (v0.1.16 lost one). Pinned here so the metadata
 * cannot silently regress.
 */
/**
 * Canonicalise the GitHub repo a `repository.url` points at.
 *
 * npm derives the hosted repo with `hosted-git-info`, which accepts a family of
 * spellings for the same repository. A check that only understood
 * `git+https://….git` would reject equally valid metadata (and a future
 * contributor "fixing" it would be told they broke the build), so every common
 * form is folded to `https://github.com/<owner>/<repo>` here. Anything that is
 * not a GitHub repo in a recognised form stays unmapped and fails the
 * assertion below.
 */
function canonicalRepo(url: string): string | undefined {
  const value = url.trim().replace(/#.*$/, '')
  // [host?, owner, repo] — the host is absent for scp-like and shorthand forms.
  const patterns: [RegExp, boolean][] = [
    // git+https://host/owner/repo(.git)  |  https://host/owner/repo(.git)
    [/^(?:git\+)?https?:\/\/(?:[^@/]+@)?([^/]+)\/([^/]+)\/(.+?)(?:\.git)?\/?$/i, true],
    // git+ssh://git@host/owner/repo(.git)  |  ssh://git@host/owner/repo(.git)
    [/^(?:git\+)?ssh:\/\/(?:[^@/]+@)?([^/]+)\/([^/]+)\/(.+?)(?:\.git)?\/?$/i, true],
    // git@host:owner/repo(.git)
    [/^[^@/]+@([^:/]+):([^/]+)\/(.+?)(?:\.git)?\/?$/i, true],
    // github:owner/repo
    [/^(?:github:)([^/]+)\/(.+?)(?:\.git)?\/?$/i, false],
  ]
  for (const [pattern, hasHost] of patterns) {
    const match = pattern.exec(value)
    if (!match) continue
    const [host, owner, repo] = hasHost ? [match[1], match[2], match[3]] : ['github.com', match[1], match[2]]
    if (host.toLowerCase() !== 'github.com') return undefined
    return `https://github.com/${owner}/${repo}`
  }
  return undefined
}

describe('package manifest repository metadata', () => {
  const manifest = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as {
    repository?: { type?: string; url?: string }
  }

  it('understands the spellings npm accepts for the same repository', () => {
    const expected = 'https://github.com/sqmxhd/dsh-web-auth'
    for (const spelling of [
      'git+https://github.com/sqmxhd/dsh-web-auth.git',
      'https://github.com/sqmxhd/dsh-web-auth',
      'https://github.com/sqmxhd/dsh-web-auth.git',
      'git+ssh://git@github.com/sqmxhd/dsh-web-auth.git',
      'git@github.com:sqmxhd/dsh-web-auth.git',
      'github:sqmxhd/dsh-web-auth',
      'https://github.com/sqmxhd/dsh-web-auth.git#main',
      'https://github.com/sqmxhd/dsh-web-auth/',
    ]) {
      expect(canonicalRepo(spelling), spelling).toBe(expected)
    }
  })

  it('points repository.url at the GitHub repo that publishes this package', () => {
    // Provenance signing REFUSES the publish when this does not match the
    // repository named in the OIDC claim (`E422 … Failed to validate
    // repository information`). That check runs only during `npm publish`,
    // so without this assertion the field can regress unnoticed until the
    // next release — v0.1.16 lost a full release cycle to it.
    expect(canonicalRepo(manifest.repository?.url ?? '')).toBe(
      'https://github.com/sqmxhd/dsh-web-auth',
    )
    expect(manifest.repository?.type).toBe('git')
  })

  it('does not accept a repository on some other host or account', () => {
    // The failure this guards is shipping from the wrong repo, so prove the
    // canonicaliser cannot be satisfied by a near-miss.
    expect(canonicalRepo('git+https://github.com/sqmxhd/other.git')).not.toBe(
      'https://github.com/sqmxhd/dsh-web-auth',
    )
    expect(canonicalRepo('git+https://gitlab.com/sqmxhd/dsh-web-auth.git')).not.toBe(
      'https://github.com/sqmxhd/dsh-web-auth',
    )
    expect(canonicalRepo('')).toBeUndefined()
  })
})
