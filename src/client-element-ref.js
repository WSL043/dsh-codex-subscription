/** Read the ref storage used by React 18/19 without invoking warning getters. */
export function elementRef(element) {
  const prop = Object.getOwnPropertyDescriptor(element.props, 'ref')
  if (prop && Object.hasOwn(prop, 'value')) return prop.value
  return Object.getOwnPropertyDescriptor(element, 'ref')?.value
}
