import { type AST, type Condition, type Expression, type Program } from './ast.js'
import { INFIX_OPERATOR_PRECEDENCE_LEFT, Precedence } from './parser.js'

function formatLayout(layout: Record<string, string | boolean> | null): string {
  if (!layout) return ''

  return `layout(${Object.entries(layout)
    .map(([k, v]) => (v === true ? k : `${k}=${v}`))
    .join(',')})`
}

function expressionPrecedence(node: Expression): number {
  switch (node.type) {
    case 'BinaryExpression':
    case 'LogicalExpression':
      return INFIX_OPERATOR_PRECEDENCE_LEFT[node.operator]
    case 'AssignmentExpression':
      return Precedence.ASSIGN
    case 'ConditionalExpression':
      return Precedence.TERNARY
    case 'UnaryExpression':
    case 'UpdateExpression':
      return node.prefix ? Precedence.UNARY_PREFIX : Precedence.UNARY_POSTFIX
    case 'ArrayExpression':
    case 'CallExpression':
    case 'MemberExpression':
      return Precedence.UNARY_POSTFIX
    case 'Identifier':
    case 'Literal':
      return Infinity
  }
}

function formatOperand(node: Expression, minimumPrecedence: number): string {
  const value = format(node)
  return expressionPrecedence(node) < minimumPrecedence ? `(${value})` : value
}

function formatArgument(node: Expression): string {
  return formatOperand(node, Precedence.ASSIGN)
}

function formatOperator(operator: string, right: string): string {
  // A single + or - must not consume the start of the following operator
  return (operator === '+' || operator === '-') && right.startsWith(operator)
    ? `${operator} ${right}`
    : `${operator}${right}`
}

function formatCondition(node: Condition | null): string {
  if (node?.type !== 'VariableDeclaration') return format(node)
  const head = node.declarations[0]
  const layout = formatLayout(head.layout)
  const qualifiers = head.qualifiers.length ? `${head.qualifiers.join(' ')} ` : ''
  return `${layout}${qualifiers}${format(head.typeSpecifier)} ${node.declarations.map(format).join(',')}`
}

// TODO: restore comments/whitespace with sourcemaps, WGSL support
function format(node: AST | null): string {
  if (!node) return ''

  switch (node.type) {
    case 'Identifier':
      return node.name
    case 'Literal':
      return node.value
    case 'ArraySpecifier':
      return `${node.typeSpecifier.name}${node.dimensions.map((d) => `[${format(d)}]`).join('')}`
    case 'EmptyStatement':
      return ';'
    case 'ExpressionStatement':
      return `${format(node.expression)};`
    case 'BlockStatement':
      return `{${node.body.map(format).join('')}}`
    case 'DiscardStatement':
      return 'discard;'
    case 'PreprocessorStatement': {
      let value = ''
      if (node.value) {
        if (node.name === 'include')
          value = ` <${format(node.value[0])}>` // three is whitespace sensitive
        else if (node.name === 'extension') value = ` ${node.value.map(format).join(':')}`
        else if (node.value.length) value = ` ${node.value.map(format).join(' ')}`
      }

      return `\n#${node.name}${value}\n`
    }
    case 'PrecisionQualifierStatement':
      return `precision ${node.precision} ${node.typeSpecifier.name};`
    case 'InvariantQualifierStatement':
      return `invariant ${format(node.typeSpecifier)};`
    case 'LayoutQualifierStatement':
      return `${formatLayout(node.layout)}${node.qualifier};`
    case 'ReturnStatement':
      return node.argument ? `return ${format(node.argument)};` : 'return;'
    case 'BreakStatement':
      return 'break;'
    case 'ContinueStatement':
      return 'continue;'
    case 'IfStatement': {
      const consequent = format(node.consequent)
      const alternate = node.alternate ? `else ${format(node.alternate)}` : ''
      return `if(${format(node.test)})${consequent}${alternate}`
    }
    case 'SwitchStatement':
      return `switch(${format(node.discriminant)}){${node.cases.map(format).join('')}}`
    case 'SwitchCase': {
      const label = node.test ? `case ${format(node.test)}` : 'default'
      return `${label}:${node.consequent.map(format).join('')}`
    }
    case 'WhileStatement':
      return `while (${formatCondition(node.test)}) ${format(node.body)}`
    case 'DoWhileStatement':
      return `do ${format(node.body)}while(${format(node.test)});`
    case 'ForStatement': {
      const init = formatCondition(node.init)
      const test = formatCondition(node.test)
      return `for(${init};${test};${format(node.update)})${format(node.body)}`
    }
    case 'FunctionDeclaration': {
      const qualifiers = node.qualifiers.length ? `${node.qualifiers.join(' ')} ` : '' // precision
      const body = node.body ? format(node.body) : ';'
      return `${qualifiers}${format(node.typeSpecifier)} ${format(node.id)}(${node.params
        .map(format)
        .join(',')})${body}`
    }
    case 'FunctionParameter': {
      const qualifiers = node.qualifiers.length ? `${node.qualifiers.join(' ')} ` : ''
      const id = node.id ? ` ${format(node.id)}` : ''
      return `${qualifiers}${format(node.typeSpecifier)}${id}`
    }
    case 'VariableDeclaration': {
      return formatCondition(node) + ';'
    }
    case 'VariableDeclarator': {
      const init = node.init ? `=${formatArgument(node.init)}` : ''
      return `${format(node.id)}${init}`
    }
    case 'StructuredBufferDeclaration': {
      const layout = formatLayout(node.layout)
      const scope = node.id ? `${format(node.id)}` : ''
      return `${layout}${node.qualifiers.join(' ')} ${format(node.typeSpecifier)}{${node.members
        .map(format)
        .join('')}}${scope};`
    }
    case 'StructDeclaration':
      return `struct ${format(node.id)}{${node.members.map(format).join('')}};`
    case 'ArrayExpression':
      return `${format(node.typeSpecifier)}(${node.elements.map(formatArgument).join(',')})`
    case 'UnaryExpression':
    case 'UpdateExpression':
      return node.prefix
        ? formatOperator(node.operator, formatOperand(node.argument, Precedence.UNARY_PREFIX))
        : `${formatOperand(node.argument, Precedence.UNARY_POSTFIX)}${node.operator}`
    case 'BinaryExpression':
    case 'LogicalExpression': {
      const precedence = INFIX_OPERATOR_PRECEDENCE_LEFT[node.operator]
      const left = formatOperand(node.left, precedence)
      const right = formatOperand(node.right, precedence + 1)
      return `${left}${formatOperator(node.operator, right)}`
    }
    case 'AssignmentExpression':
      return `${formatOperand(node.left, Precedence.UNARY_PREFIX)}${node.operator}${formatArgument(node.right)}`
    case 'MemberExpression': {
      const object = formatOperand(node.object, Precedence.UNARY_POSTFIX)
      const property = format(node.property)
      return node.computed ? `${object}[${property}]` : `${object}.${property}`
    }
    case 'ConditionalExpression': {
      const test = formatOperand(node.test, Precedence.TERNARY + 1)
      return `${test}?${format(node.alternate)}:${formatArgument(node.consequent)}`
    }
    case 'CallExpression':
      return `${formatOperand(node.callee, Precedence.UNARY_POSTFIX)}(${node.arguments.map(formatArgument).join(',')})`
    case 'Program':
      return `${node.body.map(format).join('')}`
    default:
      return node satisfies never
  }
}

export interface GenerateOptions {
  target: 'GLSL' // | 'WGSL'
}

/**
 * Generates a string of GLSL (WGSL WIP) code from an [AST](https://en.wikipedia.org/wiki/Abstract_syntax_tree).
 */
export function generate(program: Program, options: GenerateOptions): string {
  return format(program).replaceAll('\n\n', '\n').replaceAll('] ', ']').trim()
}
