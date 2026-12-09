// Fails a release whose tag does not match package.json or has no CHANGELOG.md entry.
// Usage: node scripts/check-release.mjs v1.2.3
import { readFileSync } from "node:fs"

const tag = process.argv[2] ?? ""
const version = tag.replace(/^v/, "")
const fail = (msg) => {
  console.error(`::error::${msg}`)
  process.exit(1)
}

if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`"${tag}" is not a vX.Y.Z tag`)

const pkg = JSON.parse(readFileSync("package.json", "utf8"))
if (pkg.version !== version) fail(`package.json is at ${pkg.version}, but the tag is ${tag}`)

const changelog = readFileSync("CHANGELOG.md", "utf8")
const escaped = version.replace(/\./g, "\\.")
const section = new RegExp(`^##\\s+\\[?v?${escaped}\\]?[^\\n]*\\n([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))`, "m").exec(changelog)
if (!section) fail(`CHANGELOG.md has no "## ${version}" section`)
if (!/^\s*[-*]\s+\S/m.test(section[1])) fail(`The "## ${version}" section of CHANGELOG.md lists no changes`)

console.log(`${tag}: package.json and CHANGELOG.md are in order`)
