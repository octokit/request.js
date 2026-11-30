import { describe, it, expect } from "vitest";

import { request } from "../src/index.ts";

describe("request()", () => {
  it("is a function", () => {
    expect(request).toBeInstanceOf(Function);
  });

  it("Request error", async () => {
    expect.assertions(1);

    // port: 8 // officially unassigned port. See https://en.wikipedia.org/wiki/List_of_TCP_and_UDP_port_numbers
    await expect(request("GET https://127.0.0.1:8/")).rejects.toHaveProperty(
      "status",
      500,
    );
  });

  it("options.request.fetch", async () => {
    expect.assertions(1);

    const response = await request("/", {
      request: {
        fetch: () =>
          Promise.resolve({
            status: 200,
            headers: new Headers({
              "Content-Type": "application/json; charset=utf-8",
            }),
            url: "http://api.github.com/",
            json() {
              return Promise.resolve("funk");
            },
            text() {
              return Promise.resolve("funk");
            },
          }),
      },
    });
    expect(response.data).toEqual("funk");
  });

  it("Request TypeError error with an Error cause", async () => {
    expect.assertions(2);

    try {
      // port: 8 // officially unassigned port. See https://en.wikipedia.org/wiki/List_of_TCP_and_UDP_port_numbers
      await request("GET https://127.0.0.1:8/", {
        request: {
          fetch: () =>
            Promise.reject(
              Object.assign(new TypeError("fetch failed"), {
                cause: new Error("bad"),
              }),
            ),
        },
      });
      throw new Error("should not resolve");
    } catch (error: any) {
      expect(error.status).toEqual(500);
      expect(error.message).toEqual("bad");
    }
  });

  it("Request TypeError error with a string cause", async () => {
    expect.assertions(2);

    try {
      // port: 8 // officially unassigned port. See https://en.wikipedia.org/wiki/List_of_TCP_and_UDP_port_numbers
      await request("GET https://127.0.0.1:8/", {
        request: {
          fetch: () =>
            Promise.reject(
              Object.assign(new TypeError("fetch failed"), {
                cause: "bad",
              }),
            ),
        },
      });
      throw new Error("should not resolve");
    } catch (error: any) {
      expect(error.status).toEqual(500);
      expect(error.message).toEqual("bad");
    }
  });
});
