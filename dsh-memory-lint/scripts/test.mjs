import { lint } from "../lib/core.mjs";

const result = lint();
console.log(JSON.stringify(result, null, 2));
