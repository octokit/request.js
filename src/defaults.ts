import { getUserAgent } from "universal-user-agent";
import type { RequestParameters } from "@octokit/types";
import { VERSION } from "./version.js";

export default {
  headers: {
    "user-agent": `octokit-request.js/${VERSION} ${getUserAgent()}`,
  },
} satisfies RequestParameters;
