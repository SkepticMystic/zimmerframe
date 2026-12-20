import { expect, test } from 'vitest';
import { walk } from '../src/walk.js';

test('transforms a tree', () => {
	/** @type {import('./types').TestNode} */
	const tree = {
		type: 'Root',
		children: [{ type: 'A' }, { type: 'B' }, { type: 'C' }]
	};

	let count = 0;

	const transformed = /** @type {import('./types').TransformedRoot} */ (
		walk(/** @type {import('./types').TestNode} */ (tree), null, {
			Root: (node, { visit }) => {
				return {
					type: 'TransformedRoot',
					elements: node.children.map((child) => visit(child))
				};
			},
			A: (node) => {
				count += 1;
				return {
					type: 'TransformedA'
				};
			},
			C: (node) => {
				count += 1;
				return {
					type: 'TransformedC'
				};
			}
		})
	);

	expect(count).toBe(2);

	// check that `tree` wasn't mutated
	expect(tree).toEqual({
		type: 'Root',
		children: [{ type: 'A' }, { type: 'B' }, { type: 'C' }]
	});

	expect(transformed).toEqual({
		type: 'TransformedRoot',
		elements: [
			{ type: 'TransformedA' },
			{ type: 'B' },
			{ type: 'TransformedC' }
		]
	});

	// expect the `B` node to have been preserved
	expect(transformed.elements[1]).toBe(tree.children[1]);
});

test('respects individual visitors if universal visitor calls next()', () => {
	/** @type {import('./types').TestNode} */
	const tree = {
		type: 'Root',
		children: [{ type: 'A' }, { type: 'B' }, { type: 'C' }]
	};

	const transformed = walk(
		/** @type {import('./types').TestNode} */ (tree),
		null,
		{
			_(node, { state, next }) {
				next(state);
			},
			A(node) {
				return {
					type: 'TransformedA'
				};
			}
		}
	);

	expect(transformed).toEqual({
		type: 'Root',
		children: [{ type: 'TransformedA' }, { type: 'B' }, { type: 'C' }]
	});
});

test('returns the result of child transforms when calling next', () => {
	/** @type {import('./types').TestNode} */
	const tree = {
		type: 'Root',
		children: [{ type: 'A' }, { type: 'B' }, { type: 'C' }]
	};

	let count = 0;
	let children;

	const transformed = /** @type {import('./types').TestNode} */ (
		walk(/** @type {import('./types').TestNode} */ (tree), null, {
			Root: (node, { next }) => {
				const result = /** @type {import('./types').Root} */ (next());
				children = result.children;
				return node;
			},
			A: (node) => {
				count += 1;
				return {
					type: 'TransformedA'
				};
			},
			C: (node) => {
				count += 1;
				return {
					type: 'TransformedC'
				};
			}
		})
	);

	expect(count).toBe(2);

	// check that `tree` wasn't mutated
	expect(tree).toEqual({
		type: 'Root',
		children: [{ type: 'A' }, { type: 'B' }, { type: 'C' }]
	});

	expect(transformed).toBe(tree);

	expect(children).toEqual([
		{ type: 'TransformedA' },
		{ type: 'B' },
		{ type: 'TransformedC' }
	]);
});

test('returns undefined if there are no child transformations', () => {
	/** @type {import('./types').TestNode} */
	const tree = {
		type: 'Root',
		children: [{ type: 'A' }, { type: 'B' }, { type: 'C' }]
	};

	let result;

	const transformed = /** @type {import('./types').TestNode} */ (
		walk(/** @type {import('./types').TestNode} */ (tree), null, {
			Root: (node, { next }) => {
				result = next();
			}
		})
	);

	expect(transformed).toBe(tree);

	expect(result).toBe(undefined);
});

test('keeps non-enumerable properties', () => {
	/** @type {import('./types').TestNode} */
	const tree = {
		type: 'Root',
		children: [
			{
				type: 'Root',
				children: [{ type: 'A' }, { type: 'B' }]
			},
			{ type: 'B' }
		]
	};

	Object.defineProperty(tree.children[0], 'metadata', {
		value: { foo: true },
		enumerable: false
	});

	const transformed = walk(
		/** @type {import('./types').TestNode} */ (tree),
		null,
		{
			A() {
				return {
					type: 'TransformedA'
				};
			}
		}
	);

	// @ts-ignore
	const { metadata } = transformed.children[0];

	expect(metadata).toEqual({
		foo: true
	});

	// @ts-ignore
	const [child] = transformed.children;

	expect(Object.getOwnPropertyDescriptor(child, 'metadata')?.enumerable).toBe(
		false
	);
});

test('keeps changes a later sibling visitor makes to the parent', () => {
	/** @type {import('./types').TestNode} */
	const tree = {
		type: 'Root',
		children: [{ type: 'A' }, { type: 'B' }]
	};

	const transformed = walk(
		/** @type {import('./types').TestNode} */ (tree),
		null,
		{
			A() {
				return {
					type: 'TransformedA'
				};
			},
			B(node, { path }) {
				// @ts-ignore
				path.at(-1).metadata = { seen: true };
			}
		}
	);

	expect(transformed).toEqual({
		type: 'Root',
		children: [{ type: 'TransformedA' }, { type: 'B' }],
		metadata: { seen: true }
	});
});

test('copies enumerable getters of a cloned node as values', () => {
	/** @type {import('./types').TestNode} */
	const tree = {
		type: 'Root',
		children: [{ type: 'A' }]
	};

	Object.defineProperty(tree, 'metadata', {
		get: () => 'original',
		enumerable: true,
		configurable: true
	});

	const transformed = walk(
		/** @type {import('./types').TestNode} */ (tree),
		null,
		{
			A() {
				return {
					type: 'TransformedA'
				};
			}
		}
	);

	// @ts-ignore
	expect(transformed.metadata).toBe('original');
	expect(Object.getOwnPropertyDescriptor(transformed, 'metadata')?.get).toBe(
		undefined
	);
});

test('copies getters as values on nodes that also have non-enumerable properties', () => {
	/** @type {import('./types').TestNode} */
	const tree = {
		type: 'Root',
		children: [{ type: 'A' }]
	};

	Object.defineProperty(tree, 'metadata', {
		get: () => 'original',
		enumerable: true,
		configurable: true
	});

	Object.defineProperty(tree, 'hidden', { value: true, enumerable: false });

	const transformed = walk(
		/** @type {import('./types').TestNode} */ (tree),
		null,
		{
			A() {
				return {
					type: 'TransformedA'
				};
			}
		}
	);

	expect(Object.getOwnPropertyDescriptor(transformed, 'metadata')?.value).toBe(
		'original'
	);
	expect(Object.getOwnPropertyDescriptor(transformed, 'hidden')).toEqual({
		value: true,
		enumerable: false,
		writable: false,
		configurable: false
	});
});

test('keeps enumerable symbol-keyed properties of a cloned node', () => {
	const metadata = Symbol('metadata');

	/** @type {import('./types').TestNode} */
	const tree = {
		type: 'Root',
		children: [{ type: 'A' }]
	};

	// @ts-ignore
	tree[metadata] = 'original';

	const transformed = walk(
		/** @type {import('./types').TestNode} */ (tree),
		null,
		{
			A() {
				return {
					type: 'TransformedA'
				};
			}
		}
	);

	expect(transformed).not.toBe(tree);
	// @ts-ignore
	expect(transformed[metadata]).toBe('original');
});

test('transforms the children of frozen nodes', () => {
	/** @type {import('./types').TestNode} */
	const tree = {
		type: 'Root',
		children: [{ type: 'A' }]
	};

	Object.freeze(tree);

	const transformed = walk(
		/** @type {import('./types').TestNode} */ (tree),
		null,
		{
			A() {
				return {
					type: 'TransformedA'
				};
			}
		}
	);

	expect(transformed).toEqual({
		type: 'Root',
		children: [{ type: 'TransformedA' }]
	});
});

test('doesnt mutate tree with non-type objects', () => {
	const tree = {
		type: 'Root',
		children: [{ type: 'A', metadata: { foo: true } }, { type: 'B' }]
	};

	const transformed = walk(tree, null, {});

	expect(transformed).toBe(tree);
});
