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

// https://github.com/CodyJasonBennett/shaderkit/issues/39
it.each([
  ['float x=(a+b)*c;', 'float x=(a+b)*c;'],
  ['float x=1.0-(2.0-3.0);', 'float x=1.0-(2.0-3.0);'],
  ['float x=-(1.0+2.0);', 'float x=-(1.0+2.0);'],
  ['int c=(a&1)==0?1:0;', 'int c=(a&1)==0?1:0;'],
  ['float x=(v+1.0).x;', 'float x=(v+1.0).x;'],
  ['int b=(a,2);', 'int b=(a,2);'],
  ['float c=a- -b;', 'float c=a- -b;'],
  ['float y=-(-x);', 'float y=- -x;'],
  ['int k=i++ + ++j;', 'int k=i+++ ++j;'],
  ['result=a+ +b;', 'result=a+ +b;'],
  ['result=a- --b;', 'result=a- --b;'],
  ['result=a+(b+c);', 'result=a+(b+c);'],
  ['result=(a+b)[i];', 'result=(a+b)[i];'],
  ['result=(a?b:c)?d:e;', 'result=(a?b:c)?d:e;'],
  ['result=a?b:(c=d);', 'result=a?b:c=d;'],
  ['result=a?(b,c):d;', 'result=a?b,c:d;'],
  ['result=a=(b,c);', 'result=a=(b,c);'],
  ['f((a,b),c);', 'f((a,b),c);'],
  ['result=float[2]((a,b),c);', 'result=float[2]((a,b),c);'],
  ['result=(a==b)<c;', 'result=(a==b)<c;'],
  ['result=a&(b?c:d);', 'result=a&(b?c:d);'],
])('preserves expression grouping and tokens: %s', (input, output) => {
  const source = `void main(){${input}}`
  const expected = `void main(){${output}}`
  expect(generate(parse(source), { target: 'GLSL' })).toBe(expected)
  expect(minify(source)).toBe(expected)
  expect(parse(expected)).toStrictEqual(parse(source))
  expect(minify(expected)).toBe(expected)
})

it('parses equality and conditional operators at their GLSL precedence', () => {
  expect(parse('a==b<c;')).toStrictEqual(parse('a==(b<c);'))
  expect(parse('a&b?c:d;')).toStrictEqual(parse('(a&b)?c:d;'))
  expect(parse('a?b:c=d;')).toStrictEqual(parse('a?b:(c=d);'))
})
