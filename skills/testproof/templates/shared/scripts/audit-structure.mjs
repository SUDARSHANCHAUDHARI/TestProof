/**
 * The part of `audit.mjs` that reads the structure of the code instead of single lines. It finds tests that cannot
 * fail, and line-rule problems that are spread over several lines.
 * Uses the TypeScript package of the project that is checked. Nothing else to install.
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';

const LOCATOR_METHOD = /^(getBy\w+|locator|frameLocator|filter|first|last|nth)$/;
const LOCATOR_READ =
  /^(isVisible|isHidden|isEnabled|isDisabled|isChecked|isEditable|textContent|innerText|innerHTML|inputValue|getAttribute|count|allTextContents|allInnerTexts)$/;
const WEB_FIRST =
  /^(toBe(Attached|Checked|Disabled|Editable|Empty|Enabled|Focused|Hidden|InViewport|Visible|OK)|toContain(Text|Class)|toHave(AccessibleDescription|AccessibleErrorMessage|AccessibleName|Attribute|Class|Count|CSS|Id|JSProperty|Role|Screenshot|Text|Title|URL|Value|Values)|toMatchAriaSnapshot|toPass)$/;
const CHECK_NAME = /^(assert|verify|expect)(?!ions$)\w*$/i;
const YES_NO_NAME = /^(is|has|can|should|ok$|includes$|startsWith$|endsWith$|every$|some$|test$)/;

/** The project's own TypeScript, or null when it is not installed. */
export function loadTypeScript(root) {
  try {
    const ts = createRequire(join(root, 'package.json'))('typescript');
    return typeof ts.createSourceFile === 'function' ? ts : null;
  } catch {
    return null;
  }
}

/**
 * @param lineRules the rules of audit.mjs that apply to this file
 * @returns findings as { rule, severity, message, line, endLine, code }
 */
export function findStructureProblems(ts, { file, text, isTest, isPlaywright, lineRules }) {
  const kinds = { ts: ts.ScriptKind.TS, tsx: ts.ScriptKind.TSX };
  const kind = kinds[file.split('.').at(-1)] ?? ts.ScriptKind.JSX;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const lines = text.split('\n');
  const findings = [];
  const lineOf = (position) => source.getLineAndCharacterOfPosition(position).line + 1;
  const report = (node, rule, severity, message, endNode = node) => {
    const line = lineOf(node.getStart(source));
    const endLine = lineOf(endNode.getEnd());
    findings.push({ rule, severity, message, line, endLine, code: lines[line - 1].trim() });
  };
  const some = (node, matches) =>
    matches(node) || Boolean(ts.forEachChild(node, (child) => some(child, matches)));

  const isFunction = (node) =>
    ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node);
  const unwrap = (node) => {
    let inner = node;
    while (ts.isParenthesizedExpression(inner) || ts.isAsExpression(inner) || ts.isNonNullExpression(inner))
      inner = inner.expression;
    return inner;
  };
  const calledName = (call) => {
    if (ts.isIdentifier(call.expression)) return call.expression.text;
    return ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : '';
  };

  // ---- Reading an assertion ----

  /** 'expect', 'soft' or 'poll' for the expect(...) call itself, else null. */
  const expectKind = (node) => {
    if (!ts.isCallExpression(node)) return null;
    const callee = node.expression;
    if (ts.isIdentifier(callee)) return callee.text === 'expect' ? 'expect' : null;
    if (!ts.isPropertyAccessExpression(callee) || callee.expression.getText(source) !== 'expect') return null;
    return ['soft', 'poll'].includes(callee.name.text) ? callee.name.text : null;
  };

  /** expect(subject).not.toBe(1) as its parts, or null for any other call. */
  const readAssertion = (call) => {
    if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression)) return null;
    const modifiers = [];
    let base = call.expression.expression;
    while (ts.isPropertyAccessExpression(base) && /^(not|resolves|rejects)$/.test(base.name.text)) {
      modifiers.push(base.name.text);
      base = base.expression;
    }
    const type = expectKind(base);
    if (!type) return null;
    return {
      type,
      subject: base.arguments[0] && unwrap(base.arguments[0]),
      matcher: call.expression.name.text,
      isNegated: modifiers.includes('not'),
      isPromise: modifiers.length > 0 && !modifiers.every((name) => name === 'not'),
      args: [...call.arguments],
    };
  };

  /** Follows a const to its value in the same file. */
  const resolve = (node) => {
    if (!ts.isIdentifier(node)) return node;
    for (let scope = node.parent; scope; scope = scope.parent) {
      const isParameter = scope.parameters?.some((parameter) =>
        some(parameter.name, (part) => ts.isIdentifier(part) && part.text === node.text),
      );
      if (isParameter) return node;
      for (const statement of ts.isBlock(scope) || ts.isSourceFile(scope) ? scope.statements : []) {
        if (!ts.isVariableStatement(statement)) continue;
        for (const { name, initializer } of statement.declarationList.declarations) {
          if (!ts.isIdentifier(name) || name.text !== node.text) continue;
          const isConst = statement.declarationList.flags & ts.NodeFlags.Const;
          return isConst && initializer ? unwrap(initializer) : node;
        }
      }
    }
    return node;
  };

  const isConstant = (node) => {
    const value = unwrap(node);
    if (ts.isPrefixUnaryExpression(value)) return isConstant(value.operand);
    if (ts.isArrayLiteralExpression(value)) return value.elements.every(isConstant);
    if (ts.isObjectLiteralExpression(value))
      return value.properties.every((item) => ts.isPropertyAssignment(item) && isConstant(item.initializer));
    return (
      ts.isStringLiteralLike(value) ||
      ts.isNumericLiteral(value) ||
      [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword].includes(
        value.kind,
      ) ||
      (ts.isIdentifier(value) && value.text === 'undefined')
    );
  };

  const isNumber = (node, text) => node && ts.isNumericLiteral(node) && node.text === text;

  /** Matchers that only say "there is something". */
  const onlyExists = ({ matcher, isNegated, args }) =>
    isNegated
      ? /^(toBeNull|toBeUndefined|toBeFalsy|toBeNullable)$/.test(matcher) ||
        (matcher === 'toBe' && args[0] && /^(null|undefined)$/.test(args[0].getText(source)))
      : /^(toBeTruthy|toBeDefined)$/.test(matcher);

  const isWeak = (assertion) => {
    if (assertion.matcher === 'toBeAttached' && !assertion.isNegated) return true;
    if (!onlyExists(assertion) || !assertion.subject) return false;
    const subject = resolve(assertion.subject);
    const value = ts.isAwaitExpression(subject) ? unwrap(subject.expression) : subject;
    // Testing Library: getBy...() itself fails when the element is missing.
    if (!isPlaywright && ts.isCallExpression(value) && /^getBy\w+$/.test(calledName(value))) return false;
    // A yes/no value is fully checked by toBeTruthy().
    if (ts.isBinaryExpression(value) || ts.isPrefixUnaryExpression(value)) return false;
    return !(ts.isCallExpression(value) && YES_NO_NAME.test(calledName(value)));
  };

  // ---- Problems of one assertion ----

  function checkAssertion(call, assertion) {
    const { type, subject, matcher, isNegated, isPromise, args } = assertion;

    const isAsync = isPromise || (isPlaywright && (type === 'poll' || WEB_FIRST.test(matcher)));
    if (isAsync && ts.isExpressionStatement(call.parent)) {
      report(
        call,
        'missing-await',
        'error',
        'Assertion without await: the test ends before it is checked, so it cannot fail.',
      );
    }
    if (!subject) return;

    const isSameValue =
      (ts.isIdentifier(subject) || ts.isPropertyAccessExpression(subject)) &&
      args.length === 1 &&
      args[0].getText(source) === subject.getText(source) &&
      /^(toBe|toEqual|toStrictEqual)$/.test(matcher);
    const isFixed = isConstant(subject) && args.every(isConstant);
    // expect(true).toBe(false) is a way to fail on purpose.
    const failsOnPurpose =
      isFixed &&
      (args.length === 1
        ? args[0].getText(source) !== subject.getText(source)
        : /^toBe(Truthy|Falsy)$/.test(matcher) &&
          (matcher === 'toBeTruthy') === /^(false|null|undefined|0|''|"")$/.test(subject.getText(source)));
    if (!isNegated && (isSameValue || (isFixed && !failsOnPurpose))) {
      report(
        call,
        'constant-assertion',
        'error',
        'This compares a value with itself, so it always passes. Check a value that comes from the app.',
      );
      return;
    }

    if (isPlaywright && type !== 'poll' && !isPromise && onlyExists(assertion)) {
      const value = resolve(subject);
      const name =
        ts.isCallExpression(value) && ts.isPropertyAccessExpression(value.expression)
          ? calledName(value)
          : '';
      if (LOCATOR_METHOD.test(name) && !/^(first|last|filter)$/.test(name)) {
        report(
          call,
          'always-true-assertion',
          'error',
          'A locator is always defined, even when nothing is on the page. Use await expect(locator).toBeVisible().',
        );
        return;
      }
      if (LOCATOR_READ.test(name)) {
        report(
          call,
          'always-true-assertion',
          'error',
          `${name}() returns a promise, and a promise is always truthy. Use a web-first assertion with await.`,
        );
        return;
      }
    }
    if (!isNegated && matcher === 'toBeGreaterThanOrEqual' && isNumber(args[0], '0')) {
      const value = resolve(subject);
      const counted = ts.isAwaitExpression(value) ? unwrap(value.expression) : value;
      const isCount =
        (ts.isPropertyAccessExpression(counted) && /^(length|size)$/.test(counted.name.text)) ||
        (ts.isCallExpression(counted) && calledName(counted) === 'count');
      if (isCount)
        report(
          call,
          'always-true-assertion',
          'error',
          'A count is never below 0, so this always passes. Check the expected number.',
        );
    }
  }

  const isCheck = (node) =>
    ts.isCallExpression(node) && (readAssertion(node) || CHECK_NAME.test(calledName(node)));
  const reacts = (node) =>
    some(
      node,
      (part) =>
        ts.isThrowStatement(part) ||
        Boolean(isCheck(part)) ||
        (ts.isCallExpression(part) && calledName(part) === 'fail'),
    );

  /** A failed assertion that a try/catch or .catch() hides. */
  function checkSwallowed(call, assertion) {
    if (assertion.type === 'soft') return;
    const message =
      'The error of this assertion is caught and dropped, so the test passes anyway. Let it fail.';
    const { parent } = call;
    if (
      ts.isPropertyAccessExpression(parent) &&
      parent.name.text === 'catch' &&
      ts.isCallExpression(parent.parent)
    ) {
      const handler = parent.parent.arguments[0];
      if (handler && isFunction(handler) && !reacts(handler.body))
        report(call, 'swallowed-assertion', 'error', message);
      return;
    }
    for (let node = call; node.parent && !isFunction(node); node = node.parent) {
      const outer = node.parent;
      if (!ts.isTryStatement(outer) || outer.tryBlock !== node || !outer.catchClause) continue;
      const { block } = outer.catchClause;
      // A helper may turn the failure into a return value; a test may not.
      const returns = !isTest && some(block, ts.isReturnStatement);
      if (!reacts(block) && !returns) report(call, 'swallowed-assertion', 'error', message);
      return;
    }
  }

  // ---- Problems of a whole test ----

  const helpers = new Map();
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) helpers.set(statement.name.text, statement);
    if (!ts.isVariableStatement(statement)) continue;
    for (const { name, initializer } of statement.declarationList.declarations) {
      if (ts.isIdentifier(name) && initializer && isFunction(initializer))
        helpers.set(name.text, initializer);
    }
  }
  const helperChecks = (name, seen = new Set()) => {
    if (!helpers.has(name) || seen.has(name)) return false;
    seen.add(name);
    return some(
      helpers.get(name),
      (node) =>
        Boolean(isCheck(node)) ||
        (ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          helperChecks(node.expression.text, seen)),
    );
  };

  /** The function of test('name', fn), including test.only and test.each, else null. */
  const testBody = (call) => {
    const [title] = call.arguments;
    const body = call.arguments.at(-1);
    if (!title || call.arguments.length < 2 || !isFunction(body)) return null;
    let callee = call.expression;
    if (ts.isCallExpression(callee) || ts.isTaggedTemplateExpression(callee)) {
      callee = ts.isCallExpression(callee) ? callee.expression : callee.tag;
      if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== 'each') return null;
    }
    return /^(test|it|setup)(\.(only|fail|slow|each|concurrent|failing))*$/.test(callee.getText(source))
      ? body
      : null;
  };

  /** True when the code around `node` may skip it without the test failing. */
  const mayBeSkipped = (node, body) => {
    for (let inner = node; inner !== body; inner = inner.parent) {
      const outer = inner.parent;
      if (ts.isIfStatement(outer) && inner !== outer.expression) {
        const other = inner === outer.thenStatement ? outer.elseStatement : outer.thenStatement;
        if (!other || !reacts(other)) return true;
      }
      if (ts.isCatchClause(outer) || ts.isCaseClause(outer)) return true;
      if (ts.isConditionalExpression(outer) && inner !== outer.condition) return true;
      const isShortcut =
        ts.isBinaryExpression(outer) &&
        outer.right === inner &&
        [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken].includes(outer.operatorToken.kind);
      if (isShortcut) return true;
      if (ts.isForOfStatement(outer) && inner === outer.statement && mayBeEmpty(outer.expression))
        return true;
      const isCallback =
        isFunction(inner) &&
        ts.isCallExpression(outer) &&
        ts.isPropertyAccessExpression(outer.expression) &&
        /^(forEach|map)$/.test(outer.expression.name.text);
      if (isCallback && mayBeEmpty(outer.expression.expression)) return true;
    }
    return false;
  };
  /** A list made while the test runs (a call or an await) may be empty. Fixed and imported data is trusted. */
  const mayBeEmpty = (node) => {
    let list = resolve(unwrap(node));
    if (ts.isCallExpression(list) && /^Object\.(entries|keys|values)$/.test(list.expression.getText(source)))
      list = resolve(unwrap(list.arguments[0]));
    if (ts.isObjectLiteralExpression(list)) return list.properties.length === 0;
    if (ts.isArrayLiteralExpression(list)) return list.elements.length === 0;
    return some(list, (part) => ts.isCallExpression(part) || ts.isAwaitExpression(part));
  };

  function checkTest(call, body) {
    const checks = [];
    const collect = (node) => {
      if (isCheck(node)) checks.push({ node, assertion: readAssertion(node) });
      else if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        helperChecks(node.expression.text)
      )
        checks.push({ node, assertion: null });
      ts.forEachChild(node, collect);
    };
    collect(body);
    // expect(...) itself is part of the assertion around it.
    const real = checks.filter(({ node }) => !expectKind(node));
    const onTitle = (rule, message) => report(call, rule, 'warn', message, call.arguments[0]);
    if (real.length === 0) {
      onTitle(
        'test-without-assertion',
        'No assertion found in this test. A test without expect() passes even if the feature is broken.',
      );
    } else if (real.every(({ node }) => mayBeSkipped(node, body))) {
      onTitle(
        'conditional-assertion',
        'Every assertion sits in an if, a catch or a loop that can be skipped, so the test can pass without checking anything.',
      );
    } else if (real.every(({ assertion }) => assertion && isWeak(assertion))) {
      onTitle(
        'weak-assertion',
        'This test only checks that something exists, not what it is. Check the value the user sees.',
      );
    }
  }

  // ---- Line rules on code that spans several lines ----

  const printer = ts.createPrinter({ removeComments: true });
  const spansLines = (node) =>
    (ts.isCallExpression(node) ||
      ts.isVariableDeclaration(node) ||
      ts.isPropertyAssignment(node) ||
      ts.isBinaryExpression(node)) &&
    lineOf(node.getStart(source)) !== lineOf(node.getEnd()) &&
    !some(node, (part) => isFunction(part) && ts.isBlock(part.body ?? part));

  /** Returns the rules found inside `node`, so the smallest piece of code gets the finding. */
  function checkSpread(node) {
    const found = new Set();
    ts.forEachChild(node, (child) => {
      for (const id of checkSpread(child)) found.add(id);
    });
    if (!spansLines(node)) return found;
    const first = lineOf(node.getStart(source));
    const last = lineOf(node.getEnd());
    const code = printer
      .printNode(ts.EmitHint.Unspecified, node, source)
      .replace(/\s+/g, ' ')
      .replace(/ (?=\??\.)/g, '');
    for (const rule of lineRules) {
      if (found.has(rule.id) || !rule.pattern.test(code)) continue;
      found.add(rule.id);
      // The line check has already reported these.
      if (lines.slice(first - 1, last).some((line) => rule.pattern.test(line))) continue;
      report(node, rule.id, rule.severity, rule.message);
    }
    return found;
  }

  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const assertion = readAssertion(node);
      if (assertion) {
        checkAssertion(node, assertion);
        checkSwallowed(node, assertion);
      } else if (expectKind(node)) {
        let top = node;
        while (ts.isPropertyAccessExpression(top.parent)) top = top.parent;
        const outer = ts.isAwaitExpression(top.parent) ? top.parent.parent : top.parent;
        if (ts.isExpressionStatement(outer))
          report(
            node,
            'unfinished-assertion',
            'error',
            'expect() without a matcher call checks nothing. Add one, e.g. .toBe(...).',
          );
      }
      const body = isTest && testBody(node);
      if (body) checkTest(node, body);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  checkSpread(source);
  return findings;
}
