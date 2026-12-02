import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement, createRef } from 'react'
import { elementRef } from '../src/client-element-ref.js'

const warning = () => { throw new Error('Deprecated ref getter was read') }

test('host-created elements retain callback and object refs', () => {
  for (const ref of [createRef(), () => {}, null]) assert.equal(elementRef(createElement('button', { ref })), ref)
})

test('React 18 refs survive its props.ref warning getter', () => {
  const ref = { current: null }, props = {}
  Object.defineProperty(props, 'ref', { get: warning })
  assert.equal(elementRef({ props, ref }), ref)
})

test('React 19 callback and object refs survive its element.ref warning getter', () => {
  for (const ref of [() => {}, { current: null }, null]) {
    const element = { props: { ref } }
    Object.defineProperty(element, 'ref', { get: warning })
    assert.equal(elementRef(element), ref)
  }
})

test('a React 19 element without a ref does not trigger a legacy getter', () => {
  const element = { props: {} }
  Object.defineProperty(element, 'ref', { get: warning })
  assert.equal(elementRef(element), undefined)
})

test('elementRef safely returns undefined for non-objects or elements without props', () => {
  for (const input of [null, undefined, 'text', 42, {}, { props: null }]) {
    assert.equal(elementRef(input), undefined)
  }
})
