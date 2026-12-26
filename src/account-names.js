// Only explicit, authenticated account selectors render the full human identity.
export function accountNames(rows, t) {
  const numbered = rows.map((row, index) => {
    const custom = row.label && !/^Account [0-9]+$/u.test(row.label) ? row.label : ''
    const name = row.alias || custom
    const email = row.email?.trim()
    if (email) return name && name !== email ? `${name} · ${email}` : email
    return name || t('aliasNumber').replace('{number}', String(row.number ?? index + 1))
  })
  const key = name => name.normalize('NFKC').toLowerCase()
  const seen = new Set()
  const duplicate = new Set()
  for (const name of numbered) {
    if (seen.has(key(name))) duplicate.add(key(name))
    seen.add(key(name))
  }
  return numbered.map((name, index) => {
    if (!duplicate.has(key(name))) return name
    let unique = `${name} · #${rows[index].number ?? index + 1}`
    while (seen.has(key(unique))) unique += '·'
    seen.add(key(unique))
    return unique
  })
}
