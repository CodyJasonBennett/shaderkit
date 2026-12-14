import { expect, it } from 'vitest'
import { generate, minify, parse } from 'shaderkit'

it.each([
  ['(a+b)*c', '(a+b)*c'],
  ['a-(b-c)', 'a-(b-c)'],
  ['a/(b*c)', 'a/(b*c)'],
  ['(x||y)&&z', '(x||y)&&z'],
  ['a+b*c', 'a+b*c'],
  ['(a/b)*c', 'a/b*c'],
])('preserves binary grouping: %s', (input, output) => {
  const source = `void main(){result=${input};}`
  const expected = `void main(){result=${output};}`
  expect(generate(parse(source), { target: 'GLSL' })).toBe(expected)
  expect(minify(source)).toBe(expected)
})
