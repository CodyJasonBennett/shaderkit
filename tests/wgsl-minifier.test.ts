import { describe, expect, it } from 'vitest'
import { minify } from 'shaderkit'

describe('WGSL minify', () => {
  it('keeps subtraction and negation separate when stripping whitespace and comments', () => {
    const source = 'fn f(a: i32) -> i32 { let b = a - -a; return b - /* negate */ -a; }'
    expect(minify(source)).toBe('fn f(a:i32)->i32{let b=a- -a;return b- -a;}')
  })

  it('keeps an existing decrement operator compact', () => {
    expect(minify('fn f() { var x = 2; x--; }')).toBe('fn f(){var x=2;x--;}')
  })
})
