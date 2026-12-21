// Flat config for the delivery gate (eslint 9/10). Only the security rules we actually act on: the tree predates
// flat config and a full style pass would bury the findings that matter.
import security from "eslint-plugin-security";
export default [
  { files: ["**/*.js"], plugins: { security }, languageOptions: { ecmaVersion: 2022, sourceType: "script" },
    rules: { "security/detect-eval-with-expression": "error", "security/detect-non-literal-require": "error",
             "security/detect-child-process": "error", "security/detect-unsafe-regex": "warn" } }
];
