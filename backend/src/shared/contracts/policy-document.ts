import type { components } from "./generated";

// openapi-typescript currently renders prefixItems as an exact one-item tuple,
// dropping the permitted subsequent blocks. Keep the response array faithful to the API.
export type PolicyDocument = Omit<
  components["schemas"]["PolicyDocument"],
  "blocks"
> & {
  blocks: components["schemas"]["PolicyBlock"][];
};
