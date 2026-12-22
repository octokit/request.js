import fetchMock, { FetchMock } from "fetch-mock";

import { describe, it, expect } from "vitest";
import { request } from "../src/index.ts";
import type { RequestInterface } from "@octokit/types";

describe("endpoint.defaults()", () => {
  it("is a function", () => {
    expect(request.defaults).toBeInstanceOf(Function);
  });

  it("README example", () => {
    const mock = fetchMock.createInstance();
    mock.get(
      "https://github-enterprise.acme-inc.com/api/v3/orgs/my-project/repos?per_page=100",
      [],
      {
        headers: {
          accept: "application/vnd.github.v3+json",
          authorization: "token 0000000000000000000000000000000000000001",
          "user-agent": "myApp/1.2.3",
        },
      },
    );

    const myRequest = request.defaults({
      baseUrl: "https://github-enterprise.acme-inc.com/api/v3",
      headers: {
        "user-agent": "myApp/1.2.3",
        authorization: `token 0000000000000000000000000000000000000001`,
      },
      org: "my-project",
      per_page: 100,
      request: {
        fetch: mock.fetchHandler,
      },
    });

    return myRequest(`GET /orgs/{org}/repos`).then((response) => {
      expect(response.status).toEqual(200);
    });
  });

  it("repeated defaults", () => {
    const mock = fetchMock.createInstance();
    mock.get(
      "https://github-enterprise.acme-inc.com/api/v3/orgs/my-project/repos",
      [],
      {
        headers: {
          accept: "application/vnd.github.v3.raw+json",
          authorization: "token 0000000000000000000000000000000000000001",
          "user-agent": "myApp/1.2.3",
        },
      },
    );

    const myProjectRequest = request.defaults({
      baseUrl: "https://github-enterprise.acme-inc.com/api/v3",
      headers: {
        "user-agent": "myApp/1.2.3",
      },
      mediaType: {
        format: "raw+json",
      },
      org: "my-project",
      request: {
        fetch: mock.fetchHandler,
      },
    });
    const myProjectRequestWithAuth = myProjectRequest.defaults({
      headers: {
        authorization: `token 0000000000000000000000000000000000000001`,
      },
    });

    return myProjectRequestWithAuth(`GET /orgs/{org}/repos`).then(
      (response) => {
        expect(response.status).toEqual(200);
      },
    );
  });

  it("supports chained defaults on the request passed to a hook", async () => {
    const mock = fetchMock.createInstance();
    mock.get(
      "https://api.github.com/foo",
      { ok: true },
      {
        headers: { "x-extra": "value" },
      },
    );

    const configured = request.defaults({
      request: { fetch: mock.fetchHandler },
    });
    const hook = (hookRequest: RequestInterface) =>
      hookRequest.defaults({ headers: { "x-extra": "value" } })("GET /foo");

    const response = await configured("GET /ignored", { request: { hook } });
    expect(response.data).toEqual({ ok: true });
    expect(mock.callHistory.done()).toBe(true);
  });
});
