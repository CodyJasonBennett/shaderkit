import { describe, it, expect } from 'vitest'
import { tokenize, minify, parse, generate } from 'shaderkit'
import { glslang } from './shaders/glslang'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { rimrafSync } from 'rimraf'

const glsl = /* glsl */ `#version 300 es
  precision mediump float;

  // single line

  /*
    multiline
  */

  #define PLUS (n) \
    n += 1

  #define TEST // inline comment
  #if defined( TEST )
    const bool isTest = true;
  #endif

  uniform float foo, bar;

  uniform sampler2D map;
  in vec2 vUv;
  out vec4 pc_FragColor;

  #include <three_test>

  layout(std140) uniform Uniforms1 {
    mat4 projectionMatrix;
    mat4 modelViewMatrix;
    mat3 normalMatrix;
    float one, two;
  };

  layout(std140) uniform Uniforms2 {
    mat4 projectionMatrix;
    mat4 modelViewMatrix;
    mat3 normalMatrix;
    float one, two;
  } globals;

  struct X {
    #if !defined(BLA)
      int y;
    #else
      float z;
    #endif
  };

  struct LightData {
    float intensity;
    vec3 position;
    float one, two;
  };
  uniform LightData Light[4];

  invariant pc_FragColor;

  void main() {
    vec4 lightNormal = vec4(Light[0].position.xyz * Light[0].intensity, 0.0);
    vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(0, 0, 0, 1);
    vec4 clipPositionGlobals = globals.projectionMatrix * globals.modelViewMatrix * vec4(0, 0, 0, 1);
    if (false) {}
    pc_FragColor = vec4(texture(map, vUv).rgb, 0.0);
    float bar = 0.0;
    pc_FragColor.a += 1.0+bar;
  }
`

const wgsl = /* wgsl */ `
  // single line

  /*
    multiline
  */

  struct LightData {
    intensity: f32,
    position: vec3<f32>,
    one: f32,
    two: f32,
  };

  struct Uniforms {
    projectionMatrix: mat4x4<f32>,
    modelViewMatrix: mat4x4<f32>,
    normalMatrix: mat3x3<f32>,
    one: f32,
    two: f32,
    lights: array<LightData, 4>,
  };
  @binding(0) @group(0) var<uniform> uniforms: Uniforms;

  @binding(1) @group(0) var sample: sampler;
  @binding(2) @group(0) var map: texture_2d<f32>;

  struct VertexIn {
    @location(0) position: vec4<f32>,
    @location(1) uv: vec2<f32>,
  };

  struct VertexOut {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
  };

  @vertex
  fn vert_main(input: VertexIn) -> VertexOut {
    var output: VertexOut;
    output.position = input.position;
    output.uv = input.uv;
    return output;
  }

  @fragment
  fn frag_main(uv: vec2<f32>) -> vec4<f32> {
    var lightNormal = vec4<f32>(uniforms.lights[0].position * uniforms.lights[0].intensity, 0.0);
    var clipPosition = uniforms.projectionMatrix * uniforms.modelViewMatrix * vec4<f32>(0.0, 0.0, 0.0, 1.0);

    var color = textureSample(map, sample, uv);
    color.a += 1.0;
    return color;
  }
`

describe('tokenize', () => {
  it('can tokenize GLSL', () => {
    expect(tokenize(glsl)).toMatchSnapshot()
  })

  it('can tokenize WGSL', () => {
    expect(tokenize(wgsl)).toMatchSnapshot()
  })
})

describe('minify', () => {
  it('can minify GLSL', () => {
    expect(minify(glsl)).toMatchSnapshot()
  })

  it('can minify WGSL', () => {
    expect(minify(wgsl)).toMatchSnapshot()
  })

  it('can mangle GLSL', () => {
    const mangleMap = new Map()
    expect(minify(glsl, { mangle: true, mangleMap })).toMatchSnapshot()
    expect(mangleMap).toMatchSnapshot()
  })

  it('can mangle WGSL', () => {
    const mangleMap = new Map()
    expect(minify(wgsl, { mangle: true, mangleMap })).toMatchSnapshot()
    expect(mangleMap).toMatchSnapshot()
  })

  it('can mangle externals in GLSL', () => {
    const mangleMap = new Map()
    expect(minify(glsl, { mangle: true, mangleExternals: true, mangleMap })).toMatchSnapshot()
    expect(mangleMap).toMatchSnapshot()
  })

  it('can mangle externals in WGSL', () => {
    const mangleMap = new Map()
    expect(minify(wgsl, { mangle: true, mangleExternals: true, mangleMap })).toMatchSnapshot()
    expect(mangleMap).toMatchSnapshot()
  })

  it('can mangle multiple GLSL shaders with collisions', () => {
    const mangleMap = new Map()
    const vert = /* glsl */ `#version 300 es\nin vec2 sstt;out vec2 c;void main(){c=sstt;}`
    const frag = /* glsl */ `#version 300 es\nin vec2 c;out vec4 data[gl_MaxDrawBuffers];void main(){data[0]=c.sstt;}`

    expect(minify(vert, { mangle: true, mangleExternals: true, mangleMap })).toMatchSnapshot()
    expect(minify(frag, { mangle: true, mangleExternals: true, mangleMap })).toMatchSnapshot()
    expect(mangleMap).toMatchSnapshot()
  })

  it('can wrap large mangle indices', () => {
    const mangleMap = new Map()
    const shader = /* glsl */ `uniform float ${Array.from({ length: 53 }, (_, i) => `u${i}`)};`
    expect(minify(shader, { mangle: true, mangleExternals: true, mangleMap })).toMatchSnapshot()
    expect(mangleMap).toMatchSnapshot()
  })

  it('avoids reserved words like as during mangle', () => {
    const mangleMap = new Map()
    const shader = /* glsl */ `${Array.from({ length: 53 }, (_, i) => `var u${i} = 0;`).join('')}`
    expect(minify(shader, { mangle: true, mangleExternals: true, mangleMap })).toMatchSnapshot()
    expect(mangleMap).toMatchSnapshot()
  })

  it('avoids mangling scoped methods', () => {
    expect(minify('void test() {}struct Test {};Test test2;test2.test();test();', { mangle: true })).toMatchSnapshot()
  })

  it('ensures minification works correctly with glslang', () => {
    glslang('tests/shaders/test.frag')

    const shader = fs.readFileSync(path.resolve(process.cwd(), 'tests/shaders/test.frag'), { encoding: 'utf-8' })
    const minified = minify(shader, { mangle: false, mangleExternals: false })
      .replaceAll(';', ';\n')
      .replaceAll(/\n+/g, '\n')
    fs.writeFileSync(path.resolve(process.cwd(), 'tests/shaders/test.min.frag'), minified, { encoding: 'utf-8' })

    try {
      glslang('tests/shaders/test.min.frag')
    } catch (error: any) {
      let i = 1
      const lines = minified.split('\n')
      const width = String(lines.length).length
      error.message =
        '\n' + minified.replaceAll(/^/gm, () => String(i++).padStart(width, ' ') + ': ') + '\n\n' + error.message
      throw error
    } finally {
      rimrafSync(path.resolve(process.cwd(), 'tests/shaders/test.min.frag'))
    }
  })

  it('ensures local mangling works correctly with glslang', () => {
    glslang('tests/shaders/test.frag')

    const shader = fs.readFileSync(path.resolve(process.cwd(), 'tests/shaders/test.frag'), { encoding: 'utf-8' })
    const minified = minify(shader, { mangle: true, mangleExternals: false })
      .replaceAll(';', ';\n')
      .replaceAll(/\n+/g, '\n')
    fs.writeFileSync(path.resolve(process.cwd(), 'tests/shaders/test.min.frag'), minified, { encoding: 'utf-8' })

    try {
      glslang('tests/shaders/test.min.frag')
    } catch (error: any) {
      let i = 1
      const lines = minified.split('\n')
      const width = String(lines.length).length
      error.message =
        '\n' + minified.replaceAll(/^/gm, () => String(i++).padStart(width, ' ') + ': ') + '\n\n' + error.message
      throw error
    } finally {
      rimrafSync(path.resolve(process.cwd(), 'tests/shaders/test.min.frag'))
    }
  })

  it('ensures full mangling works correctly with glslang', () => {
    glslang('tests/shaders/test.frag')

    const shader = fs.readFileSync(path.resolve(process.cwd(), 'tests/shaders/test.frag'), { encoding: 'utf-8' })
    const minified = minify(shader, { mangle: true, mangleExternals: true })
      .replaceAll(';', ';\n')
      .replaceAll(/\n+/g, '\n')
    fs.writeFileSync(path.resolve(process.cwd(), 'tests/shaders/test.min.frag'), minified, { encoding: 'utf-8' })

    try {
      glslang('tests/shaders/test.min.frag')
    } catch (error: any) {
      let i = 1
      const lines = minified.split('\n')
      const width = String(lines.length).length
      error.message =
        '\n' + minified.replaceAll(/^/gm, () => String(i++).padStart(width, ' ') + ': ') + '\n\n' + error.message
      throw error
    } finally {
      rimrafSync(path.resolve(process.cwd(), 'tests/shaders/test.min.frag'))
    }
  })
})

// TODO: remove when implemented through AST
describe('WGSL minify', () => {
  it('keeps subtraction and negation separate when stripping whitespace and comments', () => {
    const source = 'fn f(a: i32) -> i32 { let b = a - -a; return b - /* negate */ -a; }'
    expect(minify(source)).toBe('fn f(a:i32)->i32{let b=a- -a;return b- -a;}')
  })

  it('keeps an existing decrement operator compact', () => {
    expect(minify('fn f() { var x = 2; x--; }')).toBe('fn f(){var x=2;x--;}')
  })
})

it('preserves separate subtraction and negation operators and unary prefixes', () => {
  const source = 'fn main()->f32{let a=1.0;let b=a- -a;return b;}'
  expect(minify(source)).toBe(source)
})

// TODO: reorganize to prefer this pattern
describe('GLSL ES 3', () => {
  const shader = (body: string) => `#version 300 es\nprecision highp float;void main(){${body}}`

  it.each([
    'for(;;)break;',
    'int i=0;for(i=0;;i++)break;',
    'for(int i=0;;i++)break;',
    'int i=0;for(;i<2;)i++;',
    'int i=0;for(;bool b=i<2;i++){}',
    'int i=0;while (bool b=i++<2) {}',
    'for(;;){if(true);;break;}',
    'for(;;){for(;;)break;break;}',
    'int i=0;switch(i){}',
    'int i=0;switch(i){case 0:i++;break;default:i--;break;}',
    'int i=0;switch(i){case 0:case 1:i++;break;}',
    'int i=0;switch(i){case 0:int x=1;break;case 1:x=2;break;}',
    'int i=0;switch(i){case 0:{int x=1;break;}default:{int x=2;break;}}',
    'int i=0;switch(i){case 0:switch(i){default:break;}break;default:break;}',
    'int i=0,j=1;int k=i+++ ++j;',
    'int a=0,b=1;int c=true?a,b:a=1;',
  ])('preserves statement boundaries and scope in %s', (body) => {
    const source = shader(body)
    const program = parse(source)
    expect(generate(program, { target: 'GLSL' }).trim()).toBe(source)
    expect(minify(source)).toBe(source)
    expect(parse(minify(source))).toStrictEqual(program)
  })

  it.each([
    ['struct S{int x;} s;s.x=1;', 'struct S{int x;};S s;s.x=1;'],
    ['struct S{int x;} a,b[2];b[1]=a;', 'struct S{int x;};S a,b[2];b[1]=a;'],
    ['{struct S{int x;} s=S(1);s.x++;}', '{struct S{int x;};S s=S(1);s.x++;}'],
    ['if(true)struct S{int x;} s;', 'if(true){struct S{int x;};S s;}'],
  ])('keeps named struct instances in their original scope in %s', (input, output) => {
    expect(minify(shader(input))).toBe(shader(output))
    expect(parse(shader(input))).toStrictEqual(parse(shader(output)))
  })

  it('keeps global instances before their first use', () => {
    expect(minify('struct S{int x;} s;void main(){s.x=1;}')).toBe('struct S{int x;};S s;void main(){s.x=1;}')
  })

  it('distinguishes assignment syntax from l-value', () => {
    expect(minify('(a+b)=c;')).toBe('(a+b)=c;')
    expect(minify('a=b=c;')).toBe('a=b=c;')
  })

  it.each([
    'a+b=c;',
    'a||b+=c;',
    'void main(){} }',
    'void main(){case 0:break;}',
    'void main(){default:break;}',
    'switch(i) case 0:break;',
    'switch(i){case 0:break;',
    'switch(i){default break;}',
    'switch(i){i++;case 0:break;}',
    'for(;)break;',
    'while(bool b){}',
    'for(;bool a=true,b=false;){}',
    'void f(int a,){}',
    'void f(int a int b){}',
    'int a,;',
    'f(a,);',
    'float[2](1.,2.,);',
    'x=a[];',
    'x=a.(b+c);',
    'void main(){if(true)',
  ])('rejects malformed syntax in %s', (source) => {
    expect(() => parse(source)).toThrow(SyntaxError)
  })
})
