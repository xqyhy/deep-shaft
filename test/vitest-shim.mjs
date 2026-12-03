/* 迷你 vitest 兼容层：只为让既有 *.test.ts 原样跑起来。
   结果挂在 globalThis 上——因为每个测试 bundle 都会内联一份本模块，
   只有共用全局数组，runner 才能收集到全部用例。 */

const g = globalThis;
g.__vitestResults = g.__vitestResults || [];

let current = null;

export function describe(name, fn) {
  const prev = current;
  current = prev ? prev + ' > ' + name : name;
  try {
    fn();
  } finally {
    current = prev;
  }
}

export function it(name, fn) {
  const full = current ? current + ' > ' + name : name;
  const t0 = Date.now();
  try {
    fn();
    g.__vitestResults.push({ name: full, ok: true, ms: Date.now() - t0 });
  } catch (err) {
    g.__vitestResults.push({
      name: full,
      ok: false,
      ms: Date.now() - t0,
      error: String(err && err.message ? err.message : err),
    });
  }
}

it.each = (cases) => (name, fn) => {
  for (const c of cases) {
    it(name.replace(/%[sdif]/g, () => String(c)), () => fn(c));
  }
};

function fmt(v) {
  if (typeof v === 'string') return JSON.stringify(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export function expect(actual) {
  const make = (neg) => {
    const assert = (cond, msg) => {
      if (neg ? cond : !cond) throw new Error((neg ? 'NOT ' : '') + msg);
    };
    const api = {
      toBe: (e) => assert(Object.is(actual, e), 'expected ' + fmt(actual) + ' to be ' + fmt(e)),
      toEqual: (e) => assert(JSON.stringify(actual) === JSON.stringify(e), 'expected ' + fmt(actual) + ' to equal ' + fmt(e)),
      toBeCloseTo: (e, d = 2) => assert(Math.abs(actual - e) < Math.pow(10, -d) / 2, 'expected ' + actual + ' close to ' + e),
      toBeGreaterThan: (e) => assert(actual > e, 'expected ' + actual + ' > ' + e),
      toBeGreaterThanOrEqual: (e) => assert(actual >= e, 'expected ' + actual + ' >= ' + e),
      toBeLessThan: (e) => assert(actual < e, 'expected ' + actual + ' < ' + e),
      toBeLessThanOrEqual: (e) => assert(actual <= e, 'expected ' + actual + ' <= ' + e),
      toBeDefined: () => assert(actual !== undefined, 'expected value to be defined'),
      toBeUndefined: () => assert(actual === undefined, 'expected value to be undefined'),
      toBeNull: () => assert(actual === null, 'expected ' + fmt(actual) + ' to be null'),
      toBeTruthy: () => assert(!!actual, 'expected ' + fmt(actual) + ' truthy'),
      toBeFalsy: () => assert(!actual, 'expected ' + fmt(actual) + ' falsy'),
      toHaveLength: (n) => assert(actual && actual.length === n, 'expected length ' + n + ', got ' + (actual && actual.length)),
      toContain: (v) => assert(actual && actual.includes(v), 'expected ' + fmt(actual) + ' to contain ' + fmt(v)),
      toThrow: () => {
        let threw = false;
        try { actual(); } catch { threw = true; }
        assert(threw, 'expected function to throw');
      },
    };
    /* .not 必须惰性求值：写成 make(!neg) 会在构造时无限递归 */
    Object.defineProperty(api, 'not', {
      get() { return make(!neg); },
      configurable: true,
    });
    return api;
  };
  return make(false);
}

export const vi = {
  mock() {
    /* 模块替身在打包阶段处理，这里吞掉调用即可 */
  },
  fn() {
    const f = (...args) => { f.calls.push(args); return undefined; };
    f.calls = [];
    return f;
  },
  useFakeTimers() {},
  useRealTimers() {},
};

export function afterEach() {}
export function beforeEach() {}
export function beforeAll() {}
export function afterAll() {}

export function report() {
  return g.__vitestResults;
}
