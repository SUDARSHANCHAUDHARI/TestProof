# API contracts from OpenAPI

When the API has an OpenAPI 3.0 / 3.1 spec, write the zod contract from the spec, not from sample responses.

- Keep the spec in the repo (`docs/`). When it changes, update the schemas and review that diff: it IS the contract
  change.
- One `XSchema` and `type X` per `components.schemas` entry, in `src/schemas/`, in dependency order.
- Map carefully: `allOf` to an intersection, `oneOf` / `anyOf` to a union, `enum` and `const`, `nullable` and 3.1
  `type: [x, "null"]`, formats (email, uuid, date-time, uri), `additionalProperties`, recursion with `z.lazy`.
- Required in the spec is required in the schema. `additionalProperties: false` is a strict object.
- Say which parts of the spec you did not cover.

## Contract test pattern

```ts
import { PetSchema } from '../../src/schemas/pet.schema';

test('getPetById returns the documented pet', { tag: '@PET-3' }, async ({ apiRequest }) => {
  const response = await apiRequest.get('pet/1');

  expect(response.status()).toBe(200);
  const pet = PetSchema.parse(await response.json());
  expect(pet.id).toBe(1);                           // plus the meaningful fields, not just the shape
});
```
- One contract test per operation and documented status you can trigger (200, 400, 404 ...). Negative cases
  validate the error body too (`default` / problem+json).
- Schema validity is not enough: assert the business fields (the right pet, the computed total).

## Spec drift

A contract failure means one of three things: the API broke the contract (bug), the spec is outdated (fix the
spec, then the schema), or the spec is too loose or strict (e.g. a field the API omits is marked required). Report
which one with the failing payload; do not loosen the schema to get green.

## API coverage

List every operation in the spec and search the tests and services for its operationId or path. Write the result to
`reports/api-coverage.md`. Report it as "operations exercised", not as "API tested": a referenced operation may still
lack negative cases. Use it to plan: uncovered P1 operations first.
