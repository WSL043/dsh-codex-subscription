// Keep the untouched base at position one. Only the additional references move.
export function moveReference(files, from, to) {
  if (![from,to].every(i => Number.isInteger(i) && i >= 0 && i < files.length) || from === to) return files
  const next = files.slice()
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
export function referenceDraft(files, t) {
  if (!files.length || files.length > 4 || files.some(file => !['image/jpeg','image/png','image/webp'].includes(file.type) ||
    !Number.isSafeInteger(file.size) || file.size < 1 || file.size > 20*1024*1024)) throw Error('Invalid reference images')
  return t('referencePrompt').replace('{order}', files.map((_,index) => '#' + (index + 2)).join(' → '))
}
