import { parse, type ContentType } from "content-type";
import { JSONParse, JSONStringify } from "json-with-bigint";
import { isPlainObject } from "./is-plain-object.js";
import { RequestError } from "@octokit/request-error";
import type { EndpointInterface, OctokitResponse } from "@octokit/types";

/* v8 ignore next -- @preserve */
const noop = () => "";

const jsonMediaTypes = new Set([
  "application/json",
  "application/graphql-response+json",
  "application/scim+json",
]);

type RequestOptions = ReturnType<EndpointInterface>;

export default async function fetchWrapper(
  requestOptions: RequestOptions,
): Promise<OctokitResponse<any>> {
  const fetch: typeof globalThis.fetch =
    requestOptions.request?.fetch || globalThis.fetch;

  if (!fetch) {
    throw new Error(
      "fetch is not set. Please pass a fetch implementation as new Octokit({ request: { fetch }}). Learn more at https://github.com/octokit/octokit.js/#fetch-missing",
    );
  }

  const log = requestOptions.request?.log || console;
  const parseSuccessResponseBody =
    requestOptions.request?.parseSuccessResponseBody !== false;

  const body =
    isPlainObject(requestOptions.body) || Array.isArray(requestOptions.body)
      ? JSONStringify(requestOptions.body)
      : requestOptions.body;

  // Header values must be `string`
  const requestHeaders = Object.fromEntries(
    Object.entries(requestOptions.headers).map(([name, value]) => [
      name,
      String(value),
    ]),
  );

  let fetchResponse: Response;

  try {
    fetchResponse = await fetch(requestOptions.url, {
      method: requestOptions.method,
      body,
      redirect: requestOptions.request?.redirect,
      headers: requestHeaders,
      signal: requestOptions.request?.signal,
      // duplex must be set if request.body is ReadableStream or Async Iterables.
      // See https://fetch.spec.whatwg.org/#dom-requestinit-duplex.
      ...(requestOptions.body && { duplex: "half" }),
    });
    // wrap fetch errors as RequestError if it is not a AbortError
  } catch (error) {
    throw toFetchRequestError(error, requestOptions);
  }

  const status = fetchResponse.status;
  const url = fetchResponse.url;
  const responseHeaders = Object.fromEntries(fetchResponse.headers);

  const octokitResponse: OctokitResponse<any> = {
    url,
    status,
    headers: responseHeaders,
    data: "",
  };

  warnIfDeprecated(requestOptions, fetchResponse.headers, log);

  if (status === 204 || status === 205) {
    return octokitResponse;
  }

  // GitHub API returns 200 for HEAD requests
  if (requestOptions.method === "HEAD") {
    if (status < 400) {
      return octokitResponse;
    }

    throw toResponseError(
      fetchResponse.statusText,
      octokitResponse,
      requestOptions,
    );
  }

  if (status === 304) {
    octokitResponse.data = await getResponseData(fetchResponse);

    throw toResponseError("Not modified", octokitResponse, requestOptions);
  }

  if (status >= 400) {
    octokitResponse.data = await getResponseData(fetchResponse);

    throw toResponseError(
      toErrorMessage(octokitResponse.data),
      octokitResponse,
      requestOptions,
    );
  }

  octokitResponse.data = parseSuccessResponseBody
    ? await getResponseData(fetchResponse)
    : fetchResponse.body;

  return octokitResponse;
}

function toFetchRequestError(
  error: unknown,
  requestOptions: RequestOptions,
): RequestError {
  let message = "Unknown Error";
  /* vitest coverage bug where it thinks that there is an else */
  /* v8 ignore else -- @preserve */
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      (error as RequestError).status = 500;
      throw error;
    }

    message = error.message;

    // Undici puts network error details in `cause`.
    if (error.name === "TypeError" && "cause" in error) {
      /* v8 ignore else -- @preserve */
      if (error.cause instanceof Error) {
        message = error.cause.message;
      } else if (typeof error.cause === "string") {
        message = error.cause;
      }
    }
  }

  const requestError = new RequestError(message, 500, {
    request: requestOptions,
  });
  requestError.cause = error;
  return requestError;
}

function toResponseError(
  message: string,
  response: OctokitResponse<any>,
  requestOptions: RequestOptions,
): RequestError {
  return new RequestError(message, response.status, {
    response,
    request: requestOptions,
  });
}

function warnIfDeprecated(
  requestOptions: RequestOptions,
  responseHeaders: Headers,
  log: Pick<Console, "warn">,
): void {
  if (responseHeaders.get("deprecation") !== null) {
    const deprecationLink = responseHeaders
      .get("link")
      ?.match(/<([^<>]+)>; rel="deprecation"/)?.[1];
    log.warn(
      `[@octokit/request] "${requestOptions.method} ${
        requestOptions.url
      }" is deprecated. It is scheduled to be removed on ${
        responseHeaders.get("sunset") ?? undefined
      }${deprecationLink ? `. See ${deprecationLink}` : ""}`,
    );
  }
}

async function getResponseData(response: Response): Promise<any> {
  const contentType = response.headers.get("content-type");

  if (!contentType) {
    return response.text().catch(noop);
  }

  const mimetype = parse(contentType);

  if (isJSONResponse(mimetype)) {
    let text = "";
    try {
      text = await response.text();
      return JSONParse(text);
    } catch (err) {
      return text;
    }
  } else if (
    mimetype.type.startsWith("text/") ||
    // `application/octet-stream` is the canonical "arbitrary binary" type
    // (RFC 2046) and must never be decoded as text, even when the response
    // carries a (misleading) `charset=utf-8` parameter — see #751.
    (mimetype.parameters.charset?.toLowerCase() === "utf-8" &&
      mimetype.type !== "application/octet-stream")
  ) {
    return response.text().catch(noop);
  } else {
    return response.arrayBuffer().catch(
      /* v8 ignore next -- @preserve */
      () => new ArrayBuffer(0),
    );
  }
}

function isJSONResponse(mimetype: Pick<ContentType, "type">): boolean {
  return jsonMediaTypes.has(mimetype.type);
}

function toErrorMessage(data: unknown) {
  if (typeof data === "string") {
    return data;
  }

  if (data instanceof ArrayBuffer) {
    return "Unknown error";
  }

  // Guard the object-shaped branch before using the `in` operator: a JSON error
  // body can be a primitive (`null`, a number, a boolean), and `"message" in
  // data` throws a raw TypeError on non-object values. Primitives fall through
  // to the generic unknown-error message below. See #819.
  if (typeof data === "object" && data !== null && "message" in data) {
    const objectData = data as Record<string, unknown>;
    const suffix =
      "documentation_url" in objectData
        ? ` - ${objectData.documentation_url}`
        : "";

    return Array.isArray(objectData.errors)
      ? `${objectData.message}: ${objectData.errors.map((v) => JSONStringify(v)).join(", ")}${suffix}`
      : `${objectData.message}${suffix}`;
  }

  return `Unknown error: ${JSONStringify(data)}`;
}
